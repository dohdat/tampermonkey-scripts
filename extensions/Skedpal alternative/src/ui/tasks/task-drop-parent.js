import { getContainerKey } from "../utils.js";

function resolveParentId(task, movedSubtreeIds, targetKey, findTaskById) {
  if (!task) {return { found: false, parentId: null };}
  let candidateId = task.subtaskParentId || null;
  while (candidateId && movedSubtreeIds.has(candidateId)) {
    const ancestor = findTaskById(candidateId);
    candidateId = ancestor?.subtaskParentId || null;
  }
  if (!candidateId) {return { found: true, parentId: null };}
  const candidateTask = findTaskById(candidateId);
  if (!candidateTask) {return { found: true, parentId: null };}
  const candidateKey = getContainerKey(candidateTask.section, candidateTask.subsection);
  if (candidateKey !== targetKey) {return { found: true, parentId: null };}
  return { found: true, parentId: candidateId };
}

function resolveImmediateParentFromPrevious(prevTask, movedTask, targetKey) {
  if (!prevTask?.id || !movedTask?.subtaskParentId) {
    return { found: false, parentId: null };
  }
  if (prevTask.id !== movedTask.subtaskParentId) {
    return { found: false, parentId: null };
  }
  const prevKey = getContainerKey(prevTask.section, prevTask.subsection);
  if (prevKey !== targetKey) {
    return { found: false, parentId: null };
  }
  return { found: true, parentId: prevTask.id };
}

function resolveRootParentFromPrevious(prevTask, movedTask, movedSubtreeIds, targetKey) {
  if (!prevTask?.id || !movedTask || movedTask.subtaskParentId || movedSubtreeIds.has(prevTask.id)) {
    return { found: false, parentId: null };
  }
  const prevKey = getContainerKey(prevTask.section, prevTask.subsection);
  if (prevKey !== targetKey) {
    return { found: false, parentId: null };
  }
  return { found: true, parentId: prevTask.id };
}

function shouldKeepRootWhenAfterSubtask(prevTask, movedTask) {
  return Boolean(prevTask?.subtaskParentId && movedTask && !movedTask.subtaskParentId);
}

function resolveSubtaskParentBeforeRoot(dropBeforeTask, prevTask, movedTask, targetKey, findTaskById) {
  const currentParentId = movedTask?.subtaskParentId || "";
  if (!currentParentId || !dropBeforeTask || dropBeforeTask.subtaskParentId) {
    return { found: false, parentId: null };
  }
  const parentTask = findTaskById(currentParentId);
  const parentKey = getContainerKey(parentTask?.section, parentTask?.subsection);
  if (!parentTask || parentKey !== targetKey) {
    return { found: false, parentId: null };
  }
  if (prevTask?.id === currentParentId || prevTask?.subtaskParentId === currentParentId) {
    return { found: true, parentId: currentParentId };
  }
  return { found: false, parentId: null };
}

export function getDesiredParentIdForDrop({
  dropBeforeTask,
  prevTask,
  movedTask,
  movedSubtreeIds,
  targetKey,
  findTaskById,
  allowRootParentFromPrevious = false
}) {
  const subtaskParentBeforeRoot = resolveSubtaskParentBeforeRoot(
    dropBeforeTask,
    prevTask,
    movedTask,
    targetKey,
    findTaskById
  );
  if (subtaskParentBeforeRoot.found) {return subtaskParentBeforeRoot.parentId;}
  const parentFromDropBefore = resolveParentId(
    dropBeforeTask,
    movedSubtreeIds,
    targetKey,
    findTaskById
  );
  if (parentFromDropBefore.found) {return parentFromDropBefore.parentId;}
  const immediateParent = resolveImmediateParentFromPrevious(prevTask, movedTask, targetKey);
  if (immediateParent.found) {return immediateParent.parentId;}
  if (allowRootParentFromPrevious) {
    const rootParent = resolveRootParentFromPrevious(
      prevTask,
      movedTask,
      movedSubtreeIds,
      targetKey
    );
    if (rootParent.found) {return rootParent.parentId;}
  }
  if (shouldKeepRootWhenAfterSubtask(prevTask, movedTask)) {
    return null;
  }
  return resolveParentId(prevTask, movedSubtreeIds, targetKey, findTaskById).parentId;
}
