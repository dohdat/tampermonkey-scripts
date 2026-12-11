import {
  DEFAULT_TASK_DURATION_MIN,
  FIFTEEN,
  FORTY_FIVE,
  FORTY_SIX,
  MINUTES_PER_HOUR,
  ONE,
  SEVEN,
  SIXTEEN,
  SUBTASK_SCHEDULE_PARALLEL,
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  THIRTY_ONE,
  TWO,
  UI_GLOBAL_SEARCH_COMPLETED_LAST_MONTH_DAYS,
  UI_GLOBAL_SEARCH_SUBSECTION_FILTER_SEPARATOR
} from "./constants.js";
import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";

const DEADLINE_FILTER_MATCHERS = Object.freeze({
  overdue: ({ deadlineKey, todayKey }) => deadlineKey < todayKey,
  today: ({ deadlineKey, todayKey }) => deadlineKey === todayKey,
  tomorrow: ({ deadlineKey, tomorrowKey }) => deadlineKey === tomorrowKey,
  "this-week": ({ deadlineKey, todayKey, weekEndKey }) =>
    deadlineKey >= todayKey && deadlineKey <= weekEndKey,
  "next-week": ({ deadlineKey, nextWeekStartKey, nextWeekEndKey }) =>
    deadlineKey >= nextWeekStartKey && deadlineKey <= nextWeekEndKey,
  "this-month": ({ deadlineKey, todayKey, monthEndKey }) =>
    deadlineKey >= todayKey && deadlineKey <= monthEndKey
});

const COMPLETED_FILTER_MATCHERS = Object.freeze({
  today: ({ completedKey, todayKey }) => completedKey === todayKey,
  yesterday: ({ completedKey, yesterdayKey }) => completedKey === yesterdayKey,
  "last-week": ({ completedKey, lastWeekStartKey, todayKey }) =>
    completedKey >= lastWeekStartKey && completedKey <= todayKey,
  "last-2-weeks": ({ completedKey, lastTwoWeeksStartKey, todayKey }) =>
    completedKey >= lastTwoWeeksStartKey && completedKey <= todayKey,
  "last-month": ({ completedKey, lastMonthStartKey, todayKey }) =>
    completedKey >= lastMonthStartKey && completedKey <= todayKey
});

const DURATION_FILTER_MATCHERS = Object.freeze({
  "lte-15": (minutes) => minutes <= FIFTEEN,
  "16-30": (minutes) => minutes >= SIXTEEN && minutes <= DEFAULT_TASK_DURATION_MIN,
  "31-45": (minutes) => minutes >= THIRTY_ONE && minutes <= FORTY_FIVE,
  "46-60": (minutes) => minutes >= FORTY_SIX && minutes <= MINUTES_PER_HOUR,
  "gt-60": (minutes) => minutes > MINUTES_PER_HOUR
});

function getGlobalSearchFilterValues(value) {
  return (Array.isArray(value) ? value : [value])
    .map((entry) => String(entry || "").trim())
    .filter(Boolean);
}

function getActiveGlobalSearchFilterGroups(filters = {}) {
  return Object.entries(filters || {})
    .map(([key, value]) => [key, getGlobalSearchFilterValues(value)])
    .filter(([, values]) => values.length > 0);
}

function getActiveGlobalSearchFilterEntries(filters = {}) {
  return getActiveGlobalSearchFilterGroups(filters)
    .flatMap(([key, values]) => values.map((value) => [key, value]));
}

