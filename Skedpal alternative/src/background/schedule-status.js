import {
  TASK_STATUS_COMPLETED,
  TASK_STATUS_IGNORED,
  TASK_STATUS_SCHEDULED,
  TASK_STATUS_UNSCHEDULED
} from "../constants.js";
import { isTaskDeleted } from "../core/task-state.js";

export function resolveScheduleStatus(task, parentIds, ignored, taskPlacements) {
  if (task?.completed) {return TASK_STATUS_COMPLETED;}
  if (isTaskDeleted(task)) {return null;}
  if (parentIds.has(task.id)) {return null;}
  if (ignored.includes(task.id) && taskPlacements.length === 0) {return TASK_STATUS_IGNORED;}
  if (taskPlacements.length > 0) {return TASK_STATUS_SCHEDULED;}
  return TASK_STATUS_UNSCHEDULED;
}
