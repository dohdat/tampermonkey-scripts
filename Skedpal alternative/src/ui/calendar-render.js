import { addCalendarDays, getDayKey } from "./calendar-utils.js";
import { buildDayEventLayout } from "./calendar-layout.js";
import {
  CALENDAR_ALL_DAY_LABEL,
  CALENDAR_ALL_DAY_SPLIT_VISIBLE_LIMIT,
  CALENDAR_ALL_DAY_VISIBLE_LIMIT,
  EIGHT,
  FOUR,
  HOURS_PER_DAY,
  UI_PRIORITY_COLOR_HEX_BY_VALUE,
  MINUTES_PER_HOUR,
  ONE_TWENTY,
  OPACITY_TWENTY_TWO,
  SEVEN,
  SIXTEEN,
  TWENTY,
  TWO,
  TWO_FIFTY_FIVE,
  removeIconSvg,
  pinActiveIconSvg,
  pinIconSvg,
  checkboxCheckedIconSvg,
  checkboxIconSvg,
  streakIconSvg
} from "./constants.js";
import { buildCalendarHeader } from "./calendar-header.js";
import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";
import { themeColors } from "./theme.js";
import { state } from "./state/page-state.js";
import { applyCalendarEventAccessibility } from "./calendar-event-accessibility.js";
import { formatEventTimeRange } from "./calendar-event-formatting.js";
import {
  buildCalendarEventStatusWrap,
  buildEventTitle,
  getEventTitleMeta,
  shouldShowFutureStartIndicator
} from "./calendar-event-title.js";
import { isOptimisticCreateEvent } from "./calendar-create-state.js";
import { buildTaskDueReminderBadge } from "./tasks/task-card-summary.js";
import {
  appendCalendarScheduleGroupRails
} from "./calendar-schedule-group-rails.js";
export const HOUR_HEIGHT = ONE_TWENTY;
const EVENT_GUTTER = TWO;
const EVENT_EDGE_INSET = EIGHT;
const EVENT_OVERLAP_INSET = FOUR;
const FALLBACK_EXTERNAL_RGB_VARS = [
  "--color-blue-500-rgb",
  "--color-green-500-rgb",
  "--color-purple-500-rgb",
  "--color-red-400-rgb",
  "--color-amber-400-rgb",
  "--color-orange-500-rgb",
  "--color-teal-400-rgb",
  "--color-slate-400-rgb",
  "--color-blue-400-rgb",
  "--color-green-400-rgb",
  "--color-orange-400-rgb"
];

function resolveTaskBackgroundMode() {
  const mode = state.settingsCache?.taskBackgroundMode || "priority";
  if (mode === "priority" || mode === "timemap" || mode === "none") {
    return mode;
  }
  return "priority";
}

function resolvePriorityBackgroundColor(priorityValue) {
  const color = UI_PRIORITY_COLOR_HEX_BY_VALUE[priorityValue];
  return color ? `${color}1a` : "";
}

function getPaletteIndex(value, count) {
  if (!count) {return 0;}
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash + value.charCodeAt(i)) % count;
  }
  return hash;
}

