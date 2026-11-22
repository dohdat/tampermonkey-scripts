import { addCalendarDays, getDayKey } from "./calendar-utils.js";
import {
  buildDayEventLayout,
  getCalendarItemHorizontalLayout,
  getEventsOverlappingCalendarDay
} from "./calendar-layout.js";
import {
  CALENDAR_ALL_DAY_LABEL,
  CALENDAR_ALL_DAY_SPLIT_VISIBLE_LIMIT,
  CALENDAR_ALL_DAY_VISIBLE_LIMIT,
  CALENDAR_INLINE_EVENT_MAX_DURATION_MINUTES,
  HOURS_PER_DAY,
  REPORT_PRIORITY_RGB_VAR_BY_VALUE,
  MINUTES_PER_HOUR,
  ONE_TWENTY,
  TWENTY,
  TWELVE,
  TWO,
  caretDownIconSvg,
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
import { formatEventStartTime, formatEventTimeRange } from "./calendar-event-formatting.js";
import {
  buildCalendarEventStatusWrap,
  buildEventTitle,
  getEventTitleMeta,
  shouldShowFutureStartIndicator
} from "./calendar-event-title.js";
import { isOptimisticCreateEvent } from "./calendar-create-state.js";
import {
  applyCalendarEventDataset,
  applyCalendarEventStyles,
  setCalendarControlTooltip,
  setCalendarEventTitleTooltip
} from "./calendar-event-dom.js";
import { buildTaskDueReminderBadge } from "./tasks/task-card-summary.js";
import { isTaskChecklistCompletionBlocked } from "./tasks/task-checklist-title.js";
import {
  appendCalendarScheduleGroupRails,
  applyCalendarScheduleGroupBorderMerging
} from "./calendar-schedule-group-rails.js";
import { splitEventsForCalendar, layoutCalendarAllDayEvents } from "./calendar-all-day-events.js";
import { appendCollapsedExternalEventChip } from "./calendar-collapsed-event-chip.js";
import { setupAllDayOverflowDismissal } from "./calendar-all-day-overflow-dismissal.js";
export const HOUR_HEIGHT = ONE_TWENTY;
const allDayOverflowDismissalCleanups = new WeakMap();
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
  const rgbVar = REPORT_PRIORITY_RGB_VAR_BY_VALUE[priorityValue];
  return rgbVar ? buildOpaqueCalendarEventBackground(`rgb(var(${rgbVar}))`) : "";
}

function buildOpaqueCalendarEventBackground(color) {
  return color
    ? `color-mix(in srgb, ${color} ${TWELVE}%, var(--color-slate-800))`
    : "";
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
      backgroundColor: buildOpaqueCalendarEventBackground(colorHex),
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
    backgroundColor: buildOpaqueCalendarEventBackground(`rgb(var(${rgbVar}))`),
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
      borderColor: `rgb(var(${REPORT_PRIORITY_RGB_VAR_BY_VALUE[Number(event?.priority) || 0]}))`
    };
  }
  if (backgroundMode === "none") {
    return {
      backgroundColor: buildOpaqueCalendarEventBackground(themeColors.slate400),
      borderColor: themeColors.slate400
    };
  }
  const color = timeMapColorById?.get?.(event?.timeMapId || "");
  if (!color) {return null;}
  return {
    backgroundColor: buildOpaqueCalendarEventBackground(color),
    borderColor: color
  };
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
  const completionBlocked = isTaskChecklistCompletionBlocked(event);
  const tooltip = completionBlocked ? "Complete every checklist item first" : "Mark completed";
  const completeBtn = document.createElement("button");
  completeBtn.type = "button";
  completeBtn.className = "calendar-event-complete";
  setCalendarControlTooltip(completeBtn, tooltip);
  completeBtn.dataset.calendarEventComplete = "true";
  completeBtn.disabled = completionBlocked;
  completeBtn.setAttribute("aria-disabled", completionBlocked ? "true" : "false");
  completeBtn.setAttribute("aria-label", completionBlocked ? tooltip : `Complete ${event?.title || "task"}`);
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
  block.classList.add("calendar-event--future-start");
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

