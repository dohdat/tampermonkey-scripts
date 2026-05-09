export function syncTaskDeadlineRemindersFromBackground() {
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
