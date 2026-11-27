import {
  REPORT_REPEAT_DRAG_SOURCE_OPACITY,
  REPORT_REPEAT_DROP_TARGET_OUTLINE,
  REPORT_REPEAT_DROP_TARGET_OUTLINE_OFFSET
} from "./constants.js";
import { state } from "./state/page-state.js";
import { updateTaskDetailField } from "./tasks/task-detail-updates.js";

let draggedTaskId = "";
let dragSource = null;
let dropTarget = null;

function getZoneId(task) {
  return String(task?.zoneId || "").trim();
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

export function clearReportZoneDragState() {
  draggedTaskId = "";
  clearDragSource();
  clearDropTarget();
}

export function buildReportZoneMoveUpdate(task, targetZoneId) {
  const zoneId = String(targetZoneId || "").trim();
  if (!task?.id || getZoneId(task) === zoneId) {return null;}
  return { zoneId };
}

function resolveZoneDropElement(target) {
  const element = target?.closest?.("[data-report-zone-drop]");
  if (!element?.dataset) {return null;}
  const sourceTask = findTaskById(draggedTaskId);
  if (!sourceTask || getZoneId(sourceTask) === String(element.dataset.reportZoneId || "").trim()) {
    return null;
  }
  return element;
}

export function handleReportZoneDragStart(event) {
  const btn = event.target.closest?.("[data-report-zone-task]");
  const taskId = btn?.dataset?.zoneTaskId || btn?.getAttribute?.("data-report-zone-task") || "";
  if (!btn || !taskId) {return false;}
  draggedTaskId = taskId;
  setDragSource(btn);
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", taskId);
  }
  return true;
}

export function handleReportZoneDragOver(event) {
  if (!draggedTaskId) {return false;}
  const target = resolveZoneDropElement(event.target);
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

export function handleReportZoneDragLeave(event) {
  if (!dropTarget) {return false;}
  const target = event.target?.closest?.("[data-report-zone-drop]");
  if (!target || target !== dropTarget) {return false;}
  const nextTarget = event.relatedTarget;
  if (nextTarget && typeof target.contains === "function" && target.contains(nextTarget)) {
    return false;
  }
  clearDropTarget();
  return true;
}

export async function handleReportZoneDrop(event) {
  if (!draggedTaskId) {return false;}
  const target = resolveZoneDropElement(event.target);
  if (!target) {
    clearReportZoneDragState();
    return false;
  }
  event.preventDefault();
  try {
    const sourceTask = findTaskById(draggedTaskId);
    const update = buildReportZoneMoveUpdate(sourceTask, target.dataset.reportZoneId || "");
    if (sourceTask && update) {
      await updateTaskDetailField(sourceTask, update);
    }
    return true;
  } finally {
    clearReportZoneDragState();
  }
}

export function handleReportZoneDragEnd() {
  if (!draggedTaskId && !dragSource && !dropTarget) {return false;}
  clearReportZoneDragState();
  return true;
}
