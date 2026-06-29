import { syncNotificationToggleState } from "../notifications.js";
import { state } from "../state/page-state.js";
import { filterActionableNeedsSchedulingTasks } from "./needs-scheduling-notification-utils.js";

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
  const actionableTasks = filterActionableNeedsSchedulingTasks(tasks, { now: options.now });
  const taskCount = actionableTasks.length;
  if (taskCount <= 0) {
    clearNeedsSchedulingNoticeState();
    syncToggleFn();
    return false;
  }
  const signature = buildNeedsSchedulingNoticeSignature(actionableTasks);
  if (!signature || signature === state.needsSchedulingNoticeSignature) {
    return false;
  }
  state.needsSchedulingNoticeSignature = signature;
  state.needsSchedulingNoticeCount = taskCount;
  syncToggleFn();
  return true;
}
