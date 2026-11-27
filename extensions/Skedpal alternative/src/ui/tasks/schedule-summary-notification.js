import { saveSettings } from "../../data/db.js";
import { SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS } from "../constants.js";
import { syncNotificationToggleState } from "../notifications.js";
import { state } from "../state/page-state.js";
import { filterActionableNeedsSchedulingTasks } from "./needs-scheduling-notification-utils.js";

const {
  enabled: SCHEDULE_ISSUE_ENABLED_KEY,
  signature: NEEDS_SCHEDULING_SIGNATURE_KEY,
  count: NEEDS_SCHEDULING_COUNT_KEY,
  runAt: NEEDS_SCHEDULING_RUN_AT_KEY
} = SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS;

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

function persistScheduleIssueNotificationState(options = {}) {
  const saveSettingsFn = options.saveSettingsFn || saveSettings;
  const nextSettings = {
    ...(state.settingsCache || {}),
    [SCHEDULE_ISSUE_ENABLED_KEY]: Boolean(state.scheduleIssueNotificationsEnabled),
    [NEEDS_SCHEDULING_SIGNATURE_KEY]: state.needsSchedulingNoticeSignature || "",
    [NEEDS_SCHEDULING_COUNT_KEY]: Number(state.needsSchedulingNoticeCount) || 0,
    [NEEDS_SCHEDULING_RUN_AT_KEY]: state.needsSchedulingNoticeRunAt || ""
  };
  state.settingsCache = nextSettings;
  const promise = saveSettingsFn(nextSettings).catch((error) => {
    console.warn("Failed to save schedule issue notification state.", error);
  });
  state.pendingSettingsSave = promise;
  return promise;
}

export function hydrateScheduleIssueNotificationState(settings = state.settingsCache) {
  state.scheduleIssueNotificationsEnabled = Boolean(settings?.[SCHEDULE_ISSUE_ENABLED_KEY]);
  state.needsSchedulingNoticeSignature = settings?.[NEEDS_SCHEDULING_SIGNATURE_KEY] || "";
  state.needsSchedulingNoticeCount = Number(settings?.[NEEDS_SCHEDULING_COUNT_KEY]) || 0;
  state.needsSchedulingNoticeRunAt = settings?.[NEEDS_SCHEDULING_RUN_AT_KEY] || "";
}

export function clearNeedsSchedulingNoticeState() {
  state.needsSchedulingNoticeSignature = "";
  state.needsSchedulingNoticeCount = 0;
  state.needsSchedulingNoticeRunAt = "";
}

export function enableScheduleIssueNotifications() {
  state.scheduleIssueNotificationsEnabled = true;
  persistScheduleIssueNotificationState();
}

export function clearScheduleIssueNotifications(options = {}) {
  const syncToggleFn = options.syncNotificationToggleStateFn || syncNotificationToggleState;
  state.scheduleIssueNotificationsEnabled = false;
  clearNeedsSchedulingNoticeState();
  persistScheduleIssueNotificationState(options);
  syncToggleFn();
}

export function maybeNotifyNeedsSchedulingTasks(tasks = [], options = {}) {
  const syncToggleFn = options.syncNotificationToggleStateFn || syncNotificationToggleState;
  const actionableTasks = filterActionableNeedsSchedulingTasks(tasks, options);
  const taskCount = actionableTasks.length;
  if (taskCount <= 0) {
    clearNeedsSchedulingNoticeState();
    persistScheduleIssueNotificationState(options);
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
  persistScheduleIssueNotificationState(options);
  syncToggleFn();
  return true;
}
