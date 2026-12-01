import { CALENDAR_WEEKEND_DAYS } from "../core/constants.js";
import {
  DAYS_PER_WEEK,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  MINUTES_PER_HOUR,
  MS_PER_DAY,
  ONE,
  SIX,
  THREE,
  TWO
} from "../constants.js";

const calendarDayTitleFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: "short", month: "short", day: "numeric", year: "numeric"
});
const calendarRangeStartFormatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const calendarRangeEndFormatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const calendarMonthTitleFormatter = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function getWeekStartSunday(date) {
  const d = startOfDay(date);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

export function isCalendarWeekend(weekday) {
  return CALENDAR_WEEKEND_DAYS.includes(weekday);
}

export function getCalendarDisplayDays(range, showWeekends = true) {
  const days = Array.from({ length: range.days }, (_, index) => addDays(range.start, index));
  return showWeekends || range.days === ONE
    ? days
    : days.filter((day) => !isCalendarWeekend(day.getDay()));
}

function toUtcDay(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

export function getCalendarWeekNumber(date) {
  const weekStart = getWeekStartSunday(date);
  const weekYear = addDays(weekStart, SIX).getFullYear();
  const firstWeekStart = getWeekStartSunday(new Date(weekYear, 0, ONE));
  return ONE + (toUtcDay(weekStart) - toUtcDay(firstWeekStart)) / (DAYS_PER_WEEK * MS_PER_DAY);
}

function getMonthStart(date) {
  const d = startOfDay(date);
  d.setDate(ONE);
  return d;
}

function getMonthGridStart(date) {
  return getWeekStartSunday(getMonthStart(date));
}

function getMonthGridEnd(date) {
  const d = getMonthStart(date);
  d.setMonth(d.getMonth() + ONE);
  return addDays(getWeekStartSunday(d), DAYS_PER_WEEK);
}

function clampDate(value) {
  const d = value instanceof Date ? new Date(value) : new Date(value || Date.now());
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

export function getCalendarRange(anchorDate, viewMode) {
  const anchor = clampDate(anchorDate);
  let start = getWeekStartSunday(anchor);
  let days = DAYS_PER_WEEK;
  if (viewMode === "day") {
    start = startOfDay(anchor);
    days = 1;
  } else if (viewMode === "three") {
    start = startOfDay(anchor);
    days = THREE;
  } else if (viewMode === "month") {
    start = getMonthGridStart(anchor);
    days = Math.round((getMonthGridEnd(anchor).getTime() - start.getTime()) / MS_PER_DAY);
  }
  const end = addDays(start, days);
  return {
    start,
    end,
    days,
    anchorMonth: anchor.getMonth(),
    anchorYear: anchor.getFullYear()
  };
}

export function getCalendarTitle(anchorDate, viewMode) {
  const anchor = clampDate(anchorDate);
  if (viewMode === "day") {
    return calendarDayTitleFormatter.format(anchor);
  }
  if (viewMode === "three") {
    const { start } = getCalendarRange(anchor, "three");
    const end = addDays(start, TWO);
    const startLabel = calendarRangeStartFormatter.format(start);
    const endLabel = calendarRangeEndFormatter.format(end);
    return `${startLabel} - ${endLabel}`;
  }
  return calendarMonthTitleFormatter.format(anchor);
}

export function getDayKey(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) {return "";}
  const year = d.getFullYear();
  const month = `${d.getMonth() + 1}`.padStart(TWO, "0");
  const day = `${d.getDate()}`.padStart(TWO, "0");
  return `${year}-${month}-${day}`;
}

export function addCalendarDays(date, days) {
  return addDays(date, days);
}

export function addCalendarMonths(date, months) {
  const source = clampDate(date);
  const d = startOfDay(source);
  const target = new Date(d);
  target.setDate(ONE);
  target.setMonth(target.getMonth() + months);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + ONE, 0).getDate();
  target.setDate(Math.min(source.getDate(), lastDay));
  return target;
}

export function getMinutesIntoDay(date) {
  return date.getHours() * MINUTES_PER_HOUR + date.getMinutes();
}

export function getDateFromDayKey(dayKey) {
  if (typeof dayKey !== "string") {return null;}
  const [year, month, day] = dayKey.split("-").map((value) => Number(value));
  if (!year || !month || !day) {return null;}
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) {return null;}
  date.setHours(0, 0, 0, 0);
  return date;
}

export function roundMinutesToStep(minutes, step = DEFAULT_TASK_MIN_BLOCK_MIN) {
  if (!Number.isFinite(minutes)) {return 0;}
  const safeStep = Number.isFinite(step) && step > 0 ? step : DEFAULT_TASK_MIN_BLOCK_MIN;
  return Math.round(minutes / safeStep) * safeStep;
}

export function clampMinutes(minutes, min, max) {
  if (!Number.isFinite(minutes)) {return min;}
  if (!Number.isFinite(min)) {return minutes;}
  if (!Number.isFinite(max)) {return minutes;}
  return Math.min(Math.max(minutes, min), max);
}
