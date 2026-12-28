import { getUpcomingOccurrences } from "../core/scheduler.js";
import { buildOccurrenceId, getOccurrenceEntries } from "../core/scheduler/occurrences.js";
import { addDays, endOfDay, startOfDay, startOfWeek } from "../core/scheduler/date-utils.js";
import { normalizeTask } from "../core/scheduler/task-utils.js";
import {
  buildCompletedOccurrenceStore,
  isOccurrenceCompleted
} from "../core/scheduler/completion-utils.js";
import { DEFAULT_SCHEDULING_HORIZON_DAYS } from "../data/db.js";
import { FIFTY, THREE, TASK_REPEAT_NONE } from "../constants.js";

function isCompletionBasedDailyRepeat(task) {
  return task?.repeat?.unit === "day" && task?.repeat?.dayMode === "completion";
}

export function getExpectedOccurrenceCount(task, now, horizonDays, allTasks = null, timeMapContext) {
  if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {return 0;}
  const safeHorizonDays = Number(horizonDays);
  const effectiveHorizonDays =
    Number.isFinite(safeHorizonDays) && safeHorizonDays > 0
      ? safeHorizonDays
      : DEFAULT_SCHEDULING_HORIZON_DAYS;
  const cap = Math.max(FIFTY, effectiveHorizonDays * THREE);
  return getUpcomingOccurrences(task, now, cap, effectiveHorizonDays, allTasks, timeMapContext).length;
}

function resolveWindowStart(windowEnd, horizonDays) {
  return startOfDay(addDays(windowEnd, -horizonDays));
}

function resolveLastScheduledStart(task) {
  if (!task?.lastScheduledRun) {return null;}
  const lastScheduled = new Date(task.lastScheduledRun);
  if (Number.isNaN(lastScheduled.getTime())) {return null;}
  return startOfDay(lastScheduled);
}

function resolveEffectiveStart(task, windowEnd, horizonDays) {
  const windowStart = resolveWindowStart(windowEnd, horizonDays);
  const lastScheduledStart = resolveLastScheduledStart(task);
  if (!lastScheduledStart) {return windowStart;}
  return lastScheduledStart > windowStart ? lastScheduledStart : windowStart;
}

function getWeeklyAnyDays(repeat, occurrenceDate) {
  if (Array.isArray(repeat?.weeklyDays) && repeat.weeklyDays.length) {
    const days = repeat.weeklyDays
      .map((day) => Number(day))
      .filter((day) => Number.isFinite(day));
    return days.length ? days : [occurrenceDate.getDay()];
  }
  return [occurrenceDate.getDay()];
}

function clampWeeklyAnyDeadline(deadline, repeat, horizonEnd) {
  if (repeat?.end?.type === "on" && repeat?.end?.date) {
    const endDate = new Date(repeat.end.date);
    if (!Number.isNaN(endDate.getTime())) {
      const limit = endOfDay(endDate);
      if (limit < deadline) {
        return limit;
      }
    }
  }
  return deadline > horizonEnd ? horizonEnd : deadline;
}

function resolveWeeklyAnyDeadline(repeat, occurrenceDate, horizonEnd) {
  if (!repeat || repeat.unit !== "week" || repeat.weeklyMode !== "any") {
    return occurrenceDate;
  }
  const days = getWeeklyAnyDays(repeat, occurrenceDate);
  const maxDay = Math.max(...days);
  const weekStart = startOfWeek(occurrenceDate);
  const candidate = addDays(weekStart, maxDay);
  let deadline = endOfDay(candidate);
  deadline = clampWeeklyAnyDeadline(deadline, repeat, horizonEnd);
  if (deadline < occurrenceDate) {
    return occurrenceDate;
  }
  return deadline;
}

export function resolveOccurrenceDueDate(repeat, occurrenceDate, horizonEnd) {
  return resolveWeeklyAnyDeadline(repeat, occurrenceDate, horizonEnd);
}

export function getDueOccurrenceCount(task, now, horizonDays, allTasks = null, timeMapContext) {
  if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {return 0;}
  const safeHorizonDays = Number(horizonDays);
  const effectiveHorizonDays =
    Number.isFinite(safeHorizonDays) && safeHorizonDays > 0
      ? safeHorizonDays
      : DEFAULT_SCHEDULING_HORIZON_DAYS;
  const windowEnd = now instanceof Date ? now : new Date();
  const effectiveStart = isCompletionBasedDailyRepeat(task)
    ? startOfDay(windowEnd)
    : resolveEffectiveStart(task, windowEnd, effectiveHorizonDays);
  const normalized = normalizeTask(task, effectiveStart, windowEnd);
  const occurrences = getOccurrenceEntries(task, effectiveStart, windowEnd, allTasks, timeMapContext);
  if (!occurrences.length) {return 0;}
  const completedStore = buildCompletedOccurrenceStore(task.completedOccurrences);
  return occurrences.filter((entry, index) => {
    const date = entry.date;
    const occurrenceId = buildOccurrenceId(
      normalized.id || normalized.taskId || task.id,
      date,
      index,
      entry.occurrenceIndex,
      entry.sourceKey
    );
    const dueDate = resolveOccurrenceDueDate(normalized.repeat, date, windowEnd);
    if (dueDate > windowEnd) {return false;}
    return !isOccurrenceCompleted(completedStore, date, normalized.repeat, occurrenceId);
  }).length;
}
