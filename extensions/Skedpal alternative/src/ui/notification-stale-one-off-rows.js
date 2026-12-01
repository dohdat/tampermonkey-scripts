import {
  MS_PER_DAY,
  STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY,
  STALE_ONE_OFF_SUMMARY_MARKER,
  STALE_ONE_OFF_TASK_DAYS_DEFAULT,
  STALE_ONE_OFF_TASK_DAYS_MAX,
  STALE_ONE_OFF_TASK_DAYS_MIN,
  TASK_REPEAT_NONE,
  TASK_STATUS_SCHEDULED
} from "./constants.js";

function isNonRepeatingTask(task) {
  return !task?.repeat || task.repeat.type === TASK_REPEAT_NONE;
}

function parseTaskTime(value) {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? time : Number.NaN;
}

export function getStaleOneOffReferenceTime(task) {
  const createdTime = parseTaskTime(task?.createdAt);
  if (Number.isFinite(createdTime)) {return createdTime;}
  return [task?.startFrom, task?.deadline].reduce((oldestTime, value) => {
    const time = parseTaskTime(value);
    if (!Number.isFinite(time)) {return oldestTime;}
    return Math.min(oldestTime, time);
  }, Number.POSITIVE_INFINITY);
}

export function getStaleOneOffAgeDays(task, nowTime) {
  const referenceTime = getStaleOneOffReferenceTime(task);
  if (!Number.isFinite(referenceTime) || referenceTime > nowTime) {return 0;}
  return Math.floor((nowTime - referenceTime) / MS_PER_DAY);
}

function getStaleOneOffSnoozeEntry(task, settings = {}) {
  const taskId = task?.id ? String(task.id) : "";
  const snoozes = settings?.[STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY];
  if (!taskId || !snoozes || typeof snoozes !== "object") {return null;}
  const entry = snoozes[taskId];
  if (!entry) {return null;}
  return typeof entry === "string" ? { dismissedAt: entry } : entry;
}

function getStaleOneOffSnoozeUntilTime(task, thresholdDays, settings = {}) {
  const entry = getStaleOneOffSnoozeEntry(task, settings);
  const dismissedTime = Date.parse(entry?.dismissedAt || "");
  if (!Number.isFinite(dismissedTime)) {return Number.NaN;}
  const snoozeDays = Number(entry?.snoozeDays);
  const effectiveDays = Number.isFinite(snoozeDays) && snoozeDays > 0
    ? Math.round(snoozeDays)
    : thresholdDays;
  return dismissedTime + effectiveDays * MS_PER_DAY;
}

export function isStaleOneOffSnoozed(task, nowTime, thresholdDays, settings = {}) {
  const snoozeUntil = getStaleOneOffSnoozeUntilTime(task, thresholdDays, settings);
  return Number.isFinite(snoozeUntil) && nowTime < snoozeUntil;
}

function hasFutureActiveReminder(task, nowTime) {
  const reminders = Array.isArray(task?.reminders) ? task.reminders : [];
  return reminders.some((entry) => {
    if (!entry || entry.dismissedAt) {return false;}
    const remindTime = Date.parse(entry.remindAt);
    return Number.isFinite(remindTime) && remindTime > nowTime;
  });
}

export function getStaleOneOffThresholdDays(settings = {}) {
  const days = Number(settings?.staleOneOffTaskDays);
  if (!Number.isFinite(days)) {return STALE_ONE_OFF_TASK_DAYS_DEFAULT;}
  return Math.min(STALE_ONE_OFF_TASK_DAYS_MAX, Math.max(STALE_ONE_OFF_TASK_DAYS_MIN, Math.round(days)));
}

function isStaleOneOffTask(
  task,
  nowTime,
  thresholdDays = STALE_ONE_OFF_TASK_DAYS_DEFAULT,
  settings = {}
) {
  if (!task || task.completed) {return false;}
  if (!isNonRepeatingTask(task)) {return false;}
  if (task.scheduleStatus === TASK_STATUS_SCHEDULED) {return false;}
  if (parseTaskTime(task.startFrom) > nowTime) {return false;}
  if (isStaleOneOffSnoozed(task, nowTime, thresholdDays, settings)) {return false;}
  if (hasFutureActiveReminder(task, nowTime)) {return false;}
  return getStaleOneOffAgeDays(task, nowTime) >= thresholdDays;
}

export function getStaleOneOffSummaryText(task, thresholdDays = STALE_ONE_OFF_TASK_DAYS_DEFAULT) {
  const safeThresholdDays = Math.max(1, Number(thresholdDays) || STALE_ONE_OFF_TASK_DAYS_DEFAULT);
  const unit = safeThresholdDays === 1 ? "day" : "days";
  return `This task${STALE_ONE_OFF_SUMMARY_MARKER}${safeThresholdDays} ${unit}. Please schedule it, complete it, or remove it.`;
}

function getTaskByIdMap(tasks = []) {
  return new Map((tasks || []).filter((task) => task?.id).map((task) => [task.id, task]));
}

function getStaleOneOffNotificationTask(task, tasksById) {
  const parentId = String(task?.subtaskParentId || "");
  if (!parentId) {return task;}
  const parent = tasksById.get(parentId);
  if (!parent || parent.completed) {return task;}
  return parent;
}

export function getStaleOneOffNotificationEntries(
  tasks,
  nowTime,
  thresholdDays,
  settings = {}
) {
  const tasksById = getTaskByIdMap(tasks);
  return (tasks || []).reduce((entries, task) => {
    if (!isStaleOneOffTask(task, nowTime, thresholdDays, settings)) {return entries;}
    const notificationTask = getStaleOneOffNotificationTask(task, tasksById);
    if (
      notificationTask !== task &&
      isStaleOneOffSnoozed(notificationTask, nowTime, thresholdDays, settings)
    ) {
      return entries;
    }
    entries.push({ task, notificationTask });
    return entries;
  }, []);
}
