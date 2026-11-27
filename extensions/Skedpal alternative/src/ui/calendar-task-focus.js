import { TWO_THOUSAND_FIVE_HUNDRED, domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { clearCalendarEventFocus, focusCalendarEventBlock } from "./calendar-focus.js";
import { getLocalDateKey } from "./utils.js";

function clearFocusTimer() {
  if (!state.calendarFocusClearTimer) {return;}
  if (typeof window !== "undefined" && typeof window.clearTimeout === "function") {
    window.clearTimeout(state.calendarFocusClearTimer);
  }
  state.calendarFocusClearTimer = null;
}

function clearPersistedCalendarFocus() {
  clearFocusTimer();
  state.calendarFocusTaskId = "";
  state.calendarFocusOccurrenceId = "";
  state.calendarFocusDateKey = "";
  state.calendarFocusBehavior = "auto";
}

function shouldAutoClearFocus(autoClearMs) {
  return (
    autoClearMs > 0 &&
    typeof window !== "undefined" &&
    typeof window.setTimeout === "function"
  );
}

function persistCalendarFocus(taskId, behavior, autoClearMs, occurrenceId = "", dateKey = "") {
  if (!taskId) {
    clearPersistedCalendarFocus();
    return;
  }
  clearFocusTimer();
  state.calendarFocusTaskId = taskId;
  state.calendarFocusOccurrenceId = occurrenceId || "";
  state.calendarFocusDateKey = dateKey || "";
  state.calendarFocusBehavior = behavior || "auto";
  if (!shouldAutoClearFocus(autoClearMs)) {return;}
  state.calendarFocusClearTimer = window.setTimeout(() => {
    clearPersistedCalendarFocus();
  }, autoClearMs);
}

function resolveTaskEventBlocks(calendarGrid, taskId) {
  return [...calendarGrid.querySelectorAll(`[data-event-task-id="${taskId}"]`)];
}

function matchEventBlockByOccurrenceId(blocks, occurrenceId) {
  if (!occurrenceId) {return null;}
  return blocks.find((block) => (block.dataset?.eventOccurrenceId || "") === occurrenceId) || null;
}

function matchEventBlockByDateKey(blocks, dateKey) {
  if (!dateKey) {return null;}
  return (
    blocks.find((block) => getLocalDateKey(block.dataset?.eventStart || "") === dateKey) || null
  );
}

function resolveCalendarGrid() {
  return domRefs.calendarGrid || document.getElementById("calendar-grid");
}

function resolveEventBlock(calendarGrid, taskId, occurrenceId, dateKey) {
  const eventBlocks = resolveTaskEventBlocks(calendarGrid, taskId);
  if (!eventBlocks.length) {return null;}
  return (
    matchEventBlockByOccurrenceId(eventBlocks, occurrenceId) ||
    matchEventBlockByDateKey(eventBlocks, dateKey) ||
    (occurrenceId || dateKey ? null : eventBlocks[0] || null)
  );
}

export function focusCalendarEvent(taskId, options = {}) {
  const {
    behavior = "auto",
    persist = true,
    autoClearMs = TWO_THOUSAND_FIVE_HUNDRED,
    allowWithoutScroll = false,
    occurrenceId = "",
    dateKey = ""
  } = options;
  if (!taskId) {return false;}
  const calendarGrid = resolveCalendarGrid();
  if (!calendarGrid) {return false;}
  clearCalendarEventFocus(calendarGrid);
  const eventBlock = resolveEventBlock(calendarGrid, taskId, occurrenceId, dateKey);
  if (!eventBlock) {return false;}
  focusCalendarEventBlock(eventBlock, { autoClearMs, pulse: true });
  if (persist) {
    persistCalendarFocus(taskId, behavior, autoClearMs, occurrenceId, dateKey);
  }
  if (typeof eventBlock.scrollIntoView === "function") {
    eventBlock.scrollIntoView({ block: "center", inline: "nearest", behavior });
    return true;
  }
  return allowWithoutScroll;
}
