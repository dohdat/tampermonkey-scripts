import Sortable, { MultiDrag } from "../../../vendor/sortable.esm.js";
import { INDEX_NOT_FOUND, ONE_HUNDRED, domRefs } from "../constants.js";
import {
  TASK_DRAG_HIDDEN_CLASS,
  TASK_PLACEHOLDER_CLASS,
  TASK_SELECTED_CLASS,
  TASK_SORT_GROUP,
  TASK_ZONE_CLASS,
  SUBTASK_ORDER_OFFSET,
  sortableHighlightClasses
} from "../constants.js";
import { ensureSortableStyles } from "../sortable-styles.js";
import {
  buildInheritedSubtaskUpdate,
  getContainerKey,
  getNextSubtaskOrder,
  getTaskAndDescendants,
} from "../utils.js";
import { state } from "../state/page-state.js";
import { saveTask } from "../../data/db.js";
import { computeTaskReorderUpdates, computeTaskReorderUpdatesForMultiple } from "./tasks.js";
import { resolveScopedReorderParentId } from "./task-reorder-scoped.js";
import { scheduleTaskVirtualizationUpdate } from "./task-virtualization.js";
import { syncTaskSelectionToDom } from "./task-selection-utils.js";
import {
  restoreTaskDragTooltips,
  suppressTaskDragTooltips
} from "./task-drag-tooltips.js";
import { restoreTaskCollapseAfterDrag } from "./task-drag-collapse.js";
import { getDesiredParentIdForDrop } from "./task-drop-parent.js";
import { resolveTaskDropTargetMeta } from "./task-drop-target-meta.js";
import {
  clearTaskSubtaskDropPreview,
  getActiveTaskSubtaskDropPreviewTargetId,
  handleTaskSubtaskDropPreviewDragOver,
  updateTaskSubtaskDropPreview
} from "./task-subtask-drop-preview.js";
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
  document.removeEventListener("dragover", handleTaskSubtaskDropPreviewDragOver, true);
  clearTaskSubtaskDropPreview();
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

export { ensureSortableStyles } from "../sortable-styles.js";
export {
  buildOutdentUpdates,
  findIndentParentId,
  getOutdentContextByTaskId,
  indentTaskUnderPrevious,
  outdentTask
} from "./task-indent-actions.js";

