import { syncNotificationToggleState } from "../notifications.js";
import { state } from "../state/page-state.js";

function buildNeedsSchedulingNoticeSignature(tasks = []) {
  return tasks
    .map((task) => task?.id)
    .filter(Boolean)
    .sort()
    .join("|");
}

export function clearNeedsSchedulingNoticeState() {
  state.needsSchedulingNoticeSignature = "";
  state.needsSchedulingNoticeCount = 0;
}

export function enableScheduleIssueNotifications() {
  state.scheduleIssueNotificationsEnabled = true;
}

export function clearScheduleIssueNotifications(options = {}) {
  const syncToggleFn = options.syncNotificationToggleStateFn || syncNotificationToggleState;
  state.scheduleIssueNotificationsEnabled = false;
  clearNeedsSchedulingNoticeState();
  syncToggleFn();
}

export function maybeNotifyNeedsSchedulingTasks(tasks = [], options = {}) {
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
  syncToggleFn();
  return true;
}
