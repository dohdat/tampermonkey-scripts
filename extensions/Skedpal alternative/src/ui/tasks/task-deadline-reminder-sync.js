import { TASK_REMINDERS_DUE_MESSAGE } from "../../core/constants.js";

export function syncTaskRemindersFromBackground() {
  const runtime = globalThis.chrome?.runtime;
  if (typeof runtime?.sendMessage !== "function") {return false;}
  try {
    runtime.sendMessage({ type: "task-deadline-reminders-updated" }, () => {
      void runtime.lastError;
    });
  } catch (_error) {
    return false;
  }
  return true;
}

export function registerTaskRemindersDueListener(onDue) {
  const messages = globalThis.chrome?.runtime?.onMessage;
  if (!messages?.addListener) {return () => {};}

  function handleMessage(message) {
    if (message?.type === TASK_REMINDERS_DUE_MESSAGE) {onDue();}
  }

  messages.addListener(handleMessage);
  return () => messages.removeListener(handleMessage);
}
