import {
  TASK_STATUS_IGNORED,
  TASK_STATUS_SCHEDULED,
  TASK_STATUS_UNSCHEDULED
} from "../../constants.js";
import { isTaskInactive } from "../../core/task-state.js";

function getLatestRun(tasks = []) {
  return tasks.reduce((latest, task) => {
    if (!task?.lastScheduledRun) {return latest;}
    const next = new Date(task.lastScheduledRun);
    if (Number.isNaN(next.getTime())) {return latest;}
    return latest ? new Date(Math.max(latest.getTime(), next.getTime())) : next;
  }, null);
}

export function getScheduleSummaryCounts(tasks = []) {
  const activeTasks = Array.isArray(tasks)
    ? tasks.filter((task) => task && !isTaskInactive(task))
    : [];

  return {
    scheduled: activeTasks.filter((task) => task.scheduleStatus === TASK_STATUS_SCHEDULED).length,
    unscheduled: activeTasks.filter((task) => task.scheduleStatus === TASK_STATUS_UNSCHEDULED).length,
    ignored: activeTasks.filter((task) => task.scheduleStatus === TASK_STATUS_IGNORED).length,
    lastRun: getLatestRun(activeTasks)
  };
}
