import {
  REPORT_REPEAT_DRAG_SOURCE_OPACITY,
  REPORT_REPEAT_DROP_TARGET_OUTLINE,
  REPORT_REPEAT_DROP_TARGET_OUTLINE_OFFSET
} from "./constants.js";
import { state } from "./state/page-state.js";
import { updateTaskDetailField } from "./tasks/task-detail-updates.js";
import { filterTaskTimeMapOverrides } from "./tasks/task-timemap-overrides-state.js";

let draggedTaskId = "";
let draggedSourceTimeMapId = "";
let dragSource = null;
let dropTarget = null;

function normalizeTimeMapId(value) {
  return String(value || "").trim();
}

function getTaskTimeMapIds(task) {
  return Array.isArray(task?.timeMapIds)
    ? task.timeMapIds.map(normalizeTimeMapId).filter(Boolean)
    : [];
}

function findTaskById(taskId) {
  if (!taskId) {return null;}
  return state.tasksCache.find((entry) => entry?.id === taskId) || null;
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

export function clearReportTimeMapDragState() {
  draggedTaskId = "";
  draggedSourceTimeMapId = "";
  clearDragSource();
  clearDropTarget();
}

export function buildReportTimeMapMoveUpdate(task, sourceTimeMapId, targetTimeMapId) {
  const sourceId = normalizeTimeMapId(sourceTimeMapId);
  const targetId = normalizeTimeMapId(targetTimeMapId);
  const currentIds = getTaskTimeMapIds(task);
  if (!task?.id || !sourceId || !targetId || sourceId === targetId) {return null;}
  if (!currentIds.includes(sourceId)) {return null;}
  const nextIds = currentIds
    .map((timeMapId) => timeMapId === sourceId ? targetId : timeMapId)
    .filter((timeMapId, index, ids) => ids.indexOf(timeMapId) === index);
  return {
    timeMapIds: nextIds,
    timeMapOverrides: filterTaskTimeMapOverrides(task.timeMapOverrides, nextIds)
  };
}

function resolveTimeMapDropElement(target) {
  const element = target?.closest?.("[data-report-timemap-drop]");
  const targetTimeMapId = normalizeTimeMapId(element?.dataset?.reportTimemapId);
  if (!element?.dataset || !targetTimeMapId) {return null;}
  const sourceTask = findTaskById(draggedTaskId);
  const update = buildReportTimeMapMoveUpdate(
    sourceTask,
    draggedSourceTimeMapId,
    targetTimeMapId
  );
  return update ? element : null;
}

export function handleReportTimeMapDragStart(event) {
  const btn = event.target.closest?.("[data-report-timemap-task]");
  const taskId = btn?.dataset?.reportTimemapTask || btn?.getAttribute?.("data-report-timemap-task") || "";
  const sourceTimeMapId =
    btn?.dataset?.reportTimemapSourceId ||
    btn?.getAttribute?.("data-report-timemap-source-id") ||
    "";
  if (!btn || !taskId || !sourceTimeMapId) {return false;}
  draggedTaskId = taskId;
  draggedSourceTimeMapId = normalizeTimeMapId(sourceTimeMapId);
  setDragSource(btn);
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", taskId);
  }
  return true;
}

export function handleReportTimeMapDragOver(event) {
  if (!draggedTaskId) {return false;}
  const target = resolveTimeMapDropElement(event.target);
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

export function handleReportTimeMapDragLeave(event) {
  if (!dropTarget) {return false;}
  const target = event.target?.closest?.("[data-report-timemap-drop]");
  if (!target || target !== dropTarget) {return false;}
  const nextTarget = event.relatedTarget;
  if (nextTarget && typeof target.contains === "function" && target.contains(nextTarget)) {
    return false;
  }
  clearDropTarget();
  return true;
}

export async function handleReportTimeMapDrop(event) {
  if (!draggedTaskId) {return false;}
  const target = resolveTimeMapDropElement(event.target);
  if (!target) {
    clearReportTimeMapDragState();
    return false;
  }
  event.preventDefault();
  try {
    const sourceTask = findTaskById(draggedTaskId);
    const update = buildReportTimeMapMoveUpdate(
      sourceTask,
      draggedSourceTimeMapId,
      target.dataset.reportTimemapId || ""
    );
    if (sourceTask && update) {
      await updateTaskDetailField(sourceTask, update);
    }
    return true;
  } finally {
    clearReportTimeMapDragState();
  }
}

export function handleReportTimeMapDragEnd() {
  if (!draggedTaskId && !draggedSourceTimeMapId && !dragSource && !dropTarget) {return false;}
  clearReportTimeMapDragState();
  return true;
}
