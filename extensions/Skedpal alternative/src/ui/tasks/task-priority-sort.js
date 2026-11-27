import { DEFAULT_TASK_PRIORITY, TWO } from "../../constants.js";
import { getNextOrder, sortTasksByOrder } from "../utils.js";
import { groupTasksByFutureStart } from "./task-future-start.js";

function getPriorityValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : DEFAULT_TASK_PRIORITY;
}

function compareTaskPriority(a, b) {
  return getPriorityValue(b.priority) - getPriorityValue(a.priority);
}

function getOrderValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

function getLocalDateKey(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {return "";}
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(TWO, "0");
  const day = `${date.getDate()}`.padStart(TWO, "0");
  return `${year}-${month}-${day}`;
}

function getContainerKey(section, subsection) {
  return `${section || ""}__${subsection || ""}`;
}

function getSubsectionDescendantIds(subsections = [], rootId = "") {
  if (!rootId) {return new Set();}
  const childrenByParent = (subsections || []).reduce((map, sub) => {
    const pid = sub.parentId || "";
    if (!map.has(pid)) {map.set(pid, []);}
    map.get(pid).push(sub.id);
    return map;
  }, new Map());
  const visited = new Set();
  const stack = [rootId];
  while (stack.length) {
    const current = stack.pop();
    if (!current || visited.has(current)) {continue;}
    visited.add(current);
    const children = childrenByParent.get(current) || [];
    children.forEach((childId) => {
      if (!visited.has(childId)) {stack.push(childId);}
    });
  }
  return visited;
}

function getStartFromBucket(task, todayKey) {
  const startKey = getLocalDateKey(task?.startFrom);
  if (!startKey) {return 0;}
  return startKey > todayKey ? 1 : 0;
}

export function computeSubsectionPrioritySortUpdates(
  tasks,
  sectionId,
  subsectionId,
  options = {}
) {
  const deprioritizeFutureStartFrom = options.deprioritizeFutureStartFrom ?? true;
  const key = getContainerKey(sectionId, subsectionId);
  const inContainer = (tasks || []).filter(
    (task) => getContainerKey(task.section, task.subsection) === key
  );
  if (inContainer.length <= 1) {return { updates: [], changed: false };}
  const idsInContainer = new Set(inContainer.map((task) => task.id));
  const roots = inContainer.filter(
    (task) => !task.subtaskParentId || !idsInContainer.has(task.subtaskParentId)
  );
  if (roots.length <= 1) {return { updates: [], changed: false };}
  const todayKey = getLocalDateKey(new Date());
  const sortedRoots = [...roots].sort((a, b) => {
    if (deprioritizeFutureStartFrom) {
      const startFromDiff = getStartFromBucket(a, todayKey) - getStartFromBucket(b, todayKey);
      if (startFromDiff) {return startFromDiff;}
    }
    const priorityDiff = compareTaskPriority(a, b);
    if (priorityDiff) {return priorityDiff;}
    const orderDiff = getOrderValue(a.order) - getOrderValue(b.order);
    if (orderDiff) {return orderDiff;}
    return (a.title || "").localeCompare(b.title || "");
  });
  const originalById = new Map((tasks || []).map((task) => [task.id, task]));
  const updates = [];
  sortedRoots.forEach((task, index) => {
    const desiredOrder = index + 1;
    const original = originalById.get(task.id);
    if (!original || original.order !== desiredOrder) {
      updates.push({ ...task, order: desiredOrder });
    }
  });
  return { updates, changed: updates.length > 0 };
}

export function computeFutureStartPrioritySortUpdates(tasks, sectionId, subsectionId, now) {
  const key = getContainerKey(sectionId, subsectionId);
  const inContainer = tasks.filter((task) => getContainerKey(task.section, task.subsection) === key);
  const futureRoots = groupTasksByFutureStart(inContainer, now)
    .filter((group) => group.isFuture)
    .map((group) => group.root);
  const currentOrder = sortTasksByOrder(futureRoots);
  const priorityOrder = [...currentOrder].sort(compareTaskPriority);
  if (priorityOrder.every((task, index) => task === currentOrder[index])) {return [];}

  // Preserve active task order by assigning positions only to the future roots.
  const firstOrder = getNextOrder(sectionId, subsectionId, inContainer);
  return priorityOrder.map((task, index) => ({ ...task, order: firstOrder + index }));
}

export function computeSubsectionTreePrioritySortUpdates(
  tasks,
  sectionId,
  subsectionId,
  subsections = [],
  options = {}
) {
  const subsectionIds = [...getSubsectionDescendantIds(subsections, subsectionId)];
  const updates = subsectionIds.flatMap((id) =>
    computeSubsectionPrioritySortUpdates(tasks, sectionId, id, options).updates
  );
  return { updates, changed: updates.length > 0 };
}
