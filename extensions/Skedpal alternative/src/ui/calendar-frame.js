import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { getExternalEventsForRange } from "./calendar-external.js";
import { getScheduledEvents } from "./calendar-helpers.js";
import {
  HOUR_HEIGHT,
  buildEmptyState,
  renderCalendarGrid
} from "./calendar-render.js";
import { renderCalendarMonthGrid } from "./calendar-month-render.js";
import { updateCalendarTitle, updateViewToggle } from "./calendar-view-ui.js";
import { focusCalendarEvent } from "./calendar-task-focus.js";
import { getCalendarViewSettings } from "./calendar-view-menu.js";
import { addCalendarDays, getCalendarDisplayDays } from "./calendar-utils.js";
import { getDeletedCalendarEvents } from "./calendar-deleted-events.js";

export function buildCalendarRenderSignature(viewMode, range, splitVisible) {
  if (!range?.start || !range?.end) {
    return `${viewMode || "week"}::${splitVisible ? "split" : "full"}`;
  }
  return [
    viewMode || "week",
    range.start.toISOString(),
    range.end.toISOString(),
    splitVisible ? "split" : "full"
  ].join("::");
}

function buildCalendarEvents(tasks, viewMode, range) {
  const scheduledEvents = getScheduledEvents(tasks, range);
  const externalEvents = getExternalEventsForRange(range, viewMode);
  const deletedEvents = getCalendarViewSettings().showDeletedEvents
    ? getDeletedCalendarEvents(state.notificationActivityItems, externalEvents)
    : [];
  return [...scheduledEvents, ...externalEvents, ...deletedEvents].filter(
    (event) => event.end > range.start && event.start < range.end
  );
}

function buildTimeMapColorById() {
  return new Map(
    (state.tasksTimeMapsCache || [])
      .filter((timeMap) => timeMap?.id && timeMap?.color)
      .map((timeMap) => [timeMap.id, timeMap.color])
  );
}

function toCalendarEventIso(value) {
  return value instanceof Date ? value.toISOString() : String(value || "");
}

function buildCalendarEventSignaturePart(event) {
  const {
    source = "task",
    id = "",
    calendarId = "",
    taskId = "",
    occurrenceId = "",
    timeMapId = "",
    title = "",
    link = "",
    notes = "",
    calendarPattern = ""
  } = event || {};
  return [
    source,
    id,
    calendarId,
    taskId,
    occurrenceId,
    timeMapId,
    event.pinned ? "1" : "0",
    event.allDay ? "1" : "0",
    event.deleted ? "1" : "0",
    toCalendarEventIso(event.start),
    toCalendarEventIso(event.end),
    title,
    link,
    notes,
    calendarPattern
  ].join("::");
}

function buildEventSignature(events) {
  return events
    .map((event) => buildCalendarEventSignaturePart(event))
    .sort()
    .join("||");
}

function buildTimeMapSignature(timeMapColorById) {
  return [...timeMapColorById.entries()]
    .sort(([leftId], [rightId]) => String(leftId).localeCompare(String(rightId)))
    .map(([id, color]) => `${id}:${color}`)
    .join("||");
}

function buildHolidayDateSignature() {
  return (Array.isArray(state.settingsCache?.holidayDates)
    ? state.settingsCache.holidayDates
    : [])
    .map((dateKey) => String(dateKey || "").trim())
    .filter(Boolean)
    .sort()
    .join("||");
}

export function buildCalendarFrameData(tasks, viewMode, range) {
  const events = buildCalendarEvents(tasks, viewMode, range);
  const timeMapColorById = buildTimeMapColorById();
  const signature = [
    buildEventSignature(events),
    buildTimeMapSignature(timeMapColorById),
    buildHolidayDateSignature()
  ].join("##");
  return { events, timeMapColorById, signature };
}

export function buildCalendarFrameDataSignature(tasks, viewMode, range) {
  return buildCalendarFrameData(tasks, viewMode, range).signature;
}

export function renderCalendarFrame(tasks, viewMode, range, splitVisible, updateNowIndicator) {
  const frameData = buildCalendarFrameData(tasks, viewMode, range);
  const viewSettings = getCalendarViewSettings();
  const displayDays = getCalendarDisplayDays(range, viewSettings.showWeekends);
  const options = { ...viewSettings, displayDays };
  updateCalendarTitle(viewMode);
  updateViewToggle(viewMode);
  if (viewMode === "month") {
    renderCalendarMonthGrid(range, frameData.events, frameData.timeMapColorById, domRefs.calendarGrid, options);
  } else {
    renderCalendarGrid(range, frameData.events, frameData.timeMapColorById, domRefs.calendarGrid, {
      ...options,
      splitView: splitVisible,
      holidayDates: state.settingsCache?.holidayDates
    });
    updateNowIndicator();
  }
  if (state.calendarFocusTaskId) {
    focusCalendarEvent(state.calendarFocusTaskId, {
      behavior: state.calendarFocusBehavior || "auto",
      persist: false,
      allowWithoutScroll: true,
      occurrenceId: state.calendarFocusOccurrenceId || "",
      dateKey: state.calendarFocusDateKey || ""
    });
  }
  const hasVisibleEvents = displayDays.length === range.days
    ? frameData.events.length > 0
    : displayDays.some((day) => {
      const end = addCalendarDays(day, 1);
      return frameData.events.some((event) => event.end > day && event.start < end);
    });
  if (!hasVisibleEvents) {
    domRefs.calendarGrid?.appendChild(buildEmptyState());
  }
  return frameData.signature;
}

export { HOUR_HEIGHT };
