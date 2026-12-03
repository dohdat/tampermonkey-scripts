import { getContainerKey, getTaskAndDescendants, sortTasksByOrder } from "../utils.js";
import { groupTasksByFutureStart } from "./task-future-start.js";

function getTaskParentKey(task) {
  return task?.subtaskParentId || "";
}

function sortTasksByProvidedOrder(tasks, orderedIds = []) {
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const seen = new Set();
  const ordered = [];
  orderedIds.forEach((id) => {
    const task = taskById.get(id);
    if (!task || seen.has(id)) {return;}
    seen.add(id);
    ordered.push(task);
  });
  const missing = sortTasksByOrder(tasks.filter((task) => !seen.has(task.id)));
  return [...ordered, ...missing];
}

function hasCompleteOrderIds(tasks, orderedIds = []) {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {return false;}
  const orderedSet = new Set(orderedIds.filter(Boolean));
  return tasks.every((task) => orderedSet.has(task.id));
}

function sortTasksByCompleteProvidedOrder(tasks, orderedIds = []) {
  if (!hasCompleteOrderIds(tasks, orderedIds)) {
    return sortTasksByOrder(tasks);
  }
  return sortTasksByProvidedOrder(tasks, orderedIds);
}

function getScopedSiblings(tasks, containerKey, parentId, excludedIds = new Set()) {
  return sortTasksByOrder(
    tasks.filter(
      (task) =>
        getContainerKey(task.section, task.subsection) === containerKey &&
        getTaskParentKey(task) === parentId &&
        !excludedIds.has(task.id)
    )
  );
}

function getFutureRootIds(tasks, task, groupFutureStarts) {
  if (!groupFutureStarts || !task.subsection || getTaskParentKey(task)) {return new Set();}
  const activeTasks = tasks.filter((sibling) => !sibling.completed);
  return new Set(groupTasksByFutureStart(activeTasks, new Date())
    .filter((group) => group.isFuture)
    .map((group) => group.root.id));
}

export function computeAdjacentTaskReorderPlan(tasks, taskId, moveUp, { groupFutureStarts = true } = {}) {
  const task = tasks.find((entry) => entry.id === taskId);
  if (!task || task.completed) {return null;}
  const section = task.section || "";
  const subsection = task.subsection || "";
  const containerKey = getContainerKey(section, subsection);
  const containerTasks = tasks.filter((entry) => getContainerKey(entry.section, entry.subsection) === containerKey);
  const parentId = getTaskParentKey(task);
  const siblings = getScopedSiblings(containerTasks, containerKey, parentId);
  const index = siblings.indexOf(task);
  const candidates = moveUp ? siblings.slice(0, index).reverse() : siblings.slice(index + 1);
  const futureIds = getFutureRootIds(containerTasks, task, groupFutureStarts);
  const isFuture = futureIds.has(taskId);
  const neighbor = candidates.find((entry) => !entry.completed && futureIds.has(entry.id) === isFuture);
  if (!neighbor) {return null;}
  const dropBeforeId = moveUp ? neighbor.id : siblings[siblings.indexOf(neighbor) + 1]?.id;
  const { updates } = computeScopedTaskReorderUpdates(containerTasks, taskId, section, subsection, dropBeforeId, {
    reorderParentId: parentId
  });
  return { updates, neighborId: neighbor.id, parentId };
}

export function computeSubsectionBoundaryReorderPlan(tasks, taskId, targetSubsection, moveUp) {
  const task = tasks.find((entry) => entry.id === taskId);
  if (!task?.subsection || !targetSubsection || task.subsection === targetSubsection ||
      task.completed || getTaskParentKey(task)) {return null;}
  const branch = getTaskAndDescendants(taskId, tasks);
  if (branch.some((entry) => entry.section !== task.section || entry.subsection !== task.subsection)) {return null;}
  const destinationKey = getContainerKey(task.section, targetSubsection);
  const firstDestinationId = moveUp ? undefined : getScopedSiblings(tasks, destinationKey, "")[0]?.id;
  const { updates } = computeScopedTaskReorderUpdates(tasks, taskId, task.section, targetSubsection, firstDestinationId);
  const previousSubsection = task.subsection;
  return {
    updates: [
      ...updates.map((update) => update.id === taskId ? { ...update, previousSubsection } : update),
      ...branch.slice(1).map(({ id, section, subtaskParentId }) => ({
        id, section, subtaskParentId, previousSubsection, subsection: targetSubsection
      }))
    ]
  };
}

