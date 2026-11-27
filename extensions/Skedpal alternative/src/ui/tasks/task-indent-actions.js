import { saveTask } from "../../data/db.js";
import {
  buildInheritedSubtaskUpdate,
  getContainerKey,
  getNextSubtaskOrder,
  getTaskAndDescendants,
  getTaskDepth,
  sortTasksByOrder
} from "../utils.js";
import { state } from "../state/page-state.js";

export async function indentTaskUnderPrevious(card) {
  if (!card) {return;}
  const childId = card.dataset.taskId;
  const childDepth = getTaskDepth(childId, state.tasksCache);
  const parentId = findIndentParentId(card, childDepth);
  if (!childId || !parentId) {return;}
  const childTask = state.tasksCache.find((t) => t.id === childId);
  const parentTask = state.tasksCache.find((t) => t.id === parentId);
  if (!childTask || !parentTask) {return;}
  const childDescendants = new Set(getTaskAndDescendants(childId, state.tasksCache).map((t) => t.id));
  if (childDescendants.has(parentTask.id)) {return;}
  const section = parentTask.section || "";
  const subsection = parentTask.subsection || "";
  const nextOrder = getNextSubtaskOrder(parentTask, section, subsection, state.tasksCache);
  const updatedChild = {
    ...childTask,
    section,
    subsection,
    subtaskParentId: parentTask.id,
    order: nextOrder
  };
  const inheritedChild = buildInheritedSubtaskUpdate(updatedChild, parentTask) || updatedChild;
  await saveTask(inheritedChild);
  const { loadTasks } = await import("./tasks-actions.js");
  await loadTasks();
}

export function findIndentParentId(card, childDepth) {
  let prev = card.previousElementSibling;
  while (prev) {
    const pid = prev.dataset?.taskId;
    if (pid) {
      const prevDepth = getTaskDepth(pid, state.tasksCache);
      if (prevDepth <= childDepth) {
        return pid;
      }
    }
    prev = prev.previousElementSibling;
  }
  return "";
}

export async function outdentTask(card) {
  const taskId = card?.dataset?.taskId || "";
  const context = getOutdentContextByTaskId(taskId, state.tasksCache);
  if (!context) {return;}
  const updates = buildOutdentUpdates(context, state.tasksCache);
  if (updates.length === 0) {return;}
  await Promise.all(updates.map((t) => saveTask(t)));
  const { loadTasks } = await import("./tasks-actions.js");
  await loadTasks();
}

export function getOutdentContextByTaskId(taskId, tasks) {
  if (!taskId) {return null;}
  const childTask = (tasks || []).find((t) => t.id === taskId);
  if (!childTask || !childTask.subtaskParentId) {return null;}
  const parentTask = (tasks || []).find((t) => t.id === childTask.subtaskParentId);
  if (!parentTask) {return null;}
  const subtree = getTaskAndDescendants(childTask.id, tasks);
  const descendantIds = new Set(subtree.filter((t) => t.id !== childTask.id).map((t) => t.id));
  return {
    childId: childTask.id,
    childTask,
    parentTask,
    descendantIds,
    oldSection: childTask.section || "",
    oldSubsection: childTask.subsection || ""
  };
}

export function buildOutdentUpdates(context, tasks) {
  const data = buildOutdentData(context, tasks);
  return collectOutdentUpdates(data);
}

function buildOutdentData(context, tasks) {
  const {
    childId,
    childTask,
    parentTask,
    descendantIds,
    oldSection,
    oldSubsection
  } = context;
  const newParentId = parentTask.subtaskParentId || null;
  const section = parentTask.section || "";
  const subsection = parentTask.subsection || "";
  const sourceKey = getContainerKey(oldSection, oldSubsection);
  const originalById = new Map((tasks || []).map((t) => [t.id, t]));
  const adjustedContainerTasks = buildAdjustedContainerTasks({
    sourceKey,
    childId,
    descendantIds,
    parentId: parentTask.id,
    section,
    subsection,
    tasks
  });
  const adoptedIds = new Set(
    adjustedContainerTasks.filter((t) => t.subtaskParentId === parentTask.id).map((t) => t.id)
  );
  const finalList = [
    ...adjustedContainerTasks,
    { ...childTask, section, subsection, subtaskParentId: newParentId }
  ];
  return {
    childId,
    parentId: parentTask.id,
    newParentId,
    descendantIds,
    adoptedIds,
    finalList,
    originalById
  };
}

function buildAdjustedContainerTasks({
  sourceKey,
  childId,
  descendantIds,
  parentId,
  section,
  subsection,
  tasks
}) {
  return sortTasksByOrder(
    (tasks || [])
      .filter((t) => getContainerKey(t.section, t.subsection) === sourceKey)
      .filter((t) => t.id !== childId)
      .map((t) =>
        descendantIds.has(t.id)
          ? { ...t, subtaskParentId: parentId, section, subsection }
          : t
      )
  );
}

function computeOutdentParentId(task, childId, newParentId, parentId, descendantIds, adoptedIds) {
  if (task.id === childId) {return newParentId;}
  if (descendantIds.has(task.id) || adoptedIds.has(task.id)) {return parentId;}
  return task.subtaskParentId;
}

function collectOutdentUpdates(data) {
  const updates = [];
  data.finalList.forEach((task, idx) => {
    const update = buildOutdentUpdate(data, task, idx);
    if (update) {
      updates.push(update);
    }
  });
  return updates;
}

function buildOutdentUpdate(data, task, idx) {
  const desiredOrder = idx + 1;
  const desiredSection = task.section || "";
  const desiredSubsection = task.subsection || "";
  const desiredParentId = computeOutdentParentId(
    task,
    data.childId,
    data.newParentId,
    data.parentId,
    data.descendantIds,
    data.adoptedIds
  );
  const original = data.originalById.get(task.id);
  if (!shouldUpdateOutdent(original, desiredOrder, desiredSection, desiredSubsection, desiredParentId)) {
    return null;
  }
  return {
    ...task,
    section: desiredSection,
    subsection: desiredSubsection,
    order: desiredOrder,
    subtaskParentId: desiredParentId
  };
}

function shouldUpdateOutdent(original, order, section, subsection, parentId) {
  if (!original) {return true;}
  if (original.order !== order) {return true;}
  if ((original.section || "") !== section) {return true;}
  if ((original.subsection || "") !== subsection) {return true;}
  return (original.subtaskParentId || "") !== (parentId || "");
}
