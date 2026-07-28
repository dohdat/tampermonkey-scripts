import { isTaskSelectionSyncingToDom, syncTaskSelectionFromDom } from "./task-selection-utils.js";

function getTaskIdFromSortableSelectionEvent(event) {
  return event?.item?.dataset?.taskId || event?.targetEl?.dataset?.taskId || event?.target?.dataset?.taskId || "";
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
