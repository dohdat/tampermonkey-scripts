import { maybeAutoSortSubsectionOnAdd } from "./task-auto-sort.js";

export async function persistQuickAddTask(payload, tasks, { refreshTasksFn, saveQuickAddTaskFn }) {
  try {
    await saveQuickAddTaskFn(payload, tasks);
    if (!payload.subtaskParentId) {await maybeAutoSortSubsectionOnAdd(payload.section, payload.subsection);}
    await refreshTasksFn();
    return true;
  } catch (error) {
    console.error("Failed to add task.", error);
    return false;
  }
}
