import { getCalendarDisplayDays, getDayKey } from "./calendar-utils.js";
import {
  buildDayEventLayout,
  getCalendarItemHorizontalLayout,
  getEventsOverlappingCalendarDay
} from "./calendar-layout.js";
import {
  CALENDAR_INLINE_EVENT_MAX_DURATION_MINUTES,
  CALENDAR_VISIBLE_DAY_COUNT_PROPERTY,
  EIGHT,
  HOURS_PER_DAY,
  ICON_BUTTON_VARIANT_DEFAULT,
  MINUTES_PER_HOUR,
  ONE_TWENTY,
  SIXTEEN,
  TWENTY,
  TWO_FIFTY_FIVE,
  pinActiveIconSvg,
  pinIconSvg,
  checkboxBlockedIconSvg,
  checkboxCheckedIconSvg,
  checkboxIconSvg,
  streakIconSvg
} from "./constants.js";
import { GOOGLE_CALENDAR_EVENT_COLORS, SRGB_CONTRAST } from "../core/constants.js";
import { buildCalendarHeader } from "./calendar-header.js";
import { buildIconButton } from "./icon-button.js";
import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";
import { themeColors } from "./theme.js";
import { buildTintedCardBackground, getTaskBackgroundStyles } from "./task-background-styles.js";
import { state } from "./state/page-state.js";
import { applyCalendarEventAccessibility } from "./calendar-event-accessibility.js";
import { getCalendarPatternRemSize } from "./calendar-event-pattern.js";
import { formatCompactEventTimeRange, formatEventStartTime, formatEventTimeRange } from "./calendar-event-formatting.js";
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
import { buildAllDayRow, splitEventsForCalendar } from "./calendar-all-day-events.js";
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

function linearizeSrgbChannel(channel) {
  const srgb = channel / TWO_FIFTY_FIVE;
  return srgb <= SRGB_CONTRAST.linearThreshold
    ? srgb / SRGB_CONTRAST.linearDivisor
    : ((srgb + SRGB_CONTRAST.offset) / SRGB_CONTRAST.scale) ** SRGB_CONTRAST.exponent;
}

function getExternalEventForeground(colorHex) {
  const rgb = Number.parseInt(colorHex.slice(1), SIXTEEN);
  const luminance = linearizeSrgbChannel(rgb >> SIXTEEN) * SRGB_CONTRAST.redWeight +
    linearizeSrgbChannel((rgb >> EIGHT) & TWO_FIFTY_FIVE) * SRGB_CONTRAST.greenWeight +
    linearizeSrgbChannel(rgb & TWO_FIFTY_FIVE) * SRGB_CONTRAST.blueWeight;
  return luminance >= SRGB_CONTRAST.blackWhiteCrossover ? themeColors.black : themeColors.white;
}

function getExternalEventStyles(event, tintExternalFill) {
  const eventColor = GOOGLE_CALENDAR_EVENT_COLORS.find(({ id }) => id === event.colorId);
  const colorHex = eventColor?.hex ||
    getCachedCalendarColorHex(event.calendarId) ||
    normalizeHexColor(event.colorHex);
  if (colorHex) {
    return {
      backgroundColor: tintExternalFill ? buildTintedCardBackground(colorHex) : colorHex,
      borderColor: colorHex,
      color: colorHex,
      foregroundColor: tintExternalFill ? undefined : getExternalEventForeground(colorHex)
    };
  }
  const fallbackIndex = getPaletteIndex(
    String(event?.calendarId || event?.title || "external"),
    FALLBACK_EXTERNAL_RGB_VARS.length
  );
  const rgbVar = FALLBACK_EXTERNAL_RGB_VARS[fallbackIndex];
  return {
    backgroundColor: buildTintedCardBackground(`rgb(var(${rgbVar}))`),
    borderColor: `rgb(var(${rgbVar}))`,
    color: `rgb(var(${rgbVar}))`
  };
}

export function getCalendarEventStyles(event, timeMapColorById, { tintExternalFill = false } = {}) {
  if (event?.source === "external") {
    return getExternalEventStyles(event, tintExternalFill);
  }
  const timeMapColor = timeMapColorById?.get?.(event?.timeMapId || "");
  return getTaskBackgroundStyles(event?.priority, timeMapColor);
}