function appendCalendarEventTaskContent(block, title, time) {
  const row = document.createElement("div");
  row.className = "calendar-event-task-row";
  row.setAttribute("data-test-skedpal", "calendar-event-task-row");
  row.appendChild(title);
  row.appendChild(time);
  block.appendChild(row);
}

function isInlineTaskEvent(item, source) {
  return source === "task"
    && item.endMinutes - item.startMinutes <= CALENDAR_INLINE_EVENT_MAX_DURATION_MINUTES;
}

function buildCalendarEventTime(item, { dueReminderBadge, isInlineTask }) {
  const time = document.createElement("div");
  time.className = "calendar-event-time";
  time.textContent = isInlineTask
    ? formatEventStartTime(item.eventStart)
    : formatEventTimeRange(item.eventStart, item.eventEnd);
  time.setAttribute("data-test-skedpal", "calendar-event-time");
  if (dueReminderBadge) {
    time.appendChild(dueReminderBadge);
  }
  return time;
}

function appendCalendarEventContent(block, { event, isInlineTask, source, statusWrap, time, title }) {
  if (isInlineTask) {
    appendCalendarEventTaskContent(block, title, time);
    appendCalendarEventControls(block, { source, event, statusWrap });
    return;
  }
  block.appendChild(title);
  appendCalendarEventControls(block, { source, event, statusWrap });
  block.appendChild(time);
}

