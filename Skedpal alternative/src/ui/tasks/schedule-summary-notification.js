import { showNotificationBanner, syncNotificationToggleState } from "../notifications.js";
import { state } from "../state/page-state.js";

function buildNeedsSchedulingNoticeSignature(tasks = []) {
  return tasks
    .map((task) => task?.id)
    .filter(Boolean)
    .sort()
    .join("|");
}

function buildNeedsSchedulingNoticeMessage(count) {
  const noun = count === 1 ? "task needs" : "tasks need";
  return `${count} ${noun} scheduling.`;
}

function clearNeedsSchedulingNoticeState() {
  state.needsSchedulingNoticeSignature = "";
  state.needsSchedulingNoticeCount = 0;
}

export function maybeNotifyNeedsSchedulingTasks(tasks = [], options = {}) {
  const notifyFn = options.showNotificationBannerFn || showNotificationBanner;
  const syncToggleFn = options.syncNotificationToggleStateFn || syncNotificationToggleState;
  const taskCount = Array.isArray(tasks) ? tasks.length : 0;
  if (taskCount <= 0) {
    clearNeedsSchedulingNoticeState();
    syncToggleFn();
    return false;
  }
  const signature = buildNeedsSchedulingNoticeSignature(tasks);
  if (!signature || signature === state.needsSchedulingNoticeSignature) {
    return false;
  }
  state.needsSchedulingNoticeSignature = signature;
  state.needsSchedulingNoticeCount = taskCount;
  notifyFn(buildNeedsSchedulingNoticeMessage(taskCount));
  syncToggleFn();
  return true;
}
