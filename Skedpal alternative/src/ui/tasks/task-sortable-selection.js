import Sortable from "../../../vendor/sortable.esm.js";
import { TASK_SELECTED_CLASS } from "../constants.js";
import { state } from "../state/page-state.js";
import { selectSingleTask, selectTaskRange, syncTaskSelectionToDom } from "./task-selection-utils.js";

function getSortableSelectedTaskCards() {
  if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") {
    return [];
  }
  return [...document.querySelectorAll(`.${TASK_SELECTED_CLASS}[data-task-id]`)];
}

function getTaskIdFromSortableSelectionEvent(event) {
  return event?.item?.dataset?.taskId || event?.targetEl?.dataset?.taskId || event?.target?.dataset?.taskId || "";
}

function getTaskIdFromSortableOriginalTarget(event) {
  const target = event?.originalEvent?.target || null;
  if (!target || typeof target.closest !== "function") {return "";}
  return target.closest("[data-task-id]")?.dataset?.taskId || "";
}

function isModifiedSortableSelectionEvent(event) {
  const originalEvent = event?.originalEvent || null;
  return Boolean(originalEvent?.shiftKey || originalEvent?.ctrlKey || originalEvent?.metaKey);
}

function shouldPreserveExistingMultiSelection(taskId) {
  return Boolean(
    taskId &&
    state.taskSelectionIds instanceof Set &&
    state.taskSelectionIds.size > 1 &&
    state.taskSelectionIds.has(taskId)
  );
}

function clearOtherSortableSelections(taskId) {
  getSortableSelectedTaskCards().forEach((card) => {
    if ((card?.dataset?.taskId || "") === taskId) {return;}
    if (card?.parentNode && typeof Sortable?.utils?.deselect === "function") {
      Sortable.utils.deselect(card);
    }
    card?.classList?.remove?.(TASK_SELECTED_CLASS);
  });
}

export function handleTaskSortableSelect(event) {
  const taskId = getTaskIdFromSortableSelectionEvent(event);
  if (!taskId) {return;}
  const originalEvent = event?.originalEvent || null;
  if (originalEvent?.shiftKey) {
    selectTaskRange(taskId, { append: Boolean(originalEvent.metaKey || originalEvent.ctrlKey) });
    return;
  }
  if (isModifiedSortableSelectionEvent(event)) {return;}
  if (shouldPreserveExistingMultiSelection(taskId)) {
    syncTaskSelectionToDom();
    return;
  }
  clearOtherSortableSelections(taskId);
  selectSingleTask(taskId);
}

export function handleTaskSortableDeselect(event) {
  if (isModifiedSortableSelectionEvent(event)) {return;}
  const deselectedTaskId = getTaskIdFromSortableSelectionEvent(event);
  const clickedTaskId = getTaskIdFromSortableOriginalTarget(event);
  if (!clickedTaskId || clickedTaskId === deselectedTaskId) {
    if (shouldPreserveExistingMultiSelection(deselectedTaskId)) {
      syncTaskSelectionToDom();
    }
    return;
  }
  if (shouldPreserveExistingMultiSelection(clickedTaskId)) {
    syncTaskSelectionToDom();
    return;
  }
  clearOtherSortableSelections(clickedTaskId);
  selectSingleTask(clickedTaskId);
}
