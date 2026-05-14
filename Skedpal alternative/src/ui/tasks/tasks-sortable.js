import Sortable, { MultiDrag } from "../../../vendor/sortable.esm.js";
import { INDEX_NOT_FOUND, ONE_HUNDRED, domRefs } from "../constants.js";
import {
  TASK_PLACEHOLDER_CLASS,
  TASK_SELECTED_CLASS,
  TASK_SORTABLE_STYLE_ID,
  TASK_SORT_GROUP,
  TASK_ZONE_CLASS,
  sortableHighlightClasses
} from "../constants.js";
import {
  getContainerKey,
  getNextSubtaskOrder,
  getTaskAndDescendants,
  getTaskDepth,
  buildInheritedSubtaskUpdate,
  sortTasksByOrder
} from "../utils.js";
import { state } from "../state/page-state.js";
import { saveTask } from "../../data/db.js";
import { computeTaskReorderUpdates, computeTaskReorderUpdatesForMultiple } from "./tasks.js";
import { scheduleTaskVirtualizationUpdate } from "./task-virtualization.js";
import { syncTaskSelectionToDom } from "./task-selection-utils.js";
import {
  restoreTaskDragTooltips,
  suppressTaskDragTooltips
} from "./task-drag-tooltips.js";
import { restoreTaskCollapseAfterDrag } from "./task-drag-collapse.js";
import { getDesiredParentIdForDrop } from "./task-drop-parent.js";
const getTaskList = () => domRefs.taskList;
let multiDragMounted = false;
export { restoreTaskCollapseAfterDrag } from "./task-drag-collapse.js";
export function toggleZoneHighlight(zone, shouldHighlight) {
  if (!zone) {return;}
  sortableHighlightClasses.forEach((cls) =>
    zone.classList[shouldHighlight ? "add" : "remove"](cls)
  );
}

export function destroyTaskSortables() {
  restoreTaskDragTooltips();
  state.sortableInstances.forEach((instance) => instance?.destroy?.());
  state.sortableInstances = [];
}

export function setTaskSortablesEnabled(enabled) {
  state.sortableInstances.forEach((instance) => {
    if (!instance) {return;}
    if (typeof instance.option === "function") {
      instance.option("disabled", !enabled);
      return;
    }
    instance.disabled = !enabled;
  });
}

export function ensureSortableStyles() {
  if (document.getElementById(TASK_SORTABLE_STYLE_ID)) {return;}
  const style = document.createElement("style");
  style.id = TASK_SORTABLE_STYLE_ID;
  style.setAttribute("data-test-skedpal", "task-sortable-styles");
  style.textContent = `
.sortable-ghost { opacity: 0.6; }
.sortable-drag { opacity: 0.8; }
.${TASK_SELECTED_CLASS} {
  border-radius: var(--radius-ui-sm);
  box-shadow: 0 0 0 1px rgba(var(--color-lime-400-rgb), 0.6), 0 0 0 3px rgba(var(--color-lime-400-rgb), 0.35);
}
.sortable-chosen {
  border-radius: var(--radius-ui-sm);
  box-shadow: 0 0 0 2px rgba(74, 222, 128, 0.7), 0 10px 25px rgba(74, 222, 128, 0.45);
}
.task-drag-hidden { display: none !important; }
`;
  document.head.appendChild(style);
}

export function getDropBeforeId(element) {
  let node = element?.nextElementSibling || null;
  while (node) {
    const taskId = node.dataset?.taskId;
    if (taskId && !isHiddenTaskDropNode(node)) {
      return taskId;
    }
    node = node.nextElementSibling || null;
  }
  return null;
}

function isHiddenTaskDropNode(node) {
  return Boolean(
    node?.hidden ||
    node?.getAttribute?.("aria-hidden") === "true" ||
    node?.classList?.contains?.("hidden")
  );
}

export function didSortableEventMoveDom(event) {
  if (!event) {return false;}
  if (event.from !== event.to) {return true;}
  return event.oldIndex !== event.newIndex;
}

async function reloadTasksAfterRejectedDrop() {
  const { loadTasks } = await import("./tasks-actions.js");
  await loadTasks();
}

function findAdjacentTaskIdExcluding(card, direction, excludedIds) {
  if (!card) {return "";}
  let node = direction > 0 ? card.nextElementSibling : card.previousElementSibling;
  while (node) {
    const taskId = node.dataset?.taskId;
    if (taskId && !excludedIds.has(taskId) && !isHiddenTaskDropNode(node)) {
      return taskId;
    }
    node = direction > 0 ? node.nextElementSibling : node.previousElementSibling;
  }
  return "";
}

