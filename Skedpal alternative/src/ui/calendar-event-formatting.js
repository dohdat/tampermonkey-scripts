import { CALENDAR_ALL_DAY_LABEL, MINUTES_PER_HOUR, MS_PER_MINUTE } from "./constants.js";

export function formatEventTimeRange(start, end) {
  const startLabel = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const endLabel = end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `${startLabel} - ${endLabel}`;
}

export function formatCalendarEventTiming(start, end, allDay = false) {
  if (!start || !end) {return null;}
  const first = new Date(start);
  const last = new Date(end);
  if (!(last > first)) {return null;}
  const dateOptions = { weekday: "short", month: "short", day: "numeric" };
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
  return start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function formatCalendarEventWindow(start, end) {
  const startDate = start.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric"
  });
  const sameDay = start.toDateString() === end.toDateString();
  const timeLabel = formatEventTimeRange(start, end);
  if (sameDay) {
    return `${startDate} | ${timeLabel}`;
  }
  const endDate = end.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric"
  });
  return `${startDate} ${start.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  })} - ${endDate} ${end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
}