export function getDropBeforeId(element, excludedIds = new Set()) {
  let node = element?.nextElementSibling || null;
  while (node) {
    const taskId = node.dataset?.taskId;
    if (taskId && !excludedIds.has(taskId) && !isHiddenTaskDropNode(node)) {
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
    node?.classList?.contains?.("hidden") ||
    node?.classList?.contains?.(TASK_DRAG_HIDDEN_CLASS)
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

function findAdjacentTaskIdExcluding(card, direction, excludedIds = new Set()) {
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

export function findPreviousTaskId(card, excludedIds = new Set()) {
  if (!card) {return "";}
  let prev = card.previousElementSibling;
  while (prev) {
    const prevId = prev.dataset?.taskId;
    if (prevId && !excludedIds.has(prevId) && !isHiddenTaskDropNode(prev)) {return prevId;}
    prev = prev.previousElementSibling;
  }
  return "";
}

function findTaskById(id) {
  if (!id) {return null;}
  return state.tasksCache.find((task) => task.id === id) || null;
}

function getRawMovedTaskIdsFromEvent(evt) {
  const items = Array.isArray(evt.items) && evt.items.length ? evt.items : [evt.item];
  return items
    .map((item) => item?.dataset?.taskId)
    .filter((taskId) => Boolean(taskId));
}

function getSelectedTaskIdsForDrag() {
  return state.taskSelectionIds instanceof Set
    ? [...state.taskSelectionIds].filter(Boolean)
    : [];
}

export function getMovedTaskIdsFromEvent(evt, draggedTaskId = evt?.item?.dataset?.taskId || "") {
  const selectedIds = getSelectedTaskIdsForDrag();
  const selectedSet = new Set(selectedIds);
  if (!draggedTaskId || !selectedSet.has(draggedTaskId) || selectedIds.length <= 1) {
    return draggedTaskId ? [draggedTaskId] : [];
  }
  const itemIds = getRawMovedTaskIdsFromEvent(evt);
  const selectedItemIds = itemIds.filter((taskId) => selectedSet.has(taskId));
  return selectedItemIds.length ? selectedItemIds : selectedIds;
}

function getTaskIdsFromZoneDom(zone, excludedIds = new Set()) {
  return Array.from(zone?.children || [])
    .map((child) => child?.dataset?.taskId || "")
    .filter((taskId, index) => {
      const child = zone?.children?.[index];
      return taskId && !excludedIds.has(taskId) && !isHiddenTaskDropNode(child);
    })
    .filter(Boolean);
}

function getUnexpectedSortableItemIds(evt, intendedSubtreeIds) {
  return getRawMovedTaskIdsFromEvent(evt)
    .filter((taskId) => !intendedSubtreeIds.has(taskId));
}

function getExcludedDropScanIds(evt, movedSubtreeIds) {
  return new Set(getUnexpectedSortableItemIds(evt, movedSubtreeIds));
}

function getTargetOrderIds(evt, excludedIds) {
  if (excludedIds.size > 0) {return [];}
  return getTaskIdsFromZoneDom(evt.to)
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

function getEffectiveRootIdsForDrop(evt, movedTaskId) {
  const movedTaskIds = getMovedTaskIdsFromEvent(evt, movedTaskId);
  const movedRootIds = movedTaskIds.length
    ? getRootTaskIds(movedTaskIds, state.tasksCache)
    : [movedTaskId];
  return movedRootIds.length ? movedRootIds : [movedTaskId];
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

export function handleTaskSortableMove(event, originalEvent) {
  return updateTaskSubtaskDropPreview(event, originalEvent) ? false : undefined;
}

function buildSortContext(evt) {
  const movedTaskId = evt.item?.dataset?.taskId;
  const targetZone = evt.to?.closest?.("[data-drop-section]");
  if (!movedTaskId || !targetZone) {return null;}
  if (evt.from === evt.to && evt.oldIndex === evt.newIndex) {return null;}
  const { targetSection, targetSubsection, targetParent } = resolveTaskDropTargetMeta(targetZone);
  return {
    movedTaskId,
    targetSection,
    targetSubsection,
    targetParent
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
  reorderParentId,
  targetOrderIds
}) {
  const options = { targetOrderIds };
  if (reorderParentId !== undefined) {
    options.reorderParentId = reorderParentId;
  }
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

function buildSubtaskDropDescendantUpdate(task, parentTask, targetSection, targetSubsection) {
  if (!task || !parentTask) {return null;}
  const base = {
    ...task,
    section: targetSection,
    subsection: targetSubsection,
    subtaskParentId: parentTask.id
  };
  return buildInheritedSubtaskUpdate(base, parentTask) || base;
}

export function buildTaskSubtaskDropUpdates(evt, targetTaskId) {
  const movedTaskId = evt?.item?.dataset?.taskId || evt?.dragged?.dataset?.taskId || "";
  const targetTask = findTaskById(targetTaskId);
  if (!movedTaskId || !targetTask) {return [];}
  const effectiveRootIds = getEffectiveRootIdsForDrop(evt, movedTaskId);
  const movedSubtree = effectiveRootIds.flatMap((taskId) =>
    getTaskAndDescendants(taskId, state.tasksCache)
  );
  const movedSubtreeIds = new Set(movedSubtree.map((task) => task.id).filter(Boolean));
  if (movedSubtreeIds.has(targetTask.id)) {return [];}
  const targetSection = targetTask.section || "";
  const targetSubsection = targetTask.subsection || "";
  const firstOrder = getNextSubtaskOrder(
    targetTask,
    targetSection,
    targetSubsection,
    state.tasksCache
  );
  const updatesById = new Map();
  effectiveRootIds.forEach((taskId, index) => {
    const task = findTaskById(taskId);
    if (!task) {return;}
    const order = firstOrder + SUBTASK_ORDER_OFFSET * index;
    const rootUpdate = buildInheritedSubtaskUpdate(
      {
        ...task,
        section: targetSection,
        subsection: targetSubsection,
        subtaskParentId: targetTask.id,
        order
      },
      targetTask
    ) || {
      ...task,
      section: targetSection,
      subsection: targetSubsection,
      subtaskParentId: targetTask.id,
      order
    };
    updatesById.set(task.id, rootUpdate);
    getTaskAndDescendants(task.id, state.tasksCache).slice(1).forEach((descendant) => {
      const parentTask = updatesById.get(descendant.subtaskParentId) ||
        findTaskById(descendant.subtaskParentId);
      const descendantUpdate = buildSubtaskDropDescendantUpdate(
        descendant,
        parentTask,
        targetSection,
        targetSubsection
      );
      if (descendantUpdate) {
        updatesById.set(descendant.id, descendantUpdate);
      }
    });
  });
  return [...updatesById.values()];
}

export async function handleTaskSubtaskDrop(evt, targetTaskId) {
  const updates = buildTaskSubtaskDropUpdates(evt, targetTaskId);
  if (!updates.length) {return false;}
  await Promise.all(updates.map((task) => saveTask(task)));
  const { loadTasks } = await import("./tasks-actions.js");
  restoreTaskCollapseAfterDrag(evt.item);
  await loadTasks();
  return true;
}

export async function handleTaskSortEnd(evt, options = {}) {
  if (options.subtaskDropTargetId) {
    const didDropAsSubtask = await handleTaskSubtaskDrop(evt, options.subtaskDropTargetId);
    if (didDropAsSubtask) {return true;}
  }
  const context = buildSortContext(evt);
  if (!context) {return false;}
  const {
    movedTaskId,
    targetSection,
    targetSubsection,
    targetParent
  } = context;
  const targetKey = getContainerKey(targetSection, targetSubsection);
  const effectiveRootIds = getEffectiveRootIdsForDrop(evt, movedTaskId);
  const movedSubtreeIds = new Set(
    effectiveRootIds
      .flatMap((taskId) => getTaskAndDescendants(taskId, state.tasksCache))
      .map((task) => task.id)
  );
  const excludedDropScanIds = getExcludedDropScanIds(evt, movedSubtreeIds);
  const dropBeforeId = getDropBeforeId(evt.item, excludedDropScanIds);
  const prevTaskId = findPreviousTaskId(evt.item, excludedDropScanIds);
  const targetOrderIds = getTargetOrderIds(evt, excludedDropScanIds);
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
  const reorderParentId = resolveScopedReorderParentId(
    targetParent,
    effectiveDesiredParentId,
    effectiveRootIds,
    findTaskById
  );
  const reorderResult = computeReorderResult({
    effectiveRootIds,
    movedTaskId,
    targetSection,
    targetSubsection,
    dropBeforeId: adjustedDropBeforeId,
    reorderParentId,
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
      onMove: handleTaskSortableMove,
      onStart: (event) => {
        toggleZoneHighlight(event.from, true);
        document.addEventListener("dragover", handleTaskSubtaskDropPreviewDragOver, true);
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
          node?.classList.add(TASK_DRAG_HIDDEN_CLASS);
        });
      },
      onEnd: (event) => {
        toggleZoneHighlight(event.from, false);
        toggleZoneHighlight(event.to, false);
        document.removeEventListener("dragover", handleTaskSubtaskDropPreviewDragOver, true);
        const subtaskDropTargetId = getActiveTaskSubtaskDropPreviewTargetId();
        clearTaskSubtaskDropPreview();
        restoreTaskDragTooltips();
        state.draggingTaskId = null;
        scheduleTaskVirtualizationUpdate();
        const collapsedOnDrag = event.item?.dataset?.collapsedOnDrag === "1";
        handleTaskSortEnd(event, { subtaskDropTargetId })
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