export function findPreviousTaskId(card) {
  if (!card) {return "";}
  let prev = card.previousElementSibling;
  while (prev) {
    const prevId = prev.dataset?.taskId;
    if (prevId && !isHiddenTaskDropNode(prev)) {return prevId;}
    prev = prev.previousElementSibling;
  }
  return "";
}

function findTaskById(id) {
  if (!id) {return null;}
  return state.tasksCache.find((task) => task.id === id) || null;
}

function getMovedTaskIdsFromEvent(evt) {
  const items = Array.isArray(evt.items) && evt.items.length ? evt.items : [evt.item];
  return items
    .map((item) => item?.dataset?.taskId)
    .filter((taskId) => Boolean(taskId));
}

function getTaskIdsFromZoneDom(zone) {
  return Array.from(zone?.children || [])
    .map((child) => child?.dataset?.taskId || "")
    .filter(Boolean);
}

function getRootTaskIds(taskIds, tasks) {
  const selectedIds = new Set(taskIds.filter(Boolean));
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
  return taskIds.filter((taskId) => {
    const task = byId.get(taskId);
    if (!task) {return false;}
    let parentId = task.subtaskParentId || "";
    while (parentId) {
      if (selectedIds.has(parentId)) {return false;}
      parentId = byId.get(parentId)?.subtaskParentId || "";
    }
    return true;
  });
}

function getSortableElement(sortableOrElement) {
  return sortableOrElement?.el || sortableOrElement || null;
}

export function isKnownTaskDropZone(zone, settings = state.settingsCache) {
  const targetZone = getSortableElement(zone);
  if (!targetZone?.dataset || targetZone.dataset.dropSection === undefined) {return false;}
  const sectionId = (targetZone.dataset.dropSection || "").trim();
  const subsectionId = (targetZone.dataset.dropSubsection || "").trim();
  if (!sectionId) {return !subsectionId;}
  const sectionExists = (settings.sections || []).some((section) => section?.id === sectionId);
  if (!sectionExists) {return false;}
  if (!subsectionId) {return true;}
  return (settings.subsections?.[sectionId] || []).some((sub) => sub?.id === subsectionId);
}

function getDraggedTaskIdsForDrop(dragEl) {
  const draggedId = dragEl?.dataset?.taskId || "";
  const selectedIds = state.taskSelectionIds instanceof Set
    ? [...state.taskSelectionIds].filter(Boolean)
    : [];
  if (draggedId && selectedIds.includes(draggedId)) {
    return selectedIds;
  }
  return draggedId ? [draggedId] : [];
}

export function hasCompatibleDraggedTaskSources(taskIds, tasks = state.tasksCache) {
  const rootIds = getRootTaskIds(taskIds, tasks);
  if (rootIds.length <= 1) {return true;}
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
  const sourceKeys = new Set(
    rootIds
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((task) => getContainerKey(task.section, task.subsection))
  );
  return sourceKeys.size <= 1;
}

export function canPutTaskInZone(to, _from, dragEl) {
  if (!isKnownTaskDropZone(to)) {return false;}
  return hasCompatibleDraggedTaskSources(getDraggedTaskIdsForDrop(dragEl));
}

function buildSortContext(evt) {
  const movedTaskId = evt.item?.dataset?.taskId;
  const targetZone = evt.to?.closest?.("[data-drop-section]");
  if (!movedTaskId || !targetZone) {return null;}
  if (evt.from === evt.to && evt.oldIndex === evt.newIndex) {return null;}
  const targetSection = (targetZone.dataset.dropSection || "").trim();
  const targetSubsection = (targetZone.dataset.dropSubsection || "").trim();
  const dropBeforeId = getDropBeforeId(evt.item);
  const prevTaskId = findPreviousTaskId(evt.item);
  return {
    movedTaskId,
    targetSection,
    targetSubsection,
    dropBeforeId,
    prevTaskId
  };
}

function mergeParentUpdate(updates, movedTaskId, movedTask, desiredParentId, desiredParentTask) {
  const existingIndex = updates.findIndex((u) => u.id === movedTaskId);
  if (!movedTask || desiredParentId === movedTask.subtaskParentId) {
    return updates;
  }
  const base = existingIndex >= 0 ? updates[existingIndex] : movedTask;
  let updated = { ...base, subtaskParentId: desiredParentId };
  if (desiredParentTask) {
    updated = buildInheritedSubtaskUpdate(updated, desiredParentTask) || updated;
  }
  if (existingIndex >= 0) {
    updates[existingIndex] = updated;
  } else {
    updates.push(updated);
  }
  return updates;
}

