import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { getExternalEventsForRange } from "./calendar-external.js";
import { getScheduledEvents } from "./calendar-helpers.js";
import {
  HOUR_HEIGHT,
  buildEmptyState,
  renderCalendarGrid
} from "./calendar-render.js";
import { updateCalendarTitle, updateViewToggle } from "./calendar-view-ui.js";
import { focusCalendarEvent } from "./calendar-task-focus.js";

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

export function renderCalendarFrame(tasks, viewMode, range, splitVisible, updateNowIndicator) {
  const scheduledEvents = getScheduledEvents(tasks);
  const externalEvents = getExternalEventsForRange(range, viewMode);
  const events = [...scheduledEvents, ...externalEvents].filter(
    (event) => event.end > range.start && event.start < range.end
  );
  const timeMapColorById = new Map(
    (state.tasksTimeMapsCache || [])
      .filter((timeMap) => timeMap?.id && timeMap?.color)
      .map((timeMap) => [timeMap.id, timeMap.color])
  );
  updateCalendarTitle(viewMode);
  updateViewToggle(viewMode);
  renderCalendarGrid(range, events, timeMapColorById, domRefs.calendarGrid, {
    splitView: splitVisible
  });
  updateNowIndicator();
  if (state.calendarFocusTaskId) {
    focusCalendarEvent(state.calendarFocusTaskId, {
      behavior: state.calendarFocusBehavior || "auto",
      persist: false,
      allowWithoutScroll: true,
      occurrenceId: state.calendarFocusOccurrenceId || "",
      dateKey: state.calendarFocusDateKey || ""
    });
  }
  if (!events.length) {
    domRefs.calendarGrid?.appendChild(buildEmptyState());
  }
}

export { HOUR_HEIGHT };
