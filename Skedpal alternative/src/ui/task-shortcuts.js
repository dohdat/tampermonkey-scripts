import { state } from "./state/page-state.js";
import { initTaskDeleteShortcut } from "./tasks/task-delete-shortcut.js";
import { initTaskRescheduleShortcut } from "./tasks/task-reschedule-shortcut.js";

function cleanupRegisteredShortcut(cleanup) {
  if (typeof cleanup === "function") {
    cleanup();
  }
}

export function registerTaskShortcutHandlers() {
  cleanupRegisteredShortcut(state.taskDeleteShortcutCleanup);
  cleanupRegisteredShortcut(state.taskRescheduleShortcutCleanup);
  state.taskDeleteShortcutCleanup = initTaskDeleteShortcut();
  state.taskRescheduleShortcutCleanup = initTaskRescheduleShortcut();
  return () => {
    cleanupRegisteredShortcut(state.taskDeleteShortcutCleanup);
    cleanupRegisteredShortcut(state.taskRescheduleShortcutCleanup);
    state.taskDeleteShortcutCleanup = null;
    state.taskRescheduleShortcutCleanup = null;
  };
}
