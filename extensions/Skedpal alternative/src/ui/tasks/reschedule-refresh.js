import { TASK_STATUS_SCHEDULED } from "../constants.js";
import { state } from "../state/page-state.js";
import { applyRescheduleTaskUpdates } from "./reschedule-task-updates.js";

export function shouldUseRescheduleTaskUpdates(didReschedule, response = {}) {
  return Boolean(
    didReschedule &&
    Array.isArray(response?.updatedTasks) &&
    !response?.deleted
  );
}

function hasExpiredBlocksMissingFromUpdates(tasks, updatedTasks) {
  const updatedIds = new Set(updatedTasks.map((task) => task?.id));
  const now = Date.now();
  return tasks.some((task) =>
    task.scheduleStatus === TASK_STATUS_SCHEDULED &&
    !updatedIds.has(task.id) &&
    Array.isArray(task.scheduledInstances) &&
    task.scheduledInstances.some((instance) => new Date(instance?.end || "").getTime() <= now)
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
  // An earlier background run may have already moved these blocks in storage.
  if (hasExpiredBlocksMissingFromUpdates(state.tasksCache, response.updatedTasks)) {
    return deps.loadTasksFn({ preserveNotes: true });
  }
  const tasks = deps.applyRescheduleTaskUpdatesFn(response.updatedTasks);
  deps.renderTimeMapsAndTasksFn(state.tasksTimeMapsCache);
  return tasks;
}

export { applyRescheduleTaskUpdates };
