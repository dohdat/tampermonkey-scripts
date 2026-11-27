import { getOccurrenceEntries } from "../core/scheduler/occurrences.js";
import {
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  TASK_SEQUENTIAL_FUTURE_BLOCKED_TOOLTIP_PREFIX,
  TASK_REPEAT_NONE,
  TWO,
  UPCOMING_OCCURRENCE_LOOKAHEAD_DAYS
} from "./constants.js";
import { addDays, endOfDay } from "./report-timemap-helpers.js";

function resolveSequentialSingleNextOccurrenceAt(task, tasks, now) {
  if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {
    return Number.POSITIVE_INFINITY;
  }
  const occurrenceHorizonEnd = endOfDay(addDays(now, UPCOMING_OCCURRENCE_LOOKAHEAD_DAYS));
  const entries = getOccurrenceEntries(task, now, occurrenceHorizonEnd, tasks);
  const firstDate = entries[0]?.date;
  if (!(firstDate instanceof Date) || Number.isNaN(firstDate.getTime())) {
    return Number.POSITIVE_INFINITY;
  }
  return firstDate.getTime();
}

export function buildSequentialSingleNextChildMap(tasks, now = new Date()) {
  const byParent = (tasks || []).reduce((map, task, index) => {
    if (!task?.subtaskParentId) {return map;}
    if (!map.has(task.subtaskParentId)) {map.set(task.subtaskParentId, []);}
    map.get(task.subtaskParentId).push({
      id: task.id,
      order: Number(task.order),
      completed: Boolean(task.completed),
      nextOccurrenceAt: resolveSequentialSingleNextOccurrenceAt(task, tasks, now),
      index
    });
    return map;
  }, new Map());
  const parentModeById = (tasks || []).reduce((map, task) => {
    if (!task?.id) {return map;}
    map.set(task.id, task.subtaskScheduleMode || "");
    return map;
  }, new Map());
  const nextChildByParent = new Map();
  byParent.forEach((children, parentId) => {
    if (parentModeById.get(parentId) !== SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE) {return;}
    const active = children.filter((child) => !child.completed);
    if (!active.length) {return;}
    active.sort((a, b) => {
      const aNextOccurrenceAt = Number.isFinite(a.nextOccurrenceAt)
        ? a.nextOccurrenceAt
        : Number.MAX_SAFE_INTEGER;
      const bNextOccurrenceAt = Number.isFinite(b.nextOccurrenceAt)
        ? b.nextOccurrenceAt
        : Number.MAX_SAFE_INTEGER;
      if (aNextOccurrenceAt !== bNextOccurrenceAt) {
        return aNextOccurrenceAt - bNextOccurrenceAt;
      }
      const aOrder = Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
      const bOrder = Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) {return aOrder - bOrder;}
      return a.index - b.index;
    });
    nextChildByParent.set(parentId, active[0].id);
  });
  return nextChildByParent;
}

export function isSequentialSingleBlocked(task, nextChildByParent) {
  if (!task?.subtaskParentId) {return false;}
  if (!nextChildByParent?.has(task.subtaskParentId)) {return false;}
  const nextChildId = nextChildByParent.get(task.subtaskParentId);
  return Boolean(nextChildId && nextChildId !== task.id);
}

function buildTaskById(tasks = []) {
  return new Map((tasks || []).filter((task) => task?.id).map((task) => [task.id, task]));
}

function buildChildrenByParent(tasks = []) {
  const byParent = new Map();
  (tasks || []).forEach((task, index) => {
    if (!task?.subtaskParentId) {return;}
    if (!byParent.has(task.subtaskParentId)) {byParent.set(task.subtaskParentId, []);}
    byParent.get(task.subtaskParentId).push({ task, index });
  });
  return byParent;
}

function getTaskTitle(task) {
  return String(task?.title || "").trim() || "Untitled task";
}

function buildSequentialBlockedReason(blocker) {
  return `${TASK_SEQUENTIAL_FUTURE_BLOCKED_TOOLTIP_PREFIX}: ${getTaskTitle(blocker)} starts in the future`;
}

