import {
  STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY,
  STALE_ONE_OFF_TASK_DAYS_DEFAULT
} from "./constants.js";
import { saveSettings } from "../data/db.js";
import { getNotificationTaskRowReadId } from "./notification-read-state.js";
import { state } from "./state/page-state.js";

function getStaleOneOffSelectedRows(taskRows = [], selectedIds = []) {
  const selectedIdSet = new Set(selectedIds);
  return taskRows.filter((row) =>
    row?.staleOneOffTask &&
    row?.id &&
    selectedIdSet.has(getNotificationTaskRowReadId(row))
  );
}

export async function persistSelectedStaleOneOffSnoozes(
  taskRows = [],
  selectedIds = [],
  options = {}
) {
  const selectedRows = getStaleOneOffSelectedRows(taskRows, selectedIds);
  if (!selectedRows.length) {return;}
  const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now());
  const existing = state.settingsCache?.[STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY] || {};
  const nextSnoozes = { ...existing };
  selectedRows.forEach((row) => {
    nextSnoozes[row.id] = {
      dismissedAt: now.toISOString(),
      snoozeDays: Number(row.staleOneOffTaskSnoozeDays) || STALE_ONE_OFF_TASK_DAYS_DEFAULT
    };
  });
  const nextSettings = {
    ...state.settingsCache,
    [STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY]: nextSnoozes
  };
  state.settingsCache = nextSettings;
  const persistFn = options.persistStaleOneOffSnoozesFn || saveSettings;
  await persistFn(nextSettings);
}
