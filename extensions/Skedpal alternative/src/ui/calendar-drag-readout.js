import { CALENDAR_INLINE_EVENT_MAX_DURATION_MINUTES, MINUTES_PER_HOUR, MS_PER_MINUTE, TWELVE, TWENTY } from "./constants.js";
import { getDateFromDayKey } from "./calendar-utils.js";
import { formatEventTimeRange } from "./calendar-event-formatting.js";
import { expandCalendarEventPatternForResize } from "./calendar-event-pattern.js";
import { HOUR_HEIGHT } from "./calendar-render.js";

let readout = null;

export function getCalendarDragTimeRange(dayKey, minutes, durationMinutes) {
  const start = getDateFromDayKey(dayKey);
  if (!start) {return "";}
  start.setMinutes(minutes, 0, 0);
  return formatEventTimeRange(start, new Date(start.getTime() + durationMinutes * MS_PER_MINUTE));
}

function buildReadout(block) {
  const node = document.createElement("div");
  node.setAttribute("data-test-skedpal", "calendar-drag-readout");
  node.setAttribute("aria-hidden", "true");
  const title = document.createElement("div");
  title.setAttribute("data-test-skedpal", "calendar-drag-readout-title");
  title.textContent = block.getAttribute("data-skedpal-tooltip") || "";
  const time = document.createElement("div");
  time.setAttribute("data-test-skedpal", "calendar-drag-readout-time");
  node.append(title, time);
  document.body.appendChild(node);
  return { node, time };
}

function updateCalendarDragReadout(block, grid, range, timeLabel) {
  if (!document.body) {return;}
  readout ||= buildReadout(block);
  const { node, time } = readout;
  if (time.textContent !== range) {time.textContent = range;}
  const { width, height } = node.getBoundingClientRect();
  const card = block.getBoundingClientRect();
  const gridTop = grid.getBoundingClientRect().top;
  const header = grid.querySelector('[data-test-skedpal="calendar-sticky-header"]');
  const visibleTop = Math.max(0, gridTop, header?.getBoundingClientRect().bottom ?? 0, card.top);
  const visibleBottom = Math.min(window.innerHeight, card.bottom);
  const left = Math.max(0, Math.min(card.left + TWELVE, window.innerWidth - width - TWELVE));
  const title = block.querySelector('[data-test-skedpal="calendar-event-title"]');
  const contentBottom = Math.max(visibleTop, title?.getBoundingClientRect().bottom ?? 0,
    timeLabel?.getBoundingClientRect().bottom ?? 0);
  const limit = Math.min(visibleBottom, window.innerHeight - TWELVE) - height;
  const belowContent = contentBottom + TWELVE;
  const top = belowContent <= limit ? belowContent : Math.max(visibleTop, Math.min(visibleTop + TWELVE, limit));
  node.style.left = `${left}px`;
  node.style.top = `${top}px`;
}

export function updateCalendarResizePreview({ dayCol, block, eventMeta, startMinutes, endMinutes, patternRemSize }, grid) {
  const durationMinutes = endMinutes - startMinutes;
  const height = Math.max(TWENTY, (durationMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT);
  block.style.height = `${height}px`;
  if (eventMeta.source === "external") {
    block.classList.toggle("calendar-event--inline-external", durationMinutes <= CALENDAR_INLINE_EVENT_MAX_DURATION_MINUTES);
  }
  if (patternRemSize) {expandCalendarEventPatternForResize(block, height, patternRemSize);}
  const range = getCalendarDragTimeRange(dayCol.dataset.day, startMinutes, durationMinutes);
  if (!range) {return;}
  const timeLabel = block.querySelector('[data-test-skedpal="calendar-event-time"]');
  if (timeLabel) {timeLabel.textContent = range;}
  updateCalendarDragReadout(block, grid, range, timeLabel);
}

export function clearCalendarDragReadout() {
  readout?.node.remove();
  readout = null;
}
