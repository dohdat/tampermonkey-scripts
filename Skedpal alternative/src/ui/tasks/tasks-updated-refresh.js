import { TASKS_UPDATED_REFRESH_DEBOUNCE_MS } from "../constants.js";

let tasksUpdatedRefreshTimer = null;

function runTasksUpdatedRefresh(loadTasks, updateScheduleSummary) {
  Promise.resolve()
    .then(() => loadTasks?.())
    .then((tasks) => updateScheduleSummary?.(tasks))
    .catch((error) => {
      console.warn("Failed to refresh task views after update.", error);
    });
}

function shouldDeferRefresh(options = {}) {
  return typeof options.shouldDefer === "function" && options.shouldDefer();
}

export function cancelQueuedTasksUpdatedRefresh() {
  if (tasksUpdatedRefreshTimer && typeof globalThis.clearTimeout === "function") {
    globalThis.clearTimeout(tasksUpdatedRefreshTimer);
  }
  tasksUpdatedRefreshTimer = null;
}

export function resetQueuedTasksUpdatedRefreshForTest() {
  cancelQueuedTasksUpdatedRefresh();
}

export function queueTasksUpdatedRefresh(loadTasks, updateScheduleSummary, options = {}) {
  const debounceMs = Number.isFinite(options.debounceMs)
    ? Math.max(0, options.debounceMs)
    : TASKS_UPDATED_REFRESH_DEBOUNCE_MS;
  if (tasksUpdatedRefreshTimer && typeof globalThis.clearTimeout === "function") {
    globalThis.clearTimeout(tasksUpdatedRefreshTimer);
  }
  if (typeof globalThis.setTimeout !== "function") {
    runTasksUpdatedRefresh(loadTasks, updateScheduleSummary);
    return true;
  }
  tasksUpdatedRefreshTimer = globalThis.setTimeout(() => {
    tasksUpdatedRefreshTimer = null;
    if (shouldDeferRefresh(options)) {
      queueTasksUpdatedRefresh(loadTasks, updateScheduleSummary, options);
      return;
    }
    runTasksUpdatedRefresh(loadTasks, updateScheduleSummary);
  }, debounceMs);
  return true;
}
