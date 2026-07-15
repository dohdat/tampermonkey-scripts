import {
  INDEX_NOT_FOUND,
  TASK_CHILD_INDENT_PX,
  TASK_CHILD_SPLIT_INDENT_PX,
  TASK_DRAG_HIDDEN_CLASS
} from "../constants.js";
import { state } from "../state/page-state.js";
import { getContainerKey, getTaskAndDescendants } from "../utils.js";
import { getDesiredParentIdForDrop } from "./task-drop-parent.js";
import { resolveTaskDropTargetMeta } from "./task-drop-target-meta.js";
import { getSortDropOrderContext } from "./task-sort-drop-context.js";
import { buildParentMap, buildTaskDepthGetter } from "./tasks-render-helpers.js";

const TASK_SORTABLE_ORIGINAL_MARGIN_KEY = "taskSortableOriginalMarginLeft";

export function getSortableEventItem(evt) {
  return evt?.item || evt?.dragged || null;
}

function findTaskById(id) {
  if (!id) {return null;}
  return state.tasksCache.find((task) => task.id === id) || null;
}

function getTaskDepthById(taskId) {
  const parentById = buildParentMap(state.tasksCache);
  return buildTaskDepthGetter(parentById)(taskId);
}

function getTaskSortableIndentPx() {
  return state.tasksCalendarSplit ? TASK_CHILD_SPLIT_INDENT_PX : TASK_CHILD_INDENT_PX;
}

