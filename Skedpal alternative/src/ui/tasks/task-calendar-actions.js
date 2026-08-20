import { DEFAULT_SCHEDULING_HORIZON_DAYS } from "../../data/db.js";
import { getUpcomingOccurrences } from "../../core/scheduler.js";
import { TASK_REPEAT_NONE, TASK_STATUS_SCHEDULED } from "../constants.js";
import { state } from "../state/page-state.js";
import { getLocalDateKey } from "../utils.js";
import { focusCalendarEvent, renderCalendar } from "../calendar.js";
import { switchView } from "../navigation.js";
import { showNotificationBanner } from "../notifications.js";
import { findScheduledOccurrenceMatches } from "./occurrence-instance-matches.js";
import { buildUnscheduledCalendarMessage } from "./task-calendar-feedback.js";

function resolveFirstScheduledDate(task) {
  if (!task) {return null;}
  if (task.scheduledStart) {
    const start = new Date(task.scheduledStart);
    return Number.isNaN(start.getTime()) ? null : start;
  }
  const instances = Array.isArray(task.scheduledInstances) ? task.scheduledInstances : [];
  if (!instances.length) {return null;}
  const starts = instances
    .map((instance) => new Date(instance.start))
    .filter((date) => !Number.isNaN(date.getTime()));
  if (!starts.length) {return null;}
  return new Date(Math.min(...starts.map((date) => date.getTime())));
}

function parseScheduledDate(value) {
  if (!value) {return null;}
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function findScheduledInstance(task, { occurrenceId = "", scheduledStart = "" } = {}) {
  const scheduledStartDate = parseScheduledDate(scheduledStart);
  const scheduledStartMs = scheduledStartDate?.getTime();
  const instances = Array.isArray(task?.scheduledInstances) ? task.scheduledInstances : [];
  return instances.find((instance) => {
    if (occurrenceId && instance?.occurrenceId === occurrenceId) {return true;}
    if (!Number.isFinite(scheduledStartMs)) {return false;}
    const instanceStart = parseScheduledDate(instance?.start);
    return Boolean(instanceStart && instanceStart.getTime() === scheduledStartMs);
  }) || null;
}

function isRepeatingTask(task) {
  return Boolean(task?.repeat && task.repeat.type !== TASK_REPEAT_NONE);
}

function resolveSchedulingHorizonDays() {
  const value = Number(state.settingsCache?.schedulingHorizonDays);
  if (Number.isFinite(value) && value > 0) {
    return value;
  }
  return DEFAULT_SCHEDULING_HORIZON_DAYS;
}

function resolveUpcomingOccurrenceTarget(task) {
  if (!isRepeatingTask(task)) {return null;}
  const [firstOccurrence] = getUpcomingOccurrences(
    task,
    new Date(),
    1,
    resolveSchedulingHorizonDays(),
    state.tasksCache || []
  );
  if (!(firstOccurrence?.date instanceof Date) || Number.isNaN(firstOccurrence.date.getTime())) {
    return null;
  }
  const matches = findScheduledOccurrenceMatches(task, firstOccurrence.date, firstOccurrence.occurrenceId);
  const matchedStart = matches[0]?.start ? new Date(matches[0].start) : null;
  const anchorDate =
    matchedStart && !Number.isNaN(matchedStart.getTime()) ? matchedStart : firstOccurrence.date;
  return {
    anchorDate,
    occurrenceId: firstOccurrence.occurrenceId || "",
    dateKey: getLocalDateKey(firstOccurrence.date),
    hasScheduledMatch: matches.length > 0
  };
}

export function resolveRequestedCalendarTarget(task, options = {}) {
  const scheduledStart = parseScheduledDate(options.scheduledStart);
  const matchedInstance = findScheduledInstance(task, options);
  const matchedStart = parseScheduledDate(matchedInstance?.start);
  const anchorDate = matchedStart || scheduledStart;
  if (!anchorDate) {return null;}
  return {
    anchorDate,
    occurrenceId: matchedInstance?.occurrenceId || options.occurrenceId || "",
    dateKey: getLocalDateKey(anchorDate),
    hasScheduledMatch: Boolean(matchedInstance || task?.scheduledStart)
  };
}

function resolveCalendarTarget(task, options = {}) {
  const requestedTarget = resolveRequestedCalendarTarget(task, options);
  if (requestedTarget) {return requestedTarget;}
  const occurrenceTarget = resolveUpcomingOccurrenceTarget(task);
  if (occurrenceTarget) {return occurrenceTarget;}
  const scheduledDate = resolveFirstScheduledDate(task);
  if (!scheduledDate) {return null;}
  return {
    anchorDate: scheduledDate,
    occurrenceId: "",
    dateKey: getLocalDateKey(scheduledDate),
    hasScheduledMatch: true
  };
}

export async function viewTaskOnCalendar(taskId, options = {}) {
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task || task.scheduleStatus !== TASK_STATUS_SCHEDULED) {return false;}
  const target = resolveCalendarTarget(task, options);
  if (!target?.anchorDate) {return false;}
  switchView("calendar", { calendarAnchorDate: target.anchorDate, focusCalendar: false });
  await renderCalendar(state.tasksCache);
  const focused = focusCalendarEvent(taskId, {
    behavior: "smooth",
    occurrenceId: target.occurrenceId || "",
    dateKey: target.dateKey || ""
  });
  if (focused) {return true;}
  if (!target.hasScheduledMatch) {
    showNotificationBanner(buildUnscheduledCalendarMessage(target.anchorDate));
    return true;
  }
  return false;
}
