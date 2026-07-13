import { SUBTASK_ORDER_OFFSET } from "../constants.js";
import { state } from "../state/page-state.js";
import {
  buildInheritedSubtaskUpdate,
  getNextSubtaskOrder,
  getTaskAndDescendants
} from "../utils.js";

function findTaskById(id) {
  if (!id) {return null;}
  return state.tasksCache.find((task) => task.id === id) || null;
}

function getRawMovedTaskIdsFromEvent(evt) {
  const items = Array.isArray(evt.items) && evt.items.length ? evt.items : [evt.item];
  return items
    .map((item) => item?.dataset?.taskId)
    .filter((taskId) => Boolean(taskId));
}

function getSelectedTaskIdsForDrag() {
  return state.taskSelectionIds instanceof Set
    ? [...state.taskSelectionIds].filter(Boolean)
    : [];
}

function getMovedTaskIdsFromEvent(evt, draggedTaskId = evt?.item?.dataset?.taskId || "") {
  const selectedIds = getSelectedTaskIdsForDrag();
  const selectedSet = new Set(selectedIds);
  if (!draggedTaskId || !selectedSet.has(draggedTaskId) || selectedIds.length <= 1) {
    return draggedTaskId ? [draggedTaskId] : [];
  }
  const itemIds = getRawMovedTaskIdsFromEvent(evt);
  const selectedItemIds = itemIds.filter((taskId) => selectedSet.has(taskId));
  return selectedItemIds.length ? selectedItemIds : selectedIds;
}

function getRootTaskIds(taskIds, tasks) {
  const selectedIds = new Set(taskIds.filter(Boolean));
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
  return taskIds.filter((taskId) => {
    const task = byId.get(taskId);
    if (!task) {return false;}
    let parentId = task.subtaskParentId || "";
    while (parentId) {
      if (selectedIds.has(parentId)) {return false;}
      parentId = byId.get(parentId)?.subtaskParentId || "";
    }
    return true;
  });
}

function getEffectiveRootIdsForDrop(evt, movedTaskId) {
  const movedTaskIds = getMovedTaskIdsFromEvent(evt, movedTaskId);
  const movedRootIds = movedTaskIds.length
    ? getRootTaskIds(movedTaskIds, state.tasksCache)
    : [movedTaskId];
  return movedRootIds.length ? movedRootIds : [movedTaskId];
}

function buildSubtaskDropDescendantUpdate(task, parentTask, targetSection, targetSubsection) {
  if (!task || !parentTask) {return null;}
  const base = {
    ...task,
    section: targetSection,
    subsection: targetSubsection,
    subtaskParentId: parentTask.id
  };
  return buildInheritedSubtaskUpdate(base, parentTask) || base;
}

export function buildTaskSubtaskDropUpdates(evt, targetTaskId) {
  const movedTaskId = evt?.item?.dataset?.taskId || evt?.dragged?.dataset?.taskId || "";
  const targetTask = findTaskById(targetTaskId);
  if (!movedTaskId || !targetTask) {return [];}
  const effectiveRootIds = getEffectiveRootIdsForDrop(evt, movedTaskId);
  const movedSubtree = effectiveRootIds.flatMap((taskId) =>
    getTaskAndDescendants(taskId, state.tasksCache)
  );
  const movedSubtreeIds = new Set(movedSubtree.map((task) => task.id).filter(Boolean));
  if (movedSubtreeIds.has(targetTask.id)) {return [];}
  const targetSection = targetTask.section || "";
  const targetSubsection = targetTask.subsection || "";
  const firstOrder = getNextSubtaskOrder(
    targetTask,
    targetSection,
    targetSubsection,
    state.tasksCache
  );
  const updatesById = new Map();
  effectiveRootIds.forEach((taskId, index) => {
    const task = findTaskById(taskId);
    if (!task) {return;}
    const order = firstOrder + SUBTASK_ORDER_OFFSET * index;
    const rootUpdate = buildInheritedSubtaskUpdate(
      { ...task, section: targetSection, subsection: targetSubsection, subtaskParentId: targetTask.id, order },
      targetTask
    ) || { ...task, section: targetSection, subsection: targetSubsection, subtaskParentId: targetTask.id, order };
    updatesById.set(task.id, rootUpdate);
    getTaskAndDescendants(task.id, state.tasksCache).slice(1).forEach((descendant) => {
      const parentTask = updatesById.get(descendant.subtaskParentId) ||
        findTaskById(descendant.subtaskParentId);
      const descendantUpdate = buildSubtaskDropDescendantUpdate(
        descendant,
        parentTask,
        targetSection,
        targetSubsection
      );
      if (descendantUpdate) {
        updatesById.set(descendant.id, descendantUpdate);
      }
    });
  });
  return [...updatesById.values()];
}
