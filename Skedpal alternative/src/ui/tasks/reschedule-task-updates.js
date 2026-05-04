import { state } from "../state/page-state.js";

export function applyRescheduleTaskUpdates(updatedTasks = []) {
  const updatesById = new Map(
    (Array.isArray(updatedTasks) ? updatedTasks : [])
      .filter((task) => task?.id)
      .map((task) => [task.id, task])
  );
  if (!updatesById.size) {return state.tasksCache;}
  state.tasksCache = (state.tasksCache || []).map((task) =>
    updatesById.get(task.id) || task);
  return state.tasksCache;
}
