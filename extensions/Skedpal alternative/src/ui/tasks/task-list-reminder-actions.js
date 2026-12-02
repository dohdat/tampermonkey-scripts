import {
  dismissOverdueTaskReminders,
  clearTaskReminders
} from "./task-reminders.js";
import { addQuickTaskReminder, deleteQuickTaskReminder } from "./task-quick-reminder.js";

const pendingReminderDeletes = new WeakSet();

export function parseTaskReminderAction(dataset) {
  return {
    addTaskReminderId: dataset.addTaskReminder,
    reminderOffsetDays: dataset.reminderOffsetDays,
    openTaskReminderPickerId: dataset.openTaskReminderPicker,
    editTaskReminderId: dataset.editTaskReminderId,
    deleteReminderTaskId: dataset.deleteTaskReminder,
    deleteReminderId: dataset.deleteTaskReminderId,
    dismissReminderTaskId: dataset.dismissReminder,
    dismissReminderSource: dataset.dismissReminderSource,
    clearRemindersTaskId: dataset.clearReminders,
    preserveDeadlineReminders: dataset.preserveDeadlineReminders === "true"
  };
}

function resolveReminderActionDependencies(options = {}) {
  return {
    dismissOverdueTaskRemindersFn:
      typeof options.dismissOverdueTaskRemindersFn === "function"
        ? options.dismissOverdueTaskRemindersFn
        : dismissOverdueTaskReminders,
    clearTaskRemindersFn:
      typeof options.clearTaskRemindersFn === "function" ? options.clearTaskRemindersFn : clearTaskReminders
  };
}

export function hasReminderAction(action) {
  return Boolean(action.addTaskReminderId || action.deleteReminderTaskId || action.dismissReminderTaskId ||
    action.clearRemindersTaskId);
}

async function handleDeleteReminderAction(action, options) {
  const trigger = options.triggerElement;
  const origin = trigger?.closest?.('[data-test-skedpal="task-menu-edit-reminder-panel"]') || trigger;
  if (origin && pendingReminderDeletes.has(origin)) {return;}
  if (origin) {pendingReminderDeletes.add(origin);}
  try {
    const deleteReminder = options.deleteQuickTaskReminderFn || deleteQuickTaskReminder;
    await deleteReminder(action.deleteReminderTaskId, action.deleteReminderId, { triggerElement: trigger });
  } finally {
    if (origin) {pendingReminderDeletes.delete(origin);}
  }
}

export async function handleReminderAction(action, options = {}) {
  if (action.addTaskReminderId) {
    options.closeTaskActionMenusFn?.();
    const addReminder = options.addQuickTaskReminderFn || addQuickTaskReminder;
    await addReminder(action.addTaskReminderId, { offsetDays: action.reminderOffsetDays });
    return;
  }
  if (action.deleteReminderTaskId) {
    await handleDeleteReminderAction(action, options);
    return;
  }
  const deps = resolveReminderActionDependencies(options);
  if (action.dismissReminderTaskId) {
    await deps.dismissOverdueTaskRemindersFn(action.dismissReminderTaskId, {
      source: action.dismissReminderSource
    });
    return;
  }
  await deps.clearTaskRemindersFn(action.clearRemindersTaskId, {
    preserveDeadlineReminders: action.preserveDeadlineReminders
  });
}
