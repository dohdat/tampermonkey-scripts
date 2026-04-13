import {
  CALENDAR_EXTERNAL_BUFFER_HOURS,
  DAYS_PER_WEEK,
  MS_PER_DAY,
  MS_PER_HOUR
} from "../constants.js";

function normalizeRange(range) {
  if (!range?.start || !range?.end) {return null;}
  const start = range.start instanceof Date ? range.start : new Date(range.start);
  const end = range.end instanceof Date ? range.end : new Date(range.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {return null;}
  return { start, end, days: range.days };
}

function startOfWeekSunday(date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay());
  return start;
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function normalizeUiCalendarRange(range) {
  const normalized = normalizeRange(range);
  if (!normalized) {return null;}
  const inclusiveEnd = new Date(normalized.end.getTime() - 1);
  const start = startOfWeekSunday(normalized.start);
  const end = addDays(startOfWeekSunday(inclusiveEnd), DAYS_PER_WEEK);
  return {
    start,
    end,
    days: Math.max(1, Math.round((end.getTime() - start.getTime()) / MS_PER_DAY))
  };
}

export function getExternalCacheViewMode(viewMode, options = {}) {
  if (options?.calendarUi) {return "calendar-ui";}
  return viewMode || "week";
}

export function buildBufferedExternalRange(range, lookbackDays = 0, options = {}) {
  const normalized = options?.calendarUi
    ? normalizeUiCalendarRange(range)
    : normalizeRange(range);
  if (!normalized) {return null;}
  const bufferMs = CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR;
  const lookbackMs = lookbackDays * MS_PER_DAY;
  return {
    start: new Date(normalized.start.getTime() - bufferMs - lookbackMs),
    end: new Date(normalized.end.getTime() + bufferMs),
    days: normalized.days
  };
}
