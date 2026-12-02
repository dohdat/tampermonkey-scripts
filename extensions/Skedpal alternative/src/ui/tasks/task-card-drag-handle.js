import { buildIconButton } from "../icon-button.js";

export function buildTaskDragHandle(task, { zoomOnly = false } = {}) {
  const taskId = task?.id || "";
  const testId = zoomOnly ? "notification-center-task-zoom" : "task-drag-handle";
  const button = buildIconButton({
    label: zoomOnly ? "Zoom into task" : "Zoom into task or drag task",
    className: zoomOnly
      ? "title-icon-btn notification-center__task-zoom"
      : "title-icon-btn task-drag-handle cursor-all-scroll",
    testId,
    iconTestId: `${testId}-dot`,
    labelTestId: `${testId}-label`,
    dataset: {
      taskDragHandle: zoomOnly ? undefined : taskId,
      zoomTask: taskId,
      zoomSection: task?.section || "",
      zoomSubsection: task?.subsection || ""
    }
  });
  if (!zoomOnly) {
    button.setAttribute("data-skedpal-tooltip", "Click to zoom; drag to move");
  }
  const dot = button.children[0];
  dot.className += " task-drag-handle__dot";
  dot.setAttribute("aria-hidden", "true");
  return button;
}
