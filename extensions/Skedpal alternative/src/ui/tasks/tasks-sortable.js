import Sortable, { MultiDrag } from "../../../vendor/sortable.esm.js";
import { INDEX_NOT_FOUND, ONE_HUNDRED, domRefs } from "../constants.js";
import { TASK_DRAG_HIDDEN_CLASS, TASK_NOTES_INTERACTION_SELECTOR, TASK_PLACEHOLDER_CLASS, TASK_SELECTED_CLASS, TASK_SORT_GROUP, TASK_ZONE_CLASS } from "../constants.js";
import { ensureSortableStyles } from "../sortable-styles.js";
import { buildInheritedSubtaskUpdate, getContainerKey, getTaskAndDescendants } from "../utils.js";
import { state } from "../state/page-state.js";
import { saveTask } from "../../data/db.js";
import { computeTaskReorderUpdates, computeTaskReorderUpdatesForMultiple } from "./tasks.js";
import { resolveScopedReorderParentId } from "./task-reorder-scoped.js";
import { scheduleTaskVirtualizationUpdate } from "./task-virtualization.js";
import { getSelectedTaskIds, refreshTaskSelectionUi, syncTaskSelectionFromDom, syncTaskSelectionToDom } from "./task-selection-utils.js";
import { restoreTaskDragTooltips, suppressTaskDragTooltips } from "./task-drag-tooltips.js";
import { restoreTaskCollapseAfterDrag } from "./task-drag-collapse.js";
import { clearTaskDropSettleHighlights, flashTaskDropSettle } from "./task-drop-settle.js";
import { getDesiredParentIdForDrop } from "./task-drop-parent.js";
import { finishTaskKeyboardReorderAnimations } from "./task-keyboard-reorder-dom.js";
import { getSortableEventItem, restoreTaskSortablePreviewMargin, updateTaskSortableIndentPreview } from "./task-sortable-indent-preview.js";
import { buildSortContext, getSortDropOrderContext } from "./task-sort-drop-context.js";
import { buildTaskSubtaskDropUpdates } from "./task-subtask-drop-updates.js";
import { clearTaskReorderDropPreview, isTaskReorderPointerOnDraggedTask, updateTaskReorderDropPreview } from "./task-reorder-drop-preview.js";
import { clearTaskSubtaskDropPreview, getActiveTaskSubtaskDropPreviewTargetId, handleTaskSubtaskDropPreviewDragOver, updateTaskSubtaskDropPreview } from "./task-subtask-drop-preview.js";
import { clearTaskSelectionForUnselectedSortableDrag, handleTaskSortableDeselect, handleTaskSortableSelect } from "./task-sortable-selection.js";
import { handleTaskSortableChange } from "./task-sortable-footer.js";
const getTaskList = () => domRefs.taskList;
let multiDragMounted = false;
let activeTaskSortableMoveEvent = null;
let activeTaskSortableItem = null;
let activeTaskSortableMovedMultiple = false;
export { restoreTaskCollapseAfterDrag } from "./task-drag-collapse.js";

export function destroyTaskSortables() {
  finishTaskKeyboardReorderAnimations();
  restoreTaskDragTooltips();
  document.removeEventListener("dragover", handleTaskSortableDocumentDragOver, true);
  restoreTaskSortablePreviewMargin(activeTaskSortableItem);
  clearTaskSubtaskDropPreview();
  clearTaskReorderDropPreview();
  clearTaskDropSettleHighlights();
  activeTaskSortableMoveEvent = null;
  activeTaskSortableItem = null;
  activeTaskSortableMovedMultiple = false;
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
export { clearTaskSelectionForUnselectedSortableDrag, handleTaskSortableDeselect, handleTaskSortableSelect } from "./task-sortable-selection.js";
export {
  buildOutdentUpdates,
  findIndentParentId,
  getOutdentContextByTaskId,
  indentTaskUnderPrevious,
  outdentTask
} from "./task-indent-actions.js";
export { buildTaskSubtaskDropUpdates } from "./task-subtask-drop-updates.js";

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
  return getSelectedTaskIds();
}

