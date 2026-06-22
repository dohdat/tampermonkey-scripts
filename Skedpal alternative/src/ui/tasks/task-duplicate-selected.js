import { getTaskAndDescendants } from "../utils.js";
import { buildDuplicateTasks } from "./task-duplicate.js";

export function getSelectedRootIdsFromTaskIds(taskIds = [], tasks = []) {
  const uniqueIds = [...new Set((taskIds || []).filter(Boolean))];
  if (!uniqueIds.length) {return [];}
  const selectedIds = new Set(uniqueIds);
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
  return uniqueIds.filter((taskId) => {
    let parentId = byId.get(taskId)?.subtaskParentId || "";
    while (parentId) {
      if (selectedIds.has(parentId)) {return false;}
      parentId = byId.get(parentId)?.subtaskParentId || "";
    }
    return true;
  });
}

function resolveDuplicateSelectedDeps(deps = {}) {
  return {
    getTaskAndDescendantsFn: deps.getTaskAndDescendants || getTaskAndDescendants,
    buildDuplicateTasksFn: deps.buildDuplicateTasks || buildDuplicateTasks,
    saveTaskFn: deps.saveTask,
    loadTasksFn: deps.loadTasks,
    maybeAutoSortSubsectionOnAddFn: deps.maybeAutoSortSubsectionOnAdd
  };
}

export async function duplicateTaskTrees(taskIds = [], tasksCache = [], deps = {}) {
  const {
    getTaskAndDescendantsFn,
    buildDuplicateTasksFn,
    saveTaskFn,
    loadTasksFn,
    maybeAutoSortSubsectionOnAddFn
  } = resolveDuplicateSelectedDeps(deps);
  if (typeof saveTaskFn !== "function" || typeof loadTasksFn !== "function") {
    return { rootIds: [], duplicates: [] };
  }
  const rootIds = getSelectedRootIdsFromTaskIds(taskIds, tasksCache);
  if (!rootIds.length) {
    return { rootIds: [], duplicates: [] };
  }
  const originalsCache = Array.isArray(tasksCache) ? tasksCache : [];
  const tasksWithNew = [...originalsCache];
  const duplicatedRootIds = [];
  const duplicates = [];
  const touchedContainers = new Map();

  rootIds.forEach((taskId) => {
    const originals = getTaskAndDescendantsFn(taskId, originalsCache);
    if (!Array.isArray(originals) || !originals.length) {return;}
    const nextDuplicates = buildDuplicateTasksFn(originals, tasksWithNew);
    if (!Array.isArray(nextDuplicates) || !nextDuplicates.length) {return;}
    duplicatedRootIds.push(taskId);
    duplicates.push(...nextDuplicates);
    tasksWithNew.push(...nextDuplicates);
    const rootDuplicate = nextDuplicates[0];
    if (!rootDuplicate || rootDuplicate.subtaskParentId) {return;}
    const section = rootDuplicate.section || "";
    const subsection = rootDuplicate.subsection || "";
    touchedContainers.set(`${section}\u0000${subsection}`, { section, subsection });
  });

  if (!duplicates.length) {
    return { rootIds: [], duplicates: [] };
  }

  await Promise.all(duplicates.map((task) => saveTaskFn(task)));
  await Promise.all(
    [...touchedContainers.values()].map(({ section, subsection }) =>
      maybeAutoSortSubsectionOnAddFn?.(section, subsection)
    )
  );
  await loadTasksFn();
  return {
    rootIds: duplicatedRootIds,
    duplicates
  };
}
