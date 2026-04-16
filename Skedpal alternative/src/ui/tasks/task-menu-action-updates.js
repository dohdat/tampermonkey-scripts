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

function buildTaskMoveUpdates(moveValue) {
  const decoded = decodeBulkEditMoveTarget(moveValue || "");
  if (decoded.section === null || decoded.subsection === null) {
    return null;
  }
  const section = decoded.section || "";
  return {
    section,
    subsection: section ? decoded.subsection || "" : ""
  };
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
  const updates = buildTaskMoveUpdates(moveValue);
  if (!updates) {return false;}
  return updateTaskFromMenu(taskId, updates);
}
