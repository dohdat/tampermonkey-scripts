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

function getLatestScheduledRunToken(tasks = []) {
  return tasks.reduce((latest, task) => {
    const time = Date.parse(task?.lastScheduledRun || "");
    if (!Number.isFinite(time)) {return latest;}
    return Math.max(latest, time);
  }, 0);
}

function buildNeedsSchedulingNoticeRunAt(tasks = [], options = {}) {
  const allTasks = Array.isArray(options.allTasks) ? options.allTasks : [];
  const latestRun = Math.max(
    getLatestScheduledRunToken(tasks),
    getLatestScheduledRunToken(allTasks)
  );
  return latestRun > 0 ? new Date(latestRun).toISOString() : "";
}

export function clearNeedsSchedulingNoticeState() {
  state.needsSchedulingNoticeSignature = "";
  state.needsSchedulingNoticeCount = 0;
  state.needsSchedulingNoticeRunAt = "";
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
  const actionableTasks = filterActionableNeedsSchedulingTasks(tasks, options);
  const taskCount = actionableTasks.length;
  if (taskCount <= 0) {
    clearNeedsSchedulingNoticeState();
    syncToggleFn();
    return false;
  }
  const signature = buildNeedsSchedulingNoticeSignature(actionableTasks);
  const runAt = buildNeedsSchedulingNoticeRunAt(actionableTasks, options);
  if (
    !signature ||
    (
      signature === state.needsSchedulingNoticeSignature &&
      runAt === state.needsSchedulingNoticeRunAt
    )
  ) {
    return false;
  }
  state.needsSchedulingNoticeSignature = signature;
  state.needsSchedulingNoticeCount = taskCount;
  state.needsSchedulingNoticeRunAt = runAt;
  syncToggleFn();
  return true;
}
