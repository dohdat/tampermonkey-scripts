import { createTimelineRow } from "./time-map-timeline.js";
import { getNextTimeMapRange, getTimeMapRangeMinutes } from "./time-map-available-range.js";
import { syncTimeMapRangeState } from "./time-map-range-picker.js";
import { closeTimeMapInlineEditor } from "./time-map-timeline-interactions.js";
import { removeTimeMapDay } from "./time-map-day-utils.js";

function resolveTimelineBlockFromTrigger(trigger) {
  if (!trigger) {return null;}
  return (
    trigger.closest?.("[data-block]")
    || trigger.closest?.("[data-test-skedpal='timemap-timeline-row']")?.querySelector?.("[data-block]")
    || null
  );
}

function resolveDayRowFromTimelineStack(trigger, timelineStack) {
  return (
    trigger?.closest?.("[data-day-row]")
    || timelineStack?.parentNode?.parentNode
    || timelineStack?.parentElement?.parentElement
    || null
  );
}

function getNodeChildren(node) {
  return [...(node?.children || [])];
}

function getTimelineActions(timelineRow) {
  return timelineRow?.querySelector?.("[data-test-skedpal='timemap-timeline-actions']")
    || null;
}

function isDayActionNode(node) {
  return Boolean(
    node?.dataset?.blockAdd !== undefined
    || node?.dataset?.dayDuplicate !== undefined
    || node?.dataset?.dayDuplicatePicker !== undefined
  );
}

function getDayActionNodes(timelineRow) {
  return getNodeChildren(getTimelineActions(timelineRow)).filter(isDayActionNode);
}

function appendBeforeRemove(actions, action) {
  const removeButton = actions?.querySelector?.("[data-block-remove]");
  if (removeButton && typeof actions.insertBefore === "function") {
    actions.insertBefore(action, removeButton);
    return;
  }
  actions?.appendChild?.(action);
}

function getLastTimelineRow(timelineStack) {
  const rows = getNodeChildren(timelineStack);
  return rows[rows.length - 1] || null;
}

function getLastTimelineRowBefore(timelineStack, timelineRow) {
  const rows = getNodeChildren(timelineStack).filter((row) => row !== timelineRow);
  return rows[rows.length - 1] || null;
}

function moveDayActionsToTimelineRow(sourceRow, targetRow) {
  if (!sourceRow || !targetRow || sourceRow === targetRow) {return;}
  const targetActions = getTimelineActions(targetRow);
  if (!targetActions || getDayActionNodes(targetRow).length) {return;}
  getDayActionNodes(sourceRow).forEach((action) => {
    appendBeforeRemove(targetActions, action);
  });
}

function transferDayActionsToLastTimelineRow(timelineRow, timelineStack) {
  moveDayActionsToTimelineRow(timelineRow, getLastTimelineRow(timelineStack));
}

function transferDayActionsBeforeRemovingTimelineRow(timelineRow, timelineStack) {
  moveDayActionsToTimelineRow(timelineRow, getLastTimelineRowBefore(timelineStack, timelineRow));
}

export function appendTimeMapBlockRow(trigger) {
  const day = trigger?.dataset?.day;
  if (!day) {return;}
  const row = trigger.closest?.("[data-day-row]");
  const timelineStack = row?.querySelector?.(`[data-timeline-stack="${day}"]`);
  if (!timelineStack) {return;}
  const nextRange = getNextTimeMapRange(getTimeMapRangeMinutes(timelineStack));
  if (!nextRange) {return;}
  const previousLastRow = getLastTimelineRow(timelineStack);
  const nextRow = createTimelineRow(day, nextRange, {
    allowTitleOverride: row.dataset?.allowTitleOverride === "true",
    removeWholeDay: row.dataset?.removeWholeDay === "true"
  });
  timelineStack.appendChild(nextRow);
  transferDayActionsToLastTimelineRow(previousLastRow, timelineStack);
  syncTimeMapRangeState(timelineStack);
}

function getTimelineNodes(blockRow) {
  const timeline = blockRow.parentNode || blockRow.parentElement || null;
  const timelineRow = timeline?.parentNode || timeline?.parentElement || null;
  const timelineStack = timelineRow?.parentNode || timelineRow?.parentElement || null;
  return { timeline, timelineRow, timelineStack };
}

function removeEmptyTimelineRow(timeline, timelineRow) {
  if (timeline?.querySelector?.("[data-block]")) {return false;}
  timelineRow?.remove?.();
  return true;
}

function removeEmptyDayRow(trigger, timelineStack, getDaySelect, getDayRows, syncDaySelectOptions) {
  if ((timelineStack?.children || []).length !== 0) {return;}
  const dayRow = resolveDayRowFromTimelineStack(trigger, timelineStack);
  dayRow?.remove?.();
  syncDaySelectOptions(getDaySelect(), getDayRows());
}

export function removeTimeMapBlockRow(trigger, getDaySelect, getDayRows, syncDaySelectOptions) {
  const blockRow = resolveTimelineBlockFromTrigger(trigger);
  if (!blockRow) {return;}
  const rows = getDayRows();
  closeTimeMapInlineEditor(rows);
  const { timeline, timelineRow, timelineStack } = getTimelineNodes(blockRow);
  if (trigger.dataset?.dayRemove === "true") {
    const day = resolveDayRowFromTimelineStack(trigger, timelineStack)?.dataset?.dayRow;
    removeTimeMapDay(rows, day);
    syncDaySelectOptions(getDaySelect(), rows);
    return;
  }
  blockRow.remove();
  transferDayActionsBeforeRemovingTimelineRow(timelineRow, timelineStack);
  removeEmptyTimelineRow(timeline, timelineRow);
  syncTimeMapRangeState(timelineStack);
  removeEmptyDayRow(trigger, timelineStack, getDaySelect, getDayRows, syncDaySelectOptions);
}
