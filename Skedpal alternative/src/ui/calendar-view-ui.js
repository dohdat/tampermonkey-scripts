import { CALENDAR_DEFAULT_VIEW_MODE, CALENDAR_SPLIT_VIEW_MODE } from "../core/constants.js";
import {
  CALENDAR_VIEW_MODE_ANIMATION_MS,
  DAYS_PER_WEEK,
  ONE,
  THREE,
  TWO,
  ZERO,
  domRefs
} from "./constants.js";
import { getCalendarTitle } from "./calendar-utils.js";
import { state } from "./state/page-state.js";
import { areAnimationsEnabled } from "./theme.js";

const CALENDAR_VIEW_ANIMATION_ORDER = Object.freeze({
  day: ZERO,
  three: ONE,
  week: TWO,
  month: THREE
});

function getCalendarViewAnimationOrder(viewMode) {
  return CALENDAR_VIEW_ANIMATION_ORDER[viewMode] ?? CALENDAR_VIEW_ANIMATION_ORDER.week;
}

export function getActiveCalendarViewMode(isSplitVisible) {
  return isSplitVisible
    ? CALENDAR_SPLIT_VIEW_MODE
    : (state.calendarViewMode || CALENDAR_DEFAULT_VIEW_MODE);
}

export function getCalendarViewStep(viewMode) {
  if (viewMode === "day") {return ONE;}
  if (viewMode === "three") {return THREE;}
  return DAYS_PER_WEEK;
}

export function updateCalendarTitle(viewMode) {
  const { calendarTitle } = domRefs;
  if (!calendarTitle) {return;}
  calendarTitle.textContent = getCalendarTitle(state.calendarAnchorDate, viewMode);
}

export function updateViewToggle(viewMode) {
  const { calendarDayBtn, calendarThreeBtn, calendarWeekBtn, calendarMonthBtn } = domRefs;
  if (domRefs.appMainContent) {domRefs.appMainContent.dataset.calendarViewMode = viewMode || "day";}
  if (calendarDayBtn) {
    calendarDayBtn.classList.toggle("calendar-view-btn--active", viewMode === "day");
  }
  if (calendarThreeBtn) {
    calendarThreeBtn.classList.toggle(
      "calendar-view-btn--active",
      viewMode === "three"
    );
  }
  if (calendarWeekBtn) {
    calendarWeekBtn.classList.toggle("calendar-view-btn--active", viewMode === "week");
  }
  if (calendarMonthBtn) {
    calendarMonthBtn.classList.toggle("calendar-view-btn--active", viewMode === "month");
  }
}

export function clearCalendarViewModeAnimation() {
  const { calendarGrid } = domRefs;
  if (state.calendarViewAnimationTimeout) {
    clearTimeout(state.calendarViewAnimationTimeout);
    state.calendarViewAnimationTimeout = null;
  }
  if (!calendarGrid) {return;}
  calendarGrid.classList.remove("calendar-grid--view-transition");
  delete calendarGrid.dataset.viewTransitionDirection;
}

export function animateCalendarGridTransition(direction, isSplitVisible) {
  const { calendarGrid } = domRefs;
  if (!calendarGrid || isSplitVisible) {return;}
  if (!areAnimationsEnabled(globalThis.document?.documentElement || null)) {
    clearCalendarViewModeAnimation();
    return;
  }
  clearCalendarViewModeAnimation();
  calendarGrid.style?.setProperty?.(
    "--calendar-view-transition-ms",
    `${CALENDAR_VIEW_MODE_ANIMATION_MS}ms`
  );
  calendarGrid.dataset.viewTransitionDirection = direction;
  if (typeof calendarGrid.offsetWidth === "number") {
    void calendarGrid.offsetWidth;
  }
  calendarGrid.classList.add("calendar-grid--view-transition");
  state.calendarViewAnimationTimeout = setTimeout(() => {
    if (domRefs.calendarGrid === calendarGrid) {
      calendarGrid.classList.remove("calendar-grid--view-transition");
      delete calendarGrid.dataset.viewTransitionDirection;
    }
    state.calendarViewAnimationTimeout = null;
  }, CALENDAR_VIEW_MODE_ANIMATION_MS);
}

export function applyCalendarViewModeAnimation(previousViewMode, nextViewMode, isSplitVisible) {
  if (previousViewMode === nextViewMode) {return;}
  const direction =
    getCalendarViewAnimationOrder(nextViewMode) >=
    getCalendarViewAnimationOrder(previousViewMode)
      ? "forward"
      : "backward";
  animateCalendarGridTransition(direction, isSplitVisible);
}
