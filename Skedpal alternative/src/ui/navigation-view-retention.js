import { CALENDAR_DEFAULT_VIEW_MODE, CALENDAR_SPLIT_VIEW_MODE } from "../core/constants.js";
import { domRefs, INACTIVE_VIEW_RELEASE_DELAY_MS, NINETY } from "./constants.js";
import { state } from "./state/page-state.js";
import { releaseCalendarFrame } from "./calendar.js";
import { releaseTaskList } from "./tasks/tasks-render.js";

const releaseTimers = new Map();
const viewports = new Map();

function syncViewRelease(view, visible, node, release) {
  const pending = releaseTimers.get(view);
  if (visible) {
    clearTimeout(pending);
    releaseTimers.delete(view);
  } else if (!pending && node?.childElementCount) {
    releaseTimers.set(view, setTimeout(function releaseInactiveView() {
      releaseTimers.delete(view);
      release();
    }, INACTIVE_VIEW_RELEASE_DELAY_MS));
  }
}

function syncViewRetention(view, split) {
  syncViewRelease("tasks", view === "tasks", domRefs.taskList, releaseTaskList);
  syncViewRelease("calendar", view === "calendar" || split, domRefs.calendarGrid, releaseCalendarFrame);
}

export function clearViewRetention() {
  releaseTimers.forEach((timer) => clearTimeout(timer));
  releaseTimers.clear();
  viewports.clear();
}

function rememberViewports(current, next, previousSplit, nextSplit) {
  if (typeof window === "undefined") {return;}
  if (current === "tasks" && next !== current) {
    viewports.set("tasks", {
      scrollTop: window.scrollY,
      zoomed: Boolean(state.zoomFilter)
    });
  }
  if (current === "calendar" && next !== current) {
    viewports.set("calendar", {
      scrollTop: window.scrollY,
      anchorDate: state.calendarAnchorDate.getTime(),
      viewMode: state.calendarViewMode
    });
  }
  if (previousSplit && !nextSplit && domRefs.calendarGrid) {
    viewports.set("split", {
      scrollTop: domRefs.calendarGrid.scrollTop,
      anchorDate: state.calendarAnchorDate.getTime()
    });
  }
}

function restoreViewScroll(view, viewport) {
  if (!Number.isFinite(viewport?.scrollTop) || typeof globalThis.window?.requestAnimationFrame !== "function") {
    return;
  }
  let frames = 0;
  let lastScrollTop = null;
  function restore() {
    const activeView = domRefs.appShell?.dataset.activeView;
    const split = view === "split";
    if (split ? domRefs.tasksCalendarSplitWrap?.dataset.split !== "true" : activeView !== view) {
      return;
    }
    const scroller = split ? domRefs.calendarGrid : document.scrollingElement;
    if (!scroller || (lastScrollTop !== null && Math.abs(scroller.scrollTop - lastScrollTop) > 1)) {
      return;
    }
    scroller.scrollTop = viewport.scrollTop;
    lastScrollTop = scroller.scrollTop;
    // Task sections are appended in batches after the first frame.
    if (view === "tasks" && lastScrollTop < viewport.scrollTop - 1 && ++frames < NINETY) {
      window.requestAnimationFrame(restore);
    }
  }
  window.requestAnimationFrame(restore);
}

function getCalendarViewportForEntry(current, next, currentSplit, nextSplit, options) {
  if (!options.updateUrl || !options.focusCalendar || options.calendarAnchorDate !== null) {return null;}
  if (next === "calendar" && current !== "calendar") {return viewports.get("calendar");}
  if (nextSplit && !currentSplit) {return viewports.get("split");}
  return null;
}

function restoreTaskViewport(current, next, { updateUrl, focusCalendar }) {
  if (!updateUrl || !focusCalendar || next !== "tasks" || current === next || state.zoomFilter) {return;}
  const viewport = viewports.get("tasks");
  if (viewport && !viewport.zoomed) {restoreViewScroll("tasks", viewport);}
}

export function prepareViewRetention(current, next, nextSplit, options) {
  const currentSplit = domRefs.tasksCalendarSplitWrap?.dataset?.split === "true";
  rememberViewports(current, next, currentSplit, nextSplit);
  syncViewRetention(next, nextSplit);
  const viewport = getCalendarViewportForEntry(current, next, currentSplit, nextSplit, options);
  const resetCalendarToNow = options.resetCalendarToNow && next === "calendar";
  const calendarMode = options.calendarViewMode ?? viewport?.viewMode;
  const isMonth = (calendarMode ?? (current === "calendar" ? state.calendarViewMode : null)) === "month";
  return {
    currentSplit,
    anchorDate: resetCalendarToNow ? Date.now() : options.calendarAnchorDate ?? viewport?.anchorDate,
    calendarMode: resetCalendarToNow && isMonth ? CALENDAR_DEFAULT_VIEW_MODE : calendarMode,
    shouldFocusCalendar: (shouldFocus) => shouldFocus && (resetCalendarToNow || !viewport),
    restore() {
      if (viewport && !resetCalendarToNow) {restoreViewScroll(nextSplit ? "split" : "calendar", viewport);}
      restoreTaskViewport(current, next, options);
    }
  };
}

export function syncCalendarViewModeForTarget(resolvedTarget, showCalendarSplit, restoredMode, currentView) {
  if (showCalendarSplit) {
    state.calendarViewMode = CALENDAR_SPLIT_VIEW_MODE;
  } else if (resolvedTarget === "calendar") {
    const defaultMode = currentView === "calendar" ? state.calendarViewMode : CALENDAR_DEFAULT_VIEW_MODE;
    state.calendarViewMode = restoredMode ?? defaultMode;
  }
}
