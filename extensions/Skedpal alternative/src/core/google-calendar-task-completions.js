import {
  GOOGLE_CALENDAR_TASK_ID_PREFIX,
  IMPORTED_CALENDAR_TASK_COMPLETION_RETENTION_DAYS,
  IMPORTED_CALENDAR_TASK_DELETION_RETENTION_DAYS,
  MS_PER_DAY
} from "../constants.js";

function getRetentionMs(retentionDays) {
  const days = Number(retentionDays);
  if (!Number.isFinite(days)) {return 0;}
  return Math.max(0, days) * MS_PER_DAY;
}

function getTime(value) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function hasOwn(map, key) {
  return Object.prototype.hasOwnProperty.call(map, key);
}

function isDeletedTask(task) {
  return Boolean(task?.deleted || task?.isDeleted || task?.deletedAt || task?.deletedOn);
}

function setTimestamp(map, taskId, timestamp) {
  if (map[taskId] === timestamp) {return false;}
  map[taskId] = timestamp;
  return true;
}

function clearTimestamp(map, taskId) {
  if (!hasOwn(map, taskId)) {return false;}
  delete map[taskId];
  return true;
}

function resolveDeletedTimestamp(task, fallbackTimestamp) {
  const candidates = [task?.deletedAt, task?.deletedOn];
  const match = candidates.find((value) => typeof value === "string" && value);
  return match || fallbackTimestamp;
}

function applyDeletedTaskState(task, completedMap, deletedMap, fallbackTimestamp) {
  let changed = false;
  changed = setTimestamp(deletedMap, task.id, resolveDeletedTimestamp(task, fallbackTimestamp)) || changed;
  changed = clearTimestamp(completedMap, task.id) || changed;
  return changed;
}

function applyCompletedTaskState(task, completedMap, deletedMap) {
  const completedAt = typeof task.completedAt === "string" ? task.completedAt : "";
  if (!completedAt || !Number.isFinite(getTime(completedAt))) {return false;}
  let changed = false;
  changed = setTimestamp(completedMap, task.id, completedAt) || changed;
  changed = clearTimestamp(deletedMap, task.id) || changed;
  return changed;
}

function clearTaskState(task, completedMap, deletedMap) {
  let changed = false;
  changed = clearTimestamp(completedMap, task.id) || changed;
  changed = clearTimestamp(deletedMap, task.id) || changed;
  return changed;
}

function areMapsEqual(left, right) {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) {return false;}
  return leftKeys.every((key) => right[key] === left[key]);
}

export function isGoogleCalendarImportedTask(task) {
  const taskId = typeof task?.id === "string" ? task.id : "";
  return task?.externalSource === "google-calendar" ||
    taskId.startsWith(GOOGLE_CALENDAR_TASK_ID_PREFIX);
}

function normalizeGoogleCalendarTaskTimestamps(
  value = {},
  now = new Date(),
  retentionDays = IMPORTED_CALENDAR_TASK_COMPLETION_RETENTION_DAYS
) {
  const source = value && typeof value === "object" ? value : {};
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  const retentionMs = getRetentionMs(retentionDays);
  if (!Number.isFinite(nowMs) || retentionMs === 0) {return {};}
  return Object.entries(source).reduce((result, [taskId, completedAt]) => {
    if (typeof taskId !== "string" || !taskId.startsWith(GOOGLE_CALENDAR_TASK_ID_PREFIX)) {
      return result;
    }
    if (typeof completedAt !== "string" || !completedAt) {return result;}
    const completedMs = getTime(completedAt);
    if (!Number.isFinite(completedMs)) {return result;}
    if (nowMs - completedMs > retentionMs) {return result;}
    result[taskId] = completedAt;
    return result;
  }, {});
}

export function normalizeCompletedGoogleCalendarTasks(
  value = {},
  now = new Date(),
  retentionDays = IMPORTED_CALENDAR_TASK_COMPLETION_RETENTION_DAYS
) {
  return normalizeGoogleCalendarTaskTimestamps(value, now, retentionDays);
}

export function normalizeDeletedGoogleCalendarTasks(
  value = {},
  now = new Date(),
  retentionDays = IMPORTED_CALENDAR_TASK_DELETION_RETENTION_DAYS
) {
  return normalizeGoogleCalendarTaskTimestamps(value, now, retentionDays);
}

