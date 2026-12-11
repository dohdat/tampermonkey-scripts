import { TASK_REPEAT_NONE } from "../constants.js";
import { CALENDAR_REPEAT_UNIT } from "../core/constants.js";
import { normalizeTaskCalendarPattern } from "../core/task-calendar-pattern.js";
import { hasAnyTaskTimeMapOverride, hasTaskTimeMapTitleOverride } from "./tasks/task-timemap-overrides-state.js";
import { getTaskLinkCount } from "./tasks/task-links.js";
import { isStartFromNotToday, normalizeSubtaskScheduleMode } from "./utils.js";

function getPositiveTaskMinutes(value) {
  const minutes = Number(value);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
}

function hasTaskNotes(task) {
  return Boolean(
    String(task?.notes || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .trim()
  );
}

function getTaskSearchTimeMapIds(task) {
  if (!Array.isArray(task.timeMapIds)) {return [];}
  return task.timeMapIds.map((id) => String(id || "")).filter(Boolean);
}

function hasTaskSchedule(task) {
  return Boolean(task.scheduledStart || (Array.isArray(task.scheduledInstances) && task.scheduledInstances.length));
}

function getTaskSearchRecurrence(task) {
  const recurring = Boolean(task.repeat?.type && task.repeat.type !== TASK_REPEAT_NONE);
  return {
    recurring,
    streakTask: recurring && task.streakEnabled ? task : null,
    calendarEventRepeat: task.repeat?.unit === CALENDAR_REPEAT_UNIT,
    skipMissedRepeatAlerts: Boolean(task.suppressMissedRepeatNotifications)
  };
}

export function getGlobalSearchTaskData(task = {}) {
  return {
    durationMin: getPositiveTaskMinutes(task.durationMin),
    minBlockMin: getPositiveTaskMinutes(task.minBlockMin),
    completed: Boolean(task.completed),
    completedAt: typeof task.completedAt === "string" ? task.completedAt : "",
    timeMapIds: getTaskSearchTimeMapIds(task),
    taskBatchId: String(task.scheduleGroupId || "").trim(),
    zoneId: String(task.zoneId || "").trim(),
    scheduled: hasTaskSchedule(task),
    hasTemplate: Boolean(String(task.templateId || task.sourceTemplateId || "").trim()),
    hasAttachments: Array.isArray(task.imageIds) && task.imageIds.some((id) => String(id || "").trim()),
    hasReminders: Array.isArray(task.reminders) && task.reminders.some((entry) => entry && !entry.dismissedAt),
    hasNotes: hasTaskNotes(task),
    hasLinks: getTaskLinkCount(task) > 0,
    hasCalendarPattern: Boolean(normalizeTaskCalendarPattern(task.calendarPattern)),
    hasTimeMapOverrides: hasAnyTaskTimeMapOverride(task.timeMapOverrides),
    hasTimeMapTitleOverrides: hasTaskTimeMapTitleOverride(task.timeMapOverrides),
    ...getTaskSearchRecurrence(task),
    startsInFuture: isStartFromNotToday(task.startFrom, new Date()),
    subtaskParentId: String(task.subtaskParentId || "").trim(),
    subtaskScheduleMode: normalizeSubtaskScheduleMode(task.subtaskScheduleMode)
  };
}