function resolveDropTargets({
  evt,
  movedSubtreeIds,
  dropBeforeId,
  prevTaskId,
  isMultiDrag
}) {
  const adjustedDropBeforeId = isMultiDrag
    ? findAdjacentTaskIdExcluding(evt.item, 1, movedSubtreeIds) || null
    : dropBeforeId;
  const adjustedPrevTaskId = isMultiDrag
    ? findAdjacentTaskIdExcluding(evt.item, INDEX_NOT_FOUND, movedSubtreeIds)
    : prevTaskId || "";
  const adjustedDropBeforeTask = adjustedDropBeforeId
    ? state.tasksCache.find((task) => task.id === adjustedDropBeforeId)
    : null;
  const adjustedPrevTask = adjustedPrevTaskId
    ? state.tasksCache.find((task) => task.id === adjustedPrevTaskId)
    : null;
  return {
    adjustedDropBeforeId,
    adjustedDropBeforeTask,
    adjustedPrevTask
  };
}

function computeReorderResult({
  effectiveRootIds,
  movedTaskId,
  targetSection,
  targetSubsection,
  dropBeforeId,
  targetOrderIds
}) {
  const options = { targetOrderIds };
  if (effectiveRootIds.length > 1) {
    return computeTaskReorderUpdatesForMultiple(
      state.tasksCache,
      effectiveRootIds,
      targetSection,
      targetSubsection,
      dropBeforeId,
      options
    );
  }
  return computeTaskReorderUpdates(
    state.tasksCache,
    movedTaskId,
    targetSection,
    targetSubsection,
    dropBeforeId,
    options
  );
}

function applyParentUpdatesForRoots(updates, rootIds, parentId, parentTask) {
  let next = updates;
  rootIds.forEach((taskId) => {
    const movedTask = state.tasksCache.find((task) => task.id === taskId);
    next = mergeParentUpdate(next, taskId, movedTask, parentId, parentTask);
  });
  return next;
}

export async function handleTaskSortEnd(evt) {
  const context = buildSortContext(evt);
  if (!context) {return false;}
  const {
    movedTaskId,
    targetSection,
    targetSubsection,
    dropBeforeId,
    prevTaskId
  } = context;
  const targetKey = getContainerKey(targetSection, targetSubsection);
  const targetOrderIds = getTaskIdsFromZoneDom(evt.to);
  const movedTaskIds = getMovedTaskIdsFromEvent(evt);
  const movedRootIds = movedTaskIds.length
    ? getRootTaskIds(movedTaskIds, state.tasksCache)
    : [movedTaskId];
  const effectiveRootIds = movedRootIds.length ? movedRootIds : [movedTaskId];
  const movedSubtreeIds = new Set(
    effectiveRootIds
      .flatMap((taskId) => getTaskAndDescendants(taskId, state.tasksCache))
      .map((task) => task.id)
  );
  const { adjustedDropBeforeId, adjustedDropBeforeTask, adjustedPrevTask } = resolveDropTargets({
    evt,
    movedSubtreeIds,
    dropBeforeId,
    prevTaskId,
    isMultiDrag: effectiveRootIds.length > 1
  });
  const movedTask = state.tasksCache.find((task) => task.id === effectiveRootIds[0]) || null;
  const effectiveDesiredParentId = getDesiredParentIdForDrop({
    dropBeforeTask: adjustedDropBeforeTask,
    prevTask: adjustedPrevTask,
    movedTask,
    movedSubtreeIds,
    targetKey,
    findTaskById,
    allowRootParentFromPrevious: effectiveRootIds.length > 1
  });
  const desiredParentTask = effectiveDesiredParentId
    ? state.tasksCache.find((task) => task.id === effectiveDesiredParentId)
    : null;
  const reorderResult = computeReorderResult({
    effectiveRootIds,
    movedTaskId,
    targetSection,
    targetSubsection,
    dropBeforeId: adjustedDropBeforeId,
    targetOrderIds
  });
  let updates = reorderResult.updates || [];
  if (effectiveDesiredParentId !== undefined) {
    updates = applyParentUpdatesForRoots(
      updates,
      effectiveRootIds,
      effectiveDesiredParentId,
      desiredParentTask
    );
  }
  const changed = updates.length > 0 || reorderResult.changed;
  if (!changed) {return false;}
  await Promise.all(updates.map((t) => saveTask(t)));
  const { loadTasks } = await import("./tasks-actions.js");
  restoreTaskCollapseAfterDrag(evt.item);
  await loadTasks();
  return true;
}

