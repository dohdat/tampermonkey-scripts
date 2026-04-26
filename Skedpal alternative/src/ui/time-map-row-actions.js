import { createTimelineRow } from "./time-map-timeline.js";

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

export function appendTimeMapBlockRow(trigger) {
  const day = trigger?.dataset?.day;
  if (!day) {return;}
  const row = trigger.closest?.("[data-day-row]");
  const timelineStack = row?.querySelector?.(`[data-timeline-stack="${day}"]`);
  if (!timelineStack) {return;}
  timelineStack.appendChild(createTimelineRow(day));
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
  const { timeline, timelineRow, timelineStack } = getTimelineNodes(blockRow);
  blockRow.remove();
  removeEmptyTimelineRow(timeline, timelineRow);
  removeEmptyDayRow(trigger, timelineStack, getDaySelect, getDayRows, syncDaySelectOptions);
}
