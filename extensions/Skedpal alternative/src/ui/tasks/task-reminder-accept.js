import { saveTask } from "../../data/db.js";
import { state } from "../state/page-state.js";
import { showUndoBanner } from "../notifications.js";
import { acceptReminderEntry } from "./task-reminders-helpers.js";

async function reloadTasks() {
  const { loadTasks } = await import("./tasks-actions.js");
  return loadTasks();
}

function resolvePersistenceDependencies(options = {}) {
  return {
    nowFn: typeof options.nowFn === "function" ? options.nowFn : () => new Date(),
    reloadTasksFn: typeof options.reloadTasksFn === "function" ? options.reloadTasksFn : reloadTasks,
    saveTaskFn: typeof options.saveTaskFn === "function" ? options.saveTaskFn : saveTask,
    showUndoBannerFn:
      typeof options.showUndoBannerFn === "function" ? options.showUndoBannerFn : showUndoBanner
  };
}

function getReminderTimeMapContext(task) {
  return {
    task,
    timeMaps: state.tasksTimeMapsCache || [],
    settings: state.settingsCache || {}
  };
}

export async function acceptTaskReminder(taskId, reminderId = "", options = {}) {
  const { nowFn, reloadTasksFn, saveTaskFn, showUndoBannerFn } = resolvePersistenceDependencies(options);
  if (!taskId || !reminderId) {return false;}
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return false;}
  const snapshot = JSON.parse(JSON.stringify(task));
  const { reminders, accepted } = acceptReminderEntry(
    task.reminders || [],
    reminderId,
    nowFn(),
    getReminderTimeMapContext(task)
  );
  if (!accepted) {return false;}
  await saveTaskFn({ ...task, reminders });
  await reloadTasksFn();
  showUndoBannerFn("Reminder accepted", async () => {
    await saveTaskFn(snapshot);
    await reloadTasksFn();
  });
  return true;
}
