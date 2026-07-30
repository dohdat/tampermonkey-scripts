import { state } from "../state/page-state.js";
import { clearTaskSelection, isTaskSelectionSyncingToDom, syncTaskSelectionFromDom } from "./task-selection-utils.js";

function getTaskIdFromSortableSelectionEvent(event) {
  return event?.item?.dataset?.taskId || event?.targetEl?.dataset?.taskId || event?.target?.dataset?.taskId || "";
}

function getTrackedTaskSelectionIds() {
  if (state.taskSelectionIds instanceof Set) {
    return [...state.taskSelectionIds].filter(Boolean);
  }
  if (Array.isArray(state.taskSelectionIds)) {
    return state.taskSelectionIds.filter(Boolean);
  }
  return [];
}

export function clearTaskSelectionForUnselectedSortableDrag(event) {
  const draggedTaskId = event?.item?.dataset?.taskId || "";
  if (!draggedTaskId) {return false;}
  const selectedIds = getTrackedTaskSelectionIds();
  if (!selectedIds.length || selectedIds.includes(draggedTaskId)) {return false;}
  clearTaskSelection();
  return true;
}

export function handleTaskSortableSelect(event) {
  const taskId = getTaskIdFromSortableSelectionEvent(event);
  if (!taskId) {return;}
  if (isTaskSelectionSyncingToDom()) {return;}
  syncTaskSelectionFromDom();
}

export function handleTaskSortableDeselect(event) {
  if (!getTaskIdFromSortableSelectionEvent(event)) {return;}
  if (isTaskSelectionSyncingToDom()) {return;}
  syncTaskSelectionFromDom();
}
