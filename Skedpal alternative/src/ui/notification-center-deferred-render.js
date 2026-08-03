let notificationCenterContentFrame = 0;
let notificationCenterContentTimeout = 0;

export function cancelScheduledNotificationCenterContentRender() {
  if (notificationCenterContentFrame) {
    globalThis.cancelAnimationFrame?.(notificationCenterContentFrame);
    notificationCenterContentFrame = 0;
  }
  if (notificationCenterContentTimeout) {
    globalThis.clearTimeout?.(notificationCenterContentTimeout);
    notificationCenterContentTimeout = 0;
  }
}

export function scheduleNotificationCenterContentRender(renderFn) {
  cancelScheduledNotificationCenterContentRender();
  if (typeof globalThis.requestAnimationFrame === "function") {
    notificationCenterContentFrame = globalThis.requestAnimationFrame(() => {
      notificationCenterContentFrame = 0;
      renderFn();
    });
    return;
  }
  const scheduleTimeout = globalThis.setTimeout || globalThis.window?.setTimeout;
  if (typeof scheduleTimeout === "function") {
    notificationCenterContentTimeout = scheduleTimeout(() => {
      notificationCenterContentTimeout = 0;
      renderFn();
    }, 0);
    return;
  }
  renderFn();
}
