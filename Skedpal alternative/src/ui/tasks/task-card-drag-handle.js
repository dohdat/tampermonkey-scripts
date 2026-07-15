export function buildTaskDragHandle(task) {
  const taskId = task?.id || "";
  const dragHandle = document.createElement("button");
  dragHandle.type = "button";
  dragHandle.className = "title-icon-btn task-drag-handle cursor-all-scroll";
  dragHandle.dataset.taskDragHandle = taskId;
  dragHandle.dataset.zoomTask = taskId;
  dragHandle.dataset.zoomSection = task?.section || "";
  dragHandle.dataset.zoomSubsection = task?.subsection || "";
  dragHandle.setAttribute("data-skedpal-tooltip", "Click to zoom; drag to move");
  dragHandle.setAttribute("aria-label", "Zoom into task or drag task");
  dragHandle.setAttribute("data-test-skedpal", "task-drag-handle");
  const dot = document.createElement("span");
  dot.className = "task-drag-handle__dot";
  dot.setAttribute("aria-hidden", "true");
  dot.setAttribute("data-test-skedpal", "task-drag-handle-dot");
  dragHandle.appendChild(dot);
  return dragHandle;
}
