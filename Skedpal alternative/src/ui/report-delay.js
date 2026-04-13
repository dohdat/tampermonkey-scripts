import { domRefs } from "./constants.js";
import { toDateInputValue } from "./date-picker-utils.js";
import { state } from "./state/page-state.js";

export function resolveReportDelayAnchor(task) {
  if (!task) {return new Date();}
  const anchorValue = task.repeatAnchor || task.startFrom || task.deadline || null;
  const anchorDate = anchorValue ? new Date(anchorValue) : null;
  return anchorDate && !Number.isNaN(anchorDate.getTime()) ? anchorDate : new Date();
}

export function handleReportDelayClick(event) {
  const btn = event.target?.closest?.("[data-report-delay]");
  if (!btn) {return false;}
  if (!domRefs.reportDelayInput) {return true;}
  const taskId = btn.dataset.reportDelay || "";
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return true;}
  const anchorDate = resolveReportDelayAnchor(task);
  domRefs.reportDelayInput.dataset.reportDelayTask = taskId;
  domRefs.reportDelayInput.value = toDateInputValue(anchorDate);
  domRefs.reportDelayInput.click();
  return true;
}
