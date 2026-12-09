import { state } from "./state/page-state.js";
import { CALENDAR_EVENT_MODAL_NAVIGATION_EVENT, TASK_NAVIGATION_HISTORY_LIMIT } from "./constants.js";

export function dismissCalendarEventModalForNavigation() {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") {return;}
  window.dispatchEvent(new Event(CALENDAR_EVENT_MODAL_NAVIGATION_EVENT));
}

export function getActiveViewId(views = []) {
  const activeView = views.find((view) => !view?.classList?.contains?.("hidden"));
  return activeView?.id || "";
}

export function shouldResetScroll(previousView, nextView) {
  return previousView === "calendar" && nextView === "tasks";
}

export function shouldReplayViewAnimation(currentView, nextView, targetWasVisible, targetIsVisible) {
  // Calendar entry from Tasks already switches the CSS animation name.
  if (currentView === "tasks" && nextView === "calendar") {return false;}
  return Boolean(
    currentView &&
    currentView !== nextView &&
    targetWasVisible &&
    targetIsVisible
  );
}

export function resolveCalendarEntryAnimation(currentView, nextView, fromTaskZoom) {
  if (currentView !== "tasks" || nextView !== "calendar") {return null;}
  return fromTaskZoom ? "calendar-from-zoom" : "none";
}

function setViewEntryAnimation(view, animation) {
  if (!view?.dataset) {return;}
  if (animation) {
    view.dataset.viewAnimation = animation;
  } else {
    delete view.dataset.viewAnimation;
  }
}

export function applyViewEntryAnimations(currentView, nextView, calendarView, targetView, fromTaskZoom) {
  if (currentView === nextView) {return;}
  setViewEntryAnimation(calendarView, resolveCalendarEntryAnimation(currentView, nextView, fromTaskZoom));
  if (nextView === "tasks") {
    setViewEntryAnimation(targetView, currentView === "calendar" ? "none" : null);
  }
}

function isSplitCalendarPromotion(
  currentView,
  nextView,
  previousSplit,
  nextSplit,
  wasCalendarVisible
) {
  return Boolean(
    currentView === "tasks" &&
    nextView === "calendar" &&
    previousSplit &&
    !nextSplit &&
    wasCalendarVisible
  );
}

export function shouldHideCalendarDuringViewSwitch(
  currentView,
  nextView,
  showCalendarSplit,
  wasCalendarVisible,
  previousSplit = false
) {
  if (isSplitCalendarPromotion(currentView, nextView, previousSplit, showCalendarSplit, wasCalendarVisible)) {
    return false;
  }
  return Boolean(
    currentView === "tasks" &&
    nextView === "calendar" &&
    !showCalendarSplit &&
    wasCalendarVisible
  );
}

export function shouldResetCalendarRuntimeForLayoutChange(
  currentView,
  nextView,
  previousSplit,
  nextSplit,
  wasCalendarVisible
) {
  if (previousSplit === nextSplit) {return false;}
  if (isSplitCalendarPromotion(currentView, nextView, previousSplit, nextSplit, wasCalendarVisible)) {
    return false;
  }
  return (currentView === "calendar" || currentView === "tasks") &&
    (nextView === "calendar" || nextView === "tasks");
}

export function resolveCalendarAnchorDate(
  calendarAnchorDate,
  resolvedTarget,
  isCalendarSplit,
  currentView
) {
  if (calendarAnchorDate !== null && calendarAnchorDate !== undefined) {
    return calendarAnchorDate;
  }
  if (
    resolvedTarget === "tasks" &&
    isCalendarSplit &&
    currentView &&
    currentView !== "tasks"
  ) {
    return new Date();
  }
  return null;
}

export function resolveZoomHistoryMode(currentView, updateUrl, historyMode) {
  if (!updateUrl) {return historyMode;}
  if (currentView !== "tasks" && historyMode === "push") {
    return "replace";
  }
  return historyMode;
}

export function pushNavigation(filter) {
  const historyEnd = state.navIndex + 1;
  const historyStart = Math.max(0, historyEnd + 1 - TASK_NAVIGATION_HISTORY_LIMIT);
  state.navStack = state.navStack.slice(historyStart, historyEnd);
  state.navStack.push(filter ? { ...filter } : null);
  state.navIndex = state.navStack.length - 1;
}

export function navigateBrowserHistoryFromCalendar(views, isBack) {
  const onCalendar = getActiveViewId(views) === "calendar";
  const returningToCalendar = isBack && history.state?.zoomOriginView === "calendar";
  if (!onCalendar && !returningToCalendar) {return false;}
  if (isBack) {
    history.back();
  } else {
    history.forward();
  }
  return true;
}

export function shouldDockCalendarSidebarToggle(resolvedTarget) {
  return resolvedTarget === "calendar";
}

export function prepareViewStateForNavigation(resolvedTarget) {
  if (resolvedTarget !== "calendar") {return false;}
  state.calendarExternalAllowFetch = true;
  return true;
}