export function hasActiveGlobalSearchFilters(filters = {}) {
  return getActiveGlobalSearchFilterEntries(filters).length > 0;
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function getWeekStart(date) {
  const start = new Date(date);
  start.setDate(start.getDate() - start.getDay());
  return start;
}

function getMonthEnd(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

function toLocalDateKey(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {return "";}
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(TWO, "0");
  const day = String(date.getDate()).padStart(TWO, "0");
  return `${year}-${month}-${day}`;
}

function getDateFilterKey(value = "") {
  const text = String(value || "").trim();
  if (!text) {return "";}
  const dateOnlyMatch = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (dateOnlyMatch) {return dateOnlyMatch[1];}
  return toLocalDateKey(new Date(text));
}

function matchesDurationFilter(minutes, filterValue) {
  if (!Number.isFinite(minutes) || minutes <= 0) {return false;}
  const matcher = DURATION_FILTER_MATCHERS[filterValue];
  return matcher ? matcher(minutes) : true;
}

function getDeadlineFilterContext(deadline) {
  const today = new Date();
  const weekStart = getWeekStart(today);
  return {
    deadlineKey: getDateFilterKey(deadline),
    todayKey: toLocalDateKey(today),
    tomorrowKey: toLocalDateKey(addDays(today, 1)),
    weekEndKey: toLocalDateKey(addDays(weekStart, SEVEN - 1)),
    nextWeekStartKey: toLocalDateKey(addDays(weekStart, SEVEN)),
    nextWeekEndKey: toLocalDateKey(addDays(weekStart, (SEVEN * TWO) - 1)),
    monthEndKey: toLocalDateKey(getMonthEnd(today))
  };
}

function getCompletedFilterContext(completedAt) {
  const today = new Date();
  return {
    completedKey: getDateFilterKey(completedAt),
    todayKey: toLocalDateKey(today),
    yesterdayKey: toLocalDateKey(addDays(today, -ONE)),
    lastWeekStartKey: toLocalDateKey(addDays(today, -SEVEN)),
    lastTwoWeeksStartKey: toLocalDateKey(addDays(today, -(SEVEN * TWO))),
    lastMonthStartKey: toLocalDateKey(addDays(today, -UI_GLOBAL_SEARCH_COMPLETED_LAST_MONTH_DAYS))
  };
}

function matchesDeadlineFilter(deadline, filterValue) {
  const context = getDeadlineFilterContext(deadline);
  if (filterValue === "none") {return !context.deadlineKey;}
  if (!context.deadlineKey) {return false;}
  const matcher = DEADLINE_FILTER_MATCHERS[filterValue];
  return matcher ? matcher(context) : true;
}

function matchesCompletedFilter(payload = {}, filterValue) {
  if (!payload.completed) {return false;}
  if (filterValue === "any") {return true;}
  const context = getCompletedFilterContext(payload.completedAt);
  if (!context.completedKey) {return false;}
  const matcher = COMPLETED_FILTER_MATCHERS[filterValue];
  return matcher ? matcher(context) : true;
}

function matchesDeadlineRangeFilter(deadline, filterValue, direction) {
  const deadlineKey = getDateFilterKey(deadline);
  const boundaryKey = getDateFilterKey(filterValue);
  if (!deadlineKey || !boundaryKey) {return false;}
  return direction === "from" ? deadlineKey >= boundaryKey : deadlineKey <= boundaryKey;
}

function matchesStatusFilter(payload = {}, filterValue) {
  switch (filterValue) {
    case "on-hold":
      return Boolean(payload.holdLabel);
    case "scheduled":
      return Boolean(payload.scheduled);
    case "unscheduled":
      return !payload.scheduled;
    default:
      return true;
  }
}

function matchesStreakFilter(task, value) {
  if (value === "enabled") {return Boolean(task);}
  return value === "active" &&
    Boolean(task?.completedOccurrences?.length) &&
    getRepeatStreak(task).current > 0;
}

function matchesSubsectionFilter(payload = {}, filterValue = "") {
  const value = String(filterValue || "").trim();
  const separatorIndex = value.indexOf(UI_GLOBAL_SEARCH_SUBSECTION_FILTER_SEPARATOR);
  if (separatorIndex < 0) {
    return String(payload.subsectionId || "") === value;
  }
  return (
    String(payload.sectionId || "") === value.slice(0, separatorIndex) &&
    String(payload.subsectionId || "") === value.slice(separatorIndex + UI_GLOBAL_SEARCH_SUBSECTION_FILTER_SEPARATOR.length)
  );
}

const MORE_OPTIONS_FILTER_MATCHERS = Object.freeze({
  "has-template": (payload = {}) => Boolean(payload.hasTemplate),
  "has-attachments": (payload = {}) => Boolean(payload.hasAttachments),
  "has-reminders": (payload = {}) => Boolean(payload.hasReminders),
  "has-notes": (payload = {}) => Boolean(payload.hasNotes),
  "has-links": (payload = {}) => Boolean(payload.hasLinks),
  "has-calendar-pattern": (payload = {}) => Boolean(payload.hasCalendarPattern),
  "has-timemap-overrides": (payload = {}) => Boolean(payload.hasTimeMapOverrides),
  "has-timemap-title-overrides": (payload = {}) => Boolean(payload.hasTimeMapTitleOverrides),
  "multi-timemap": (payload = {}) => Array.isArray(payload.timeMapIds) && payload.timeMapIds.length > 1,
  "uses-fallback-timemap": (payload = {}) => Boolean(payload.usesFallbackTimeMap),
  recurring: (payload = {}) => Boolean(payload.recurring),
  "calendar-event-repeat": (payload = {}) => Boolean(payload.calendarEventRepeat),
  "one-off": (payload = {}) => !payload.recurring,
  "skip-alerts": (payload = {}) => Boolean(payload.skipMissedRepeatAlerts),
  "starts-in-future": (payload = {}) => Boolean(payload.startsInFuture),
  "not-starts-in-future": (payload = {}) => !payload.startsInFuture,
  "outside-horizon": (payload = {}) => Boolean(payload.outsideSchedulingHorizon),
  "duration-linked": (payload = {}) => {
    const durationMin = Number(payload.durationMin);
    const minBlockMin = Number(payload.minBlockMin);
    return durationMin > 0 && minBlockMin > 0 && durationMin === minBlockMin;
  },
  "duration-unlinked": (payload = {}) => {
    const durationMin = Number(payload.durationMin);
    const minBlockMin = Number(payload.minBlockMin);
    return durationMin > 0 && minBlockMin > 0 && durationMin !== minBlockMin;
  },
  "parent-tasks": (payload = {}) => !payload.subtaskParentId,
  subtasks: (payload = {}) => Boolean(payload.subtaskParentId)
});

function matchesMoreOptionsFilter(payload = {}, filterValue) {
  const matcher = MORE_OPTIONS_FILTER_MATCHERS[filterValue];
  if (matcher) {return matcher(payload);}
  switch (filterValue) {
    case SUBTASK_SCHEDULE_PARALLEL:
    case SUBTASK_SCHEDULE_SEQUENTIAL:
    case SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE:
      return payload.subtaskScheduleMode === filterValue;
    default:
      return true;
  }
}

const GLOBAL_SEARCH_TASK_FILTER_MATCHERS = Object.freeze({
  priority: (payload, value) => String(payload.priority ?? "") === value,
  duration: (payload, value) => matchesDurationFilter(Number(payload.durationMin), value),
  deadline: (payload, value) => matchesDeadlineFilter(payload.deadline, value),
  deadlineFrom: (payload, value) => matchesDeadlineRangeFilter(payload.deadline, value, "from"),
  deadlineTo: (payload, value) => matchesDeadlineRangeFilter(payload.deadline, value, "to"),
  completed: (payload, value) => matchesCompletedFilter(payload, value),
  status: (payload, value) => matchesStatusFilter(payload, value),
  section: (payload, value) => String(payload.sectionId || "") === value,
  subsection: (payload, value) => matchesSubsectionFilter(payload, value),
  timeMap: (payload, value) => Array.isArray(payload.timeMapIds) && payload.timeMapIds.includes(value),
  taskBatch: (payload, value) => String(payload.taskBatchId || "") === value,
  zone: (payload, value) => String(payload.zoneId || "") === value,
  streak: (payload, value) => matchesStreakFilter(payload.streakTask, value),
  moreOptions: (payload, value) => matchesMoreOptionsFilter(payload, value)
});

function matchesGlobalSearchTaskFilter(entry, key, value) {
  const matcher = GLOBAL_SEARCH_TASK_FILTER_MATCHERS[key];
  return matcher ? matcher(entry?.payload || {}, value) : true;
}

function matchesGlobalSearchTaskFilterGroup(entry, key, values = []) {
  if (key === "moreOptions") {
    return values.every((value) => matchesGlobalSearchTaskFilter(entry, key, value));
  }
  return values.some((value) => matchesGlobalSearchTaskFilter(entry, key, value));
}

export function matchesGlobalSearchTaskFilters(entry, filters = {}) {
  const activeFilters = getActiveGlobalSearchFilterGroups(filters);
  const completedFilterActive = activeFilters.some(([key]) => key === "completed");
  if (entry?.kind === "task" && entry?.payload?.completed && !completedFilterActive) {return false;}
  if (!activeFilters.length) {return true;}
  if (entry?.kind !== "task") {return false;}
  return activeFilters.every(([key, values]) => matchesGlobalSearchTaskFilterGroup(entry, key, values));
}