function formatHourLabel(hour) {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  return formatEventStartTime(d);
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
  return buildIconButton({
    label: "Delete from Google Calendar",
    preset: "delete",
    variant: ICON_BUTTON_VARIANT_DEFAULT,
    className: "calendar-event-delete",
    dataset: {
      calendarEventDelete: "true",
      eventId: event.id || "",
      calendarId: event.calendarId || "",
      eventTitle: event.title || ""
    },
    testId: "calendar-event-external-delete",
    iconTestId: "calendar-event-external-delete-icon",
    labelTestId: "calendar-event-external-delete-label"
  });
}

function buildCalendarCompleteHoverIcon(iconSvg) {
  const icon = document.createElement("span");
  icon.className = "calendar-event-complete__icon calendar-event-complete__icon--hover pointer-events-none";
  icon.setAttribute("data-test-skedpal", "calendar-event-complete-icon-hover");
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = iconSvg;
  return icon;
}

function buildCompleteButton(event) {
  const completionBlocked = isTaskChecklistCompletionBlocked(event);
  const tooltip = completionBlocked ? "Complete every checklist item first" : "Mark completed";
  const title = event?.title || "task";
  const completeBtn = buildIconButton({
    label: completionBlocked ? `Open checklist for ${title}` : `Complete ${title}`,
    iconSvg: checkboxIconSvg,
    className: "calendar-event-complete",
    dataset: {
      calendarEventComplete: "true",
      calendarEventCompletionBlocked: completionBlocked ? "true" : undefined
    },
    testId: "calendar-event-complete",
    iconTestId: "calendar-event-complete-icon-default",
    labelTestId: "calendar-event-complete-label"
  });
  setCalendarControlTooltip(completeBtn, tooltip);
  if (completionBlocked) {completeBtn.setAttribute("aria-haspopup", "dialog");}
  const [defaultIcon] = completeBtn.children;
  defaultIcon.classList.add("calendar-event-complete__icon", "calendar-event-complete__icon--default");
  defaultIcon.setAttribute("aria-hidden", "true");
  completeBtn.appendChild(
    buildCalendarCompleteHoverIcon(completionBlocked ? checkboxBlockedIconSvg : checkboxCheckedIconSvg)
  );
  return completeBtn;
}

