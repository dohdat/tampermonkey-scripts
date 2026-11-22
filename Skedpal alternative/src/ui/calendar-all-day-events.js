import { addCalendarDays } from "./calendar-utils.js";

function isAllDayExternalEvent(event) {
  return event?.source === "external" && Boolean(event?.allDay);
}

export function isCollapsedExternalEvent(event) {
  return event?.source === "external" && Boolean(event?.collapsed);
}

export function splitEventsForCalendar(events = []) {
  const timedEvents = [];
  const allDayEvents = [];
  (events || []).forEach((event) => {
    if (isAllDayExternalEvent(event) || isCollapsedExternalEvent(event)) {
      allDayEvents.push(event);
      return;
    }
    timedEvents.push(event);
  });
  return { timedEvents, allDayEvents };
}

export function sortAllDayEvents(events = []) {
  return [...events].sort((a, b) => {
    const startDelta = a.start.getTime() - b.start.getTime();
    if (startDelta !== 0) {return startDelta;}
    return String(a.title || "").localeCompare(String(b.title || ""));
  });
}

export function layoutCalendarAllDayEvents(range, allDayEvents, visibleLimit) {
  const days = Array.from({ length: range.days + 1 }, (_, index) => addCalendarDays(range.start, index));
  const hiddenByDay = days.slice(0, range.days).map(() => []);
  const laneEnds = [];
  const visible = [];
  for (const event of sortAllDayEvents(allDayEvents)) {
    const start = hiddenByDay.findIndex((_, index) => event.end > days[index] && event.start < days[index + 1]);
    if (start < 0) {continue;}
    let end = start + 1;
    while (end < range.days && event.end > days[end]) {
      end += 1;
    }
    const freeLane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    const lane = freeLane < 0 ? laneEnds.length : freeLane;
    if (lane >= visibleLimit) {
      hiddenByDay.slice(start, end).forEach((dayEvents) => dayEvents.push(event));
      continue;
    }
    laneEnds[lane] = end;
    visible.push({ event, start, end, lane });
  }
  return { visible, hiddenByDay, visibleRows: laneEnds.length };
}

export function handleCalendarAllDayToggle(event, calendarGrid) {
  const toggle = event.target?.closest?.("[data-calendar-all-day-toggle]");
  const row = toggle?.closest?.(".calendar-all-day-row");
  if (!calendarGrid || !row || event.type === "contextmenu") {return false;}
  const collapsed = row.dataset.allDayCollapsed !== "true";
  row.dataset.allDayCollapsed = String(collapsed);
  calendarGrid.dataset.allDayCollapsed = String(collapsed);
  toggle.setAttribute("aria-expanded", String(!collapsed));
  return true;
}
