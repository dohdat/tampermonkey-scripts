import { TASK_STATUS_SCHEDULED } from "../../constants.js";
import { buildSchedulingOnHoldTaskInfoMap } from "../../core/scheduler/subsection-scheduling-utils.js";
import { saveTask } from "../../data/db.js";
import { requestCalendarSyncJobStart } from "../calendar-sync-request.js";
import { state } from "../state/page-state.js";
import { clearTaskSchedule } from "./task-schedule-preservation.js";

function hasPersistedSchedule(task) {
  return (
    task?.scheduleStatus === TASK_STATUS_SCHEDULED ||
    Boolean(task?.scheduledStart || task?.scheduledEnd || task?.scheduledTimeMapId) ||
    (Array.isArray(task?.scheduledInstances) && task.scheduledInstances.length > 0)
  );
}

function buildOnHoldScheduleClears(tasks = [], settings = {}, now = new Date()) {
  const onHoldTaskInfoById = buildSchedulingOnHoldTaskInfoMap(tasks, settings, now);
  return (Array.isArray(tasks) ? tasks : [])
    .filter((task) =>
      task?.id &&
      !task.completed &&
      onHoldTaskInfoById.has(task.id) &&
      hasPersistedSchedule(task)
    )
    .map((task) => clearTaskSchedule(task));
}

function mergeTasksIntoStateCache(updates = []) {
  if (!updates.length || !Array.isArray(state.tasksCache)) {return;}
  const updateById = new Map(updates.map((task) => [task.id, task]));
  state.tasksCache = state.tasksCache.map((task) => updateById.get(task.id) || task);
}

export async function clearSchedulesForActiveHolds(options = {}) {
  const {
    now = new Date(),
    requestCalendarSyncJobStartFn = requestCalendarSyncJobStart,
    loadTasksFn = null
  } = options;
  const updates = buildOnHoldScheduleClears(state.tasksCache, state.settingsCache, now);
  if (!updates.length) {return [];}
  await Promise.all(updates.map((task) => saveTask(task)));
  mergeTasksIntoStateCache(updates);
  await requestCalendarSyncJobStartFn();
  if (typeof loadTasksFn === "function") {
    await loadTasksFn();
  }
  return updates;
}

export const __test = {
  buildOnHoldScheduleClears
};