function buildPinButton(event) {
  const pinBtn = document.createElement("button");
  pinBtn.type = "button";
  pinBtn.className = "calendar-event-pin";
  pinBtn.innerHTML = event?.pinned ? pinActiveIconSvg : pinIconSvg;
  setCalendarControlTooltip(
    pinBtn,
    event?.pinned ? "Keeps this time when rescheduling. Click to unpin." : "Pin task"
  );
  pinBtn.dataset.calendarEventPin = "true";
  pinBtn.setAttribute("aria-label", event?.pinned ? "Unpin task" : "Pin task");
  pinBtn.setAttribute("aria-pressed", event?.pinned ? "true" : "false");
  pinBtn.setAttribute("data-test-skedpal", "calendar-event-pin");
  if (event?.pinned) {
    pinBtn.classList.add("calendar-event-pin--active");
    const label = document.createElement("span");
    label.className = "calendar-event-pin-label";
    label.setAttribute("data-test-skedpal", "calendar-event-pin-label");
    label.textContent = "Pinned";
    pinBtn.appendChild(label);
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

function buildCalendarEventTime(item, { dueReminderBadge, isInlineEvent }) {
  const time = document.createElement("div");
  time.className = "calendar-event-time";
  const formatRange = item.event.source === "external" ? formatEventTimeRange : formatCompactEventTimeRange;
  time.textContent = isInlineEvent
    ? formatEventStartTime(item.eventStart)
    : formatRange(item.eventStart, item.eventEnd);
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

function appendDeletedEventContent(block, item, time) {
  const { fallbackTitle } = getEventTitleMeta(item);
  block.dataset.calendarDeleted = "true";
  block.classList.add("calendar-event--deleted");
  block.setAttribute("role", "group");
  block.setAttribute("aria-label", `Deleted event: ${fallbackTitle}`);
  setCalendarEventTitleTooltip(block, `Deleted: ${fallbackTitle}`);
  const title = buildEventTitle(item);
  if (item.event.collapsed) {
    appendCollapsedExternalEventChip(block, title, item.event);
    return;
  }
  block.appendChild(title);
  if (time) {block.appendChild(time);}
}

function applyCalendarEventPosition(block, item) {
  block.style.top = `${(item.startMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT}px`;
  const { left, right, width } = getCalendarItemHorizontalLayout(item);
  block.style.left = left;
  block.style.right = right;
  if (width) {block.style.width = width;}
}

export function buildCalendarEventBlock(item, timeMapColorById, { compactPattern = false, patternRemSize } = {}) {
  const height = Math.max(
    TWENTY,
    ((item.endMinutes - item.startMinutes) / MINUTES_PER_HOUR) * HOUR_HEIGHT
  );
  const block = document.createElement("div");
  block.className = "calendar-event";
  block.style.height = `${height}px`;
  applyCalendarEventPosition(block, item);
  const source = applyCalendarEventDataset(block, item, compactPattern ? undefined : height, patternRemSize);
  const isInlineEvent = item.endMinutes - item.startMinutes <= CALENDAR_INLINE_EVENT_MAX_DURATION_MINUTES;
  const isInlineTask = source === "task" && isInlineEvent;
  const showFutureStartIndicator = shouldShowFutureStartIndicator(item.event, source);
  const styles = getCalendarEventStyles(item.event, timeMapColorById);
  applyCalendarEventStyles(block, styles);
  applyTaskCalendarEventClasses(block, item.event, source);
  if (isInlineEvent) {
    block.classList.add(isInlineTask ? "calendar-event--inline-task" : "calendar-event--inline-external");
  }
  applyFutureStartVisualState(block, item.event, source);
  if (item.eventEnd < new Date()) {
    block.classList.add("calendar-event--past");
  }
  block.setAttribute("data-test-skedpal", "calendar-event");
  if (item.event.deleted) {
    appendDeletedEventContent(block, item, buildCalendarEventTime(item, { isInlineEvent }));
    return block;
  }
  applyCalendarEventAccessibility(block, item);
  const title = buildEventTitle(item);
  const dueReminderBadge = source === "task" ? buildCalendarDueReminderBadge(item.event) : null;
  setCalendarEventTitleTooltip(block, getEventTitleMeta(item).fallbackTitle);
  const track = source === "task" ? buildCalendarEventTrack(getRepeatStreak(item.event)) : null;
  const statusWrap = source === "task"
    ? buildCalendarEventStatusWrap({ showFutureStartIndicator, track })
    : null;
  const time = buildCalendarEventTime(item, { dueReminderBadge, isInlineEvent });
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
  if (event.deleted) {
    appendDeletedEventContent(block, item);
    return block;
  }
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

function buildCalendarDays(days, events, timeMapColorById, patternRemSize) {
  const eventOptions = { patternRemSize };
  const daysWrap = document.createElement("div");
  daysWrap.className = "calendar-days";
  daysWrap.setAttribute("data-test-skedpal", "calendar-days");
  daysWrap.style.gridTemplateColumns = `repeat(${days.length}, minmax(0, 1fr))`;
  for (const day of days) {
    const dayKey = getDayKey(day);
    const col = document.createElement("div");
    col.className = "calendar-day-col";
    col.setAttribute("data-test-skedpal", "calendar-day-col");
    col.dataset.day = dayKey;
    const dayEvents = getEventsOverlappingCalendarDay(events, day);
    const layout = buildDayEventLayout(dayEvents, day);
    const blocksByItem = new Map();
    layout.forEach((item) => {
      const block = buildCalendarEventBlock(item, timeMapColorById, eventOptions);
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
  const { timedEvents, allDayEvents } = splitEventsForCalendar(events);
  const patternRemSize = timedEvents.some(({ calendarPattern }) => calendarPattern)
    ? getCalendarPatternRemSize()
    : undefined;
  allDayOverflowDismissalCleanups.get(calendarGrid)?.();
  allDayOverflowDismissalCleanups.delete(calendarGrid);
  calendarGrid.innerHTML = "";
  calendarGrid.style.setProperty("--calendar-hour-height", `${HOUR_HEIGHT}px`);
  const header = options.splitView
    ? null
    : buildCalendarHeader(range, options);
  const allDayRow = buildAllDayRow(
    range,
    allDayEvents,
    { ...options, allDayCollapsed: calendarGrid.dataset.allDayCollapsed === "true" },
    (event) => buildAllDayEventBlock(event, timeMapColorById)
  );
  const body = document.createElement("div");
  body.className = "calendar-grid-body";
  body.setAttribute("data-test-skedpal", "calendar-grid-body");
  body.style.gridTemplateColumns = "var(--calendar-time-column-width, 90px) 1fr";
  const timeCol = buildCalendarTimeColumn();
  const displayDays = options.displayDays || getCalendarDisplayDays(range);
  calendarGrid.style.setProperty(CALENDAR_VISIBLE_DAY_COUNT_PROPERTY, String(displayDays.length));
  const daysWrap = buildCalendarDays(displayDays, timedEvents, timeMapColorById, patternRemSize);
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
