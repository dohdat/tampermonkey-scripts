import {
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND,
  TASK_STATUS_SCHEDULED
} from "../constants.js";

function startOfDay(date) {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day;
}

function endOfDay(date) {
  const day = new Date(date);
  day.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  return day;
}

function parseScheduledStart(value) {
  if (!value) {return null;}
  const start = new Date(value);
  return Number.isNaN(start.getTime()) ? null : start;
}

export function getDayRange(date = new Date()) {
  return {
    start: startOfDay(date),
    end: endOfDay(date),
    days: 1
  };
}

export function getTaskStartInRange(task, rangeStart, rangeEnd) {
  const instances = Array.isArray(task?.scheduledInstances)
    ? task.scheduledInstances
    : [];
  const matchedInstance = instances
    .map((instance) => parseScheduledStart(instance?.start))
    .find((start) => start && start >= rangeStart && start <= rangeEnd);
  if (matchedInstance) {return matchedInstance;}
  const scheduledStart = parseScheduledStart(task?.scheduledStart);
  if (scheduledStart && scheduledStart >= rangeStart && scheduledStart <= rangeEnd) {
    return scheduledStart;
  }
  return null;
}

export function isTaskScheduledInRange(task, rangeStart, rangeEnd) {
  if (!task || task.completed || task.scheduleStatus !== TASK_STATUS_SCHEDULED) {
    return false;
  }
  return Boolean(getTaskStartInRange(task, rangeStart, rangeEnd));
}
