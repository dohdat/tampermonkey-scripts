import { state } from "../state/page-state.js";
import { updateTaskDetailField } from "./task-detail-updates.js";
import { decodeBulkEditMoveTarget } from "./task-bulk-edit-move.js";

function findTaskInCache(taskId) {
  if (!taskId) {return null;}
  const tasks = Array.isArray(state.tasksCache) ? state.tasksCache : [];
  return tasks.find((task) => task.id === taskId) || null;
}

async function updateTaskFromMenu(taskId, updates) {
  const task = findTaskInCache(taskId);
  if (!task || !updates) {return false;}
  await updateTaskDetailField(task, updates);
  return true;
}

function parseTaskMenuNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function shouldDetachMovedTaskFromParent(task, section, subsection) {
  if (!task?.subtaskParentId) {return false;}
  return (task.section || "") !== section || (task.subsection || "") !== subsection;
}

function buildTaskMoveUpdates(task, moveValue) {
  const decoded = decodeBulkEditMoveTarget(moveValue || "");
  if (decoded.section === null || decoded.subsection === null) {
    return null;
  }
  const section = decoded.section || "";
  const subsection = section ? decoded.subsection || "" : "";
  const updates = {
    section,
    subsection
  };
  if (shouldDetachMovedTaskFromParent(task, section, subsection)) {
    updates.subtaskParentId = null;
  }
  return updates;
}

export async function applyTaskMenuPriorityUpdate(taskId, priorityValue) {
  const priority = parseTaskMenuNumber(priorityValue);
  if (!Number.isFinite(priority)) {return false;}
  return updateTaskFromMenu(taskId, { priority });
}

export async function applyTaskMenuDurationUpdate(taskId, durationValue) {
  const durationMin = parseTaskMenuNumber(durationValue);
  if (!Number.isFinite(durationMin)) {return false;}
  return updateTaskFromMenu(taskId, { durationMin });
}

export async function applyTaskMenuMinDurationUpdate(taskId, minDurationValue) {
  const task = findTaskInCache(taskId);
  const minBlockMin = parseTaskMenuNumber(minDurationValue);
  if (!task || !Number.isFinite(minBlockMin)) {return false;}
  const durationMin = Number(task.durationMin);
  const nextMinBlockMin =
    Number.isFinite(durationMin) && durationMin > 0
      ? Math.min(minBlockMin, durationMin)
      : minBlockMin;
  return updateTaskFromMenu(taskId, { minBlockMin: nextMinBlockMin });
}

export async function applyTaskMenuMoveUpdate(taskId, moveValue) {
  const task = findTaskInCache(taskId);
  const updates = buildTaskMoveUpdates(task, moveValue);
  if (!updates) {return false;}
  return updateTaskFromMenu(taskId, updates);
}