export function getCompletedGoogleCalendarTaskTimestamp(
  settings = {},
  taskId = "",
  now = new Date(),
  retentionDays = IMPORTED_CALENDAR_TASK_COMPLETION_RETENTION_DAYS
) {
  if (typeof taskId !== "string" || !taskId) {return null;}
  const normalized = normalizeCompletedGoogleCalendarTasks(
    settings?.completedGoogleCalendarTasks,
    now,
    retentionDays
  );
  return normalized[taskId] || null;
}

export function getDeletedGoogleCalendarTaskTimestamp(
  settings = {},
  taskId = "",
  now = new Date(),
  retentionDays = IMPORTED_CALENDAR_TASK_DELETION_RETENTION_DAYS
) {
  if (typeof taskId !== "string" || !taskId) {return null;}
  const normalized = normalizeDeletedGoogleCalendarTasks(
    settings?.deletedGoogleCalendarTasks,
    now,
    retentionDays
  );
  return normalized[taskId] || null;
}

export function pruneGoogleCalendarTaskStateSettings(
  settings = {},
  now = new Date(),
  completionRetentionDays = IMPORTED_CALENDAR_TASK_COMPLETION_RETENTION_DAYS,
  deletionRetentionDays = IMPORTED_CALENDAR_TASK_DELETION_RETENTION_DAYS
) {
  const completedSource = settings?.completedGoogleCalendarTasks;
  const deletedSource = settings?.deletedGoogleCalendarTasks;
  const normalizedCompleted = normalizeCompletedGoogleCalendarTasks(
    completedSource,
    now,
    completionRetentionDays
  );
  const normalizedDeleted = normalizeDeletedGoogleCalendarTasks(
    deletedSource,
    now,
    deletionRetentionDays
  );
  const currentCompleted = completedSource && typeof completedSource === "object"
    ? completedSource
    : {};
  const currentDeleted = deletedSource && typeof deletedSource === "object"
    ? deletedSource
    : {};
  if (
    areMapsEqual(currentCompleted, normalizedCompleted) &&
    areMapsEqual(currentDeleted, normalizedDeleted)
  ) {
    return settings;
  }
  return {
    ...settings,
    completedGoogleCalendarTasks: normalizedCompleted,
    deletedGoogleCalendarTasks: normalizedDeleted
  };
}

export function pruneCompletedGoogleCalendarTaskSettings(
  settings = {},
  now = new Date(),
  retentionDays = IMPORTED_CALENDAR_TASK_COMPLETION_RETENTION_DAYS
) {
  return pruneGoogleCalendarTaskStateSettings(
    settings,
    now,
    retentionDays,
    IMPORTED_CALENDAR_TASK_DELETION_RETENTION_DAYS
  );
}

export function updateGoogleCalendarTaskStateSettings(
  settings = {},
  tasks = [],
  now = new Date(),
  completionRetentionDays = IMPORTED_CALENDAR_TASK_COMPLETION_RETENTION_DAYS,
  deletionRetentionDays = IMPORTED_CALENDAR_TASK_DELETION_RETENTION_DAYS
) {
  const baseSettings = pruneGoogleCalendarTaskStateSettings(
    settings,
    now,
    completionRetentionDays,
    deletionRetentionDays
  );
  const completedSource = baseSettings?.completedGoogleCalendarTasks || {};
  const deletedSource = baseSettings?.deletedGoogleCalendarTasks || {};
  const nextCompletedMap = { ...completedSource };
  const nextDeletedMap = { ...deletedSource };
  let changed = false;
  const defaultTimestamp =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now.toISOString() : new Date().toISOString();

  (tasks || []).forEach((task) => {
    if (!isGoogleCalendarImportedTask(task) || !task?.id) {return;}
    if (isDeletedTask(task)) {
      changed = applyDeletedTaskState(task, nextCompletedMap, nextDeletedMap, defaultTimestamp) || changed;
      return;
    }
    if (task.completed) {
      changed = applyCompletedTaskState(task, nextCompletedMap, nextDeletedMap) || changed;
      return;
    }
    changed = clearTaskState(task, nextCompletedMap, nextDeletedMap) || changed;
  });

  if (!changed) {return baseSettings;}
  return {
    ...baseSettings,
    completedGoogleCalendarTasks: nextCompletedMap,
    deletedGoogleCalendarTasks: nextDeletedMap
  };
}

export function updateCompletedGoogleCalendarTaskSettings(
  settings = {},
  tasks = [],
  now = new Date(),
  retentionDays = IMPORTED_CALENDAR_TASK_COMPLETION_RETENTION_DAYS
) {
  return updateGoogleCalendarTaskStateSettings(
    settings,
    tasks,
    now,
    retentionDays,
    IMPORTED_CALENDAR_TASK_DELETION_RETENTION_DAYS
  );
}
