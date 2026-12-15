import { TASK_STATUS_UNSCHEDULED } from "../constants.js";
import { getNextOrder, getNextSubtaskOrder, getTaskAndDescendants, uuid } from "../utils.js";

function buildDuplicateMap(tasksToClone) {
  const map = new Map();
  tasksToClone.forEach((task) => {
    map.set(task.id, uuid());
  });
  return map;
}

function findKeptParentId(original, rootId, keptSet, byId) {
  let currentId = original.subtaskParentId || "";
  while (currentId && !keptSet.has(currentId)) {
    currentId = byId.get(currentId)?.subtaskParentId || rootId;
  }
  if (!currentId || !keptSet.has(currentId)) {
    return "";
  }
  return currentId;
}

function resolveKeptParentId(original, rootId, rootParentId, keptSet, byId, idMap) {
  if (original.id === rootId) {
    return rootParentId || null;
  }
  const fallback = idMap.get(rootId) || null;
  const keptParentId = findKeptParentId(original, rootId, keptSet, byId);
  if (!keptParentId) {return fallback;}
  return idMap.get(keptParentId) || fallback;
}

function buildDuplicateTask(original, parentId, order, newId, createdAt) {
  const section = original.section || "";
  const subsection = original.subsection || "";
  return {
    ...original,
    id: newId,
    createdAt,
    section,
    subsection,
    order,
    subtaskParentId: parentId,
    completed: false,
    completedAt: null,
    completedOccurrences: [],
    streakPinned: false,
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: [],
    lastScheduledRun: null,
    reminders: [],
    imageIds: []
  };
}

export function buildDuplicateTasks(originals, tasksCache) {
  if (!Array.isArray(originals) || originals.length === 0) {return [];}
  const rootId = originals[0].id;
  const rootParentId = originals[0].subtaskParentId || "";
  const byId = new Map(originals.map((task) => [task.id, task]));
  const kept = originals.filter((task) => task.id === rootId || !task.completed);
  const keptSet = new Set(kept.map((task) => task.id));
  const idMap = buildDuplicateMap(kept);
  const tasksWithNew = [...(tasksCache || [])];
  const createdAt = new Date().toISOString();
  return kept.map((original) => {
    const parentId = resolveKeptParentId(original, rootId, rootParentId, keptSet, byId, idMap);
    const section = original.section || "";
    const subsection = original.subsection || "";
    const parentTask = parentId ? tasksWithNew.find((task) => task.id === parentId) : null;
    const order = parentTask
      ? getNextSubtaskOrder(parentTask, section, subsection, tasksWithNew)
      : getNextOrder(section, subsection, tasksWithNew);
    const clone = buildDuplicateTask(original, parentId, order, idMap.get(original.id), createdAt);
    tasksWithNew.push(clone);
    return clone;
  });
}

function resolveDuplicateTaskDeps(deps = {}) {
  return {
    getTaskAndDescendantsFn: deps.getTaskAndDescendants || getTaskAndDescendants,
    buildDuplicateTasksFn: deps.buildDuplicateTasks || buildDuplicateTasks,
    saveTaskFn: deps.saveTask,
    loadTasksFn: deps.loadTasks,
    maybeAutoSortSubsectionOnAddFn: deps.maybeAutoSortSubsectionOnAdd
  };
}

function buildDuplicateSavePlan(taskId, tasksCache, deps = {}) {
  const {
    getTaskAndDescendantsFn,
    buildDuplicateTasksFn,
    saveTaskFn,
    loadTasksFn,
    maybeAutoSortSubsectionOnAddFn
  } = resolveDuplicateTaskDeps(deps);
  if (!taskId || typeof saveTaskFn !== "function" || typeof loadTasksFn !== "function") {
    return null;
  }
  const originals = getTaskAndDescendantsFn(taskId, tasksCache);
  if (!originals.length) {return null;}
  const duplicates = buildDuplicateTasksFn(originals, tasksCache);
  if (!duplicates.length) {return null;}
  return {
    duplicates,
    saveTaskFn,
    loadTasksFn,
    maybeAutoSortSubsectionOnAddFn
  };
}

export async function saveDuplicatedTaskTree(taskId, tasksCache, deps = {}) {
  const plan = buildDuplicateSavePlan(taskId, tasksCache, deps);
  if (!plan) {return [];}
  const {
    duplicates,
    saveTaskFn,
    loadTasksFn,
    maybeAutoSortSubsectionOnAddFn
  } = plan;
  await Promise.all(duplicates.map((task) => saveTaskFn(task)));
  const rootDuplicate = duplicates[0] || null;
  if (rootDuplicate && !rootDuplicate.subtaskParentId) {
    await maybeAutoSortSubsectionOnAddFn?.(rootDuplicate.section || "", rootDuplicate.subsection || "");
  }
  await loadTasksFn();
  return duplicates;
}
