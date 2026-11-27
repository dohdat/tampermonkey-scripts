import { MS_PER_MINUTE, TWELVE } from "./constants.js";
import { getDateFromDayKey } from "./calendar-utils.js";
import { formatEventTimeRange } from "./calendar-event-formatting.js";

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

export function updateCalendarDragReadout(block, grid, range) {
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
  const top = Math.min(visibleTop + TWELVE, window.innerHeight - height - TWELVE);
  node.style.left = `${left}px`;
  node.style.top = `${Math.max(visibleTop, Math.min(top, visibleBottom - height))}px`;
}

export function clearCalendarDragReadout() {
  readout?.node.remove();
  readout = null;
}
