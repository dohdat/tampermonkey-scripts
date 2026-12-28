import {
  CALENDAR_REPEAT_DAYS_MODE,
  CALENDAR_REPEAT_IMMEDIATE_MODE,
  CALENDAR_REPEAT_MAX_DAYS,
  CALENDAR_REPEAT_TITLE_MATCH,
  CALENDAR_REPEAT_UNIT
} from "../constants.js";
import { GOOGLE_CALENDAR_SKEDPAL_INSTANCE_ID_KEY, MS_PER_DAY, ONE, TEN } from "../../constants.js";
import { parseExternalEventTitle } from "../calendar-external-title.js";
import { addDays, getLocalDateKey, startOfDay } from "./date-utils.js";
import { isCalendarPrepBlockedByHolidays, resolvePreviousCalendarPrepDay } from "./calendar-prep-window.js";
import { normalizeTask } from "./task-utils.js";

function normalizeEventTitle(title) {
  return String(title ?? "").normalize("NFKC").replace(/[‐‑‒–—―−]/gu, "-")
    .replace(/\s*-\s*/gu, " - ").replace(/\s+/gu, " ").trim().toLowerCase();
}

function getCalendarRepeatSource(repeat) {
  const { calendarId, seriesId } = repeat;
  if (repeat.matchMode !== CALENDAR_REPEAT_TITLE_MATCH) {return seriesId ? { calendarId, seriesId } : null;}
  const matchTitle = String(repeat.matchTitle ?? "").trim();
  return matchTitle ? { calendarId, matchMode: CALENDAR_REPEAT_TITLE_MATCH, matchTitle } : null;
}

export function getCalendarRepeatTiming(repeat) {
  if (repeat.timing === CALENDAR_REPEAT_IMMEDIATE_MODE) {
    return { timing: CALENDAR_REPEAT_IMMEDIATE_MODE, daysBefore: 0 };
  }
  const daysBefore = Math.min(CALENDAR_REPEAT_MAX_DAYS, Math.max(1, Math.floor(Number(repeat.daysBefore) || 1)));
  return { timing: CALENDAR_REPEAT_DAYS_MODE, daysBefore };
}

export function getCalendarRepeatSelection(repeat) {
  if (repeat?.unit !== CALENDAR_REPEAT_UNIT || !repeat.calendarId) {return null;}
  const source = getCalendarRepeatSource(repeat);
  return source ? { ...source, ...getCalendarRepeatTiming(repeat) } : null;
}

export function getCalendarSeriesKey(calendarId, seriesId) {
  return JSON.stringify([calendarId, seriesId]);
}

function matchesTitleKeyword(titleWords, word) {
  if (titleWords.has(word)) {return true;}
  if (!/^[a-z]{3,}$/u.test(word)) {return false;}
  if (!word.endsWith("s")) {return titleWords.has(`${word}s`);}
  return /^[a-z]{2,}[^s]s$/u.test(word) && titleWords.has(word.slice(0, word.length - 1));
}

export function isCalendarRepeatEvent(event, calendarId) {
  return event.calendarId === calendarId && !event.allDay && !event.cancelled &&
    !event.extendedProperties?.private?.[GOOGLE_CALENDAR_SKEDPAL_INSTANCE_ID_KEY];
}

export function matchCalendarRepeatEvents(events, { calendarId, matchTitle }) {
  const needle = normalizeEventTitle(matchTitle);
  if (!calendarId || !needle) {return [];}
  const keywords = needle.split(" ");
  return events.filter((event) => {
    if (!isCalendarRepeatEvent(event, calendarId)) {return false;}
    const title = normalizeEventTitle(event.title);
    if (title.includes(needle)) {return true;}
    const { displayTitle } = parseExternalEventTitle(event.title);
    if (normalizeEventTitle(displayTitle).includes(needle)) {return true;}
    const titleWords = new Set(title.match(/[\p{L}\p{M}\p{N}]+/gu));
    return keywords.every((word) => matchesTitleKeyword(titleWords, word));
  });
}

function isRepeatCacheCurrent(cache, selection) {
  return Array.isArray(cache?.instances) && cache.calendarId === selection.calendarId &&
    cache.seriesId === selection.seriesId &&
    normalizeEventTitle(cache.matchTitle) === normalizeEventTitle(selection.matchTitle);
}

