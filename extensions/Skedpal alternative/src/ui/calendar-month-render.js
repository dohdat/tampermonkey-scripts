import { buildAllDayEventBlock, buildCalendarEventBlock } from "./calendar-render.js";
import { formatEventStartTime } from "./calendar-event-formatting.js";
import { registerCalendarOverflowContent } from "./calendar-overflow-content.js";
import {
  addCalendarDays,
  getCalendarDisplayDays,
  getCalendarWeekNumber,
  getDayKey,
  getMinutesIntoDay,
  isCalendarWeekend
} from "./calendar-utils.js";
import { buildCalendarWeekNumber } from "./calendar-header.js";
import {
  CALENDAR_MONTH_EVENT_VISIBLE_LIMIT,
  SORT_BEFORE,
  dayOptions
} from "./constants.js";

function formatMonthEventStart(start) {
  return formatEventStartTime(start)
    .replace(":00", "")
    .replace(/\s/g, "")
    .toLowerCase();
}

function getNodeTestId(node) {
  const attributeValue = node?.getAttribute?.("data-test-skedpal");
  if (attributeValue) {return attributeValue;}
  const attribute = node?.attributes?.["data-test-skedpal"];
  return typeof attribute === "string" ? attribute : attribute?.value || "";
}

function findFirstByTestId(node, testId) {
  if (getNodeTestId(node) === testId) {return node;}
  const children = Array.from(node?.children || []);
  for (const child of children) {
    const match = findFirstByTestId(child, testId);
    if (match) {return match;}
  }
  return null;
}

function buildWeekdayHeader(weekdays, showWeekNumbers) {
  const header = document.createElement("div");
  header.className = "calendar-month-weekdays";
  header.setAttribute("data-test-skedpal", "calendar-month-weekdays");
  if (showWeekNumbers) {
    const label = document.createElement("div");
    label.className = "calendar-month-weekday";
    label.textContent = "Week";
    label.setAttribute("data-test-skedpal", "calendar-month-week-number-heading");
    header.appendChild(label);
  }
  weekdays.forEach((day) => {
    const label = document.createElement("div");
    label.className = "calendar-month-weekday";
    label.textContent = day.label;
    label.setAttribute("data-test-skedpal", "calendar-month-weekday");
    header.appendChild(label);
  });
  return header;
}

