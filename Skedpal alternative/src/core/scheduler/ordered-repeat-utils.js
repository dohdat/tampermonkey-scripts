import { addDays, endOfDay, getLocalDateKey, startOfDay } from "./date-utils.js";
import { TWO } from "../../constants.js";
import { buildCompletedOccurrenceStore } from "./completion-utils.js";

export function resolveOrderedRepeatAnchor(task, fallback) {
  const value = task?.repeatAnchor || task?.startFrom || task?.deadline || fallback;
  const date = value instanceof Date ? new Date(value) : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date(fallback) : date;
}

function compareTaskOrder(a, b) {
  const aOrder = Number.isFinite(Number(a?.order)) ? Number(a.order) : Number.MAX_SAFE_INTEGER;
  const bOrder = Number.isFinite(Number(b?.order)) ? Number(b.order) : Number.MAX_SAFE_INTEGER;
  if (aOrder !== bOrder) {return aOrder - bOrder;}
  return String(a?.title || "").localeCompare(String(b?.title || ""));
}

export function getOrderedRepeatChildren(tasks = [], parentId = "") {
  return (Array.isArray(tasks) ? tasks : [])
    .filter((task) => task?.subtaskParentId === parentId)
    .sort(compareTaskOrder);
}

function getCompletionBasedOrderedState(children) {
  let completedCount = 0;
  let latestCompletedDate = null;
  children.forEach((child) => {
    const store = buildCompletedOccurrenceStore(child?.completedOccurrences);
    completedCount += store.dates.length;
    store.dates.forEach((date) => {
      if (!latestCompletedDate || date > latestCompletedDate) {
        latestCompletedDate = date;
      }
    });
  });
  return { completedCount, latestCompletedDate };
}

function isValidDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function isCompletionBasedDailyRepeat(repeat) {
  return repeat?.unit === "day" && repeat.dayMode === "completion";
}

function hasReachedRepeatCount(repeat, completedCount) {
  return Boolean(
    repeat?.end?.type === "after" &&
    repeat.end.count &&
    completedCount >= Math.max(0, Number(repeat.end.count) || 0)
  );
}

function resolveCompletionCycleStart(parent, latestCompletedDate, interval, now) {
  const anchor = resolveOrderedRepeatAnchor(parent, now);
  return latestCompletedDate
    ? addDays(startOfDay(latestCompletedDate), interval)
    : startOfDay(anchor);
}

function resolveCompletionCandidate(cycleStart, now) {
  const today = startOfDay(now);
  return cycleStart < today ? today : cycleStart;
}

function resolveCompletionEndDate(repeat, horizonEnd) {
  if (repeat?.end?.type !== "on" || !repeat.end.date) {
    return horizonEnd;
  }
  return endOfDay(new Date(repeat.end.date));
}

function isCompletionCandidateOutOfBounds(candidate, endDate, horizonEnd) {
  return !isValidDate(endDate) || candidate > endDate || candidate > horizonEnd;
}

export function buildCompletionBasedOrderedRepeatEntry(
  parent,
  children = [],
  now,
  horizonEnd
) {
  const repeat = parent?.repeat;
  if (!isCompletionBasedDailyRepeat(repeat) || !children.length || !isValidDate(now) || !isValidDate(horizonEnd)) {
    return null;
  }
  const { completedCount, latestCompletedDate } = getCompletionBasedOrderedState(children);
  if (hasReachedRepeatCount(repeat, completedCount)) {
    return null;
  }
  const interval = Math.max(1, Number(repeat.interval) || 1);
  const cycleStart = resolveCompletionCycleStart(parent, latestCompletedDate, interval, now);
  const candidate = resolveCompletionCandidate(cycleStart, now);
  const endDate = resolveCompletionEndDate(repeat, horizonEnd);
  if (isCompletionCandidateOutOfBounds(candidate, endDate, horizonEnd)) {
    return null;
  }
  return {
    date: endOfDay(candidate),
    cycleStart,
    occurrenceIndex: 0,
    nextChildPosition: completedCount % children.length
  };
}

function buildOccurrenceKey(entry) {
  const dateKey = getLocalDateKey(entry?.date);
  if (!dateKey) {return "";}
  return `${dateKey}:${Number(entry?.occurrenceIndex) || 0}`;
}

function isOrderedRepeatParent(task) {
  return Boolean(
    task?.repeat?.type &&
    task.repeat.type !== "none" &&
    task.repeat.repeatSubtasksInOrder
  );
}

export function buildOrderedRepeatContext(tasks = [], parentEntriesById = new Map()) {
  const childrenByParent = new Map();
  const taskList = Array.isArray(tasks) ? tasks : [];
  taskList.forEach((task) => {
    if (!task?.subtaskParentId) {return;}
    if (!childrenByParent.has(task.subtaskParentId)) {
      childrenByParent.set(task.subtaskParentId, []);
    }
    childrenByParent.get(task.subtaskParentId).push(task);
  });

  const contextByChildId = new Map();
  taskList.forEach((parent) => {
    if (!isOrderedRepeatParent(parent)) {return;}
    const children = getOrderedRepeatChildren(taskList, parent.id);
    if (children.length < TWO) {return;}
    const parentEntries = parentEntriesById.get(parent.id) || [];
    const occurrenceIndexByKey = new Map();
    parentEntries.forEach((entry, index) => {
      const key = buildOccurrenceKey(entry);
      if (key) {occurrenceIndexByKey.set(key, index);}
    });
    children.forEach((child, position) => {
      contextByChildId.set(child.id, { occurrenceIndexByKey, position, childCount: children.length });
    });
  });
  return contextByChildId;
}

export function filterOrderedRepeatEntries(task, entries = [], contextByChildId = new Map()) {
  const context = contextByChildId.get(task?.id);
  if (!context) {return entries;}
  return entries.filter((entry) => {
    const occurrenceIndex = context.occurrenceIndexByKey.get(buildOccurrenceKey(entry));
    if (!Number.isFinite(occurrenceIndex)) {return true;}
    return occurrenceIndex % context.childCount === context.position;
  });
}