function normalizeHexColor(value) {
  const hex = String(value || "").trim();
  if (!/^#([0-9a-f]{6})$/i.test(hex)) {return "";}
  return hex.toLowerCase();
}

function hexToRgba(hex, alpha = 1) {
  const normalized = normalizeHexColor(hex);
  if (!normalized) {return "";}
  const intVal = Number.parseInt(normalized.slice(1), SIXTEEN);
  const r = (intVal >> SIXTEEN) & TWO_FIFTY_FIVE;
  const g = (intVal >> EIGHT) & TWO_FIFTY_FIVE;
  const b = intVal & TWO_FIFTY_FIVE;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getCachedCalendarColorHex(calendarId) {
  if (!calendarId || !Array.isArray(state.googleCalendarListCache)) {return "";}
  const calendar = state.googleCalendarListCache.find((entry) => entry?.id === calendarId);
  return normalizeHexColor(calendar?.backgroundColor || "");
}

function getExternalEventStyles(event) {
  const colorHex = normalizeHexColor(event?.colorHex || "") ||
    getCachedCalendarColorHex(event?.calendarId || "");
  if (colorHex) {
    return {
      backgroundColor: hexToRgba(colorHex, OPACITY_TWENTY_TWO),
      borderColor: colorHex,
      color: colorHex
    };
  }
  const fallbackIndex = getPaletteIndex(
    String(event?.calendarId || event?.title || "external"),
    FALLBACK_EXTERNAL_RGB_VARS.length
  );
  const rgbVar = FALLBACK_EXTERNAL_RGB_VARS[fallbackIndex];
  return {
    backgroundColor: `rgba(var(${rgbVar}), .22)`,
    borderColor: `rgb(var(${rgbVar}))`,
    color: `rgb(var(${rgbVar}))`
  };
}

export function getCalendarEventStyles(event, timeMapColorById) {
  if (event?.source === "external") {
    return getExternalEventStyles(event);
  }
  const backgroundMode = resolveTaskBackgroundMode();
  if (backgroundMode === "priority") {
    const color = resolvePriorityBackgroundColor(Number(event?.priority) || 0);
    if (!color) {return null;}
    return {
      backgroundColor: color,
      borderColor: color.slice(0, SEVEN)
    };
  }
  if (backgroundMode === "none") {
    return {
      backgroundColor: `${themeColors.slate400}1a`,
      borderColor: themeColors.slate400
    };
  }
  const color = timeMapColorById?.get?.(event?.timeMapId || "");
  if (!color) {return null;}
  return {
    backgroundColor: `${color}1a`,
    borderColor: color
  };
}

function applyCalendarEventStyles(block, styles) {
  if (!styles) {return;}
  block.style.backgroundColor = styles.backgroundColor;
  block.style.borderColor = styles.borderColor;
  block.style.setProperty?.("--calendar-event-accent-color", styles.borderColor);
  block.style["--calendar-event-accent-color"] = styles.borderColor;
}

function isAllDayExternalEvent(event) {
  return event?.source === "external" && Boolean(event?.allDay);
}

function formatHourLabel(hour) {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function buildCalendarTimeColumn() {
  const timeCol = document.createElement("div");
  timeCol.className = "calendar-time-col";
  timeCol.setAttribute("data-test-skedpal", "calendar-time-col");
  for (let hour = 0; hour < HOURS_PER_DAY; hour += 1) {
    const label = document.createElement("div");
    label.className = "calendar-time-label";
    label.textContent = formatHourLabel(hour);
    label.setAttribute("data-test-skedpal", "calendar-time-label");
    timeCol.appendChild(label);
  }
  return timeCol;
}

function applyTaskEventDataset(block, event) {
  block.dataset.eventTaskId = event.taskId;
  block.dataset.eventOccurrenceId = event.occurrenceId || "";
  block.dataset.eventTimeMapId = event.timeMapId || "";
  block.dataset.eventScheduleGroupId = event.scheduleGroupId || "";
  block.dataset.eventScheduleGroupName = event.scheduleGroupName || "";
  block.dataset.eventStart = event.start.toISOString();
  block.dataset.eventEnd = event.end.toISOString();
  block.dataset.eventInstanceIndex = String(event.instanceIndex);
  block.dataset.eventPinned = event.pinned ? "true" : "false";
}

function applyExternalEventDataset(block, event) {
  block.classList.add("calendar-event--external");
  block.dataset.eventPinned = "false";
  block.dataset.eventExternalId = event.id || "";
  block.dataset.eventCalendarId = event.calendarId || "";
  block.dataset.eventTitle = event.title || "";
  block.dataset.eventLink = event.link || "";
  block.dataset.eventStart = event.start.toISOString();
  block.dataset.eventEnd = event.end.toISOString();
  block.dataset.eventPendingCreate = isOptimisticCreateEvent(event) ? "true" : "false";
}

function applyEventDataset(block, item) {
  const source = item.event.source || "task";
  block.dataset.eventSource = source;
  block.dataset.eventAllDay = item.event.allDay ? "true" : "false";
  if (source === "task") {
    applyTaskEventDataset(block, item.event);
    return source;
  }
  applyExternalEventDataset(block, item.event);
  return source;
}

function setCalendarControlTooltip(control, text) {
  if (!control) {return;}
  control.removeAttribute?.("title");
  control.setAttribute("data-skedpal-tooltip", text);
}

function setCalendarEventTitleTooltip(block, text) {
  if (!block) {return;}
  block.removeAttribute?.("title");
  block.setAttribute("data-skedpal-tooltip", text);
  block.setAttribute(
    "data-skedpal-tooltip-overflow-target",
    '[data-test-skedpal="calendar-event-title"]'
  );
}

function buildExternalDeleteButton(event) {
  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "calendar-event-delete title-icon-btn--delete";
  deleteBtn.innerHTML = removeIconSvg;
  setCalendarControlTooltip(deleteBtn, "Delete from Google Calendar");
  deleteBtn.dataset.calendarEventDelete = "true";
  deleteBtn.dataset.eventId = event.id || "";
  deleteBtn.dataset.calendarId = event.calendarId || "";
  deleteBtn.dataset.eventTitle = event.title || "";
  deleteBtn.setAttribute("aria-label", "Delete from Google Calendar");
  deleteBtn.setAttribute("data-test-skedpal", "calendar-event-external-delete");
  return deleteBtn;
}

function buildCalendarCompleteIcon(testId, iconSvg, extraClass = "") {
  const icon = document.createElement("span");
  icon.className = `calendar-event-complete__icon ${extraClass}`.trim();
  icon.setAttribute("data-test-skedpal", testId);
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = iconSvg;
  return icon;
}

function buildCompleteButton(event) {
  const completeBtn = document.createElement("button");
  completeBtn.type = "button";
  completeBtn.className = "calendar-event-complete";
  setCalendarControlTooltip(completeBtn, "Mark completed");
  completeBtn.dataset.calendarEventComplete = "true";
  completeBtn.setAttribute("aria-label", `Complete ${event?.title || "task"}`);
  completeBtn.setAttribute("data-test-skedpal", "calendar-event-complete");
  completeBtn.appendChild(
    buildCalendarCompleteIcon(
      "calendar-event-complete-icon-default",
      checkboxIconSvg,
      "calendar-event-complete__icon--default"
    )
  );
  completeBtn.appendChild(
    buildCalendarCompleteIcon(
      "calendar-event-complete-icon-hover",
      checkboxCheckedIconSvg,
      "calendar-event-complete__icon--hover"
    )
  );
  return completeBtn;
}

function buildPinButton(event) {
  const pinBtn = document.createElement("button");
  pinBtn.type = "button";
  pinBtn.className = "calendar-event-pin";
  pinBtn.innerHTML = event?.pinned ? pinActiveIconSvg : pinIconSvg;
  setCalendarControlTooltip(pinBtn, event?.pinned ? "Unpin task" : "Pin task");
  pinBtn.dataset.calendarEventPin = "true";
  pinBtn.setAttribute("aria-label", event?.pinned ? "Unpin task" : "Pin task");
  pinBtn.setAttribute("aria-pressed", event?.pinned ? "true" : "false");
  pinBtn.setAttribute("data-test-skedpal", "calendar-event-pin");
  if (event?.pinned) {
    pinBtn.classList.add("calendar-event-pin--active");
  }
  return pinBtn;
}

function buildPinRibbon(event) {
  const ribbon = document.createElement("div");
  ribbon.className = "calendar-event-pin-ribbon";
  ribbon.setAttribute("data-test-skedpal", "calendar-event-pin-ribbon");
  if (event?.pinned) {
    ribbon.classList.add("calendar-event-pin-ribbon--active");
  }
  ribbon.appendChild(buildPinButton(event));
  return ribbon;
}

function buildResizeHandle() {
  const handle = document.createElement("div");
  handle.className = "calendar-event-resize-handle";
  handle.dataset.calendarEventResize = "true";
  handle.setAttribute("data-test-skedpal", "calendar-event-resize-handle");
  return handle;
}

function buildCalendarEventTrackTitle(streak) {
  if (!streak?.current) {return "";}
  if (streak.isLastChance) {
    return `Current ${streak.current}. Last chance.`;
  }
  if (streak.isAtRisk) {
    return `Current ${streak.current}. At risk.`;
  }
  if (streak.hasOpenCycle && streak.dueAt) {
    return `Current ${streak.current}. Due ${new Date(streak.dueAt).toLocaleDateString()}.`;
  }
  return `Current ${streak.current}.`;
}

function buildCalendarEventTrack(streak) {
  if (!streak?.shouldDisplay || !streak?.current) {return null;}
  const badge = document.createElement("div");
  badge.className = "calendar-event-streak";
  badge.setAttribute("data-test-skedpal", "calendar-event-streak");
  badge.title = buildCalendarEventTrackTitle(streak);
  badge.style.display = "inline-flex";
  badge.style.alignItems = "center";
  badge.style.gap = "0.2rem";
  badge.style.marginTop = "0.15rem";
  badge.style.fontSize = "11px";
  badge.style.fontWeight = "600";
  badge.style.lineHeight = "1";
  badge.style.color = streak.isLastChance ? themeColors.red400 : themeColors.amber400;

  const icon = document.createElement("span");
  icon.setAttribute("data-test-skedpal", "calendar-event-streak-icon");
  icon.innerHTML = streakIconSvg;

  const value = document.createElement("span");
  value.setAttribute("data-test-skedpal", "calendar-event-streak-value");
  value.textContent = String(streak.current);

  badge.appendChild(icon);
  badge.appendChild(value);
  return badge;
}

function buildCalendarDueReminderBadge(event) {
  const badge = buildTaskDueReminderBadge(event);
  if (!badge) {return null;}
  badge.classList.add("calendar-event-due-reminder");
  badge.setAttribute("data-test-skedpal", "calendar-event-due-reminder");
  badge.children[0]?.setAttribute("data-test-skedpal", "calendar-event-due-reminder-dot");
  badge.children[1]?.setAttribute("data-test-skedpal", "calendar-event-due-reminder-label");
  return badge;
}

function getScheduleGroupName(event) {
  const groupId = String(event?.scheduleGroupId || "").trim();
  const groupName = String(event?.scheduleGroupName || "").trim();
  if (!groupId || !groupName) {return "";}
  return groupName;
}

function applyFutureStartVisualState(block, event, source) {
  if (!shouldShowFutureStartIndicator(event, source)) {return;}
  block.classList.add("opacity-60");
}

function applyTaskCalendarEventClasses(block, event, source) {
  if (source !== "task") {return;}
  block.classList.add("calendar-event--task");
  block.classList.add("calendar-event--pinnable");
  if (getScheduleGroupName(event)) {
    block.classList.add("calendar-event--grouped");
  }
  if (event.pinned) {
    block.classList.add("calendar-event--pinned");
  }
}

function appendCalendarEventControls(block, { source, event, statusWrap }) {
  if (source === "external") {
    if (isOptimisticCreateEvent(event)) {return;}
    block.appendChild(buildExternalDeleteButton(event));
    return;
  }
  block.appendChild(buildCompleteButton(event));
  if (statusWrap) {
    block.appendChild(statusWrap);
  }
  block.appendChild(buildPinRibbon(event));
}

function buildCalendarEventBlock(item, timeMapColorById) {
  const top = (item.startMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
  const height = Math.max(
    TWENTY,
    ((item.endMinutes - item.startMinutes) / MINUTES_PER_HOUR) * HOUR_HEIGHT
  );
  const block = document.createElement("div");
  block.className = "calendar-event";
  block.style.top = `${top}px`;
  block.style.height = `${height}px`;
  if (item.columnCount > 1) {
    const inset = EVENT_OVERLAP_INSET;
    const totalGutter = EVENT_GUTTER * (item.columnCount - 1);
    block.style.width = `calc((100% - ${totalGutter}px) / ${item.columnCount} - ${inset * TWO}px)`;
    block.style.left = `calc(${item.columnIndex} * ((100% - ${totalGutter}px) / ${item.columnCount}) + ${item.columnIndex * EVENT_GUTTER}px + ${inset}px)`;
    block.style.right = "auto";
  } else {
    block.style.left = `${EVENT_EDGE_INSET}px`;
    block.style.right = `${EVENT_EDGE_INSET}px`;
  }
  const source = applyEventDataset(block, item);
  const showFutureStartIndicator = shouldShowFutureStartIndicator(item.event, source);
  const styles = getCalendarEventStyles(item.event, timeMapColorById);
  applyCalendarEventStyles(block, styles);
  applyTaskCalendarEventClasses(block, item.event, source);
  applyFutureStartVisualState(block, item.event, source);
  if (item.eventEnd < new Date()) {
    block.classList.add("calendar-event--past");
  }
  block.setAttribute("data-test-skedpal", "calendar-event");
  applyCalendarEventAccessibility(block, item);
  const title = buildEventTitle(item);
  const dueReminderBadge = source === "task" ? buildCalendarDueReminderBadge(item.event) : null;
  setCalendarEventTitleTooltip(block, getEventTitleMeta(item).fallbackTitle);
  const track = source === "task" ? buildCalendarEventTrack(getRepeatStreak(item.event)) : null;
  const statusWrap = source === "task"
    ? buildCalendarEventStatusWrap({ showFutureStartIndicator, track })
    : null;
  const time = document.createElement("div");
  time.className = "calendar-event-time";
  time.textContent = formatEventTimeRange(item.eventStart, item.eventEnd);
  time.setAttribute("data-test-skedpal", "calendar-event-time");
  if (dueReminderBadge) {
    time.appendChild(dueReminderBadge);
  }
  block.appendChild(title);
  appendCalendarEventControls(block, { source, event: item.event, statusWrap });
  block.appendChild(time);
  block.appendChild(buildResizeHandle());
  return block;
}

function splitEventsForCalendar(events = []) {
  const timedEvents = [];
  const allDayEvents = [];
  (events || []).forEach((event) => {
    if (isAllDayExternalEvent(event)) {
      allDayEvents.push(event);
      return;
    }
    timedEvents.push(event);
  });
  return { timedEvents, allDayEvents };
}

function sortAllDayEvents(events = []) {
  return [...events].sort((a, b) => {
    const startDelta = a.start.getTime() - b.start.getTime();
    if (startDelta !== 0) {return startDelta;}
    return String(a.title || "").localeCompare(String(b.title || ""));
  });
}

function buildAllDayEventBlock(event, timeMapColorById) {
  const item = { event };
  const block = document.createElement("div");
  block.className = "calendar-event calendar-event--all-day";
  const source = applyEventDataset(block, item);
  const styles = getCalendarEventStyles(event, timeMapColorById);
  applyCalendarEventStyles(block, styles);
  if (event.end < new Date()) {
    block.classList.add("calendar-event--past");
  }
  applyFutureStartVisualState(block, event, source);
  block.setAttribute("data-test-skedpal", "calendar-event");
  applyCalendarEventAccessibility(block, item, { allDay: true });
  const title = buildEventTitle(item);
  setCalendarEventTitleTooltip(block, getEventTitleMeta(item).fallbackTitle);
  block.appendChild(title);
  if (source === "external") {
    block.appendChild(buildExternalDeleteButton(event));
  }
  return block;
}

function getAllDayVisibleLimit(options = {}) {
  return options.splitView ? CALENDAR_ALL_DAY_SPLIT_VISIBLE_LIMIT : CALENDAR_ALL_DAY_VISIBLE_LIMIT;
}

function buildAllDayOverflow(hiddenEvents, timeMapColorById) {
  const hiddenCount = hiddenEvents.length;
  if (hiddenCount <= 0) {return null;}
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
  hiddenEvents.forEach((event) => {
    const block = buildAllDayEventBlock(event, timeMapColorById);
    block.classList.add("calendar-event--all-day-overflow-item");
    popover.appendChild(block);
  });
  details.appendChild(popover);
  return details;
}

function buildAllDayRow(range, allDayEvents, timeMapColorById, options = {}) {
  if (!Array.isArray(allDayEvents) || !allDayEvents.length) {return null;}
  const visibleLimit = getAllDayVisibleLimit(options);
  const row = document.createElement("div");
  row.className = "calendar-all-day-row";
  row.setAttribute("data-test-skedpal", "calendar-all-day-row");
  row.dataset.visibleLimit = String(visibleLimit);
  row.style.gridTemplateColumns = `var(--calendar-time-column-width, 90px) repeat(${range.days}, minmax(0, 1fr))`;
  const label = document.createElement("div");
  label.className = "calendar-all-day-label";
  label.textContent = CALENDAR_ALL_DAY_LABEL;
  label.setAttribute("data-test-skedpal", "calendar-all-day-label");
  row.appendChild(label);
  for (let i = 0; i < range.days; i += 1) {
    const dayStart = addCalendarDays(range.start, i);
    const dayEnd = addCalendarDays(dayStart, 1);
    const dayKey = getDayKey(dayStart);
    const col = document.createElement("div");
    col.className = "calendar-all-day-col";
    col.dataset.day = dayKey;
    col.setAttribute("data-test-skedpal", "calendar-all-day-col");
    const dayEvents = sortAllDayEvents(
      allDayEvents.filter((event) => event.end > dayStart && event.start < dayEnd)
    );
    dayEvents.slice(0, visibleLimit).forEach((event) => {
      col.appendChild(buildAllDayEventBlock(event, timeMapColorById));
    });
    const overflow = buildAllDayOverflow(dayEvents.slice(visibleLimit), timeMapColorById);
    if (overflow) {
      col.appendChild(overflow);
    }
    row.appendChild(col);
  }
  return row;
}

function buildCalendarDays(range, events, timeMapColorById) {
  const daysWrap = document.createElement("div");
  daysWrap.className = "calendar-days";
  daysWrap.setAttribute("data-test-skedpal", "calendar-days");
  daysWrap.style.gridTemplateColumns = `repeat(${range.days}, minmax(0, 1fr))`;
  const eventsByDay = new Map();
  events.forEach((event) => {
    const key = getDayKey(event.start);
    if (!eventsByDay.has(key)) {eventsByDay.set(key, []);}
    eventsByDay.get(key).push(event);
  });
  for (let i = 0; i < range.days; i += 1) {
    const day = addCalendarDays(range.start, i);
    const dayKey = getDayKey(day);
    const col = document.createElement("div");
    col.className = "calendar-day-col";
    col.setAttribute("data-test-skedpal", "calendar-day-col");
    col.dataset.day = dayKey;
    const dayEvents = eventsByDay.get(dayKey) || [];
    const layout = buildDayEventLayout(dayEvents, day);
    layout.forEach((item) => {
      const block = buildCalendarEventBlock(item, timeMapColorById);
      col.appendChild(block);
    });
    appendCalendarScheduleGroupRails(col, layout);
    daysWrap.appendChild(col);
  }
  return daysWrap;
}

function buildCalendarStickyHeader(header, allDayRow) {
  if (!header) {return null;}
  const stickyHeader = document.createElement("div");
  stickyHeader.className = "calendar-sticky-header";
  stickyHeader.setAttribute("data-test-skedpal", "calendar-sticky-header");
  stickyHeader.appendChild(header);
  if (allDayRow) {
    stickyHeader.appendChild(allDayRow);
  }
  return stickyHeader;
}

export function renderCalendarGrid(range, events, timeMapColorById, calendarGrid, options = {}) {
  if (!calendarGrid) {return;}
  calendarGrid.innerHTML = "";
  calendarGrid.style.setProperty("--calendar-hour-height", `${HOUR_HEIGHT}px`);
  const { timedEvents, allDayEvents } = splitEventsForCalendar(events);
  const header = options.splitView
    ? null
    : buildCalendarHeader(range, options);
  const allDayRow = buildAllDayRow(range, allDayEvents, timeMapColorById, options);
  const body = document.createElement("div");
  body.className = "calendar-grid-body";
  body.setAttribute("data-test-skedpal", "calendar-grid-body");
  body.style.gridTemplateColumns = "var(--calendar-time-column-width, 90px) 1fr";
  const timeCol = buildCalendarTimeColumn();
  const daysWrap = buildCalendarDays(range, timedEvents, timeMapColorById);
  body.appendChild(timeCol);
  body.appendChild(daysWrap);
  const stickyHeader = buildCalendarStickyHeader(header, allDayRow);
  if (stickyHeader) {
    calendarGrid.appendChild(stickyHeader);
  } else if (allDayRow) {
    calendarGrid.appendChild(allDayRow);
  }
  calendarGrid.appendChild(body);
}

export function buildEmptyState() {
  const empty = document.createElement("div");
  empty.className = "calendar-empty";
  empty.textContent = "No scheduled tasks in this range.";
  empty.setAttribute("data-test-skedpal", "calendar-empty");
  return empty;
}
