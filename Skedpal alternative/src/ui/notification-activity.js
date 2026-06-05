import { TWELVE } from "./constants.js";
import { state } from "./state/page-state.js";

const NOTIFICATION_ACTIVITY_LIMIT = TWELVE;

export function appendNotificationActivity(message, kind = "info", options = {}) {
  const text = String(message || "").trim();
  if (!text) {return "";}
  const undoHandler = typeof options.undoHandler === "function" ? options.undoHandler : null;
  const latest = state.notificationActivityItems?.[0];
  if (latest?.message === text && latest?.kind === kind && !undoHandler) {return latest.id || "";}
  const id = `activity-${Date.now()}-${kind}`;
  const nextItems = [
    {
      id,
      kind,
      message: text,
      createdAt: new Date().toISOString(),
      undoHandler,
      undoLabel: options.undoLabel || "Undo"
    },
    ...(state.notificationActivityItems || [])
  ];
  state.notificationActivityItems = nextItems.slice(0, NOTIFICATION_ACTIVITY_LIMIT);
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
  return changed;
}