function shouldUpdateSibling(original, section, subsection, parentId, desiredOrder) {
  if (!original) {return true;}
  if ((original.section || "") !== (section || "")) {return true;}
  if ((original.subsection || "") !== (subsection || "")) {return true;}
  if (getTaskParentKey(original) !== parentId) {return true;}
  return original.order !== desiredOrder;
}

function assignSiblingOrdersToUpdates(
  list,
  section,
  subsection,
  parentId,
  originalById,
  updates
) {
  list.forEach((task, index) => {
    const desiredOrder = index + 1;
    const original = originalById.get(task.id);
    if (shouldUpdateSibling(original, section, subsection, parentId, desiredOrder)) {
      updates.push({
        ...task,
        section,
        subsection,
        subtaskParentId: parentId || null,
        order: desiredOrder
      });
    }
  });
}

function normalizeDropBeforeId(dropBeforeId, movedIds) {
  if (!dropBeforeId || movedIds.has(dropBeforeId)) {return null;}
  return dropBeforeId;
}

function resolveInsertIndex(destinationList, dropBeforeId) {
  if (!dropBeforeId) {return destinationList.length;}
  const index = destinationList.findIndex((t) => t.id === dropBeforeId);
  return index >= 0 ? index : destinationList.length;
}

function buildScopedLists({
  tasks,
  sourceKey,
  sourceParentId,
  targetKey,
  parentId,
  movedIds,
  targetOrderIds
}) {
  const remainingSource = getScopedSiblings(tasks, sourceKey, sourceParentId, movedIds);
  const destinationExisting =
    sourceKey === targetKey && sourceParentId === parentId
      ? sortTasksByCompleteProvidedOrder(remainingSource, targetOrderIds)
      : sortTasksByCompleteProvidedOrder(
        getScopedSiblings(tasks, targetKey, parentId, movedIds),
        targetOrderIds
      );
  return { remainingSource, destinationExisting };
}

function collectScopedUpdates({
  destinationList,
  movedSource,
  originalById,
  parentId,
  remainingSource,
  sourceKey,
  sourceParentId,
  targetKey,
  targetSection,
  targetSubsection
}) {
  const updates = [];
  if (sourceKey !== targetKey || sourceParentId !== parentId) {
    assignSiblingOrdersToUpdates(
      remainingSource,
      movedSource.section || "",
      movedSource.subsection || "",
      sourceParentId,
      originalById,
      updates
    );
  }
  assignSiblingOrdersToUpdates(
    destinationList,
    targetSection,
    targetSubsection,
    parentId,
    originalById,
    updates
  );
  return { updates, changed: updates.length > 0 };
}

export function resolveScopedReorderParentId(
  targetParent,
  desiredParentId,
  rootIds,
  findTaskById
) {
  if (targetParent && desiredParentId === targetParent) {return targetParent;}
  if (!desiredParentId) {return undefined;}
  return rootIds.every((taskId) => (findTaskById(taskId)?.subtaskParentId || "") === desiredParentId)
    ? desiredParentId
    : undefined;
}

