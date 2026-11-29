import { addCalendarDays, getCalendarDisplayDays, getDayKey } from "./calendar-utils.js";
import {
  CALENDAR_ALL_DAY_ROW_LABEL,
  CALENDAR_ALL_DAY_SPLIT_VISIBLE_LIMIT,
  CALENDAR_ALL_DAY_VISIBLE_LIMIT,
  TWO,
  caretDownIconSvg
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { registerCalendarOverflowContent } from "./calendar-overflow-content.js";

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

export function layoutCalendarAllDayEvents(range, allDayEvents, visibleLimit, days = getCalendarDisplayDays(range)) {
  const dayEnds = days.map((day) => addCalendarDays(day, 1));
  const hiddenByDay = days.map(() => []);
  const eventCountsByDay = hiddenByDay.map(() => 0);
  const laneEnds = [];
  const visible = [];
  for (const event of sortAllDayEvents(allDayEvents)) {
    const start = days.findIndex((day, index) => event.end > day && event.start < dayEnds[index]);
    if (start < 0) {continue;}
    let end = start + 1;
    while (end < days.length && event.end > days[end]) {
      end += 1;
    }
    for (let day = start; day < end; day += 1) {
      eventCountsByDay[day] += 1;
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
  return { visible, hiddenByDay, eventCountsByDay, visibleRows: laneEnds.length };
}

function buildAllDayOverflow(hiddenEvents, buildEventBlock) {
  const hiddenCount = hiddenEvents.length;
  if (!hiddenCount) {return null;}
  const details = document.createElement("details");
  details.className = "calendar-all-day-overflow";
  details.setAttribute("data-test-skedpal", "calendar-all-day-overflow");
  const summary = document.createElement("summary");
  summary.className = "calendar-all-day-overflow-trigger";
  summary.textContent = `+${hiddenCount} more`;
  summary.setAttribute("aria-label", `Show ${hiddenCount} more all-day events`);
  summary.setAttribute("data-test-skedpal", "calendar-all-day-overflow-trigger");
  details.appendChild(summary);
  const popover = document.createElement("div");
  popover.className = "calendar-all-day-overflow-popover";
  popover.setAttribute("data-test-skedpal", "calendar-all-day-overflow-popover");
  registerCalendarOverflowContent(details, popover, () => hiddenEvents.map((event) => {
    const block = buildEventBlock(event);
    block.classList.add("calendar-event--all-day-overflow-item");
    return block;
  }));
  details.appendChild(popover);
  return details;
}

function buildAllDayCount(count, dayKey, column) {
  const summary = document.createElement("span");
  summary.className = "calendar-all-day-count";
  summary.setAttribute("data-test-skedpal", "calendar-all-day-count");
  summary.dataset.day = dayKey;
  summary.style.gridColumn = column;
  summary.textContent = count === 1 ? "1 event" : `${count} events`;
  return summary;
}

export function buildAllDayRow(range, allDayEvents, options, buildEventBlock) {
  if (!allDayEvents.length) {return null;}
  const days = options.displayDays || getCalendarDisplayDays(range);
  const visibleLimit = options.splitView ? CALENDAR_ALL_DAY_SPLIT_VISIBLE_LIMIT : CALENDAR_ALL_DAY_VISIBLE_LIMIT;
  const { visible, hiddenByDay, eventCountsByDay, visibleRows } = layoutCalendarAllDayEvents(range, allDayEvents, visibleLimit, days);
  if (!visible.length) {return null;}
  const row = document.createElement("div");
  row.className = "calendar-all-day-row";
  row.setAttribute("data-test-skedpal", "calendar-all-day-row");
  row.dataset.visibleLimit = String(visibleLimit);
  row.dataset.allDayCollapsed = String(options.allDayCollapsed);
  row.style.gridTemplateColumns = `var(--calendar-time-column-width, 90px) repeat(${days.length}, minmax(0, 1fr))`;
  const toggle = buildIconButton({
    className: "calendar-all-day-label",
    label: CALENDAR_ALL_DAY_ROW_LABEL,
    showLabel: true,
    iconSvg: caretDownIconSvg,
    dataset: { calendarAllDayToggle: true },
    testId: "calendar-all-day-label",
    iconTestId: "calendar-all-day-toggle-icon",
    labelTestId: "calendar-all-day-label-text"
  });
  toggle.setAttribute("aria-expanded", String(!options.allDayCollapsed));
  row.appendChild(toggle);

  visible.forEach(({ event, start, end, lane }) => {
    const block = buildEventBlock(event);
    block.classList.add("calendar-all-day-span");
    block.dataset.calendarAllDayEndsAtGridEdge = String(end === days.length);
    block.style.gridColumn = `${start + TWO} / ${end + TWO}`;
    block.style.gridRow = String(lane + 1);
    row.appendChild(block);
  });
  eventCountsByDay.forEach((count, index) => {
    if (!count) {return;}
    const dayKey = getDayKey(days[index]);
    const column = String(index + TWO);
    row.appendChild(buildAllDayCount(count, dayKey, column));
    const overflow = buildAllDayOverflow(hiddenByDay[index], buildEventBlock);
    if (!overflow) {return;}
    const col = document.createElement("div");
    col.className = "calendar-all-day-col";
    col.dataset.day = dayKey;
    col.setAttribute("data-test-skedpal", "calendar-all-day-col");
    col.dataset.alignEnd = String(days.length > 1 && index === days.length - 1);
    col.style.gridColumn = column;
    col.style.gridRow = String(visibleRows + 1);
    col.appendChild(overflow);
    row.appendChild(col);
  });
  return row;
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
