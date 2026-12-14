import { reminderIconSvg } from "../constants.js";
import { buildCustomTimeMapIndicator } from "../time-map-override-indicator.js";
import { hasActiveTaskReminder } from "./task-reminders-helpers.js";
import { hasAnyTaskTimeMapOverride } from "./task-timemap-overrides-state.js";
import { getEnabledTaskLinkGroup, markTaskLinkGroup } from "./task-link-opening.js";
import { getTaskNotesTitleDisplayTask, getTaskChecklistTitleText, syncTaskChecklistTitleIndicator } from "./task-checklist-title.js";

export function buildTaskTitleText(task, titleMarkup, isSubtask, linkGroup = getEnabledTaskLinkGroup(task)) {
  const titleTextWrap = document.createElement("div");
  titleTextWrap.className = "task-title-text";
  titleTextWrap.setAttribute("data-test-skedpal", "task-title");
  const displayTask = getTaskNotesTitleDisplayTask(task);
  const titleText = getTaskChecklistTitleText(displayTask);
  if (task.title) {
    titleTextWrap.setAttribute("data-skedpal-tooltip", titleText);
  }
  if (isSubtask) {
    titleTextWrap.classList.add("task-title-text--subtask");
  }
  titleTextWrap.innerHTML = titleMarkup;
  markTaskLinkGroup(titleTextWrap, linkGroup);
  syncTaskChecklistTitleIndicator(titleTextWrap, displayTask);
  if (task.completed) {
    titleTextWrap.classList.add("task-title-text--completed");
  }
  return titleTextWrap;
}

export function buildTaskTitleModifiedTimeMapIcon(task) {
  if (!hasAnyTaskTimeMapOverride(task?.timeMapOverrides)) {return null;}
  return buildCustomTimeMapIndicator("task-title-modified-timemap");
}

export function buildTaskTitleReminderIcon(task) {
  if (!hasActiveTaskReminder(task)) {return null;}
  const icon = document.createElement("span");
  icon.className = "task-title-reminder-indicator";
  icon.setAttribute("role", "img");
  icon.setAttribute("aria-label", "This task has reminders");
  icon.setAttribute("data-skedpal-tooltip", "This task has reminders");
  icon.setAttribute("data-test-skedpal", "task-title-reminder");
  icon.innerHTML = reminderIconSvg;
  return icon;
}
