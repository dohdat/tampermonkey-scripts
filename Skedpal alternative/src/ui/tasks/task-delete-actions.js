import {
  deleteTask,
  getTaskImagesByTaskId,
  saveTask,
  saveTaskImage
} from "../../data/db.js";
import { showUndoBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { getTaskAndDescendants } from "../utils.js";
import { persistGoogleCalendarTaskStateSettings } from "../google-calendar-task-completion-settings.js";
import { loadTasks } from "./tasks-actions.js";

function formatTaskCountLabel(count, action) {
  const taskCount = Math.max(1, Number(count) || 1);
  return `${taskCount} task${taskCount === 1 ? "" : "s"} ${action}`;
}

function buildDeletedSnapshots(tasks = [], deletedAt = new Date().toISOString()) {
  return tasks.map((task) => ({
    ...task,
    deleted: true,
    deletedAt
  }));
}

async function restoreDeletedTasks(snapshot = [], taskImageSnapshot = []) {
  await Promise.all(snapshot.map((task) => saveTask(task)));
  await persistGoogleCalendarTaskStateSettings(snapshot);
  await Promise.all(taskImageSnapshot.map((taskImage) => saveTaskImage(taskImage)));
  await loadTasks();
}

export async function deleteTaskWithUndo(taskId) {
  const affected = getTaskAndDescendants(taskId, state.tasksCache);
  const snapshot = affected.map((task) => JSON.parse(JSON.stringify(task)));
  const tombstones = buildDeletedSnapshots(snapshot);
  const taskImageSnapshot = (
    await Promise.all(affected.map((task) => getTaskImagesByTaskId(task.id)))
  ).flat();
  await persistGoogleCalendarTaskStateSettings(tombstones);
  await Promise.all(affected.map((task) => deleteTask(task.id)));
  await loadTasks();
  if (!snapshot.length) {return;}
  showUndoBanner(formatTaskCountLabel(1, "deleted"), async () => {
    await restoreDeletedTasks(snapshot, taskImageSnapshot);
  });
}

export async function deleteTasksWithUndo(taskIds = []) {
  const rootIds = [...new Set(taskIds.filter(Boolean))];
  if (!rootIds.length) {return false;}
  const affectedById = new Map();
  rootIds.forEach((taskId) => {
    getTaskAndDescendants(taskId, state.tasksCache).forEach((task) => {
      affectedById.set(task.id, task);
    });
  });
  const snapshot = [...affectedById.values()].map((task) => JSON.parse(JSON.stringify(task)));
  const tombstones = buildDeletedSnapshots(snapshot);
  const taskImageSnapshot = (
    await Promise.all(snapshot.map((task) => getTaskImagesByTaskId(task.id)))
  ).flat();
  if (!snapshot.length) {return false;}
  await persistGoogleCalendarTaskStateSettings(tombstones);
  await Promise.all(snapshot.map((task) => deleteTask(task.id)));
  await loadTasks();
  showUndoBanner(formatTaskCountLabel(rootIds.length, "deleted"), async () => {
    await restoreDeletedTasks(snapshot, taskImageSnapshot);
  });
  return true;
}