function getMonthDayLabel(day) {
  if (day.getDate() === 1) {
    return day.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  return String(day.getDate());
}

function sortMonthEvents(events = []) {
  return [...events].sort((a, b) => {
    if (Boolean(a.allDay) !== Boolean(b.allDay)) {
      return a.allDay ? SORT_BEFORE : 1;
    }
    const startDelta = a.start.getTime() - b.start.getTime();
    if (startDelta !== 0) {return startDelta;}
    const endDelta = a.end.getTime() - b.end.getTime();
    if (endDelta !== 0) {return endDelta;}
    return String(a.title || "").localeCompare(String(b.title || ""));
  });
}

function getEventsForDay(events, dayStart) {
  const dayEnd = addCalendarDays(dayStart, 1);
  return sortMonthEvents(
    (events || []).filter((event) => event.end > dayStart && event.start < dayEnd)
  );
}

function buildMonthEventItem(event, dayStart) {
  const dayEnd = addCalendarDays(dayStart, 1);
  const eventStart = new Date(Math.max(event.start.getTime(), dayStart.getTime()));
  const eventEnd = new Date(Math.min(event.end.getTime(), dayEnd.getTime()));
  const startMinutes = getMinutesIntoDay(eventStart);
  const endMinutes = Math.max(startMinutes + 1, getMinutesIntoDay(eventEnd));
  return {
    event,
    eventStart,
    eventEnd,
    startMinutes,
    endMinutes,
    columnIndex: 0,
    columnCount: 1
  };
}

function resetMonthEventPosition(block) {
  block.style.top = "";
  block.style.left = "";
  block.style.right = "";
  block.style.width = "";
  block.style.height = "";
}

function buildMonthEventBlock(event, dayStart, timeMapColorById) {
  const item = buildMonthEventItem(event, dayStart);
  const block = event.allDay
    ? buildAllDayEventBlock(event, timeMapColorById)
    : buildCalendarEventBlock(item, timeMapColorById, { compactPattern: true });
  resetMonthEventPosition(block);
  block.classList.add("calendar-month-event");
  block.setAttribute("data-test-skedpal", "calendar-month-event");
  if (!event.allDay) {
    const dot = document.createElement("span");
    dot.className = "calendar-month-event-dot";
    dot.setAttribute("aria-hidden", "true");
    dot.setAttribute("data-test-skedpal", "calendar-month-event-dot");
    if (typeof block.prepend === "function") {
      block.prepend(dot);
    } else {
      block.appendChild(dot);
    }
    const time = findFirstByTestId(block, "calendar-event-time");
    if (time) {
      time.textContent = formatMonthEventStart(item.eventStart);
    }
  }
  return block;
}

function buildMonthOverflow(hiddenEvents, dayStart, timeMapColorById) {
  if (!hiddenEvents.length) {return null;}
  const details = document.createElement("details");
  details.className = "calendar-month-overflow";
  details.setAttribute("data-test-skedpal", "calendar-month-overflow");
  const summary = document.createElement("summary");
  summary.className = "calendar-month-overflow-trigger";
  summary.textContent = `${hiddenEvents.length} more`;
  summary.setAttribute("aria-label", `Show ${hiddenEvents.length} more events`);
  summary.setAttribute("data-test-skedpal", "calendar-month-overflow-trigger");
  details.appendChild(summary);
  const popover = document.createElement("div");
  popover.className = "calendar-month-overflow-popover";
  popover.setAttribute("data-test-skedpal", "calendar-month-overflow-popover");
  registerCalendarOverflowContent(details, popover, () =>
    hiddenEvents.map((event) => buildMonthEventBlock(event, dayStart, timeMapColorById))
  );
  details.appendChild(popover);
  return details;
}

function buildMonthDayCell(day, range, events, timeMapColorById) {
  const cell = document.createElement("div");
  const dayKey = getDayKey(day);
  const dayEvents = getEventsForDay(events, day);
  const isCurrentMonth = day.getMonth() === range.anchorMonth;
  cell.className = [
    "calendar-month-day",
    isCurrentMonth ? "" : "calendar-month-day--outside",
    dayKey === getDayKey(new Date()) ? "calendar-month-day--today" : ""
  ].filter(Boolean).join(" ");
  cell.dataset.day = dayKey;
  cell.setAttribute("data-test-skedpal", "calendar-month-day");
  const label = document.createElement("div");
  label.className = "calendar-month-day-label";
  label.textContent = getMonthDayLabel(day);
  label.setAttribute("data-test-skedpal", "calendar-month-day-label");
  cell.appendChild(label);
  const list = document.createElement("div");
  list.className = "calendar-month-events";
  list.setAttribute("data-test-skedpal", "calendar-month-events");
  dayEvents.slice(0, CALENDAR_MONTH_EVENT_VISIBLE_LIMIT).forEach((event) => {
    list.appendChild(buildMonthEventBlock(event, day, timeMapColorById));
  });
  const overflow = buildMonthOverflow(
    dayEvents.slice(CALENDAR_MONTH_EVENT_VISIBLE_LIMIT),
    day,
    timeMapColorById
  );
  if (overflow) {
    list.appendChild(overflow);
  }
  cell.appendChild(list);
  return cell;
}

export function renderCalendarMonthGrid(range, events, timeMapColorById, calendarGrid, options = {}) {
  if (!calendarGrid) {return;}
  const { showWeekends = true, showWeekNumbers = false, displayDays = getCalendarDisplayDays(range, showWeekends) } = options;
  const weekdays = showWeekends ? dayOptions : dayOptions.filter(({ value }) => !isCalendarWeekend(value));
  const columns = `${showWeekNumbers ? "var(--size-60px) " : ""}repeat(${weekdays.length}, minmax(0, 1fr))`;
  calendarGrid.innerHTML = "";
  const header = buildWeekdayHeader(weekdays, showWeekNumbers);
  header.style.gridTemplateColumns = columns;
  calendarGrid.appendChild(header);
  const days = document.createElement("div");
  days.className = "calendar-month-grid";
  days.setAttribute("data-test-skedpal", "calendar-month-grid");
  days.style.gridTemplateColumns = columns;
  displayDays.forEach((day, index) => {
    if (showWeekNumbers && index % weekdays.length === 0) {
      const weekNumber = buildCalendarWeekNumber(getCalendarWeekNumber(day));
      weekNumber.classList.add("calendar-month-week-number");
      days.appendChild(weekNumber);
    }
    days.appendChild(buildMonthDayCell(day, range, events, timeMapColorById));
  });
  calendarGrid.appendChild(days);
}
