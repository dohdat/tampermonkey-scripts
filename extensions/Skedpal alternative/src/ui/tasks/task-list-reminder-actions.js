import {
  openTaskReminderModal,
  dismissOverdueTaskReminders,
  clearTaskReminders
} from "./task-reminders.js";
import { acceptTaskReminder } from "./task-reminder-accept.js";

function resolveReminderActionDependencies(options = {}) {
  return {
    openTaskReminderModalFn:
      typeof options.openTaskReminderModalFn === "function"
        ? options.openTaskReminderModalFn
        : openTaskReminderModal,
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
  return Boolean(action.remindTaskId || action.dismissReminderTaskId ||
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
  const deps = resolveReminderActionDependencies(options);
  if (action.remindTaskId) {
    deps.openTaskReminderModalFn(action.remindTaskId, { event: options.event });
    return;
  }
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
  await deps.clearTaskRemindersFn(action.clearRemindersTaskId);
}
