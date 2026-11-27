import { state } from "../state/page-state.js";
import { applyRescheduleTaskUpdates } from "./reschedule-task-updates.js";

export function shouldUseRescheduleTaskUpdates(didReschedule, response = {}) {
  return Boolean(
    didReschedule &&
    Array.isArray(response?.updatedTasks) &&
    !response?.deleted
  );
}

export async function refreshTasksAfterReschedule({
  deps,
  didReschedule,
  response
}) {
  if (!shouldUseRescheduleTaskUpdates(didReschedule, response)) {
    return deps.loadTasksFn();
  }
  const tasks = deps.applyRescheduleTaskUpdatesFn(response.updatedTasks);
  deps.renderTimeMapsAndTasksFn(state.tasksTimeMapsCache);
  return tasks;
}

export { applyRescheduleTaskUpdates };
