import { state } from "./state/page-state.js";
import { initTaskDeleteShortcut } from "./tasks/task-delete-shortcut.js";
import { initTaskSelectionShortcut } from "./tasks/task-selection-shortcut.js";

function cleanupRegisteredShortcut(cleanup) {
  if (typeof cleanup === "function") {
    cleanup();
  }
}

export function registerTaskShortcutHandlers() {
  cleanupRegisteredShortcut(state.taskShortcutCleanup);
  const cleanupFns = [
    initTaskDeleteShortcut(),
    initTaskSelectionShortcut()
  ];
  state.taskShortcutCleanup = () => {
    cleanupFns.forEach((cleanup) => cleanupRegisteredShortcut(cleanup));
  };
  return () => {
    cleanupRegisteredShortcut(state.taskShortcutCleanup);
    state.taskShortcutCleanup = null;
  };
}