export function buildCalendarEventBlock(item, timeMapColorById) {
  const top = (item.startMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
  const height = Math.max(
    TWENTY,
    ((item.endMinutes - item.startMinutes) / MINUTES_PER_HOUR) * HOUR_HEIGHT
  );
  const block = document.createElement("div");
  block.className = "calendar-event";
  block.style.top = `${top}px`;
  block.style.height = `${height}px`;
  const horizontalLayout = getCalendarItemHorizontalLayout(item);
  block.style.left = horizontalLayout.left;
  block.style.right = horizontalLayout.right;
  if (horizontalLayout.width) {
    block.style.width = horizontalLayout.width;
  }
  const source = applyCalendarEventDataset(block, item);
  const isInlineTask = isInlineTaskEvent(item, source);
  const showFutureStartIndicator = shouldShowFutureStartIndicator(item.event, source);
  const styles = getCalendarEventStyles(item.event, timeMapColorById);
  applyCalendarEventStyles(block, styles);
  applyTaskCalendarEventClasses(block, item.event, source);
  if (isInlineTask) {
    block.classList.add("calendar-event--inline-task");
  }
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
  const time = buildCalendarEventTime(item, { dueReminderBadge, isInlineTask });
  appendCalendarEventContent(block, {
    event: item.event,
    isInlineTask,
    source,
    statusWrap,
    time,
    title
  });
  block.appendChild(buildResizeHandle());
  return block;
}

export function buildAllDayEventBlock(event, timeMapColorById) {
  const item = { event };
  const block = document.createElement("div");
  block.className = "calendar-event calendar-event--all-day";
  const source = applyCalendarEventDataset(block, item);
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
  if (event.collapsed) {
    appendCollapsedExternalEventChip(block, title, event);
  } else {
    block.appendChild(title);
  }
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

function buildAllDayRow(range, allDayEvents, timeMapColorById, options) {
  if (!Array.isArray(allDayEvents) || !allDayEvents.length) {return null;}
  const visibleLimit = getAllDayVisibleLimit(options);
  const { visible, hiddenByDay, visibleRows } = layoutCalendarAllDayEvents(range, allDayEvents, visibleLimit);
  if (!visible.length) {return null;}
  const row = document.createElement("div");
  row.className = "calendar-all-day-row";
  row.setAttribute("data-test-skedpal", "calendar-all-day-row");
  row.dataset.visibleLimit = String(visibleLimit);
  row.dataset.allDayCollapsed = String(options.allDayCollapsed);
  row.style.gridTemplateColumns = `var(--calendar-time-column-width, 90px) repeat(${range.days}, minmax(0, 1fr))`;
  const label = document.createElement("button");
  label.type = "button";
  label.className = "calendar-all-day-label";
  label.dataset.calendarAllDayToggle = "true";
  label.setAttribute("aria-expanded", String(!options.allDayCollapsed));
  label.setAttribute("data-test-skedpal", "calendar-all-day-label");
  label.innerHTML = caretDownIconSvg;
  const labelText = document.createElement("span");
  labelText.textContent = CALENDAR_ALL_DAY_LABEL;
  labelText.setAttribute("data-test-skedpal", "calendar-all-day-label-text");
  label.appendChild(labelText);
  row.appendChild(label);

  visible.forEach(({ event, start, end, lane }) => {
    const block = buildAllDayEventBlock(event, timeMapColorById);
    block.classList.add("calendar-all-day-span");
    block.style.gridColumn = `${start + TWO} / ${end + TWO}`;
    block.style.gridRow = String(lane + 1);
    row.appendChild(block);
  });
  hiddenByDay.forEach((hiddenEvents, index) => {
    const overflow = buildAllDayOverflow(hiddenEvents, timeMapColorById);
    if (!overflow) {return;}
    const col = document.createElement("div");
    col.className = "calendar-all-day-col";
    col.dataset.day = getDayKey(addCalendarDays(range.start, index));
    col.setAttribute("data-test-skedpal", "calendar-all-day-col");
    col.dataset.alignEnd = String(range.days > 1 && index === range.days - 1);
    col.style.gridColumn = String(index + TWO);
    col.style.gridRow = String(visibleRows + 1);
    col.appendChild(overflow);
    row.appendChild(col);
  });
  return row;
}

function buildCalendarDays(range, events, timeMapColorById) {
  const daysWrap = document.createElement("div");
  daysWrap.className = "calendar-days";
  daysWrap.setAttribute("data-test-skedpal", "calendar-days");
  daysWrap.style.gridTemplateColumns = `repeat(${range.days}, minmax(0, 1fr))`;
  for (let i = 0; i < range.days; i += 1) {
    const day = addCalendarDays(range.start, i);
    const dayKey = getDayKey(day);
    const col = document.createElement("div");
    col.className = "calendar-day-col";
    col.setAttribute("data-test-skedpal", "calendar-day-col");
    col.dataset.day = dayKey;
    const dayEvents = getEventsOverlappingCalendarDay(events, day);
    const layout = buildDayEventLayout(dayEvents, day);
    const blocksByItem = new Map();
    layout.forEach((item) => {
      const block = buildCalendarEventBlock(item, timeMapColorById);
      blocksByItem.set(item, block);
      col.appendChild(block);
    });
    applyCalendarScheduleGroupBorderMerging(col, layout, blocksByItem);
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
  allDayOverflowDismissalCleanups.get(calendarGrid)?.();
  allDayOverflowDismissalCleanups.delete(calendarGrid);
  calendarGrid.innerHTML = "";
  calendarGrid.style.setProperty("--calendar-hour-height", `${HOUR_HEIGHT}px`);
  const { timedEvents, allDayEvents } = splitEventsForCalendar(events);
  const header = options.splitView
    ? null
    : buildCalendarHeader(range, options);
  const allDayRow = buildAllDayRow(range, allDayEvents, timeMapColorById, {
    ...options,
    allDayCollapsed: calendarGrid.dataset.allDayCollapsed === "true"
  });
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
  allDayOverflowDismissalCleanups.set(
    calendarGrid,
    setupAllDayOverflowDismissal(calendarGrid)
  );
}

export function buildEmptyState() {
  const empty = document.createElement("div");
  empty.className = "calendar-empty";
  empty.textContent = "No scheduled tasks in this range.";
  empty.setAttribute("data-test-skedpal", "calendar-empty");
  return empty;
}
