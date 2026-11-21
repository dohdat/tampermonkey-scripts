import {
  deleteTask,
  getAllTasks,
  getTaskImagesByTaskId,
  saveTasks,
  saveTaskImage
} from "../../data/db.js";
import { TASK_DELETE_UNDO_ACTION } from "../../core/constants.js";
import { registerNotificationActivityUndoAction } from "../notification-activity.js";
import { showUndoBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { getTaskAndDescendants } from "../utils.js";
import { persistGoogleCalendarTaskStateSettings } from "../google-calendar-task-completion-settings.js";
import { loadTasks } from "./tasks-actions.js";
import { buildTaskListActivityMessage } from "./task-activity-message.js";

function buildDeletedSnapshots(tasks = [], deletedAt = new Date().toISOString()) {
  return tasks.map((task) => ({
    ...task,
    deleted: true,
    deletedAt
  }));
}

async function restoreDeletedTasks({ tasks, images }) {
  const currentTasks = new Map((await getAllTasks()).map((task) => [task.id, task]));
  await saveTasks(tasks.filter((task) => !currentTasks.has(task.id)));
  await Promise.all(images.map((image) => saveTaskImage(image)));
  await persistGoogleCalendarTaskStateSettings(tasks.map((task) => currentTasks.get(task.id) || task));
  await loadTasks();
}

registerNotificationActivityUndoAction(TASK_DELETE_UNDO_ACTION, restoreDeletedTasks);

export async function deleteTaskWithUndo(taskId) {
  await deleteTasksWithUndo([taskId]);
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
  const tasks = structuredClone([...affectedById.values()]);
  if (!tasks.length) {return false;}
  const rootTasks = rootIds.map((id) => affectedById.get(id)).filter(Boolean);
  const message = buildTaskListActivityMessage(rootTasks.length ? rootTasks : tasks, "Deleted");
  const images = (
    await Promise.all(tasks.map((task) => getTaskImagesByTaskId(task.id)))
  ).flat();
  const activityUndoAction = { type: TASK_DELETE_UNDO_ACTION, tasks, images };
  await persistGoogleCalendarTaskStateSettings(buildDeletedSnapshots(tasks));
  await Promise.all(tasks.map((task) => deleteTask(task.id)));
  await loadTasks();
  showUndoBanner(message, () => restoreDeletedTasks(activityUndoAction), { activityUndoAction });
  return true;
}
