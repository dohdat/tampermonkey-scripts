import { TASK_STATUS_UNSCHEDULED, TIME_MAP_MODE_REPLACE } from "../constants.js";
import { getNextOrder, getTaskAndDescendants } from "../utils.js";
import { getBulkEditUnlinkedMinBlock } from "./task-bulk-edit-duration.js";
import { applyBulkEditMoveMetadataUpdate } from "./task-bulk-edit-move.js";
import { applyBulkEditTaskBatchUpdate } from "./task-bulk-edit-task-batch.js";
import { clampMinBlockToDuration } from "./task-duration-rules.js";
import { filterTaskTimeMapOverrides } from "./task-timemap-overrides-state.js";

function arraysHaveSameValues(a = [], b = []) {
  if (a.length !== b.length) {return false;}
  return a.every((value) => b.includes(value));
}

function applyScalarUpdate(next, task, key, value) {
  if (value === undefined) {return false;}
  if (value === task[key]) {return false;}
  next[key] = value; return true;
}

function applyTimeMapUpdate(next, task, values) {
  if (values.timeMapMode !== TIME_MAP_MODE_REPLACE || !Array.isArray(values.timeMapIds)) {
    return false;
  }
  const current = Array.isArray(task.timeMapIds) ? task.timeMapIds : [];
  const nextOverrides = filterTaskTimeMapOverrides(values.timeMapOverrides || {}, values.timeMapIds);
  const currentOverrides = filterTaskTimeMapOverrides(task.timeMapOverrides || {}, values.timeMapIds);
  const nextOverrideJson = JSON.stringify(nextOverrides);
  let changed = false;
  if (!arraysHaveSameValues(current, values.timeMapIds)) {
    next.timeMapIds = [...values.timeMapIds];
    changed = true;
  }
  if (JSON.stringify(currentOverrides) !== nextOverrideJson) {
    next.timeMapOverrides = nextOverrides;
    changed = true;
  }
  return changed;
}

function applyZoneUpdate(next, task, zoneId) {
  if (zoneId === undefined) {return false;}
  if ((task.zoneId || "") === zoneId) {return false;}
  next.zoneId = zoneId; return true;
}

function applyBulkEditMinBlockUpdate(next, task, values) {
  if (values.syncMinBlockToDuration) {
    if (!Number.isFinite(next.durationMin)) {return false;}
    return applyScalarUpdate(next, task, "minBlockMin", next.durationMin);
  }
  if (values.unlinkMinBlockFromDuration) {
    return applyScalarUpdate(next, task, "minBlockMin", getBulkEditUnlinkedMinBlock(next.durationMin));
  }
  return applyScalarUpdate(next, task, "minBlockMin", values.minBlockMin);
}

function applyMinBlockDurationBound(next, task) {
  const boundedNext = clampMinBlockToDuration(next);
  return applyScalarUpdate(next, task, "minBlockMin", boundedNext.minBlockMin);
}

function applyBulkEditScalarUpdates(next, task, values) {
  let changed = false;
  changed = applyScalarUpdate(next, task, "priority", values.priority) || changed;
  changed = applyScalarUpdate(next, task, "deadline", values.deadline) || changed;
  changed = applyScalarUpdate(next, task, "startFrom", values.startFrom) || changed;
  changed = applyScalarUpdate(next, task, "durationMin", values.durationMin) || changed;
  changed = applyBulkEditMinBlockUpdate(next, task, values) || changed;
  changed = applyZoneUpdate(next, task, values.zoneId) || changed;
  changed = applyBulkEditTaskBatchUpdate(next, task, values.taskBatch) || changed;
  return changed;
}

function applyCalendarPatternUpdate(next, task, pattern) {
  if (pattern === undefined || pattern === (task.calendarPattern ?? "")) {return false;}
  next.calendarPattern = pattern;
  return true;
}

function buildBulkEditUpdateForTask(task, values, moveContext) {
  if (!task) {return null;}
  const next = { ...task };
  let changed = applyBulkEditScalarUpdates(next, task, values);
  changed = applyTimeMapUpdate(next, task, values) || changed;
  changed = applyBulkEditMoveMetadataUpdate(next, task, values, moveContext) || changed;
  const { calendarPattern } = values;
  const patternChanged = applyCalendarPatternUpdate(next, task, calendarPattern);
  if (calendarPattern !== undefined && !changed) {return patternChanged ? next : null;}
  if (!(applyMinBlockDurationBound(next, task) || changed)) {return null;}
  return {
    ...next,
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: []
  };
}

function getBulkEditRootTaskIds(taskIds = [], tasks = []) {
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

function expandBulkEditTaskIds(tasks = [], taskIds = []) {
  const rootIds = getBulkEditRootTaskIds(taskIds, tasks);
  if (!rootIds.length) {return [];}
  const expandedIds = [];
  const seenIds = new Set();
  rootIds.forEach((taskId) => {
    getTaskAndDescendants(taskId, tasks).forEach((task) => {
      if (!task?.id || seenIds.has(task.id)) {return;}
      seenIds.add(task.id);
      expandedIds.push(task.id);
    });
  });
  return expandedIds;
}

function buildBulkEditMoveRootOrderById(tasks = [], rootIds = [], values = {}) {
  const nextSection = values.section;
  const nextSubsection = values.subsection;
  const orderById = new Map();
  if (!rootIds.length || !nextSection || typeof nextSubsection !== "string") {return orderById;}
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const rootIdSet = new Set(rootIds);
  const workingTasks = tasks.filter((task) => !rootIdSet.has(task.id));
  rootIds.forEach((taskId) => {
    const task = byId.get(taskId);
    if (!task) {return;}
    if (task.section === nextSection && (task.subsection || "") === nextSubsection) {return;}
    const nextOrder = getNextOrder(nextSection, nextSubsection, workingTasks);
    orderById.set(taskId, nextOrder);
    workingTasks.push({ ...task, section: nextSection, subsection: nextSubsection, subtaskParentId: null, order: nextOrder });
  });
  return orderById;
}

export function buildBulkEditUpdates(tasks, taskIds, values) {
  if (!Array.isArray(taskIds) || taskIds.length === 0) {
    return { updates: [], changed: false };
  }
  const taskList = Array.isArray(tasks) ? tasks : [];
  const rootIds = getBulkEditRootTaskIds(taskIds, taskList);
  const expandedIds = expandBulkEditTaskIds(taskList, taskIds);
  if (!expandedIds.length) {
    return { updates: [], changed: false };
  }
  const byId = new Map(taskList.map((task) => [task.id, task]));
  const moveContext = {
    rootMoveIds: new Set(rootIds),
    movedTaskIds: new Set(expandedIds),
    rootOrderByTaskId: buildBulkEditMoveRootOrderById(taskList, rootIds, values)
  };
  const updates = expandedIds
    .map((taskId) => buildBulkEditUpdateForTask(byId.get(taskId), values, moveContext))
    .filter(Boolean);
  return { updates, changed: updates.length > 0 };
}
