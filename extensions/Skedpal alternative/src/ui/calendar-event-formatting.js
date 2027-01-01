import { CALENDAR_ALL_DAY_LABEL, MINUTES_PER_HOUR, MS_PER_MINUTE } from "./constants.js";

const eventTimeFormatter = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const eventDateOptions = { weekday: "short", month: "short", day: "numeric" };
const eventDateFormatter = new Intl.DateTimeFormat(undefined, eventDateOptions);

export function formatCalendarEventDateTime(date) {
  return `${eventDateFormatter.format(date)} · ${formatEventStartTime(date)}`;
}

export function formatEventTimeRange(start, end) {
  const startLabel = formatEventStartTime(start);
  const endLabel = formatEventStartTime(end);
  return `${startLabel} - ${endLabel}`;
}

export function formatCompactEventTimeRange(start, end) {
  const sameDay = start.toDateString() === end.toDateString();
  if (!sameDay || !(end >= start)) {return formatEventTimeRange(start, end);}
  return eventTimeFormatter.formatRange(start, end).replaceAll("\u202f", " ").replace(/\s*–\s*/g, "–");
}

export function formatCalendarEventTiming(start, end, allDay = false) {
  if (!start || !end) {return null;}
  const first = new Date(start);
  const last = new Date(end);
  if (!(last > first)) {return null;}
  const dateOptions = { ...eventDateOptions };
  if (first.getFullYear() !== last.getFullYear()) {dateOptions.year = "numeric";}
  const dateFormat = new Intl.DateTimeFormat(undefined, dateOptions);
  if (allDay) {
    const inclusiveEnd = new Date(last.getTime() - 1);
    return { range: CALENDAR_ALL_DAY_LABEL, date: dateFormat.formatRange(first, inclusiveEnd), duration: "" };
  }
  const timeOptions = { hour: "numeric", minute: "2-digit" };
  const sameDay = first.toDateString() === last.toDateString();
  const timeFormat = new Intl.DateTimeFormat(undefined, sameDay ? timeOptions : { ...dateOptions, ...timeOptions });
  const range = timeFormat.formatRange(first, last).replaceAll("\u202f", " ");
  return { range: sameDay ? range.replace(/\s*–\s*/g, "–") : range, date: sameDay ? dateFormat.format(first) : "", duration: formatCalendarEventDuration(last - first) };
}

function formatCalendarEventDuration(milliseconds) {
  const minutes = Math.round(milliseconds / MS_PER_MINUTE);
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const remainder = minutes % MINUTES_PER_HOUR;
  return [hours && `${hours}h`, remainder && `${remainder}m`].filter(Boolean).join(" ");
}

export function formatEventStartTime(start) {
  return Number.isNaN(start.getTime()) ? start.toLocaleTimeString() : eventTimeFormatter.format(start);
}

export function formatCalendarEventWindow(start, end) {
  const startDate = start.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric"
  });
  const sameDay = start.toDateString() === end.toDateString();
  if (sameDay) {
    return `${startDate} | ${formatEventTimeRange(start, end)}`;
  }
  const endDate = end.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric"
  });
  return `${startDate} ${formatEventStartTime(start)} - ${endDate} ${formatEventStartTime(end)}`;
}