export function setupTaskSortables() {
  const taskList = getTaskList();
  if (!taskList) {return;}
  destroyTaskSortables();
  ensureSortableStyles();
  if (!multiDragMounted) {
    Sortable.mount(new MultiDrag());
    multiDragMounted = true;
  }
  const zones = [...taskList.querySelectorAll(`.${TASK_ZONE_CLASS}`)];
  zones.forEach((zone) => {
    const sortable = new Sortable(zone, {
      group: { name: TASK_SORT_GROUP, pull: true, put: canPutTaskInZone },
      animation: ONE_HUNDRED,
      draggable: "[data-task-id]",
      handle: "[data-task-drag-handle]",
      filter: `.${TASK_PLACEHOLDER_CLASS}, input, textarea, select, label`,
      multiDrag: true,
      selectedClass: TASK_SELECTED_CLASS,
      multiDragKey: "Shift",
      ghostClass: "sortable-ghost",
      chosenClass: "sortable-chosen",
      dragClass: "sortable-drag",
      preventOnFilter: false,
      swapThreshold: 0.65,
      fallbackOnBody: true,
      onStart: (event) => {
        toggleZoneHighlight(event.from, true);
        suppressTaskDragTooltips(event);
        const taskId = event.item?.dataset?.taskId;
        state.draggingTaskId = taskId || null;
        scheduleTaskVirtualizationUpdate();
        if (!taskId) {return;}
        const hasChildren = state.tasksCache.some((task) => task.subtaskParentId === taskId);
        if (!hasChildren || state.collapsedTasks.has(taskId)) {return;}
        state.collapsedTasks.add(taskId);
        event.item.dataset.collapsedOnDrag = "1";
        const descendants = getTaskAndDescendants(taskId, state.tasksCache).slice(1);
        descendants.forEach((task) => {
          const node = taskList.querySelector(`[data-task-id="${task.id}"]`);
          node?.classList.add("task-drag-hidden");
        });
      },
      onEnd: (event) => {
        toggleZoneHighlight(event.from, false);
        toggleZoneHighlight(event.to, false);
        restoreTaskDragTooltips();
        state.draggingTaskId = null;
        scheduleTaskVirtualizationUpdate();
        const collapsedOnDrag = event.item?.dataset?.collapsedOnDrag === "1";
        handleTaskSortEnd(event)
          .then(async (changed) => {
            if (!changed && (collapsedOnDrag || didSortableEventMoveDom(event))) {
              restoreTaskCollapseAfterDrag(event.item);
              await reloadTasksAfterRejectedDrop();
            }
          })
          .catch((error) => {
            restoreTaskCollapseAfterDrag(event.item);
            console.error("Task sort failed", error);
          });
      }
    });
    state.sortableInstances.push(sortable);
  });
  syncTaskSelectionToDom();
  if (state.bulkEditActive) {
    setTaskSortablesEnabled(false);
  }
}

export async function indentTaskUnderPrevious(card) {
  if (!card) {return;}
  const childId = card.dataset.taskId;
  const childDepth = getTaskDepth(childId, state.tasksCache);
  const parentId = findIndentParentId(card, childDepth);
  if (!childId || !parentId) {return;}
  const childTask = state.tasksCache.find((t) => t.id === childId);
  const parentTask = state.tasksCache.find((t) => t.id === parentId);
  if (!childTask || !parentTask) {return;}
  const childDescendants = new Set(getTaskAndDescendants(childId, state.tasksCache).map((t) => t.id));
  if (childDescendants.has(parentTask.id)) {return;}
  const section = parentTask.section || "";
  const subsection = parentTask.subsection || "";
  const nextOrder = getNextSubtaskOrder(parentTask, section, subsection, state.tasksCache);
  const updatedChild = {
    ...childTask,
    section,
    subsection,
    subtaskParentId: parentTask.id,
    order: nextOrder
  };
  const inheritedChild = buildInheritedSubtaskUpdate(updatedChild, parentTask) || updatedChild;
  await saveTask(inheritedChild);
  const { loadTasks } = await import("./tasks-actions.js");
  await loadTasks();
}

export function findIndentParentId(card, childDepth) {
  let prev = card.previousElementSibling;
  while (prev) {
    const pid = prev.dataset?.taskId;
    if (pid) {
      const prevDepth = getTaskDepth(pid, state.tasksCache);
      if (prevDepth <= childDepth) {
        return pid;
      }
    }
    prev = prev.previousElementSibling;
  }
  return "";
}