function shouldTrustSortableMultiDragItems(evt, draggedTaskId, itemIds) {
  return Boolean(
    evt?.item?.classList?.contains?.(TASK_SELECTED_CLASS) === true &&
    draggedTaskId &&
    itemIds.length > 1 &&
    itemIds.includes(draggedTaskId)
  );
}

export function getMovedTaskIdsFromEvent(evt, draggedTaskId = evt?.item?.dataset?.taskId || "") {
  const itemIds = getRawMovedTaskIdsFromEvent(evt);
  if (shouldTrustSortableMultiDragItems(evt, draggedTaskId, itemIds)) {
    return itemIds;
  }
  const selectedIds = getSelectedTaskIdsForDrag();
  const selectedSet = new Set(selectedIds);
  if (!draggedTaskId || !selectedSet.has(draggedTaskId) || selectedIds.length <= 1) {
    return draggedTaskId ? [draggedTaskId] : [];
  }
  const selectedItemIds = itemIds.filter((taskId) => selectedSet.has(taskId));
  return selectedItemIds.length ? selectedItemIds : selectedIds;
}

export function didSortableEventMoveMultipleTasks(evt, movedTaskId = evt?.item?.dataset?.taskId || "") {
  return getMovedTaskIdsFromEvent(evt, movedTaskId).length > 1;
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
  const selectedIds = getSelectedTaskIds();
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
  activeTaskSortableMoveEvent = event || null;
  activeTaskSortableItem = getSortableEventItem(event) || activeTaskSortableItem;
  if (updateTaskSubtaskDropPreview(event, originalEvent)) {
    restoreTaskSortablePreviewMargin(getSortableEventItem(event));
    clearTaskReorderDropPreview();
    return false;
  }
  clearTaskReorderDropPreview();
  updateTaskSortableIndentPreview(event);
  return true;
}

export function handleTaskSortableDocumentDragOver(event) {
  if (activeTaskSortableMoveEvent) {
    if (updateTaskSubtaskDropPreview(activeTaskSortableMoveEvent, event)) {
      restoreTaskSortablePreviewMargin(getSortableEventItem(activeTaskSortableMoveEvent));
      clearTaskReorderDropPreview();
      return;
    }
    clearTaskReorderDropPreview();
    updateTaskSortableIndentPreview(activeTaskSortableMoveEvent);
    return;
  }
  handleTaskSubtaskDropPreviewDragOver(event);
}

export function syncTaskSubtaskDropPreviewForEnd(event) {
  const originalEvent = event?.originalEvent || null;
  const pointerX = Number(originalEvent?.clientX);
  const pointerY = Number(originalEvent?.clientY);
  if (!Number.isFinite(pointerX) || !Number.isFinite(pointerY)) {
    return false;
  }
  return updateTaskSubtaskDropPreview(activeTaskSortableMoveEvent || event, originalEvent);
}

