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
