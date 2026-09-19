import { resolveOccurrenceDueDate } from "../../background/schedule-helpers.js";
import {
  DEFAULT_SCHEDULING_HORIZON_DAYS,
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  TASK_REPEAT_NONE,
  TASK_STATUS_SCHEDULED
} from "../../constants.js";
import { getUpcomingOccurrences } from "../../core/scheduler.js";
import { addDays, endOfDay } from "../../core/scheduler/date-utils.js";
import { hasPendingPartialCompletion } from "../../core/partial-completion.js";
import { isTaskInactive } from "../../core/task-state.js";

const NOTIFICATION_DEFERRED_SUBTASK_MODES = new Set([
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE
]);

function parseTaskDate(value) {
  if (!value) {return null;}
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function resolveNowDate(now) {
  const date = now instanceof Date ? now : new Date(now || Date.now());
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function getScheduledInstanceDates(task) {
  return (Array.isArray(task?.scheduledInstances) ? task.scheduledInstances : [])
    .map((instance) => parseTaskDate(instance?.start))
    .filter(Boolean);
}

function getTaskNotificationActionDate(task) {
  const dates = [
    parseTaskDate(task?.startFrom),
    parseTaskDate(task?.repeatAnchor),
    parseTaskDate(task?.scheduledStart),
    parseTaskDate(task?.deadline),
    ...getScheduledInstanceDates(task)
  ].filter(Boolean);
  if (!dates.length) {return null;}
  return dates.reduce((earliest, date) =>
    date < earliest ? date : earliest
  );
}

function isRepeatingTask(task) {
  return Boolean(task?.repeat && task.repeat.type !== TASK_REPEAT_NONE);
}

function hasScheduleAttempt(task) {
  return Boolean(parseTaskDate(task?.lastScheduledRun));
}

function getTaskOrderValue(task) {
  const order = Number(task?.order);
  return Number.isFinite(order) ? order : Number.POSITIVE_INFINITY;
}

function compareTasksByOrder(first, second) {
  const orderDelta = getTaskOrderValue(first) - getTaskOrderValue(second);
  if (orderDelta !== 0) {return orderDelta;}
  const titleDelta = String(first?.title || "").localeCompare(String(second?.title || ""));
  if (titleDelta !== 0) {return titleDelta;}
  return String(first?.id || "").localeCompare(String(second?.id || ""));
}

function buildTaskNotificationContext(tasks = []) {
  const taskById = new Map();
  const childrenByParentId = new Map();
  tasks.forEach((task) => {
    if (!task?.id || isTaskInactive(task)) {return;}
    taskById.set(task.id, task);
    const parentId = task.subtaskParentId;
    if (!parentId) {return;}
    if (!childrenByParentId.has(parentId)) {
      childrenByParentId.set(parentId, []);
    }
    childrenByParentId.get(parentId).push(task);
  });
  childrenByParentId.forEach((children) => children.sort(compareTasksByOrder));
  return { taskById, childrenByParentId };
}

function hasScheduledTaskInSubtree(task, context, visited = new Set()) {
  if (!task?.id || visited.has(task.id)) {return false;}
  visited.add(task.id);
  if (
    task.scheduleStatus === TASK_STATUS_SCHEDULED ||
    Boolean(parseTaskDate(task.scheduledStart)) ||
    getScheduledInstanceDates(task).length > 0
  ) {
    return true;
  }
  const children = context.childrenByParentId.get(task.id) || [];
  return children.some((child) => hasScheduledTaskInSubtree(child, context, visited));
}

function hasEarlierScheduledSibling(siblings, currentTaskId, context) {
  const currentIndex = siblings.findIndex((sibling) => sibling.id === currentTaskId);
  if (currentIndex <= 0) {return false;}
  const earlierSiblings = siblings.slice(0, currentIndex);
  return earlierSiblings.some((sibling) => hasScheduledTaskInSubtree(sibling, context));
}

function isDeferredByScheduledSibling(task, context) {
  if (!task?.id) {return false;}
  let currentTask = task;
  let parentId = task.subtaskParentId;
  const visitedParents = new Set();
  while (parentId && !visitedParents.has(parentId)) {
    visitedParents.add(parentId);
    const parent = context.taskById.get(parentId);
    if (!parent) {return false;}
    if (NOTIFICATION_DEFERRED_SUBTASK_MODES.has(parent.subtaskScheduleMode)) {
      const siblings = context.childrenByParentId.get(parentId) || [];
      if (hasEarlierScheduledSibling(siblings, currentTask.id, context)) {
        return true;
      }
    }
    currentTask = parent;
    parentId = parent.subtaskParentId;
  }
  return false;
}

function getHorizonDays(options = {}) {
  const days = Number(options.horizonDays ?? options.settings?.schedulingHorizonDays);
  return Number.isFinite(days) && days > 0 ? days : DEFAULT_SCHEDULING_HORIZON_DAYS;
}

function hasDueRepeatOccurrence(task, now, options = {}) {
  const horizonDays = getHorizonDays(options);
  const occurrences = getUpcomingOccurrences(
    task,
    now,
    1,
    horizonDays,
    options.allTasks
  );
  const nextOccurrence = occurrences[0]?.date;
  if (!(nextOccurrence instanceof Date) || Number.isNaN(nextOccurrence.getTime())) {
    return false;
  }
  const dueDate = resolveOccurrenceDueDate(task.repeat, nextOccurrence, endOfDay(addDays(now, horizonDays)));
  return dueDate <= now;
}

export function filterActionableNeedsSchedulingTasks(tasks = [], options = {}) {
  if (!Array.isArray(tasks)) {return [];}
  const now = resolveNowDate(options.now);
  const allTasks = Array.isArray(options.allTasks) ? options.allTasks : tasks;
  const context = buildTaskNotificationContext(allTasks);
  return tasks.filter((task) => {
    if (hasPendingPartialCompletion(task)) {return false;}
    if (isDeferredByScheduledSibling(task, context)) {return false;}
    const actionDate = getTaskNotificationActionDate(task);
    if (actionDate && actionDate > now && !hasScheduleAttempt(task)) {return false;}
    return !isRepeatingTask(task) || hasDueRepeatOccurrence(task, now, {
      ...options,
      allTasks
    });
  });
}
