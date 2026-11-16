import {
  NOTIFICATION_ACTIVITY_IGNORED_MESSAGES,
  NOTIFICATION_ACTIVITY_RETENTION_MS,
  NOTIFICATION_ACTIVITY_SETTINGS_KEY
} from "../core/constants.js";
import { saveSettings } from "../data/db.js";
import { state } from "./state/page-state.js";

const notificationActivityUndoActionHandlers = new Map();

function isActivityWithinRetention(item, now = Date.now()) {
  const createdAt = Date.parse(item?.createdAt || "");
  return Number.isFinite(createdAt) && createdAt >= now - NOTIFICATION_ACTIVITY_RETENTION_MS;
}

function getStoredActivity(item) {
  return {
    id: item.id || "",
    kind: item.kind || "info",
    message: item.message || "",
    createdAt: item.createdAt || "",
    undoLabel: item.undoLabel || "Undo",
    title: item.title || "",
    link: item.link || "",
    ...(item.undoAction ? { undoAction: item.undoAction } : {})
  };
}

function restoreActivityUndoHandler(item) {
  const action = item?.undoAction;
  const handler = notificationActivityUndoActionHandlers.get(action?.type);
  if (typeof handler !== "function") {return null;}
  return () => handler(action, item);
}

function getRetainedActivities(items = [], now = Date.now()) {
  return (Array.isArray(items) ? items : [])
    .filter((item) => item?.id && item?.message && isActivityWithinRetention(item, now))
    .filter((item) => !NOTIFICATION_ACTIVITY_IGNORED_MESSAGES.includes(item.message));
}

function getActivityUndoHandler(options = {}) {
  return typeof options.undoHandler === "function" ? options.undoHandler : null;
}

function buildNotificationActivity(id, kind, message, undoHandler, options = {}) {
  return {
    id,
    kind,
    message,
    createdAt: new Date().toISOString(),
    undoHandler,
    undoLabel: options.undoLabel || "Undo",
    title: options.title || "",
    link: options.link || "",
    undoAction: options.undoAction || null
  };
}

export function registerNotificationActivityUndoAction(type, handler) {
  if (!type || typeof handler !== "function") {return;}
  notificationActivityUndoActionHandlers.set(type, handler);
}

export function buildUndoNotificationActivityOptions(options = {}, undoHandler) {
  return {
    undoHandler,
    undoLabel: options.activityUndoLabel || "Undo",
    title: options.activityTitle || "",
    link: options.activityLink || "",
    undoAction: options.activityUndoAction
  };
}

export function buildNotificationActivityOptions(options = {}) {
  return {
    title: options.activityTitle || "",
    link: options.activityLink || ""
  };
}

export function hydrateNotificationActivities(settings = state.settingsCache, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  state.notificationActivityItems = getRetainedActivities(
    settings?.[NOTIFICATION_ACTIVITY_SETTINGS_KEY],
    now
  ).map((item) => ({
    ...getStoredActivity(item),
    undoHandler: restoreActivityUndoHandler(item)
  }));
  return state.notificationActivityItems;
}

export function persistNotificationActivities(options = {}) {
  const saveSettingsFn = options.saveSettingsFn || saveSettings;
  const retainedActivities = getRetainedActivities(state.notificationActivityItems);
  state.notificationActivityItems = retainedActivities;
  const nextSettings = {
    ...(state.settingsCache || {}),
    [NOTIFICATION_ACTIVITY_SETTINGS_KEY]: retainedActivities.map(getStoredActivity)
  };
  state.settingsCache = nextSettings;
  const promise = Promise.resolve(saveSettingsFn(nextSettings)).catch((error) => {
    console.warn("Failed to save notification activities.", error);
  });
  state.pendingSettingsSave = promise;
  return promise;
}

export function appendNotificationActivity(message, kind = "info", options = {}) {
  const text = String(message || "").trim();
  if (!text) {return "";}
  const undoHandler = getActivityUndoHandler(options);
  const latest = state.notificationActivityItems?.[0];
  if (latest?.message === text && latest?.kind === kind && !undoHandler) {return latest.id || "";}
  const id = `activity-${Date.now()}-${kind}`;
  const nextItems = [
    buildNotificationActivity(id, kind, text, undoHandler, options),
    ...(state.notificationActivityItems || [])
  ];
  state.notificationActivityItems = getRetainedActivities(nextItems);
  void persistNotificationActivities(options);
  return id;
}

export function clearStoredNotificationActivityUndo(activityId) {
  if (!activityId || !Array.isArray(state.notificationActivityItems)) {return false;}
  let changed = false;
  state.notificationActivityItems = state.notificationActivityItems.map((item) => {
    if (item?.id !== activityId || !item.undoHandler) {return item;}
    changed = true;
    return {
      ...item,
      undoHandler: null,
      undoLabel: ""
    };
  });
  if (changed) {
    void persistNotificationActivities();
  }
  return changed;
}
