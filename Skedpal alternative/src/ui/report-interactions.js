import { setReportOverflowExpanded } from "./report-overflow.js";
import {
  REPORT_REPEAT_DRAG_SOURCE_OPACITY,
  REPORT_REPEAT_DROP_TARGET_OUTLINE,
  REPORT_REPEAT_DROP_TARGET_OUTLINE_OFFSET
} from "./constants.js";
import { navigateToZoomFilter } from "./navigation.js";
import { state } from "./state/page-state.js";
import { updateTaskDetailField } from "./tasks/task-detail-updates.js";
import { resolveReportRepeatDropUpdate } from "./report-repeat-drop.js";

let reportRepeatDraggedTaskId = "";
let reportRepeatDragSource = null;
let reportRepeatDropTarget = null;

function setReportRepeatDragSource(element) {
  if (reportRepeatDragSource === element) {return;}
  clearReportRepeatDragSource();
  reportRepeatDragSource = element || null;
  if (!reportRepeatDragSource?.style) {return;}
  reportRepeatDragSource.style.opacity = REPORT_REPEAT_DRAG_SOURCE_OPACITY;
}

function clearReportRepeatDragSource() {
  if (reportRepeatDragSource?.style) {
    reportRepeatDragSource.style.opacity = "";
  }
  reportRepeatDragSource = null;
}

function setReportRepeatDropTarget(element) {
  if (reportRepeatDropTarget === element) {return;}
  clearReportRepeatDropTarget();
  reportRepeatDropTarget = element || null;
  if (!reportRepeatDropTarget?.style) {return;}
  reportRepeatDropTarget.style.outline = REPORT_REPEAT_DROP_TARGET_OUTLINE;
  reportRepeatDropTarget.style.outlineOffset = REPORT_REPEAT_DROP_TARGET_OUTLINE_OFFSET;
}

function clearReportRepeatDropTarget() {
  if (reportRepeatDropTarget?.style) {
    reportRepeatDropTarget.style.outline = "";
    reportRepeatDropTarget.style.outlineOffset = "";
  }
  reportRepeatDropTarget = null;
}

export function clearReportRepeatDragState() {
  reportRepeatDraggedTaskId = "";
  clearReportRepeatDragSource();
  clearReportRepeatDropTarget();
}

function resolveReportRepeatDropElement(target) {
  const element = target?.closest?.("[data-report-repeat-drop-task]");
  const targetTaskId = element?.dataset?.reportRepeatDropTask || "";
  if (!targetTaskId || targetTaskId === reportRepeatDraggedTaskId) {return null;}
  return element;
}

function findTaskById(taskId) {
  if (!taskId) {return null;}
  return state.tasksCache.find((entry) => entry.id === taskId) || null;
}

function focusTaskFromReport(taskId) {
  if (!taskId) {return true;}
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return true;}
  navigateToZoomFilter({
    type: "task",
    taskId,
    sectionId: task.section || "",
    subsectionId: task.subsection || ""
  });
  return true;
}

export function handleReportTimeMapTaskClick(event) {
  const btn = event.target.closest?.(
    "[data-report-timemap-task],[data-report-task-batch-task],[data-report-zone-task]"
  );
  if (!btn) {return false;}
  return focusTaskFromReport(
    btn.dataset.reportTimemapTask ||
      btn.dataset.taskBatchTaskId ||
      btn.dataset.zoneTaskId ||
      btn.getAttribute("data-report-task-batch-task") ||
      btn.getAttribute("data-report-zone-task") ||
      ""
  );
}

export function handleReportTimeMapMoreToggleClick(event) {
  const btn = event.target.closest?.(
    "[data-report-timemap-more-toggle],[data-report-zone-more-toggle]"
  );
  if (!btn) {return false;}
  const isZone = Boolean(btn.getAttribute("data-report-zone-more-toggle"));
  const wrap = btn.closest?.(
    isZone
      ? '[data-test-skedpal="report-zone-more"]'
      : '[data-test-skedpal="report-timemap-assigned-more"]'
  );
  const moreList = wrap?.querySelector?.(
    isZone
      ? '[data-test-skedpal="report-zone-more-list"]'
      : '[data-test-skedpal="report-timemap-assigned-more-list"]'
  );
  if (!moreList) {return true;}
  const hiddenCount = Number(btn.dataset.hiddenCount) || 0;
  const isExpanded = btn.getAttribute("aria-expanded") === "true";
  const nextExpanded = !isExpanded;
  btn.setAttribute("aria-expanded", nextExpanded ? "true" : "false");
  btn.textContent = nextExpanded ? "Show less" : `+${hiddenCount} more`;
  setReportOverflowExpanded(moreList, nextExpanded);
  return true;
}

export function handleReportRepeatTaskClick(event) {
  const btn = event.target.closest?.("[data-report-repeat-task]");
  if (!btn) {return false;}
  return focusTaskFromReport(
    btn.dataset.repeatTaskId || btn.getAttribute("data-report-repeat-task") || ""
  );
}

export function handleReportReminderTaskClick(event) {
  const btn = event.target.closest?.("[data-report-reminder-task]");
  if (!btn) {return false;}
  return focusTaskFromReport(
    btn.dataset.reminderTaskId || btn.getAttribute("data-report-reminder-task") || ""
  );
}

