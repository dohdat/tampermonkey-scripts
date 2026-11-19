import { clockIconSvg } from "../constants.js";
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
  const icon = document.createElement("span");
  icon.className = "task-title-modified-timemap";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-skedpal-tooltip", "This task uses a custom TimeMap");
  icon.setAttribute("data-test-skedpal", "task-title-modified-timemap");
  icon.innerHTML = clockIconSvg;
  return icon;
}
