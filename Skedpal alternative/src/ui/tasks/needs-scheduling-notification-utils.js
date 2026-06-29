import { resolveOccurrenceDueDate } from "../../background/schedule-helpers.js";
import { DEFAULT_SCHEDULING_HORIZON_DAYS, TASK_REPEAT_NONE } from "../../constants.js";
import { getUpcomingOccurrences } from "../../core/scheduler.js";
import { addDays, endOfDay } from "../../core/scheduler/date-utils.js";

function parseTaskDate(value) {
  if (!value) {return null;}
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function resolveNowDate(now) {
  const date = now instanceof Date ? now : new Date(now || Date.now());
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function getScheduledInstanceDates(task) {
  return (Array.isArray(task?.scheduledInstances) ? task.scheduledInstances : [])
    .map((instance) => parseTaskDate(instance?.start))
    .filter(Boolean);
}

function getTaskNotificationActionDate(task) {
  const dates = [
    parseTaskDate(task?.startFrom),
    parseTaskDate(task?.repeatAnchor),
    parseTaskDate(task?.scheduledStart),
    parseTaskDate(task?.deadline),
    ...getScheduledInstanceDates(task)
  ].filter(Boolean);
  if (!dates.length) {return null;}
  return dates.reduce((earliest, date) =>
    date < earliest ? date : earliest
  );
}

function isRepeatingTask(task) {
  return Boolean(task?.repeat && task.repeat.type !== TASK_REPEAT_NONE);
}

function getHorizonDays(options = {}) {
  const days = Number(options.horizonDays ?? options.settings?.schedulingHorizonDays);
  return Number.isFinite(days) && days > 0 ? days : DEFAULT_SCHEDULING_HORIZON_DAYS;
}

function hasDueRepeatOccurrence(task, now, options = {}) {
  const horizonDays = getHorizonDays(options);
  const occurrences = getUpcomingOccurrences(
    task,
    now,
    1,
    horizonDays,
    options.allTasks
  );
  const nextOccurrence = occurrences[0]?.date;
  if (!(nextOccurrence instanceof Date) || Number.isNaN(nextOccurrence.getTime())) {
    return false;
  }
  const dueDate = resolveOccurrenceDueDate(task.repeat, nextOccurrence, endOfDay(addDays(now, horizonDays)));
  return dueDate <= now;
}

export function filterActionableNeedsSchedulingTasks(tasks = [], options = {}) {
  if (!Array.isArray(tasks)) {return [];}
  const now = resolveNowDate(options.now);
  return tasks.filter((task) => {
    const actionDate = getTaskNotificationActionDate(task);
    if (actionDate && actionDate > now) {return false;}
    return !isRepeatingTask(task) || hasDueRepeatOccurrence(task, now, {
      ...options,
      allTasks: options.allTasks || tasks
    });
  });
}
