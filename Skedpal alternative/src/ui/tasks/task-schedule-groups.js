import { saveTasks } from "../../data/db.js";
import {
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY,
  THIRTY_SIX,
  ONE,
  TWO,
  SIXTY_FOUR,
  TWO_THOUSAND_FIVE_HUNDRED
} from "../../constants.js";
import { state } from "../state/page-state.js";

function scheduleGroupUuid() {
  return globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : Math.random().toString(THIRTY_SIX).slice(TWO);
}

function uniqueTaskIds(taskIds = []) {
  return [...new Set((taskIds || []).filter(Boolean))];
}

function resolveSelectedTasks(taskIds, tasksCache = []) {
  const selectedIds = new Set(uniqueTaskIds(taskIds));
  return (Array.isArray(tasksCache) ? tasksCache : [])
    .filter((task) => selectedIds.has(task?.id));
}

function getShortTaskTitle(task) {
  const title = String(task?.title || "").trim();
  return title || "Task";
}

export function buildScheduleGroupName(tasks = []) {
  const selected = Array.isArray(tasks) ? tasks : [];
  if (selected.length <= 1) {return "Task batch";}
  const first = getShortTaskTitle(selected[0]);
  if (selected.length === TWO) {
    return `${first} + ${getShortTaskTitle(selected[1])}`.slice(0, SIXTY_FOUR);
  }
  return `${first} + ${selected.length - ONE} more`.slice(0, SIXTY_FOUR);
}

async function resolveScheduleGroupActionDeps(deps = {}) {
  return {
    saveTasksFn: deps.saveTasks || saveTasks,
    showNotificationBannerFn:
      deps.showNotificationBanner ||
      (await import("../notifications.js")).showNotificationBanner,
    loadTasksFn: deps.loadTasks || (await import("./tasks-actions.js")).loadTasks,
    tasksCache: deps.tasksCache || state.tasksCache
  };
}

export async function runScheduleGroupSelectedAction(taskIds, deps = {}) {
  const {
    saveTasksFn,
    showNotificationBannerFn,
    loadTasksFn,
    tasksCache
  } = await resolveScheduleGroupActionDeps(deps);
  const tasks = resolveSelectedTasks(taskIds, tasksCache);
  if (tasks.length < TWO) {
    showNotificationBannerFn("Select 2+ tasks.", { autoHideMs: TWO_THOUSAND_FIVE_HUNDRED });
    return false;
  }
  const scheduleGroupId = `schedule-group-${scheduleGroupUuid()}`;
  const scheduleGroupName = buildScheduleGroupName(tasks);
  const updates = tasks.map((task) => ({
    ...task,
    scheduleGroupId,
    scheduleGroupName,
    scheduleGroupMode: TASK_SCHEDULE_GROUP_MODE_SAME_DAY
  }));
  await saveTasksFn(updates);
  await loadTasksFn();
  showNotificationBannerFn(`${updates.length} tasks grouped`, {
    autoHideMs: TWO_THOUSAND_FIVE_HUNDRED
  });
  return true;
}
