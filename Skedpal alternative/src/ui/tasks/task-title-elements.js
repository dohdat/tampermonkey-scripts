import { buildCustomTimeMapIndicator } from "../time-map-override-indicator.js";
import { hasAnyTaskTimeMapOverride } from "./task-timemap-overrides-state.js";
import { getTaskChecklistTitleDisplayTask, getTaskChecklistTitleText, syncTaskChecklistTitleSuffix } from "./task-checklist-title.js";

export function buildTaskTitleText(task, titleMarkup, isSubtask) {
  const titleTextWrap = document.createElement("div");
  titleTextWrap.className = "task-title-text";
  titleTextWrap.setAttribute("data-test-skedpal", "task-title");
  const displayTask = getTaskChecklistTitleDisplayTask(task);
  const titleText = getTaskChecklistTitleText(displayTask);
  if (task.title) {
    titleTextWrap.setAttribute("data-skedpal-tooltip", titleText);
  }
  if (isSubtask) {
    titleTextWrap.classList.add("task-title-text--subtask");
  }
  titleTextWrap.innerHTML = titleMarkup;
  syncTaskChecklistTitleSuffix(titleTextWrap, displayTask);
  if (task.completed) {
    titleTextWrap.classList.add("task-title-text--completed");
  }
  return titleTextWrap;
}

export function buildTaskTitleModifiedTimeMapIcon(task) {
  if (!hasAnyTaskTimeMapOverride(task?.timeMapOverrides)) {return null;}
  return buildCustomTimeMapIndicator("task-title-modified-timemap");
}