function isHiddenTaskDropNode(node) {
  return Boolean(
    node?.hidden ||
    node?.getAttribute?.("aria-hidden") === "true" ||
    node?.classList?.contains?.("hidden") ||
    node?.classList?.contains?.(TASK_DRAG_HIDDEN_CLASS)
  );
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

function getMovedTaskIdsFromEvent(evt, draggedTaskId) {
  const selectedIds = getSelectedTaskIdsForDrag();
  const selectedSet = new Set(selectedIds);
  if (!draggedTaskId || !selectedSet.has(draggedTaskId) || selectedIds.length <= 1) {
    return draggedTaskId ? [draggedTaskId] : [];
  }
  const itemIds = getRawMovedTaskIdsFromEvent(evt);
  const selectedItemIds = itemIds.filter((taskId) => selectedSet.has(taskId));
  return selectedItemIds.length ? selectedItemIds : selectedIds;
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

function getEffectiveRootIdsForDrop(evt, movedTaskId) {
  const movedTaskIds = getMovedTaskIdsFromEvent(evt, movedTaskId);
  const movedRootIds = movedTaskIds.length
    ? getRootTaskIds(movedTaskIds, state.tasksCache)
    : [movedTaskId];
  return movedRootIds.length ? movedRootIds : [movedTaskId];
}

function getMovedSubtreeIdsForRoots(effectiveRootIds) {
  return new Set(
    effectiveRootIds
      .flatMap((taskId) => getTaskAndDescendants(taskId, state.tasksCache))
      .map((task) => task.id)
  );
}

function getUnexpectedSortableItemIds(evt, intendedSubtreeIds) {
  return getRawMovedTaskIdsFromEvent(evt)
    .filter((taskId) => !intendedSubtreeIds.has(taskId));
}

function getExcludedDropScanIds(evt, movedSubtreeIds) {
  return new Set(getUnexpectedSortableItemIds(evt, movedSubtreeIds));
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

function getTargetOrderIds(evt, excludedIds) {
  if (excludedIds.size > 0) {return [];}
  return getTaskIdsFromZoneDom(evt.to)
    .filter(Boolean);
}

function getDropBeforeId(element, excludedIds = new Set()) {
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

function findPreviousTaskId(card, excludedIds = new Set()) {
  if (!card) {return "";}
  let prev = card.previousElementSibling;
  while (prev) {
    const prevId = prev.dataset?.taskId;
    if (prevId && !excludedIds.has(prevId) && !isHiddenTaskDropNode(prev)) {return prevId;}
    prev = prev.previousElementSibling;
  }
  return "";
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

function resolveDropTargets({ evt, movedSubtreeIds, dropBeforeId, prevTaskId, isMultiDrag }) {
  const adjustedDropBeforeId = isMultiDrag
    ? findAdjacentTaskIdExcluding(evt.item, 1, movedSubtreeIds) || null
    : dropBeforeId;
  const adjustedPrevTaskId = isMultiDrag
    ? findAdjacentTaskIdExcluding(evt.item, INDEX_NOT_FOUND, movedSubtreeIds)
    : prevTaskId || "";
  const adjustedDropBeforeTask = adjustedDropBeforeId ? findTaskById(adjustedDropBeforeId) : null;
  const adjustedPrevTask = adjustedPrevTaskId ? findTaskById(adjustedPrevTaskId) : null;
  return { adjustedDropBeforeTask, adjustedPrevTask };
}

function getResolvedDropTargetContext({ evt, effectiveRootIds, movedSubtreeIds }) {
  const excludedDropScanIds = getExcludedDropScanIds(evt, movedSubtreeIds);
  const orderContext = getSortDropOrderContext({
    evt,
    excludedDropScanIds,
    getDropBeforeId,
    getTargetOrderIds,
    findPreviousTaskId
  });
  return resolveDropTargets({
    evt,
    movedSubtreeIds,
    dropBeforeId: orderContext.dropBeforeId,
    prevTaskId: orderContext.prevTaskId,
    isMultiDrag: effectiveRootIds.length > 1
  });
}

function getRelatedTaskDropContext(evt, movedSubtreeIds) {
  const relatedTaskId = evt?.related?.dataset?.taskId || "";
  if (!relatedTaskId || movedSubtreeIds.has(relatedTaskId)) {return null;}
  const relatedTask = findTaskById(relatedTaskId);
  if (!relatedTask) {return null;}
  return evt?.willInsertAfter
    ? { adjustedDropBeforeTask: null, adjustedPrevTask: relatedTask }
    : { adjustedDropBeforeTask: relatedTask, adjustedPrevTask: null };
}

function getRelatedNestedVisualParentId(evt, movedSubtreeIds, targetKey) {
  const relatedTaskId = evt?.related?.dataset?.taskId || "";
  if (!relatedTaskId || movedSubtreeIds.has(relatedTaskId)) {return undefined;}
  const relatedTask = findTaskById(relatedTaskId);
  const parentId = relatedTask?.subtaskParentId || "";
  if (!parentId || movedSubtreeIds.has(parentId)) {return undefined;}
  const parentTask = findTaskById(parentId);
  if (!parentTask) {return undefined;}
  const parentKey = getContainerKey(parentTask.section, parentTask.subsection);
  return parentKey === targetKey ? parentId : undefined;
}

function getDesiredParentIdForSortPreview(evt) {
  const movedTaskId = getSortableEventItem(evt)?.dataset?.taskId || "";
  if (!movedTaskId) {return undefined;}
  const targetZone = evt?.to?.closest?.("[data-drop-section]");
  if (!targetZone) {return undefined;}
  const { targetSection, targetSubsection } = resolveTaskDropTargetMeta(targetZone);
  const targetKey = getContainerKey(targetSection, targetSubsection);
  const effectiveRootIds = getEffectiveRootIdsForDrop(evt, movedTaskId);
  const movedSubtreeIds = getMovedSubtreeIdsForRoots(effectiveRootIds);
  const dropContext = getResolvedDropTargetContext({ evt, effectiveRootIds, movedSubtreeIds });
  const relatedDropContext = getRelatedTaskDropContext(evt, movedSubtreeIds);
  const relatedVisualParentId = getRelatedNestedVisualParentId(evt, movedSubtreeIds, targetKey);
  if (relatedVisualParentId !== undefined) {return relatedVisualParentId;}
  const movedTask = findTaskById(effectiveRootIds[0]);
  const effectiveDropContext = (
    dropContext.adjustedDropBeforeTask ||
    dropContext.adjustedPrevTask ||
    !relatedDropContext
  )
    ? dropContext
    : relatedDropContext;

  return getDesiredParentIdForDrop({
    dropBeforeTask: effectiveDropContext.adjustedDropBeforeTask,
    prevTask: effectiveDropContext.adjustedPrevTask,
    movedTask,
    movedSubtreeIds,
    targetKey,
    findTaskById,
    allowRootParentFromPrevious: effectiveRootIds.length > 1
  });
}

function preserveTaskSortablePreviewMargin(item) {
  if (!item?.style || item.dataset?.[TASK_SORTABLE_ORIGINAL_MARGIN_KEY] !== undefined) {return;}
  item.dataset[TASK_SORTABLE_ORIGINAL_MARGIN_KEY] = item.style.marginLeft || "";
}

export function restoreTaskSortablePreviewMargin(item) {
  if (!item?.style || item.dataset?.[TASK_SORTABLE_ORIGINAL_MARGIN_KEY] === undefined) {return;}
  item.style.marginLeft = item.dataset[TASK_SORTABLE_ORIGINAL_MARGIN_KEY];
  delete item.dataset[TASK_SORTABLE_ORIGINAL_MARGIN_KEY];
}

function setTaskSortablePreviewDepth(item, depth) {
  if (!item?.style) {return;}
  preserveTaskSortablePreviewMargin(item);
  item.style.marginLeft = depth > 0 ? `${depth * getTaskSortableIndentPx()}px` : "";
}

export function updateTaskSortableIndentPreview(evt) {
  const item = getSortableEventItem(evt);
  const desiredParentId = getDesiredParentIdForSortPreview(evt);
  if (desiredParentId === undefined) {return false;}
  const nextDepth = desiredParentId ? getTaskDepthById(desiredParentId) + 1 : 0;
  setTaskSortablePreviewDepth(item, nextDepth);
  return true;
}
