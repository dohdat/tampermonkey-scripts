import { CALENDAR_SCROLL_PERFORMANCE_DEBOUNCE_MS } from "./constants.js";

let calendarScrollIdleTimer = null, calendarScrollPerformanceGrid = null;
let calendarScrollPerformanceTarget = null;

function getTimerTarget() {
  if (typeof window !== "undefined") {
    return window;
  }
  return globalThis;
}

function clearCalendarScrollIdleTimer() {
  if (!calendarScrollIdleTimer) {return;}
  const timerTarget = getTimerTarget();
  const clearTimer = timerTarget.clearTimeout || globalThis.clearTimeout;
  clearTimer?.(calendarScrollIdleTimer);
  calendarScrollIdleTimer = null;
}

function setCalendarScrollingState(isScrolling, calendarGrid = calendarScrollPerformanceGrid) {
  if (!calendarGrid?.dataset) {return;}
  if (isScrolling) {
    calendarGrid.dataset.calendarScrolling = "true";
    return;
  }
  delete calendarGrid.dataset.calendarScrolling;
}

function handleCalendarScrollIdle() {
  calendarScrollIdleTimer = null;
  setCalendarScrollingState(false);
}

function handleCalendarGridScroll() {
  setCalendarScrollingState(true);
  clearCalendarScrollIdleTimer();
  const timerTarget = getTimerTarget();
  const scheduleTimer = timerTarget.setTimeout || globalThis.setTimeout;
  if (typeof scheduleTimer !== "function") {return;}
  calendarScrollIdleTimer = scheduleTimer(
    handleCalendarScrollIdle,
    CALENDAR_SCROLL_PERFORMANCE_DEBOUNCE_MS
  );
}

export function cleanupCalendarScrollPerformanceHandlers() {
  const trackedGrid = calendarScrollPerformanceGrid;
  const trackedTarget = calendarScrollPerformanceTarget;
  if (trackedTarget?.removeEventListener) {
    trackedTarget.removeEventListener("scroll", handleCalendarGridScroll);
  }
  calendarScrollPerformanceGrid = null;
  calendarScrollPerformanceTarget = null;
  clearCalendarScrollIdleTimer();
  setCalendarScrollingState(false, trackedGrid);
}

export function ensureCalendarScrollPerformanceHandlers(calendarGrid, scrollTarget = calendarGrid) {
  if (!calendarGrid?.dataset || !scrollTarget?.addEventListener) {return;}
  if (
    calendarScrollPerformanceGrid === calendarGrid &&
    calendarScrollPerformanceTarget === scrollTarget
  ) {return;}
  cleanupCalendarScrollPerformanceHandlers();
  scrollTarget.addEventListener("scroll", handleCalendarGridScroll, { passive: true });
  calendarScrollPerformanceGrid = calendarGrid;
  calendarScrollPerformanceTarget = scrollTarget;
}
