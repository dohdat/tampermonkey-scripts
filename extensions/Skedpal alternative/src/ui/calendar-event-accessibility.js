import { CALENDAR_ALL_DAY_LABEL } from "./constants.js";
import { formatEventTimeRange } from "./calendar-event-formatting.js";

function getAccessibleEventTitle(item) {
  return (
    String(item?.title || item?.event?.title || item?.rawTitle || "Calendar event").trim() ||
    "Calendar event"
  );
}

export function buildCalendarEventAriaLabel(item, allDay = false) {
  const title = getAccessibleEventTitle(item);
  const collapsedPrefix = item?.event?.collapsed ? "Collapsed calendar event. " : "";
  if (allDay) {
    return `${collapsedPrefix}${title}. ${CALENDAR_ALL_DAY_LABEL}.`;
  }
  const start = item?.eventStart || item?.event?.start || item?.start;
  const end = item?.eventEnd || item?.event?.end || item?.end;
  return `${collapsedPrefix}${title}. ${formatEventTimeRange(start, end)}.`;
}

export function applyCalendarEventAccessibility(block, item, options = {}) {
  if (!block) {return;}
  block.tabIndex = 0;
  block.setAttribute("tabindex", "0");
  block.setAttribute("role", "button");
  block.setAttribute("aria-haspopup", "dialog");
  block.setAttribute(
    "aria-label",
    buildCalendarEventAriaLabel(item, Boolean(options.allDay))
  );
}
