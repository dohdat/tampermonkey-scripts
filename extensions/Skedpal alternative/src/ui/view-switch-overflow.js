let viewSwitchOverflowToken = 0;

function getFrameScheduler() {
  if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
    return window.requestAnimationFrame.bind(window);
  }
  if (typeof globalThis.requestAnimationFrame === "function") {
    return globalThis.requestAnimationFrame.bind(globalThis);
  }
  return null;
}

export function guardPageOverflowDuringViewSwitch(currentView, nextView) {
  if (currentView !== "calendar" || nextView !== "tasks") {return;}
  const doc = typeof document !== "undefined" ? document : null;
  const targets = [doc?.documentElement, doc?.body].filter((node) => node?.dataset);
  if (!targets.length) {return;}
  const token = String(++viewSwitchOverflowToken);
  targets.forEach((node) => {node.dataset.skedpalViewSwitching = token;});
  const clearGuard = () => {
    targets.forEach((node) => {
      if (node.dataset.skedpalViewSwitching === token) {
        delete node.dataset.skedpalViewSwitching;
      }
    });
  };
  const scheduleFrame = getFrameScheduler();
  if (!scheduleFrame) {
    Promise.resolve().then(clearGuard);
    return;
  }
  scheduleFrame(() => scheduleFrame(() => scheduleFrame(() => scheduleFrame(clearGuard))));
}
