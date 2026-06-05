import { deleteTask, saveSettings, saveTask } from "../data/db.js";
import { THREE } from "./constants.js";
import { clearNotificationActivityUndo, showUndoBanner } from "./notifications.js";
import { state } from "./state/page-state.js";

function normalizeUndoPayload(undo = {}) {
  return {
    createdTaskIds: Array.isArray(undo.createdTaskIds) ? undo.createdTaskIds.filter(Boolean) : [],
    updatedTasks: Array.isArray(undo.updatedTasks) ? undo.updatedTasks.filter((task) => task?.id) : [],
    previousSettings: undo.previousSettings && typeof undo.previousSettings === "object"
      ? undo.previousSettings
      : null
  };
}

function hasUndoChanges(payload) {
  return Boolean(
    payload.createdTaskIds.length ||
    payload.updatedTasks.length ||
    payload.previousSettings
  );
}

function resolveUndoDependencies(options = {}) {
  return {
    deleteTaskFn: options.deleteTaskFn || deleteTask,
    loadTasksFn: options.loadTasksFn || (() => Promise.resolve()),
    saveSettingsFn: options.saveSettingsFn || saveSettings,
    saveTaskFn: options.saveTaskFn || saveTask
  };
}

async function removeCreatedTasks(taskIds, deps) {
  if (!taskIds.length) {return "";}
  await Promise.all(taskIds.map((taskId) => deps.deleteTaskFn(taskId)));
  state.tasksCache = (state.tasksCache || []).filter((task) => !taskIds.includes(task.id));
  return `Removed ${taskIds.length} created task${taskIds.length === 1 ? "" : "s"}.`;
}

async function restoreUpdatedTasks(tasks, deps) {
  if (!tasks.length) {return "";}
  await Promise.all(tasks.map((task) => deps.saveTaskFn(task)));
  restoreTasksInCache(tasks);
  return `Restored ${tasks.length} task${tasks.length === 1 ? "" : "s"}.`;
}

async function restoreSettings(settings, deps) {
  if (!settings) {return "";}
  state.settingsCache = settings;
  await deps.saveSettingsFn(settings);
  return "Restored sections and subsections.";
}

function restoreTasksInCache(tasks) {
  const cache = Array.isArray(state.tasksCache) ? [...state.tasksCache] : [];
  tasks.forEach((task) => {
    const index = cache.findIndex((entry) => entry.id === task.id);
    if (index >= 0) {
      cache[index] = task;
    } else {
      cache.push(task);
    }
  });
  state.tasksCache = cache;
}

export async function undoCodexChatActions(undo = {}, options = {}) {
  const payload = normalizeUndoPayload(undo);
  if (!hasUndoChanges(payload)) {
    return { undone: [], skipped: ["No Codex changes to undo."] };
  }
  const deps = resolveUndoDependencies(options);
  const undone = [
    await removeCreatedTasks(payload.createdTaskIds, deps),
    await restoreUpdatedTasks(payload.updatedTasks, deps),
    await restoreSettings(payload.previousSettings, deps)
  ].filter(Boolean);
  await deps.loadTasksFn();
  return { undone, skipped: [] };
}

function ensureSentence(value) {
  const text = String(value || "").trim();
  if (!text) {return "";}
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

export function formatCodexActivityMessage(applied = []) {
  const changes = (Array.isArray(applied) ? applied : [])
    .map(ensureSentence)
    .filter(Boolean);
  if (!changes.length) {return "Codex changes applied.";}
  const visible = changes.slice(0, THREE);
  const remaining = changes.length - visible.length;
  const suffix = remaining > 0 ? ` + ${remaining} more.` : "";
  return `Codex changed: ${visible.join(" ")}${suffix}`;
}

export function clearCodexUndoActivity(activityId) {
  return clearNotificationActivityUndo(activityId);
}

export function showCodexChatUndoBanner(undo = {}, options = {}) {
  const payload = normalizeUndoPayload(undo);
  if (!hasUndoChanges(payload)) {return false;}
  const activityMessage = options.activityMessage || formatCodexActivityMessage(options.applied);
  return showUndoBanner("Codex changes applied.", async () => {
    const summary = await undoCodexChatActions(payload, options);
    options.onUndo?.(summary);
  }, {
    ...options,
    activityMessage
  }) || true;
}

export function formatCodexUndoSummary(summary = {}) {
  const undone = summary.undone || [];
  const skipped = summary.skipped || [];
  const lines = [];
  if (undone.length) {
    lines.push(`Undone: ${undone.join(" ")}`);
  }
  if (skipped.length) {
    lines.push(`Skipped: ${skipped.join(" ")}`);
  }
  return lines.join("\n");
}
