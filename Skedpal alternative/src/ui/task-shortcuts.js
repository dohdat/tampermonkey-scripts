import { state } from "./state/page-state.js";
import { initTaskDeleteShortcut } from "./tasks/task-delete-shortcut.js";

function cleanupRegisteredShortcut(cleanup) {
  if (typeof cleanup === "function") {
    cleanup();
  }
}

export function registerTaskShortcutHandlers() {
  cleanupRegisteredShortcut(state.taskDeleteShortcutCleanup);
  state.taskDeleteShortcutCleanup = initTaskDeleteShortcut();
  return () => {
    cleanupRegisteredShortcut(state.taskDeleteShortcutCleanup);
    state.taskDeleteShortcutCleanup = null;
  };
}