export async function outdentTask(card) {
  const taskId = card?.dataset?.taskId || "";
  const context = getOutdentContextByTaskId(taskId, state.tasksCache);
  if (!context) {return;}
  const updates = buildOutdentUpdates(context, state.tasksCache);
  if (updates.length === 0) {return;}
  await Promise.all(updates.map((t) => saveTask(t)));
  const { loadTasks } = await import("./tasks-actions.js");
  await loadTasks();
}

export function getOutdentContextByTaskId(taskId, tasks) {
  if (!taskId) {return null;}
  const childTask = (tasks || []).find((t) => t.id === taskId);
  if (!childTask || !childTask.subtaskParentId) {return null;}
  const parentTask = (tasks || []).find((t) => t.id === childTask.subtaskParentId);
  if (!parentTask) {return null;}
  const subtree = getTaskAndDescendants(childTask.id, tasks);
  const descendantIds = new Set(subtree.filter((t) => t.id !== childTask.id).map((t) => t.id));
  return {
    childId: childTask.id,
    childTask,
    parentTask,
    descendantIds,
    oldSection: childTask.section || "",
    oldSubsection: childTask.subsection || ""
  };
}

export function buildOutdentUpdates(context, tasks) {
  const data = buildOutdentData(context, tasks);
  return collectOutdentUpdates(data);
}

function buildOutdentData(context, tasks) {
  const {
    childId,
    childTask,
    parentTask,
    descendantIds,
    oldSection,
    oldSubsection
  } = context;
  const newParentId = parentTask.subtaskParentId || null;
  const section = parentTask.section || "";
  const subsection = parentTask.subsection || "";
  const sourceKey = getContainerKey(oldSection, oldSubsection);
  const originalById = new Map((tasks || []).map((t) => [t.id, t]));
  const adjustedContainerTasks = buildAdjustedContainerTasks({
    sourceKey,
    childId,
    descendantIds,
    parentId: parentTask.id,
    section,
    subsection,
    tasks
  });
  const adoptedIds = new Set(
    adjustedContainerTasks.filter((t) => t.subtaskParentId === parentTask.id).map((t) => t.id)
  );
  const finalList = [
    ...adjustedContainerTasks,
    { ...childTask, section, subsection, subtaskParentId: newParentId }
  ];
  return {
    childId,
    parentId: parentTask.id,
    newParentId,
    descendantIds,
    adoptedIds,
    finalList,
    originalById
  };
}

function buildAdjustedContainerTasks({
  sourceKey,
  childId,
  descendantIds,
  parentId,
  section,
  subsection,
  tasks
}) {
  return sortTasksByOrder(
    (tasks || [])
      .filter((t) => getContainerKey(t.section, t.subsection) === sourceKey)
      .filter((t) => t.id !== childId)
      .map((t) =>
        descendantIds.has(t.id)
          ? { ...t, subtaskParentId: parentId, section, subsection }
          : t
      )
  );
}

function computeOutdentParentId(task, childId, newParentId, parentId, descendantIds, adoptedIds) {
  if (task.id === childId) {return newParentId;}
  if (descendantIds.has(task.id) || adoptedIds.has(task.id)) {return parentId;}
  return task.subtaskParentId;
}

function collectOutdentUpdates(data) {
  const updates = [];
  data.finalList.forEach((task, idx) => {
    const update = buildOutdentUpdate(data, task, idx);
    if (update) {
      updates.push(update);
    }
  });
  return updates;
}

function buildOutdentUpdate(data, task, idx) {
  const desiredOrder = idx + 1;
  const desiredSection = task.section || "";
  const desiredSubsection = task.subsection || "";
  const desiredParentId = computeOutdentParentId(
    task,
    data.childId,
    data.newParentId,
    data.parentId,
    data.descendantIds,
    data.adoptedIds
  );
  const original = data.originalById.get(task.id);
  if (!shouldUpdateOutdent(original, desiredOrder, desiredSection, desiredSubsection, desiredParentId)) {
    return null;
  }
  return {
    ...task,
    section: desiredSection,
    subsection: desiredSubsection,
    order: desiredOrder,
    subtaskParentId: desiredParentId
  };
}

function shouldUpdateOutdent(original, order, section, subsection, parentId) {
  if (!original) {return true;}
  if (original.order !== order) {return true;}
  if ((original.section || "") !== section) {return true;}
  if ((original.subsection || "") !== subsection) {return true;}
  return (original.subtaskParentId || "") !== (parentId || "");
}