export function computeScopedTaskReorderUpdates(
  tasks,
  movedTaskId,
  targetSection,
  targetSubsection,
  dropBeforeId,
  options = {}
) {
  const movedTask = tasks.find((t) => t.id === movedTaskId);
  if (!movedTask) {return { updates: [], changed: false };}
  const parentId = options.reorderParentId || "";
  const movedIds = new Set([movedTaskId]);
  const originalById = new Map(tasks.map((task) => [task.id, task]));
  const sourceKey = getContainerKey(movedTask.section, movedTask.subsection);
  const targetKey = getContainerKey(targetSection, targetSubsection);
  const sourceParentId = getTaskParentKey(movedTask);
  const { remainingSource, destinationExisting } = buildScopedLists({
    tasks,
    sourceKey,
    sourceParentId,
    targetKey,
    parentId,
    movedIds,
    targetOrderIds: options.targetOrderIds
  });
  const destinationList = [...destinationExisting];
  const insertAt = resolveInsertIndex(destinationList, normalizeDropBeforeId(dropBeforeId, movedIds));
  destinationList.splice(insertAt, 0, {
    ...movedTask,
    section: targetSection,
    subsection: targetSubsection,
    subtaskParentId: parentId || null
  });
  return collectScopedUpdates({
    destinationList,
    movedSource: movedTask,
    originalById,
    parentId,
    remainingSource,
    sourceKey,
    sourceParentId,
    targetKey,
    targetSection,
    targetSubsection
  });
}

function getMovedRootIds(movedTaskIds, tasks) {
  const movedSet = new Set(movedTaskIds);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return movedTaskIds.filter((id) => {
    const task = byId.get(id);
    if (!task) {return false;}
    let parentId = task.subtaskParentId || "";
    while (parentId) {
      if (movedSet.has(parentId)) {return false;}
      parentId = byId.get(parentId)?.subtaskParentId || "";
    }
    return true;
  });
}

function buildMultiMoveRoots(tasks, movedTaskIds) {
  if (!Array.isArray(movedTaskIds) || movedTaskIds.length === 0) {return null;}
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const rootIds = getMovedRootIds(movedTaskIds, tasks);
  if (!rootIds.length) {return null;}
  const rootTasks = rootIds.map((id) => byId.get(id)).filter(Boolean);
  if (!rootTasks.length) {return null;}
  const sourceKey = getContainerKey(rootTasks[0].section, rootTasks[0].subsection);
  const hasMixedSources = rootTasks.some(
    (task) => getContainerKey(task.section, task.subsection) !== sourceKey
  );
  if (hasMixedSources) {return null;}
  return { rootIds, rootTasks, sourceKey };
}

export function computeScopedMultiTaskReorderUpdates(
  tasks,
  movedTaskIds,
  targetSection,
  targetSubsection,
  dropBeforeId,
  options = {}
) {
  const roots = buildMultiMoveRoots(tasks, movedTaskIds);
  if (!roots) {return { updates: [], changed: false };}
  const { rootIds, rootTasks, sourceKey } = roots;
  const parentId = options.reorderParentId || "";
  const movedIds = new Set(rootIds);
  const originalById = new Map(tasks.map((task) => [task.id, task]));
  const targetKey = getContainerKey(targetSection, targetSubsection);
  const sourceParentId = getTaskParentKey(rootTasks[0]);
  const { remainingSource, destinationExisting } = buildScopedLists({
    tasks,
    sourceKey,
    sourceParentId,
    targetKey,
    parentId,
    movedIds,
    targetOrderIds: options.targetOrderIds
  });
  const destinationList = [...destinationExisting];
  const insertAt = resolveInsertIndex(destinationList, normalizeDropBeforeId(dropBeforeId, movedIds));
  const movedBlock = rootTasks.map((task) => ({
    ...task,
    section: targetSection,
    subsection: targetSubsection,
    subtaskParentId: parentId || null
  }));
  destinationList.splice(insertAt, 0, ...movedBlock);
  return collectScopedUpdates({
    destinationList,
    movedSource: rootTasks[0],
    originalById,
    parentId,
    remainingSource,
    sourceKey,
    sourceParentId,
    targetKey,
    targetSection,
    targetSubsection
  });
}
