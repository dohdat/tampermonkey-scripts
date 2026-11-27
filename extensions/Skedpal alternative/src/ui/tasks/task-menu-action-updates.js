import { saveTask } from "../../data/db.js";
import { SUBSECTION_HOLD_UNTIL_RELEASE } from "../../constants.js";
import { state } from "../state/page-state.js";
import { requestCalendarSyncJobStart } from "../calendar-sync-request.js";
import { getTaskAndDescendants, parseLocalDateInput } from "../utils.js";
import { resolveMergedDateRange } from "../title-date-utils.js";
import { updateTaskDetailField } from "./task-detail-updates.js";
import { applyTaskTitleGrammarFix } from "./task-title-grammar-actions.js";
import { decodeBulkEditMoveTarget } from "./task-bulk-edit-move.js";
import { clearSchedulesForActiveHolds } from "./scheduling-hold-clear.js";
import {
  buildDurationUpdatePayload,
  buildMinBlockUpdatePayload
} from "./task-duration-rules.js";

function findTaskInCache(taskId) {
  if (!taskId) {return null;}
  const tasks = Array.isArray(state.tasksCache) ? state.tasksCache : [];
  return tasks.find((task) => task.id === taskId) || null;
}

export function applyTaskMenuGrammarFix(taskId) {
  return applyTaskTitleGrammarFix([taskId]);
}

async function updateTaskFromMenu(taskId, updates) {
  const task = findTaskInCache(taskId);
  if (!task || !updates) {return false;}
  if (!hasTaskMenuUpdatesChanged(task, updates)) {return false;}
  await updateTaskDetailField(task, updates);
  return true;
}

function formatTaskCountLabel(count, action) {
  const taskCount = Math.max(1, Number(count) || 1);
  return `${taskCount} task${taskCount === 1 ? "" : "s"} ${action}`;
}

function hasTaskMenuUpdatesChanged(task, updates) {
  return Object.entries(updates || {}).some(([key, value]) => {
    if (key === "section" || key === "subsection") {
      return (task?.[key] || "") !== (value || "");
    }
    if (key === "subtaskParentId") {
      return (task?.subtaskParentId || null) !== (value ?? null);
    }
    return task?.[key] !== value;
  });
}

function parseTaskMenuNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseTaskMenuDateValue(value) {
  if (!value) {return null;}
  return parseLocalDateInput(value);
}

const DATE_ONLY_VALUE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function normalizeTaskMenuHoldValue(value) {
  if (typeof value !== "string") {return undefined;}
  const trimmed = value.trim();
  if (!trimmed) {return null;}
  if (trimmed === SUBSECTION_HOLD_UNTIL_RELEASE) {return trimmed;}
  if (DATE_ONLY_VALUE_PATTERN.test(trimmed)) {return trimmed;}
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function buildTaskMenuDateUpdates(task, field, value) {
  const parsed = parseTaskMenuDateValue(value);
  const next = {
    startFrom: task?.startFrom || null,
    deadline: task?.deadline || null,
    [field]: parsed
  };
  return resolveMergedDateRange({
    startFrom: next.startFrom,
    deadline: next.deadline,
    startFromSource: field === "startFrom" ? "parsed" : "existing",
    deadlineSource: field === "deadline" ? "parsed" : "existing"
  });
}

function shouldDetachMovedTaskFromParent(task, section, subsection) {
  if (!task?.subtaskParentId) {return false;}
  return (task.section || "") !== section || (task.subsection || "") !== subsection;
}

function buildTaskMoveUpdates(task, moveValue) {
  const decoded = decodeBulkEditMoveTarget(moveValue || "");
  if (!decoded.section) {
    return null;
  }
  const { section, subsection } = decoded;
  const updates = {
    section,
    subsection
  };
  if (shouldDetachMovedTaskFromParent(task, section, subsection)) {
    updates.subtaskParentId = null;
  }
  return updates;
}

function snapshotTaskMove(task) {
  return getTaskAndDescendants(task.id, state.tasksCache)
    .map((entry) => JSON.parse(JSON.stringify(entry)));
}

async function restoreTaskMoveSnapshot(snapshot, options = {}) {
  const saveTaskFn = options.saveTaskFn || saveTask;
  const loadTasksFn =
    options.loadTasksFn || (await import("./tasks-actions.js")).loadTasks;
  await Promise.all(snapshot.map((task) => saveTaskFn(task)));
  await loadTasksFn();
}

function showTaskMoveUndo(snapshot, options = {}) {
  if (!snapshot.length || typeof options.showUndoBannerFn !== "function") {return;}
  options.showUndoBannerFn(formatTaskCountLabel(1, "moved"), async () => {
    await restoreTaskMoveSnapshot(snapshot, options);
  });
}

export async function applyTaskMenuPriorityUpdate(taskId, priorityValue) {
  const priority = parseTaskMenuNumber(priorityValue);
  if (!Number.isFinite(priority)) {return false;}
  return updateTaskFromMenu(taskId, { priority });
}

export async function applyTaskMenuDurationUpdate(taskId, durationValue) {
  const task = findTaskInCache(taskId);
  const durationMin = parseTaskMenuNumber(durationValue);
  if (!task || !Number.isFinite(durationMin)) {return false;}
  return updateTaskFromMenu(taskId, buildDurationUpdatePayload(task, durationMin));
}

export async function applyTaskMenuMinDurationUpdate(taskId, minDurationValue) {
  const task = findTaskInCache(taskId);
  const minBlockMin = parseTaskMenuNumber(minDurationValue);
  if (!task || !Number.isFinite(minBlockMin)) {return false;}
  return updateTaskFromMenu(taskId, buildMinBlockUpdatePayload(task, minBlockMin));
}

export async function applyTaskMenuStartFromUpdate(taskId, startFromValue) {
  const task = findTaskInCache(taskId);
  if (!task) {return false;}
  return updateTaskFromMenu(taskId, buildTaskMenuDateUpdates(task, "startFrom", startFromValue));
}

export async function applyTaskMenuDeadlineUpdate(taskId, deadlineValue) {
  const task = findTaskInCache(taskId);
  if (!task) {return false;}
  return updateTaskFromMenu(taskId, buildTaskMenuDateUpdates(task, "deadline", deadlineValue));
}

export async function applyTaskMenuHoldUpdate(taskId, holdValue) {
  if (!findTaskInCache(taskId)) {return false;}
  const schedulingHoldUntil = normalizeTaskMenuHoldValue(holdValue);
  if (schedulingHoldUntil === undefined) {return false;}
  const updated = await updateTaskFromMenu(taskId, {
    schedulingHoldUntil
  });
  if (updated && schedulingHoldUntil) {
    const clearedTasks = await clearSchedulesForActiveHolds();
    if (!clearedTasks.length) {
      await requestCalendarSyncJobStart();
    }
  }
  return updated;
}

export async function applyTaskMenuMoveUpdate(taskId, moveValue, options = {}) {
  const task = findTaskInCache(taskId);
  const updates = buildTaskMoveUpdates(task, moveValue);
  if (!updates) {return false;}
  const snapshot = task ? snapshotTaskMove(task) : [];
  const moved = await updateTaskFromMenu(taskId, updates);
  if (moved) {
    showTaskMoveUndo(snapshot, options);
  }
  return moved;
}
