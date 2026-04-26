import { clockIconSvg } from "../constants.js";
import { hasAnyTaskTimeMapOverride } from "./task-timemap-overrides-state.js";

export function buildTaskTitleText(task, titleMarkup, isSubtask) {
  const titleTextWrap = document.createElement("div");
  titleTextWrap.className = "task-title-text";
  titleTextWrap.setAttribute("data-test-skedpal", "task-title");
  if (task.title) {
    titleTextWrap.setAttribute("data-skedpal-tooltip", task.title);
  }
  if (isSubtask) {
    titleTextWrap.classList.add("task-title-text--subtask");
  }
  titleTextWrap.innerHTML = titleMarkup;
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
  icon.setAttribute("data-skedpal-tooltip", "This task has a modified TimeMap");
  icon.setAttribute("data-test-skedpal", "task-title-modified-timemap");
  icon.innerHTML = clockIconSvg;
  return icon;
}
