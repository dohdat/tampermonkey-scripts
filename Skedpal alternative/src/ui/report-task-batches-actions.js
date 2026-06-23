import { saveTasks } from "../data/db.js";
import {
  REPORT_REPEAT_DRAG_SOURCE_OPACITY,
  REPORT_REPEAT_DROP_TARGET_OUTLINE,
  REPORT_REPEAT_DROP_TARGET_OUTLINE_OFFSET,
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY
} from "./constants.js";
import { state } from "./state/page-state.js";

let draggedTaskId = "";
let dragSource = null;
let dropTarget = null;

function getScheduleGroupId(task) {
  return String(task?.scheduleGroupId || "").trim();
}

function normalizeBatchName(value, groupId) {
  return String(value || "").trim() || groupId || "Untitled batch";
}

function findTaskById(taskId) {
  if (!taskId) {return null;}
  return state.tasksCache.find((entry) => entry?.id === taskId) || null;
}

function mergeTasksIntoCache(updates = []) {
  const updateById = new Map(updates.filter((task) => task?.id).map((task) => [task.id, task]));
  state.tasksCache = (Array.isArray(state.tasksCache) ? state.tasksCache : [])
    .map((task) => updateById.get(task.id) || task);
}

async function refreshReportBatches() {
  const { renderReportIfVisible } = await import("./report.js");
  renderReportIfVisible(state.tasksCache);
}

async function persistBatchUpdates(updates = []) {
  const validUpdates = updates.filter((task) => task?.id);
  if (!validUpdates.length) {return false;}
  await saveTasks(validUpdates);
  mergeTasksIntoCache(validUpdates);
  await refreshReportBatches();
  return true;
}

function setDragSource(element) {
  clearDragSource();
  dragSource = element || null;
  if (dragSource?.style) {
    dragSource.style.opacity = REPORT_REPEAT_DRAG_SOURCE_OPACITY;
  }
}

function clearDragSource() {
  if (dragSource?.style) {
    dragSource.style.opacity = "";
  }
  dragSource = null;
}

function setDropTarget(element) {
  if (dropTarget === element) {return;}
  clearDropTarget();
  dropTarget = element || null;
  if (dropTarget?.style) {
    dropTarget.style.outline = REPORT_REPEAT_DROP_TARGET_OUTLINE;
    dropTarget.style.outlineOffset = REPORT_REPEAT_DROP_TARGET_OUTLINE_OFFSET;
  }
}

function clearDropTarget() {
  if (dropTarget?.style) {
    dropTarget.style.outline = "";
    dropTarget.style.outlineOffset = "";
  }
  dropTarget = null;
}

export function clearReportTaskBatchDragState() {
  draggedTaskId = "";
  clearDragSource();
  clearDropTarget();
}

export function buildReportTaskBatchMoveUpdate(task, targetGroupId, targetGroupName) {
  const groupId = String(targetGroupId || "").trim();
  if (!task?.id || !groupId || getScheduleGroupId(task) === groupId) {return null;}
  return {
    ...task,
    scheduleGroupId: groupId,
    scheduleGroupName: normalizeBatchName(targetGroupName, groupId),
    scheduleGroupMode: TASK_SCHEDULE_GROUP_MODE_SAME_DAY
  };
}

export function buildReportTaskBatchRenameUpdates(tasks = [], groupId, nextName) {
  const normalizedGroupId = String(groupId || "").trim();
  if (!normalizedGroupId) {return [];}
  const scheduleGroupName = normalizeBatchName(nextName, normalizedGroupId);
  return (Array.isArray(tasks) ? tasks : [])
    .filter((task) => getScheduleGroupId(task) === normalizedGroupId)
    .map((task) => ({ ...task, scheduleGroupName }));
}

function resolveTaskBatchDropElement(target) {
  const element = target?.closest?.("[data-report-task-batch-group]");
  const targetGroupId = element?.dataset?.scheduleGroupId || "";
  const sourceTask = findTaskById(draggedTaskId);
  if (!targetGroupId || getScheduleGroupId(sourceTask) === targetGroupId) {return null;}
  return element;
}

export function handleReportTaskBatchDragStart(event) {
  const btn = event.target.closest?.("[data-report-task-batch-task]");
  const taskId = btn?.dataset?.taskBatchTaskId || btn?.getAttribute?.("data-report-task-batch-task") || "";
  if (!btn || !taskId) {return false;}
  draggedTaskId = taskId;
  setDragSource(btn);
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", taskId);
  }
  return true;
}

export function handleReportTaskBatchDragOver(event) {
  if (!draggedTaskId) {return false;}
  const target = resolveTaskBatchDropElement(event.target);
  if (!target) {
    clearDropTarget();
    return false;
  }
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = "move";
  }
  setDropTarget(target);
  return true;
}

export function handleReportTaskBatchDragLeave(event) {
  if (!dropTarget) {return false;}
  const target = event.target?.closest?.("[data-report-task-batch-group]");
  if (!target || target !== dropTarget) {return false;}
  const nextTarget = event.relatedTarget;
  if (nextTarget && typeof target.contains === "function" && target.contains(nextTarget)) {
    return false;
  }
  clearDropTarget();
  return true;
}

export async function handleReportTaskBatchDrop(event) {
  if (!draggedTaskId) {return false;}
  const target = resolveTaskBatchDropElement(event.target);
  if (!target) {
    clearReportTaskBatchDragState();
    return false;
  }
  event.preventDefault();
  try {
    const update = buildReportTaskBatchMoveUpdate(
      findTaskById(draggedTaskId),
      target.dataset.scheduleGroupId || "",
      target.dataset.scheduleGroupName || ""
    );
    if (update) {
      await persistBatchUpdates([update]);
    }
    return true;
  } finally {
    clearReportTaskBatchDragState();
  }
}

export function handleReportTaskBatchDragEnd() {
  if (!draggedTaskId && !dragSource && !dropTarget) {return false;}
  clearReportTaskBatchDragState();
  return true;
}

export async function handleReportTaskBatchNameChange(event) {
  const input = event.target.closest?.("[data-report-task-batch-name-input]");
  const groupId = input?.dataset?.scheduleGroupId || "";
  if (!input || !groupId) {return false;}
  const updates = buildReportTaskBatchRenameUpdates(state.tasksCache, groupId, input.value);
  const nextName = updates[0]?.scheduleGroupName || normalizeBatchName(input.value, groupId);
  input.value = nextName;
  await persistBatchUpdates(updates);
  return true;
}
