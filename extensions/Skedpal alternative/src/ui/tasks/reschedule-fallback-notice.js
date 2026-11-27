import { syncNotificationToggleState } from "../notifications.js";
import {
  buildRescheduleFallbackNoticeMessage,
  resolveRescheduleFallbackRootTaskIds
} from "../reschedule-fallback-notification.js";
import { state } from "../state/page-state.js";

const RESCHEDULE_FALLBACK_NOTICE_SESSION_KEY = "skedpal:reschedule-fallback-notice";

function buildRescheduleFallbackNoticeSignature(response = {}) {
  const taskIds = Array.isArray(response.fallbackTaskIds)
    ? [...new Set(response.fallbackTaskIds.filter(Boolean))].sort()
    : [];
  if (taskIds.length) {return taskIds.join("|");}
  const fallbackTaskCount = Number(response.fallbackTaskCount) || 0;
  return fallbackTaskCount > 0 ? `count:${fallbackTaskCount}` : "";
}

function readStoredFallbackNoticeState() {
  try {
    const raw = globalThis.sessionStorage?.getItem(RESCHEDULE_FALLBACK_NOTICE_SESSION_KEY) || "";
    if (!raw) {return null;}
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredFallbackNoticeState() {
  try {
    if (!globalThis.sessionStorage) {return;}
    globalThis.sessionStorage.setItem(
      RESCHEDULE_FALLBACK_NOTICE_SESSION_KEY,
      JSON.stringify({
        active: Boolean(state.rescheduleFallbackNoticeActive),
        count: Number(state.rescheduleFallbackNoticeCount) || 0,
        message: state.rescheduleFallbackNoticeMessage || "",
        taskIds: Array.isArray(state.rescheduleFallbackNoticeTaskIds)
          ? state.rescheduleFallbackNoticeTaskIds
          : [],
        signature: state.rescheduleFallbackNoticeSignature || "",
        dismissedSignature: state.rescheduleFallbackNoticeDismissedSignature || ""
      })
    );
  } catch {
    // Ignore storage failures and keep the in-memory fallback state.
  }
}

function hydrateRescheduleFallbackNoticeState() {
  if (state.rescheduleFallbackNoticeHydrated) {return;}
  state.rescheduleFallbackNoticeHydrated = true;
  const stored = readStoredFallbackNoticeState();
  if (!stored) {return;}
  state.rescheduleFallbackNoticeActive = Boolean(stored.active);
  state.rescheduleFallbackNoticeCount = Number(stored.count) || 0;
  state.rescheduleFallbackNoticeMessage = stored.message || "";
  state.rescheduleFallbackNoticeTaskIds = Array.isArray(stored.taskIds)
    ? stored.taskIds.filter(Boolean)
    : [];
  state.rescheduleFallbackNoticeSignature = stored.signature || "";
  state.rescheduleFallbackNoticeDismissedSignature = stored.dismissedSignature || "";
}

function setRescheduleFallbackNoticeState(next = {}) {
  hydrateRescheduleFallbackNoticeState();
  state.rescheduleFallbackNoticeActive = Boolean(next.active);
  state.rescheduleFallbackNoticeCount = Number(next.count) || 0;
  state.rescheduleFallbackNoticeMessage = next.message || "";
  state.rescheduleFallbackNoticeTaskIds = Array.isArray(next.taskIds)
    ? next.taskIds.filter(Boolean)
    : [];
  state.rescheduleFallbackNoticeSignature = next.signature || "";
  state.rescheduleFallbackNoticeDismissedSignature = next.dismissedSignature || "";
  writeStoredFallbackNoticeState();
}

function clearRescheduleFallbackNotice(syncToggle) {
  setRescheduleFallbackNoticeState({
    active: false,
    count: 0,
    message: "",
    taskIds: [],
    signature: "",
    dismissedSignature: ""
  });
  syncToggle();
}

function isSameActiveRescheduleFallbackNotice(signature) {
  return signature === state.rescheduleFallbackNoticeSignature &&
    state.rescheduleFallbackNoticeActive;
}

function isDismissedRescheduleFallbackNotice(signature) {
  return signature === state.rescheduleFallbackNoticeDismissedSignature &&
    !state.rescheduleFallbackNoticeActive;
}

function activateRescheduleFallbackNotice(signature, fallbackTaskCount, taskIds) {
  const message = buildRescheduleFallbackNoticeMessage(fallbackTaskCount);
  setRescheduleFallbackNoticeState({
    active: true,
    count: fallbackTaskCount,
    message,
    taskIds,
    signature,
    dismissedSignature: state.rescheduleFallbackNoticeDismissedSignature
  });
  return message;
}

export function dismissRescheduleFallbackNotification(deps = {}) {
  const syncToggle = deps.syncNotificationToggleState || syncNotificationToggleState;
  hydrateRescheduleFallbackNoticeState();
  setRescheduleFallbackNoticeState({
    active: false,
    count: 0,
    message: "",
    taskIds: [],
    signature: state.rescheduleFallbackNoticeSignature,
    dismissedSignature: state.rescheduleFallbackNoticeSignature
  });
  syncToggle();
}

export function maybeShowRescheduleFallbackNotification(response = {}, deps = {}) {
  const syncToggle = deps.syncNotificationToggleState || syncNotificationToggleState;
  const fallbackTaskCount = Number(response.fallbackTaskCount) || 0;
  hydrateRescheduleFallbackNoticeState();
  if (fallbackTaskCount <= 0) {
    clearRescheduleFallbackNotice(syncToggle);
    return false;
  }
  const signature = buildRescheduleFallbackNoticeSignature(response);
  if (isSameActiveRescheduleFallbackNotice(signature)) {
    syncToggle();
    return false;
  }
  if (isDismissedRescheduleFallbackNotice(signature)) {
    syncToggle();
    return false;
  }
  const rootTaskIds = resolveRescheduleFallbackRootTaskIds(response.fallbackTaskIds, state.tasksCache);
  const affectedParentTaskCount = rootTaskIds.length || fallbackTaskCount;
  const message = activateRescheduleFallbackNotice(
    signature,
    affectedParentTaskCount,
    rootTaskIds
  );
  void message;
  syncToggle();
  return true;
}
