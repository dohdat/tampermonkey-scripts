import { buildReminderTaskUpdates } from "./task-reminders-helpers.js";

export function shouldEnableReminderAddButton(input) {
  const value = Number(input?.value);
  return Number.isFinite(value) && value > 0;
}

export function shouldEnableReminderSaveButton(tasks, taskIds, selectedDays, selectedRepeatDays) {
  if (!Array.isArray(taskIds) || !taskIds.length) {return false;}
  if (!Array.isArray(tasks) || !tasks.length) {return false;}
  return buildReminderTaskUpdates(
    tasks,
    taskIds,
    Array.from(selectedDays || []),
    Array.from(selectedRepeatDays || [])
  ).changed;
}
