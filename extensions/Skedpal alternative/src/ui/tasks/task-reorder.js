import {
  getContainerKey,
  getTaskAndDescendants,
  sortTasksByOrder
} from "../utils.js";
import {
  computeScopedMultiTaskReorderUpdates,
  computeScopedTaskReorderUpdates
} from "./task-reorder-scoped.js";

function buildMovedBlock(movedSubtree, targetSection, targetSubsection) {
  return sortTasksByOrder(movedSubtree).map((task) => ({
    ...task,
    section: targetSection,
    subsection: targetSubsection
  }));
}

function sortTasksByProvidedOrder(tasks, orderedIds = []) {
  const taskById = new Map((tasks || []).map((task) => [task.id, task]));
  const seen = new Set();
  const ordered = [];
  orderedIds.forEach((id) => {
    const task = taskById.get(id);
    if (!task || seen.has(id)) {return;}
    seen.add(id);
    ordered.push(task);
  });
  const missing = sortTasksByOrder((tasks || []).filter((task) => !seen.has(task.id)));
  return [...ordered, ...missing];
}

function hasCompleteOrderIds(tasks, orderedIds = []) {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {return false;}
  const orderedSet = new Set(orderedIds.filter(Boolean));
  return (tasks || []).every((task) => orderedSet.has(task.id));
}

function sortTasksByCompleteProvidedOrder(tasks, orderedIds = []) {
  if (!hasCompleteOrderIds(tasks, orderedIds)) {
    return sortTasksByOrder(tasks || []);
  }
  return sortTasksByProvidedOrder(tasks, orderedIds);
}

function getDestinationExisting(tasks, sourceKey, targetKey, movedIds, targetOrderIds = []) {
  const filtered = tasks.filter(
    (t) => getContainerKey(t.section, t.subsection) === targetKey && !movedIds.has(t.id)
  );
  return sortTasksByCompleteProvidedOrder(filtered, targetOrderIds);
}

function assignOrdersToUpdates(list, section, subsection, originalById, updates) {
  list.forEach((task, index) => {
    const desiredOrder = index + 1;
    const original = originalById.get(task.id);
    if (
      !original ||
      (original.section || "") !== (section || "") ||
      (original.subsection || "") !== (subsection || "") ||
      original.order !== desiredOrder
    ) {
      updates.push({ ...task, section, subsection, order: desiredOrder });
    }
  });
}

function hasOption(options, key) {
  return Object.prototype.hasOwnProperty.call(options || {}, key);
}

function resolveDestinationExisting(
  sourceKey,
  targetKey,
  remainingSource,
  tasks,
  movedIds,
  targetOrderIds = []
) {
  if (sourceKey === targetKey) {
    return sortTasksByCompleteProvidedOrder(remainingSource, targetOrderIds);
  }
  return getDestinationExisting(tasks, sourceKey, targetKey, movedIds, targetOrderIds);
}

function normalizeDropBeforeId(dropBeforeId, movedIds, movedTaskId) {
  if (!dropBeforeId || movedIds.has(dropBeforeId) || dropBeforeId === movedTaskId) {
    return null;
  }
  return dropBeforeId;
}

function normalizeDropBeforeIdForMultiple(dropBeforeId, movedIds) {
  if (!dropBeforeId || movedIds.has(dropBeforeId)) {
    return null;
  }
  return dropBeforeId;
}

function resolveInsertIndex(destinationList, dropBeforeId) {
  if (!dropBeforeId) {return destinationList.length;}
  const index = destinationList.findIndex((t) => t.id === dropBeforeId);
  return index >= 0 ? index : destinationList.length;
}

