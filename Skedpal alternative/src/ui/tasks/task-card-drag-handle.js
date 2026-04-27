import { dragHandleIconSvg } from "../constants.js";

export function buildTaskDragHandle(taskId) {
  const dragHandle = document.createElement("button");
  dragHandle.type = "button";
  dragHandle.className = "title-icon-btn task-drag-handle cursor-all-scroll";
  dragHandle.dataset.taskDragHandle = taskId;
  dragHandle.setAttribute("data-skedpal-tooltip", "Drag task");
  dragHandle.setAttribute("aria-label", "Drag task");
  dragHandle.setAttribute("data-test-skedpal", "task-drag-handle");
  dragHandle.innerHTML = dragHandleIconSvg;
  return dragHandle;
}
