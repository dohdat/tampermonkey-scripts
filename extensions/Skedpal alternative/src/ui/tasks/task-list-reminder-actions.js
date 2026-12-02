import {
  dismissOverdueTaskReminders,
  clearTaskReminders
} from "./task-reminders.js";
import { acceptTaskReminder } from "./task-reminder-accept.js";
import { addQuickTaskReminder } from "./task-quick-reminder.js";

export function parseTaskReminderAction(dataset) {
  return {
    addTaskReminderId: dataset.addTaskReminder,
    reminderOffsetDays: dataset.reminderOffsetDays,
    openTaskReminderPickerId: dataset.openTaskReminderPicker,
    dismissReminderTaskId: dataset.dismissReminder,
    dismissReminderSource: dataset.dismissReminderSource,
    acceptReminderTaskId: dataset.acceptReminder,
    acceptReminderId: dataset.acceptReminderId,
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
    acceptTaskReminderFn:
      typeof options.acceptTaskReminderFn === "function" ? options.acceptTaskReminderFn : acceptTaskReminder,
    clearTaskRemindersFn:
      typeof options.clearTaskRemindersFn === "function" ? options.clearTaskRemindersFn : clearTaskReminders
  };
}

export function hasReminderAction(action) {
  return Boolean(action.addTaskReminderId || action.dismissReminderTaskId ||
    action.acceptReminderTaskId || action.clearRemindersTaskId);
}

function setAcceptReminderFeedback(button, accepted) {
  if (!button?.classList) {return false;}
  button.classList.toggle("task-reminder-accept-btn--accepted", accepted);
  button.disabled = accepted;
  button.setAttribute("aria-label", accepted ? "Accepted reminder" : "Accept reminder");
  button.setAttribute("data-skedpal-tooltip", accepted ? "Accepted" : "Accept reminder");
  return true;
}

async function handleAcceptReminderAction(action, options, deps) {
  const button = options.triggerElement;
  setAcceptReminderFeedback(button, true);
  try {
    const accepted = await deps.acceptTaskReminderFn(
      action.acceptReminderTaskId,
      action.acceptReminderId
    );
    if (!accepted) {
      setAcceptReminderFeedback(button, false);
    }
  } catch (error) {
    setAcceptReminderFeedback(button, false);
    throw error;
  }
}

export async function handleReminderAction(action, options = {}) {
  if (action.addTaskReminderId) {
    options.closeTaskActionMenusFn?.();
    const addReminder = options.addQuickTaskReminderFn || addQuickTaskReminder;
    await addReminder(action.addTaskReminderId, { offsetDays: action.reminderOffsetDays });
    return;
  }
  const deps = resolveReminderActionDependencies(options);
  if (action.dismissReminderTaskId) {
    await deps.dismissOverdueTaskRemindersFn(action.dismissReminderTaskId, {
      source: action.dismissReminderSource
    });
    return;
  }
  if (action.acceptReminderTaskId) {
    await handleAcceptReminderAction(action, options, deps);
    return;
  }
  await deps.clearTaskRemindersFn(action.clearRemindersTaskId, {
    preserveDeadlineReminders: action.preserveDeadlineReminders
  });
}