export function computeTaskReorderUpdates(
  tasks,
  movedTaskId,
  targetSection,
  targetSubsection,
  dropBeforeId,
  options = {}
) {
  if (hasOption(options, "reorderParentId")) {
    return computeScopedTaskReorderUpdates(
      tasks,
      movedTaskId,
      targetSection,
      targetSubsection,
      dropBeforeId,
      options
    );
  }
  const movedTask = tasks.find((t) => t.id === movedTaskId);
  if (!movedTask) {return { updates: [], changed: false };}
  const movedSubtree = getTaskAndDescendants(movedTaskId, tasks);
  const movedIds = new Set(movedSubtree.map((t) => t.id));
  const originalById = new Map(tasks.map((task) => [task.id, task]));
  const sourceKey = getContainerKey(movedTask.section, movedTask.subsection);
  const targetKey = getContainerKey(targetSection, targetSubsection);
  const remainingSource = sortTasksByOrder(
    tasks.filter(
      (t) =>
        getContainerKey(t.section, t.subsection) === sourceKey && !movedIds.has(t.id)
    )
  );
  const destinationExisting = resolveDestinationExisting(
    sourceKey,
    targetKey,
    remainingSource,
    tasks,
    movedIds,
    options.targetOrderIds
  );
  const destinationList = [...destinationExisting];
  const cleanedDropBeforeId = normalizeDropBeforeId(dropBeforeId, movedIds, movedTaskId);
  const insertAt = resolveInsertIndex(destinationList, cleanedDropBeforeId);
  const movedBlock = buildMovedBlock(movedSubtree, targetSection, targetSubsection);
  destinationList.splice(insertAt, 0, ...movedBlock);
  const updates = [];
  if (sourceKey === targetKey) {
    assignOrdersToUpdates(destinationList, targetSection, targetSubsection, originalById, updates);
  } else {
    assignOrdersToUpdates(
      remainingSource,
      movedTask.section || "",
      movedTask.subsection || "",
      originalById,
      updates
    );
    assignOrdersToUpdates(destinationList, targetSection, targetSubsection, originalById, updates);
  }
  return { updates, changed: updates.length > 0 };
}

function getMovedRootIds(movedTaskIds, tasks) {
  const movedSet = new Set(movedTaskIds);
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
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
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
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

function buildMultiMoveBlock(tasks, rootIds, targetSection, targetSubsection) {
  const movedSubtrees = rootIds.map((id) => getTaskAndDescendants(id, tasks));
  const movedIds = new Set(movedSubtrees.flat().map((task) => task.id));
  const movedBlock = movedSubtrees.flatMap((subtree) =>
    buildMovedBlock(subtree, targetSection, targetSubsection)
  );
  return { movedIds, movedBlock };
}

function buildMultiMoveLists(tasks, sourceKey, targetKey, movedIds, targetOrderIds = []) {
  const remainingSource = sortTasksByOrder(
    (tasks || []).filter(
      (task) =>
        getContainerKey(task.section, task.subsection) === sourceKey &&
        !movedIds.has(task.id)
    )
  );
  const destinationExisting = resolveDestinationExisting(
    sourceKey,
    targetKey,
    remainingSource,
    tasks,
    movedIds,
    targetOrderIds
  );
  return { remainingSource, destinationExisting };
}

export function computeTaskReorderUpdatesForMultiple(
  tasks,
  movedTaskIds,
  targetSection,
  targetSubsection,
  dropBeforeId,
  options = {}
) {
  if (hasOption(options, "reorderParentId")) {
    return computeScopedMultiTaskReorderUpdates(
      tasks,
      movedTaskIds,
      targetSection,
      targetSubsection,
      dropBeforeId,
      options
    );
  }
  const roots = buildMultiMoveRoots(tasks, movedTaskIds);
  if (!roots) {return { updates: [], changed: false };}
  const { rootIds, rootTasks, sourceKey } = roots;
  const { movedIds, movedBlock } = buildMultiMoveBlock(
    tasks,
    rootIds,
    targetSection,
    targetSubsection
  );
  const originalById = new Map((tasks || []).map((task) => [task.id, task]));
  const targetKey = getContainerKey(targetSection, targetSubsection);
  const { remainingSource, destinationExisting } = buildMultiMoveLists(
    tasks,
    sourceKey,
    targetKey,
    movedIds,
    options.targetOrderIds
  );
  const destinationList = [...destinationExisting];
  const cleanedDropBeforeId = normalizeDropBeforeIdForMultiple(dropBeforeId, movedIds);
  const insertAt = resolveInsertIndex(destinationList, cleanedDropBeforeId);
  destinationList.splice(insertAt, 0, ...movedBlock);
  const updates = [];
  if (sourceKey === targetKey) {
    assignOrdersToUpdates(destinationList, targetSection, targetSubsection, originalById, updates);
  } else {
    assignOrdersToUpdates(
      remainingSource,
      rootTasks[0].section || "",
      rootTasks[0].subsection || "",
      originalById,
      updates
    );
    assignOrdersToUpdates(destinationList, targetSection, targetSubsection, originalById, updates);
  }
  return { updates, changed: updates.length > 0 };
}