function getLocalDateKey(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {return "";}
  const month = `${date.getMonth() + 1}`.padStart(TWO, "0");
  const day = `${date.getDate()}`.padStart(TWO, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function isStartFromAfterToday(task, now) {
  const startKey = getLocalDateKey(task?.startFrom);
  const todayKey = getLocalDateKey(now);
  return Boolean(startKey && todayKey && startKey > todayKey);
}

function resolveOrderValue(value) {
  if (value === null || value === undefined) {return Number.NaN;}
  if (typeof value === "string" && value.trim() === "") {return Number.NaN;}
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Number.NaN;
}

function resolveSortableOrder(task) {
  const order = resolveOrderValue(task?.order);
  return Number.isFinite(order) ? order : Number.MAX_SAFE_INTEGER;
}

function compareSequentialSiblingEntries(a, b) {
  const orderDiff = resolveSortableOrder(a.task) - resolveSortableOrder(b.task);
  if (orderDiff) {return orderDiff;}
  const titleDiff = getTaskTitle(a.task).localeCompare(getTaskTitle(b.task));
  if (titleDiff) {return titleDiff;}
  return a.index - b.index;
}

function findFutureStartBlockerInSubtree(task, childrenByParent, now) {
  if (!task || task.completed) {return null;}
  if (isStartFromAfterToday(task, now)) {return task;}
  const children = [...(childrenByParent.get(task.id) || [])].sort(compareSequentialSiblingEntries);
  for (const child of children) {
    const blocker = findFutureStartBlockerInSubtree(child.task, childrenByParent, now);
    if (blocker) {return blocker;}
  }
  return null;
}

function findEarlierSequentialFutureBlocker(current, parent, childrenByParent, now) {
  if (parent?.subtaskScheduleMode !== SUBTASK_SCHEDULE_SEQUENTIAL) {return null;}
  const siblings = [...(childrenByParent.get(parent.id) || [])].sort(compareSequentialSiblingEntries);
  const currentIndex = siblings.findIndex((entry) => entry.task?.id === current.id);
  if (currentIndex <= 0) {return null;}
  for (const entry of siblings.slice(0, currentIndex)) {
    const blocker = findFutureStartBlockerInSubtree(entry.task, childrenByParent, now);
    if (blocker) {return blocker;}
  }
  return null;
}

function resolveSequentialFutureBlockedReason(task, context) {
  const {
    childrenByParent,
    nextChildByParent,
    now,
    taskById
  } = context;
  let current = task;
  let parentId = current?.subtaskParentId || "";
  while (parentId) {
    const parent = taskById.get(parentId);
    const nextChildId = nextChildByParent?.get(parentId);
    if (nextChildId && nextChildId !== current.id) {
      const blocker = findFutureStartBlockerInSubtree(taskById.get(nextChildId), childrenByParent, now);
      if (blocker) {return buildSequentialBlockedReason(blocker);}
    }
    const earlierBlocker = findEarlierSequentialFutureBlocker(current, parent, childrenByParent, now);
    if (earlierBlocker) {return buildSequentialBlockedReason(earlierBlocker);}
    current = parent;
    parentId = current?.subtaskParentId || "";
  }
  return "";
}

export function buildSequentialFutureBlockedReasonMap(tasks, now = new Date()) {
  const nextChildByParent = buildSequentialSingleNextChildMap(tasks, now);
  const taskById = buildTaskById(tasks);
  const childrenByParent = buildChildrenByParent(tasks);
  const context = {
    childrenByParent,
    nextChildByParent,
    now,
    taskById
  };
  const reasonById = new Map();
  (tasks || []).forEach((task) => {
    const reason = resolveSequentialFutureBlockedReason(task, context);
    if (reason) {
      reasonById.set(task.id, reason);
    }
  });
  return reasonById;
}

export function buildSequentialSingleFutureBlockedTaskMap(tasks, now = new Date()) {
  const reasonById = buildSequentialFutureBlockedReasonMap(tasks, now);
  const blockedById = new Map();
  reasonById.forEach((reason, taskId) => {
    blockedById.set(taskId, true);
  });
  return blockedById;
}
