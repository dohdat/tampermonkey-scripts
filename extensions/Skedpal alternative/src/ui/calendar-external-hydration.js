export function buildCalendarRenderRequest(options = {}) {
  const {
    anchorDate,
    splitVisible,
    getActiveCalendarViewModeFn,
    getCalendarRangeFn,
    buildCalendarRenderSignatureFn
  } = options;
  const viewMode = getActiveCalendarViewModeFn(splitVisible);
  const range = getCalendarRangeFn(anchorDate, viewMode);
  return {
    viewMode,
    range,
    splitVisible,
    requestedSignature: buildCalendarRenderSignatureFn(viewMode, range, splitVisible)
  };
}

export function isCalendarRenderRequestCurrent(options = {}) {
  const {
    renderVersion,
    currentRenderVersion,
    requestedSignature,
    currentSignature
  } = options;
  return renderVersion === currentRenderVersion && requestedSignature === currentSignature;
}

export function shouldApplyHydratedFrame(options = {}) {
  const {
    hydrated,
    isCurrentRequest,
    calendarVisible = true,
    lastFrameSignature,
    nextFrameSignature
  } = options;
  return Boolean(
    hydrated &&
    isCurrentRequest &&
    calendarVisible &&
    nextFrameSignature !== lastFrameSignature
  );
}

export function shouldFetchExternalEvents(calendarVisible, allowExternalFetch) {
  return Boolean(calendarVisible && allowExternalFetch);
}

export function shouldApplyExternalFetchResult(options = {}) {
  const {
    updated,
    calendarViewInitialized,
    isCurrentRequest,
    calendarVisible = true,
    lastFrameSignature,
    nextFrameSignature
  } = options;
  return Boolean(
    updated &&
    calendarViewInitialized &&
    isCurrentRequest &&
    calendarVisible &&
    nextFrameSignature !== lastFrameSignature
  );
}