export function getCalendarRepeatCache(task, selection = getCalendarRepeatSelection(task.repeat)) {
  const cache = task.calendarRepeatOccurrences;
  return selection && isRepeatCacheCurrent(cache, selection) ? cache : null;
}

export function getCalendarRepeatCountStart(task, now) {
  const anchor = new Date(task.repeat?.calendarCountStart || task.repeatAnchor || task.createdAt || now);
  const createdAt = new Date(task.createdAt || Number.NaN);
  if (createdAt > anchor) {return startOfDay(createdAt);}
  return startOfDay(Number.isFinite(anchor.getTime()) ? anchor : now);
}

export function filterCalendarRepeatInstances(task, instances, now) {
  const end = task.repeat?.end;
  if (end?.type === "on" && end.date) {
    const lastDay = end.date.slice(0, TEN);
    return instances.filter(({ start }) => {
      const day = getLocalDateKey(start);
      return day && day <= lastDay;
    });
  }
  if (end?.type !== "after" || !end.count) {return instances;}
  const anchor = getCalendarRepeatCountStart(task, now);
  return instances.filter(({ id, start }) => id && new Date(start) >= anchor)
    .sort((left, right) => new Date(left.start) - new Date(right.start))
    .slice(0, Number(end.count));
}

export function getCalendarRepeatOccurrenceKey(instanceId) {
  return `calendar-event:${instanceId}`;
}

export function usesPreviousTimeMapDay(selection) {
  return selection?.timing === CALENDAR_REPEAT_DAYS_MODE && selection.daysBefore === 1;
}

export function getCalendarRepeatWindowStart(eventStart, daysBefore, prepStart) {
  if (daysBefore === 1) {
    const cachedStart = new Date(prepStart || Number.NaN);
    return Number.isNaN(cachedStart.getTime()) ? addDays(startOfDay(eventStart), -ONE) : cachedStart;
  }
  return new Date(eventStart.getTime() - daysBefore * MS_PER_DAY);
}

function shouldSkipHolidayBlockedPrep(task, occurrenceStart, prepEnd, now, configuredStart, timeMapContext) {
  if (!timeMapContext?.holidayDates?.length || timeMapContext.includeHolidayBlocked) {return false;}
  // Once the window closes, check its last possible prep day for holiday closures.
  const cutoff = now < prepEnd ? now : startOfDay(new Date(prepEnd.getTime() - ONE));
  const prepStart = new Date(Math.max(cutoff, occurrenceStart, configuredStart));
  return isCalendarPrepBlockedByHolidays(task, prepStart, prepEnd, timeMapContext);
}

export function buildCalendarRepeatEntries(task, now, horizonEnd, timeMapContext) {
  const selection = getCalendarRepeatSelection(task.repeat);
  const cache = getCalendarRepeatCache(task, selection);
  if (!cache) {return [];}
  const normalized = normalizeTask(task, now, horizonEnd);
  const configuredStart = task.startFrom && Number.isFinite(normalized.startFrom.getTime()) ? normalized.startFrom : 0;
  const firstDay = startOfDay(now);
  const fixedEnd = selection.timing === CALENDAR_REPEAT_IMMEDIATE_MODE;
  const previousTimeMapDay = usesPreviousTimeMapDay(selection);
  return filterCalendarRepeatInstances(task, cache.instances, now).flatMap(({ id, start, prepStart }) => {
    const date = new Date(start);
    if (!(id && date >= firstDay)) {return [];}
    const occurrenceStart = fixedEnd
      ? new Date(date.getTime() - normalized.durationMs)
      : getCalendarRepeatWindowStart(date, selection.daysBefore, previousTimeMapDay && timeMapContext
        ? resolvePreviousCalendarPrepDay(normalized, date, timeMapContext)
        : prepStart);
    if ((fixedEnd ? date : occurrenceStart) > horizonEnd) {return [];}
    const prepEnd = previousTimeMapDay ? startOfDay(date) : date;
    if (shouldSkipHolidayBlockedPrep(normalized, occurrenceStart, prepEnd, now, configuredStart, timeMapContext)) {return [];}
    return [{ date, occurrenceStart, fixedEnd, previousTimeMapDay, sourceKey: getCalendarRepeatOccurrenceKey(id) }];
  }).sort((left, right) => left.date - right.date);
}
