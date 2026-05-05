function getCalendarFocusFrameScheduler() {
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
  const scheduleFrame = options.scheduleFrameFn || getCalendarFocusFrameScheduler();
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
