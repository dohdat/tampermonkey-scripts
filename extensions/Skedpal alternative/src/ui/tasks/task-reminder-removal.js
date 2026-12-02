import { TASK_REMINDER_REMOVAL_UNDO_ACTION } from "../../core/constants.js";
import { updateTaskReminders } from "../../data/task-reminder-list.js";
import { registerNotificationActivityUndoAction } from "../notification-activity.js";
import { showUndoBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { buildTaskActivityMessage } from "./task-activity-message.js";

async function reloadTasks() {
  const { loadTasks } = await import("./tasks-actions.js");
  await loadTasks();
}

function reminderRestoreKey(reminder) {
  return reminder?.id ? `id:${reminder.id}` : `value:${JSON.stringify(reminder)}`;
}

async function restoreTaskReminders({ taskId, reminders }, {
  updateTaskRemindersFn = updateTaskReminders,
  reloadTasksFn = reloadTasks
} = {}) {
  let taskFound = false;
  const changed = await updateTaskRemindersFn(taskId, (task) => {
    taskFound = true;
    const current = Array.isArray(task.reminders) ? task.reminders : [];
    const existingKeys = new Set(current.map(reminderRestoreKey));
    const missing = reminders.filter((reminder) => !existingKeys.has(reminderRestoreKey(reminder)));
    return missing.length ? [...current, ...missing] : null;
  });
  if (changed) {await reloadTasksFn();}
  return taskFound;
}

registerNotificationActivityUndoAction(TASK_REMINDER_REMOVAL_UNDO_ACTION, (action) => restoreTaskReminders(action));

export async function removeTaskRemindersWithUndo(taskId, buildRemainingReminders, {
  updateTaskRemindersFn = updateTaskReminders,
  reloadTasksFn = reloadTasks,
  showUndoBannerFn = showUndoBanner,
  message,
  activityLabel
} = {}) {
  if (!taskId) {return false;}
  let activityUndoAction;
  let activityMessage;
  const changed = await updateTaskRemindersFn(taskId, (task) => {
    const remaining = buildRemainingReminders(task);
    if (!remaining) {return null;}
    const kept = new Set(remaining);
    const reminders = task.reminders.filter((entry) => !kept.has(entry));
    activityUndoAction = { type: TASK_REMINDER_REMOVAL_UNDO_ACTION, taskId, reminders: structuredClone(reminders) };
    activityMessage = buildTaskActivityMessage(task, activityLabel);
    return remaining;
  });
  if (!changed) {return false;}
  try {
    await reloadTasksFn();
  } finally {
    const undo = () => restoreTaskReminders(activityUndoAction, { updateTaskRemindersFn, reloadTasksFn });
    showUndoBannerFn(message, undo, { activityUndoAction, activityMessage });
    await state.pendingSettingsSave;
  }
  return true;
}
