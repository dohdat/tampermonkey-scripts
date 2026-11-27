import { TASK_REPEAT_NONE } from "../constants.js";

function parseAnchorDate(value) {
  if (!value) {return null;}
  const dateValue = typeof value === "object" && !(value instanceof Date)
    ? [value.occurrenceDate, value.date, value.occurrenceIso].find(Boolean)
    : value;
  if (!dateValue) {return null;}
  if (typeof dateValue === "string") {
    const match = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const [year, month, day] = match.slice(1).map(Number),
        localDate = new Date(year, month - 1, day);
      return Number.isNaN(localDate.getTime()) ? null : localDate;
    }
  }
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getLatestCompletedAnchor(completedOccurrences) {
  let latest = null;
  (completedOccurrences || []).forEach((value) => {
    const date = parseAnchorDate(value);
    if (!date) {return;}
    if (!latest || date > latest) {
      latest = date;
    }
  });
  return latest;
}

function getFirstScheduledInstanceAnchor(scheduledInstances) {
  const entries = Array.isArray(scheduledInstances) ? scheduledInstances : [];
  for (const entry of entries) {
    const date = parseAnchorDate(entry?.start);
    if (date) {return date;}
  }
  return null;
}

export function ensureRepeatAnchorForTask(task, now) {
  const repeat = task?.repeat;
  if (!repeat || repeat.type === TASK_REPEAT_NONE || repeat.unit === TASK_REPEAT_NONE) {
    return false;
  }
  if (parseAnchorDate(task.repeatAnchor)) {
    return false;
  }
  const anchor =
    parseAnchorDate(task.startFrom) ||
    parseAnchorDate(task.deadline) ||
    getLatestCompletedAnchor(task.completedOccurrences) ||
    parseAnchorDate(task.scheduledStart) ||
    getFirstScheduledInstanceAnchor(task.scheduledInstances) ||
    now;
  task.repeatAnchor = anchor.toISOString();
  return true;
}

export function ensureRepeatAnchors(tasks, now) {
  let updated = false;
  (tasks || []).forEach((task) => {
    if (ensureRepeatAnchorForTask(task, now)) {
      updated = true;
    }
  });
  return updated;
}
