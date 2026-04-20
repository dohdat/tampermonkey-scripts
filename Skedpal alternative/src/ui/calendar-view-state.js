export function isCalendarSplitVisible(splitWrap) {
  return splitWrap?.dataset?.split === "true";
}

export function isCalendarVisible(splitVisible, activeView) {
  return splitVisible || activeView === "calendar";
}

export function resolveCalendarViewModeUpdate(
  currentViewMode,
  nextViewMode,
  defaultViewMode
) {
  const previousViewMode = currentViewMode || defaultViewMode;
  if (previousViewMode === nextViewMode) {return null;}
  return {
    previousViewMode,
    nextViewMode,
    allowExternalFetch: true
  };
}

export function resolveCalendarNavigationUpdate(
  direction,
  anchorDate,
  splitVisible,
  options = {}
) {
  const {
    getActiveCalendarViewModeFn,
    getCalendarViewStepFn,
    addCalendarDaysFn
  } = options;
  const viewMode = getActiveCalendarViewModeFn(splitVisible);
  const stepMagnitude = getCalendarViewStepFn(viewMode);
  const step = direction === "backward" ? -stepMagnitude : stepMagnitude;
  return {
    nextAnchorDate: addCalendarDaysFn(anchorDate, step),
    allowExternalFetch: true
  };
}

export function resolveCalendarTodayUpdate(splitVisible, now = new Date()) {
  return {
    nextAnchorDate: now,
    allowExternalFetch: true,
    focusBlock: splitVisible ? "start" : "center"
  };
}

export function resolveInitialCalendarViewMode(
  splitVisible,
  splitViewMode,
  defaultViewMode
) {
  return splitVisible ? splitViewMode : defaultViewMode;
}