export function handleReportRepeatMoreToggleClick(event) {
  const btn = event.target.closest?.("[data-report-repeat-more-toggle]");
  if (!btn) {return false;}
  const wrap = btn.closest?.('[data-test-skedpal="report-repeat-more"]');
  const tasksWrap = wrap?.closest?.('[data-test-skedpal="report-repeat-tasks"]');
  const previewList = tasksWrap?.querySelector?.('[data-test-skedpal="report-repeat-preview"]');
  const moreList = wrap?.querySelector?.('[data-test-skedpal="report-repeat-more-list"]');
  if (!moreList) {return true;}
  const hiddenCount = Number(btn.dataset.hiddenCount) || 0;
  const scheduleLabel = btn.dataset.reportRepeatSchedule || "";
  const isExpanded = btn.getAttribute("aria-expanded") === "true";
  const nextExpanded = !isExpanded;
  btn.setAttribute("aria-expanded", nextExpanded ? "true" : "false");
  btn.textContent = nextExpanded ? "Show less" : `+${hiddenCount} more`;
  previewList?.classList.toggle("hidden", nextExpanded);
  setReportOverflowExpanded(moreList, nextExpanded);
  if (scheduleLabel) {
    if (nextExpanded) {
      state.reportExpandedRepeatSchedules.add(scheduleLabel);
    } else {
      state.reportExpandedRepeatSchedules.delete(scheduleLabel);
    }
  }
  return true;
}

export function handleReportReminderMoreToggleClick(event) {
  const btn = event.target.closest?.("[data-report-reminder-more-toggle]");
  if (!btn) {return false;}
  const wrap = btn.closest?.('[data-test-skedpal="report-reminder-more"]');
  const tasksWrap = wrap?.closest?.('[data-test-skedpal="report-reminder-tasks"]');
  const previewList = tasksWrap?.querySelector?.('[data-test-skedpal="report-reminder-preview"]');
  const moreList = wrap?.querySelector?.('[data-test-skedpal="report-reminder-more-list"]');
  if (!moreList) {return true;}
  const hiddenCount = Number(btn.dataset.hiddenCount) || 0;
  const scheduleLabel = btn.dataset.reportReminderSchedule || "";
  const isExpanded = btn.getAttribute("aria-expanded") === "true";
  const nextExpanded = !isExpanded;
  btn.setAttribute("aria-expanded", nextExpanded ? "true" : "false");
  btn.textContent = nextExpanded ? "Show less" : `+${hiddenCount} more`;
  previewList?.classList.toggle("hidden", nextExpanded);
  setReportOverflowExpanded(moreList, nextExpanded);
  if (scheduleLabel) {
    if (nextExpanded) {
      state.reportExpandedReminderSchedules.add(scheduleLabel);
    } else {
      state.reportExpandedReminderSchedules.delete(scheduleLabel);
    }
  }
  return true;
}

export function handleReportRepeatTaskDragStart(event) {
  const btn = event.target.closest?.("[data-report-repeat-task]");
  const taskId = btn?.dataset?.repeatTaskId || btn?.getAttribute?.("data-report-repeat-task") || "";
  if (!btn || !taskId) {return false;}
  reportRepeatDraggedTaskId = taskId;
  setReportRepeatDragSource(btn);
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", taskId);
  }
  return true;
}

export function handleReportRepeatTaskDragOver(event) {
  if (!reportRepeatDraggedTaskId) {return false;}
  const target = resolveReportRepeatDropElement(event.target);
  if (!target) {
    clearReportRepeatDropTarget();
    return false;
  }
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = "move";
  }
  setReportRepeatDropTarget(target);
  return true;
}

export function handleReportRepeatTaskDragLeave(event) {
  if (!reportRepeatDropTarget) {return false;}
  const target = event.target?.closest?.("[data-report-repeat-drop-task]");
  if (!target || target !== reportRepeatDropTarget) {return false;}
  const nextTarget = event.relatedTarget;
  if (nextTarget && typeof target.contains === "function" && target.contains(nextTarget)) {
    return false;
  }
  clearReportRepeatDropTarget();
  return true;
}

export async function handleReportRepeatTaskDrop(event) {
  if (!reportRepeatDraggedTaskId) {return false;}
  const dropTarget = resolveReportRepeatDropElement(event.target);
  if (!dropTarget) {
    clearReportRepeatDragState();
    return false;
  }
  event.preventDefault();
  const sourceTask = findTaskById(reportRepeatDraggedTaskId);
  const targetTaskId = dropTarget.dataset.reportRepeatDropTask || "";
  const targetTask = findTaskById(targetTaskId);
  const nextUpdates = resolveReportRepeatDropUpdate(sourceTask, targetTask);
  try {
    if (!sourceTask || !targetTask || !nextUpdates) {return true;}
    await updateTaskDetailField(sourceTask, nextUpdates);
    return true;
  } finally {
    clearReportRepeatDragState();
  }
}

export function handleReportRepeatTaskDragEnd() {
  if (!reportRepeatDraggedTaskId && !reportRepeatDragSource && !reportRepeatDropTarget) {
    return false;
  }
  clearReportRepeatDragState();
  return true;
}
