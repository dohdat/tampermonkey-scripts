import { maybeAutoSortSubsectionOnAdd } from "./task-auto-sort.js";

export async function refreshQuickAddTaskViews(refreshTasksFn) {
  if (!refreshTasksFn) {return false;}
  try {
    return await refreshTasksFn() !== false;
  } catch (error) {
    console.warn("Failed to refresh after quick add.", error);
    return false;
  }
}

export function dispatchQuickAddTasksUpdated(cacheRefreshed) {
  window.dispatchEvent(new CustomEvent("skedpal:tasks-updated", { detail: { cacheRefreshed } }));
}

export async function persistQuickAddTask(payload, tasks, { refreshTasksFn, saveQuickAddTaskFn }) {
  try {
    await saveQuickAddTaskFn(payload, tasks);
    if (!payload.subtaskParentId) {await maybeAutoSortSubsectionOnAdd(payload.section, payload.subsection);}
  } catch (error) {
    console.error("Failed to add task.", error);
    return null;
  }
  return { cacheRefreshed: await refreshQuickAddTaskViews(refreshTasksFn) };
}
