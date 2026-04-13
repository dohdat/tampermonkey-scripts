import { saveTask } from "../../data/db.js";
import {
  TASK_REPEAT_NONE,
  TASK_STATUS_COMPLETED
} from "../constants.js";
import { showNotificationBanner, showUndoBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { getTaskAndDescendants } from "../utils.js";
import { playTaskCompletionSound } from "../task-completion-sound.js";
import { loadTasks, openRepeatCompleteModal } from "./tasks-actions.js";
import { getSelectedRootTaskIds, getSelectedTaskCards } from "./task-selection-utils.js";

function cloneTask(task) {
  return JSON.parse(JSON.stringify(task));
}

export function buildSelectedTaskCompletionPlan(taskIds = [], tasks = [], options = {}) {
  const repeatNoneValue = options.repeatNoneValue || TASK_REPEAT_NONE;
  const rootIds = [...new Set(taskIds.filter(Boolean))];
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
  const affectedById = new Map();
  const eligibleRootIds = [];
  const repeatRootIds = [];
  const alreadyCompletedRootIds = [];

  rootIds.forEach((taskId) => {
    const task = byId.get(taskId);
    if (!task) {return;}
    if (task.repeat && task.repeat.type !== repeatNoneValue && !task.completed) {
      repeatRootIds.push(taskId);
      return;
    }
    if (task.completed) {
      alreadyCompletedRootIds.push(taskId);
      return;
    }
    eligibleRootIds.push(taskId);
    getTaskAndDescendants(taskId, tasks).forEach((affectedTask) => {
      affectedById.set(affectedTask.id, affectedTask);
    });
  });

  const snapshots = [...affectedById.values()].map(cloneTask);
  const completedAt = options.completedAt || new Date().toISOString();
  const updates = snapshots.map((task) => ({
    ...task,
    completed: true,
    completedAt,
    scheduleStatus: TASK_STATUS_COMPLETED
  }));

  return {
    rootIds,
    eligibleRootIds,
    repeatRootIds,
    alreadyCompletedRootIds,
    snapshots,
    updates
  };
}

function buildCompletionHeadline(plan, tasks = []) {
  if (plan.eligibleRootIds.length === 1) {
    const target = tasks.find((task) => task.id === plan.eligibleRootIds[0]);
    const name = target?.title || "Untitled task";
    const extra = plan.snapshots.length > 1 ? ` and ${plan.snapshots.length - 1} subtasks` : "";
    return `Completed "${name}"${extra}.`;
  }
  return `Completed ${plan.eligibleRootIds.length} tasks.`;
}

function buildRepeatSkipMessage(plan) {
  if (!plan.repeatRootIds.length) {return "";}
  const count = plan.repeatRootIds.length;
  return `Skipped ${count} repeating task${count === 1 ? "" : "s"}. Complete ${count === 1 ? "it" : "them"} individually.`;
}

function resolveSelectedCompletionContext(options = {}) {
  const tasks = options.tasks || state.tasksCache || [];
  const cards = options.cards || getSelectedTaskCards();
  const rootTaskIds = options.rootTaskIds || getSelectedRootTaskIds(cards, tasks);
  const plan = buildSelectedTaskCompletionPlan(rootTaskIds, tasks, {
    repeatNoneValue: options.repeatNoneValue,
    completedAt: options.completedAt
  });
  return { tasks, plan };
}

function handleNoEligibleCompletionPlan(plan, tasks, options = {}) {
  if (!plan.updates.length) {
    if (plan.repeatRootIds.length === 1 && plan.rootIds.length === 1) {
      const repeatTask = tasks.find((task) => task.id === plan.repeatRootIds[0]);
      if (repeatTask) {
        const openRepeatModal = options.openRepeatCompleteModal || openRepeatCompleteModal;
        openRepeatModal(repeatTask);
        return true;
      }
    }
    const notify = options.showNotificationBanner || showNotificationBanner;
    if (plan.repeatRootIds.length) {
      notify(buildRepeatSkipMessage(plan), { autoHideMs: 3500 });
      return false;
    }
    if (plan.alreadyCompletedRootIds.length) {
      notify("Selected tasks are already complete.", { autoHideMs: 2500 });
    }
    return false;
  }
  return null;
}

async function applySelectedTaskCompletion(plan, tasks, options = {}) {
  const persistTask = options.saveTask || saveTask;
  const reloadTasks = options.loadTasks || loadTasks;
  const undoBanner = options.showUndoBanner || showUndoBanner;
  const notify = options.showNotificationBanner || showNotificationBanner;
  const playCompletionSound = options.playTaskCompletionSound || playTaskCompletionSound;

  await Promise.all(plan.updates.map((task) => persistTask(task)));
  void playCompletionSound();
  await reloadTasks();
  undoBanner(buildCompletionHeadline(plan, tasks), async () => {
    await Promise.all(plan.snapshots.map((task) => persistTask(task)));
    await reloadTasks();
  });

  const repeatMessage = buildRepeatSkipMessage(plan);
  if (repeatMessage) {
    notify(repeatMessage, { autoHideMs: 3500 });
  }

  return true;
}

export async function completeSelectedTasks(options = {}) {
  const { tasks, plan } = resolveSelectedCompletionContext(options);
  if (!plan.rootIds.length) {return false;}
  const noEligibleResult = handleNoEligibleCompletionPlan(plan, tasks, options);
  if (noEligibleResult !== null) {return noEligibleResult;}
  return applySelectedTaskCompletion(plan, tasks, options);
}
