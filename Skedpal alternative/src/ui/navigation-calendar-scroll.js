import { getActiveViewId, shouldResetScroll } from "./navigation-helpers.js";
import { state } from "./state/page-state.js";
import { parseViewFromUrl } from "./utils.js";

function getCalendarFrameScheduler() {
  if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
    return window.requestAnimationFrame.bind(window);
  }
  if (typeof globalThis.requestAnimationFrame === "function") {
    return globalThis.requestAnimationFrame.bind(globalThis);
  }
  return null;
}

export function focusCalendarNowAfterRender(renderPromise, showCalendarSplit, options = {}) {
  const focusFn = options.focusFn;
  if (typeof focusFn !== "function") {return;}
  const scheduleFrame = options.scheduleFrameFn || getCalendarFrameScheduler();
  const block = showCalendarSplit ? "start" : "center";
  const focus = () => {
    focusFn({ behavior: "auto", block });
  };
  if (scheduleFrame) {
    scheduleFrame(focus);
  } else {
    Promise.resolve().then(focus);
  }
  Promise.resolve(renderPromise).then(focus);
}

function rememberCalendarViewport() {
  if (parseViewFromUrl() !== "calendar" || !Number.isFinite(window.scrollY)) {return;}
  const calendarViewport = {
    scrollTop: window.scrollY,
    anchorDate: state.calendarAnchorDate.getTime(),
    viewMode: state.calendarViewMode
  };
  history.replaceState({ ...history.state, calendarViewport }, "", window.location.href);
}

export function prepareScrollForViewSwitch(currentView, nextView, { updateUrl, historyMode }) {
  if (typeof window === "undefined") {return;}
  if (currentView === "calendar" && nextView !== currentView && updateUrl && historyMode === "push") {
    rememberCalendarViewport();
  }
  if (shouldResetScroll(currentView, nextView) && typeof window.scrollTo === "function") {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }
}

export function restoreCalendarViewportScroll(viewport, views) {
  if (!Number.isFinite(viewport?.scrollTop)) {return;}
  const restore = () => {
    if (getActiveViewId(views) === "calendar") {
      window.scrollTo({ top: viewport.scrollTop, left: 0, behavior: "instant" });
    }
  };
  const scheduleFrame = getCalendarFrameScheduler();
  if (scheduleFrame) {
    scheduleFrame(restore);
  } else {
    Promise.resolve().then(restore);
  }
}