export function syncTaskReorderDropPreviewForEnd(event) {
  const originalEvent = event?.originalEvent || null;
  const pointerX = Number(originalEvent?.clientX);
  const pointerY = Number(originalEvent?.clientY);
  if (!Number.isFinite(pointerX) || !Number.isFinite(pointerY)) {
    return null;
  }
  return updateTaskReorderDropPreview(activeTaskSortableMoveEvent || event, originalEvent);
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

function getMovedSubtreeIdsForRoots(effectiveRootIds) {
  return new Set(
    effectiveRootIds
      .flatMap((taskId) => getTaskAndDescendants(taskId, state.tasksCache))
      .map((task) => task.id)
  );
}

function getResolvedDropTargetContext({
  evt,
  reorderDropTarget,
  effectiveRootIds,
  movedSubtreeIds
}) {
  const excludedDropScanIds = getExcludedDropScanIds(evt, movedSubtreeIds);
  const orderContext = getSortDropOrderContext({
    evt,
    reorderDropTarget,
    excludedDropScanIds,
    getDropBeforeId,
    getTargetOrderIds,
    findPreviousTaskId
  });
  const resolved = resolveDropTargets({
    evt,
    movedSubtreeIds,
    dropBeforeId: orderContext.dropBeforeId,
    prevTaskId: orderContext.prevTaskId,
    isMultiDrag: effectiveRootIds.length > 1 && !reorderDropTarget
  });
  return { ...orderContext, ...resolved };
}

function buildTaskReorderUpdatePlan(evt, context, reorderDropTarget = null) {
  const { movedTaskId, targetSection, targetSubsection, targetParent } = context;
  const targetKey = getContainerKey(targetSection, targetSubsection);
  const effectiveRootIds = getEffectiveRootIdsForDrop(evt, movedTaskId);
  const movedSubtreeIds = getMovedSubtreeIdsForRoots(effectiveRootIds);
  const dropContext = getResolvedDropTargetContext({
    evt,
    reorderDropTarget,
    effectiveRootIds,
    movedSubtreeIds
  });
  const movedTask = state.tasksCache.find((task) => task.id === effectiveRootIds[0]) || null;
  const effectiveDesiredParentId = getDesiredParentIdForDrop({
    dropBeforeTask: dropContext.adjustedDropBeforeTask,
    prevTask: dropContext.adjustedPrevTask,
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
    dropBeforeId: dropContext.adjustedDropBeforeId,
    reorderParentId,
    targetOrderIds: dropContext.targetOrderIds
  });
  const baseUpdates = reorderResult.updates || [];
  const updates = effectiveDesiredParentId === undefined
    ? baseUpdates
    : applyParentUpdatesForRoots(
      baseUpdates,
      effectiveRootIds,
      effectiveDesiredParentId,
      desiredParentTask
    );
  return { updates, changed: updates.length > 0 || reorderResult.changed };
}

async function saveTaskSortUpdates(evt, updates, movedTaskIds = []) {
  await Promise.all(updates.map((t) => saveTask(t)));
  const { loadTasks } = await import("./tasks-actions.js");
  restoreTaskCollapseAfterDrag(evt.item);
  await loadTasks();
  flashTaskDropSettle(movedTaskIds);
}

export async function handleTaskSubtaskDrop(evt, targetTaskId) {
  const updates = buildTaskSubtaskDropUpdates(evt, targetTaskId);
  if (!updates.length) {return false;}
  await Promise.all(updates.map((task) => saveTask(task)));
  const { loadTasks } = await import("./tasks-actions.js");
  restoreTaskCollapseAfterDrag(evt.item);
  await loadTasks();
  flashTaskDropSettle([targetTaskId]);
  return true;
}

export async function handleTaskSortEnd(evt, options = {}) {
  if (options.subtaskDropTargetId) {
    const didDropAsSubtask = await handleTaskSubtaskDrop(evt, options.subtaskDropTargetId);
    if (didDropAsSubtask) {return true;}
  }
  if (options.skipReorder) {return false;}
  const reorderDropTarget = options.reorderDropTarget || null;
  const context = buildSortContext(evt, reorderDropTarget);
  if (!context) {return false;}
  const { updates, changed } = buildTaskReorderUpdatePlan(evt, context, reorderDropTarget);
  if (!changed) {return false;}
  await saveTaskSortUpdates(evt, updates, getMovedTaskIdsFromEvent(evt, context.movedTaskId));
  return true;
}

function handleTaskSortableStart(event, taskList) {
  // Snapping on pointerdown can move a native drag target out from under the pointer.
  finishTaskKeyboardReorderAnimations();
  activeTaskSortableMoveEvent = event;
  activeTaskSortableItem = getSortableEventItem(event);
  clearTaskSelectionForUnselectedSortableDrag(event);
  activeTaskSortableMovedMultiple = didSortableEventMoveMultipleTasks(event);
  document.addEventListener("dragover", handleTaskSortableDocumentDragOver, true);
  suppressTaskDragTooltips(event);
  const taskId = event.item?.dataset?.taskId;
  state.draggingTaskId = taskId || null;
  refreshTaskSelectionUi();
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
}

export function syncTaskDropPreviewsForEnd(event) {
  const syncedSubtaskDrop = syncTaskSubtaskDropPreviewForEnd(event);
  const didMoveDom = didSortableEventMoveDom(event);
  const reorderDropTarget = didMoveDom ? null : syncTaskReorderDropPreviewForEnd(event);
  const shouldUseReorderDropTarget = isBeforeFirstReorderDropTarget(reorderDropTarget);
  if (reorderDropTarget && !shouldUseReorderDropTarget) {
    clearTaskReorderDropPreview();
  }
  const pointerOnDraggedTask = !syncedSubtaskDrop && isTaskReorderPointerOnDraggedTask(
    activeTaskSortableMoveEvent || event,
    event?.originalEvent || null
  );
  const skipReorder = pointerOnDraggedTask && !didMoveDom && !shouldUseReorderDropTarget;
  const subtaskDropTargetId = getActiveTaskSubtaskDropPreviewTargetId();
  return {
    subtaskDropTargetId,
    reorderDropTarget: shouldUseReorderDropTarget ? reorderDropTarget : null,
    skipReorder
  };
}

function isBeforeFirstReorderDropTarget(reorderDropTarget) {
  const firstTargetId = reorderDropTarget?.targetOrderIds?.[0] || "";
  return Boolean(firstTargetId && reorderDropTarget?.dropBeforeId === firstTargetId);
}

export function syncTaskSelectionAfterSortableEnd() {
  syncTaskSelectionFromDom({ prune: false });
  const syncSelection = () => syncTaskSelectionFromDom({ prune: false });
  if (typeof globalThis.requestAnimationFrame === "function") {
    globalThis.requestAnimationFrame(syncSelection);
    return;
  }
  if (typeof globalThis.setTimeout === "function") {
    globalThis.setTimeout(syncSelection, 0);
  }
}

export async function closeBulkEditAfterMultiTaskSort(event, options = {}) {
  const didMultiTaskSort = options.didMultiTaskSort ?? didSortableEventMoveMultipleTasks(event);
  if (!state.bulkEditActive || !didMultiTaskSort) {return;}
  const { closeBulkEditBanner } = await import("./task-bulk-edit.js");
  closeBulkEditBanner({ clearSelection: true });
}

function handleTaskSortableEnd(event) {
  document.removeEventListener("dragover", handleTaskSortableDocumentDragOver, true);
  const dropTargets = syncTaskDropPreviewsForEnd(event);
  clearTaskSubtaskDropPreview();
  clearTaskReorderDropPreview();
  restoreTaskSortablePreviewMargin(event.item);
  activeTaskSortableMoveEvent = null;
  activeTaskSortableItem = null;
  const didMultiTaskSort = activeTaskSortableMovedMultiple || didSortableEventMoveMultipleTasks(event);
  activeTaskSortableMovedMultiple = false;
  restoreTaskDragTooltips();
  state.draggingTaskId = null;
  refreshTaskSelectionUi();
  syncTaskSelectionAfterSortableEnd();
  scheduleTaskVirtualizationUpdate();
  const collapsedOnDrag = event.item?.dataset?.collapsedOnDrag === "1";
  handleTaskSortEnd(event, dropTargets)
    .then(async (changed) => {
      await closeBulkEditAfterMultiTaskSort(event, { didMultiTaskSort });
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
      filter: `.${TASK_PLACEHOLDER_CLASS}, input, textarea, select, label, ${TASK_NOTES_INTERACTION_SELECTOR}`,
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
      onChange: handleTaskSortableChange,
      onSelect: handleTaskSortableSelect,
      onDeselect: handleTaskSortableDeselect,
      onStart: (event) => handleTaskSortableStart(event, taskList),
      onEnd: handleTaskSortableEnd
    });
    state.sortableInstances.push(sortable);
  });
  syncTaskSelectionToDom();
}
