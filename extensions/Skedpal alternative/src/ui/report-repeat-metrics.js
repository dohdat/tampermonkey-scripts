import {
  getDueOccurrenceCount,
  getExpectedOccurrenceCount,
  resolveOccurrenceDueDate
} from "../background/schedule-helpers.js";
import {
  buildOccurrenceId,
  getOccurrenceEntries
} from "../core/scheduler/occurrences.js";
import {
  buildCompletedOccurrenceStore,
  isOccurrenceCompleted
} from "../core/scheduler/completion-utils.js";
import { normalizeTask } from "../core/scheduler/task-utils.js";
import { DEFAULT_SCHEDULING_HORIZON_DAYS } from "../data/db.js";
import { TASK_REPEAT_NONE } from "./constants.js";
import {
  addDays,
  endOfDay,
  startOfDay
} from "./report-timemap-helpers.js";
import {
  hasTaskTimeMapRuleOnDate,
  normalizeHolidayDateSet
} from "./tasks/task-timemap-day-availability.js";

function getReportHorizonDays(settings) {
  const horizonDays = Number(settings?.schedulingHorizonDays);
  return Number.isFinite(horizonDays) && horizonDays > 0
    ? horizonDays
    : DEFAULT_SCHEDULING_HORIZON_DAYS;
}

function isCompletionBasedDailyRepeat(task) {
  return task?.repeat?.unit === "day" && task?.repeat?.dayMode === "completion";
}

function resolveLastScheduledStart(task) {
  if (!task?.lastScheduledRun) {return null;}
  const lastScheduled = new Date(task.lastScheduledRun);
  if (Number.isNaN(lastScheduled.getTime())) {return null;}
  return startOfDay(lastScheduled);
}

function resolveRepeatMissedWindowStart(task, windowEnd, horizonDays) {
  const windowStart = startOfDay(addDays(windowEnd, -horizonDays));
  const lastScheduledStart = resolveLastScheduledStart(task);
  if (!lastScheduledStart) {return windowStart;}
  return lastScheduledStart > windowStart ? lastScheduledStart : windowStart;
}

function shouldUseAvailabilityAwareRepeatMetrics(task, timeMaps = []) {
  if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {return false;}
  if (!Array.isArray(task?.timeMapIds) || task.timeMapIds.length === 0) {return false;}
  return Array.isArray(timeMaps) && timeMaps.length > 0;
}

function hasDateInPrepWindow(task, entry, timeMaps, holidayDateSet, windowStart, windowEnd) {
  const firstTime = Math.max(windowStart, entry.occurrenceStart);
  const prepEnd = entry.previousTimeMapDay ? startOfDay(entry.date) : entry.date;
  const lastTime = Math.min(windowEnd, prepEnd.getTime() - 1);
  if (firstTime > lastTime) {return false;}
  for (let day = startOfDay(new Date(firstTime)); day <= lastTime; day = addDays(day, 1)) {
    if (hasTaskTimeMapRuleOnDate(task, day, timeMaps, holidayDateSet)) {return true;}
  }
  return false;
}

function hasSchedulableTimeMapDate(task, entry, timeMaps, holidayDateSet, windowStart, windowEnd) {
  if (entry?.fixedEnd === false && entry.occurrenceStart) {
    return hasDateInPrepWindow(task, entry, timeMaps, holidayDateSet, windowStart, windowEnd);
  }
  const occurrenceDate = entry?.cycleStart || entry?.date;
  if (!(occurrenceDate instanceof Date) || Number.isNaN(occurrenceDate.getTime())) {
    return false;
  }
  return hasTaskTimeMapRuleOnDate(task, occurrenceDate, timeMaps, holidayDateSet);
}

function isIncompleteOccurrence(task, normalized, completedStore, entry, index) {
  const occurrenceId = buildOccurrenceId(
    normalized.id || normalized.taskId || task.id,
    entry.date,
    index,
    entry.occurrenceIndex,
    entry.sourceKey
  );
  return !isOccurrenceCompleted(completedStore, entry.date, normalized.repeat, occurrenceId);
}

function getAvailabilityAwareExpectedOccurrenceCount(
  task,
  now,
  horizonDays,
  allTasks,
  timeMaps,
  holidayDateSet
) {
  const horizonEnd = endOfDay(addDays(now, horizonDays));
  const normalized = normalizeTask(task, now, horizonEnd);
  const completedStore = buildCompletedOccurrenceStore(task.completedOccurrences);
  return getOccurrenceEntries(task, now, horizonEnd, allTasks)
    .filter((entry, index) =>
      hasSchedulableTimeMapDate(task, entry, timeMaps, holidayDateSet, now, horizonEnd) &&
      isIncompleteOccurrence(task, normalized, completedStore, entry, index)
    ).length;
}

function getAvailabilityAwareDueOccurrenceCount(
  task,
  now,
  horizonDays,
  allTasks,
  timeMaps,
  holidayDateSet
) {
  const windowEnd = now instanceof Date ? now : new Date();
  const effectiveStart = isCompletionBasedDailyRepeat(task)
    ? startOfDay(windowEnd)
    : resolveRepeatMissedWindowStart(task, windowEnd, horizonDays);
  const normalized = normalizeTask(task, effectiveStart, windowEnd);
  const completedStore = buildCompletedOccurrenceStore(task.completedOccurrences);
  return getOccurrenceEntries(task, effectiveStart, windowEnd, allTasks)
    .filter((entry, index) => {
      if (!hasSchedulableTimeMapDate(task, entry, timeMaps, holidayDateSet, effectiveStart, windowEnd)) {
        return false;
      }
      const dueDate = resolveOccurrenceDueDate(normalized.repeat, entry.date, windowEnd);
      if (dueDate > windowEnd) {return false;}
      return isIncompleteOccurrence(task, normalized, completedStore, entry, index);
    }).length;
}

function buildAvailabilityAwareRepeatMetrics(
  task,
  now,
  horizonDays,
  allTasks,
  timeMaps,
  holidayDateSet
) {
  return {
    expectedCount: getAvailabilityAwareExpectedOccurrenceCount(
      task,
      now,
      horizonDays,
      allTasks,
      timeMaps,
      holidayDateSet
    ),
    missedLastRun: getAvailabilityAwareDueOccurrenceCount(
      task,
      now,
      horizonDays,
      allTasks,
      timeMaps,
      holidayDateSet
    )
  };
}

export function buildTaskReportMetrics(task, now, settings, allTasks = [], timeMaps = []) {
  const isRepeating = Boolean(task?.repeat && task.repeat.type !== TASK_REPEAT_NONE);
  if (!isRepeating) {
    return {
      expectedCount: Number(task.expectedCount) || 0,
      missedLastRun: Number(task.missedLastRun) || 0
    };
  }
  const horizonDays = getReportHorizonDays(settings);
  const holidayDateSet = normalizeHolidayDateSet(settings?.holidayDates);
  if (shouldUseAvailabilityAwareRepeatMetrics(task, timeMaps)) {
    return buildAvailabilityAwareRepeatMetrics(
      task,
      now,
      horizonDays,
      allTasks,
      timeMaps,
      holidayDateSet
    );
  }
  return {
    expectedCount: getExpectedOccurrenceCount(task, now, horizonDays, allTasks),
    missedLastRun: getDueOccurrenceCount(task, now, horizonDays, allTasks)
  };
}
