import {
  HOURS_PER_DAY,
  MINUTES_PER_HOUR,
  ONE_HUNDRED,
  TIME_MAP_RULE_FALLBACK_SUFFIX,
  TIME_MAP_COMPACT_LABEL_THRESHOLD_PERCENT,
  TWELVE,
  TWO,
  ZERO,
  TIME_MAP_DEFAULT_END,
  TIME_MAP_DEFAULT_START,
  TIME_MAP_DRAG_THRESHOLD_PX,
  TIME_MAP_LABEL_HOURS,
  TIME_MAP_MINUTES_IN_DAY,
  TIME_MAP_MINUTE_STEP,
  TIME_MAP_RANGE_COMMAND_LABELS,
  dragHandleIconSvg,
  favoriteIconSvg,
  titleOverridePencilIconSvg
} from "./constants.js";
import {
  TIME_MAP_RULE_MODE_FALLBACK,
  TIME_MAP_RULE_MODE_REGULAR
} from "../constants.js";
import { getTimeMapRuleContentOverrides } from "../core/scheduler/availability-utils.js";
import { buildIconButton } from "./icon-button.js";
import { applyTimeMapDragUpdate, setupTimeMapTimelineInteractionController } from "./time-map-timeline-interactions.js";
import { getTimeMapDragGaps } from "./time-map-available-range.js";

const clampNumber = (value, min, max) => Math.min(Math.max(value, min), max);
const snapMinutes = (value) => Math.round(value / TIME_MAP_MINUTE_STEP) * TIME_MAP_MINUTE_STEP;
const INDEX_NOT_FOUND = -1;

function normalizeTimeMapRuleMode(mode) {
  return mode === TIME_MAP_RULE_MODE_FALLBACK
    ? TIME_MAP_RULE_MODE_FALLBACK
    : TIME_MAP_RULE_MODE_REGULAR;
}

export function timeStringToMinutes(value, fallback) {
  if (!value) {return fallback;}
  const [hours, minutes] = value.split(":").map((part) => Number(part));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {return fallback;}
  const total = hours * MINUTES_PER_HOUR + minutes;
  if (!Number.isFinite(total)) {return fallback;}
  return clampNumber(total, ZERO, TIME_MAP_MINUTES_IN_DAY);
}

export function minutesToTimeString(value) {
  const clamped = clampNumber(Math.round(value), ZERO, TIME_MAP_MINUTES_IN_DAY);
  const hours = Math.floor(clamped / MINUTES_PER_HOUR);
  const minutes = clamped % MINUTES_PER_HOUR;
  return `${String(hours).padStart(TWO, "0")}:${String(minutes).padStart(TWO, "0")}`;
}

export function normalizeTimeRange(startMinutes, endMinutes) {
  const minDuration = TIME_MAP_MINUTE_STEP;
  let start = snapMinutes(clampNumber(startMinutes, ZERO, TIME_MAP_MINUTES_IN_DAY - minDuration));
  const minimumEnd = clampNumber(start + minDuration, minDuration, TIME_MAP_MINUTES_IN_DAY);
  let end = snapMinutes(clampNumber(endMinutes, minimumEnd, TIME_MAP_MINUTES_IN_DAY));
  end = Math.max(end, minimumEnd);
  return { start, end };
}

function buildTimeRangeLabel(startMinutes, endMinutes) {
  return `${minutesToTimeString(startMinutes)} - ${minutesToTimeString(endMinutes)}`;
}

function buildMeridiemTimeLabel(minutes) {
  const value = minutesToTimeString(minutes);
  const [hoursText, minuteText] = value.split(":");
  const hours = Number(hoursText);
  const displayHours = hours % TWELVE || TWELVE;
  const suffix = hours >= TWELVE && hours < HOURS_PER_DAY ? "PM" : "AM";
  return `${displayHours}:${minuteText} ${suffix}`;
}

function buildTooltipTimeRangeLabel(startMinutes, endMinutes) {
  return `${buildMeridiemTimeLabel(startMinutes)} - ${buildMeridiemTimeLabel(endMinutes)}`;
}

function buildTimeBlockAccessibleLabel(startMinutes, endMinutes, mode, titleOverride = "") {
  const suffix = mode === TIME_MAP_RULE_MODE_FALLBACK ? TIME_MAP_RULE_FALLBACK_SUFFIX : "";
  const titleSuffix = titleOverride ? `, task title override: ${titleOverride}` : "";
  return `${buildTooltipTimeRangeLabel(startMinutes, endMinutes)}${suffix}${titleSuffix}`;
}

function buildTimeBlockAccessibleLabelFromDataset(block) {
  const startMinutes = Number(block.dataset.startMinute);
  const endMinutes = Number(block.dataset.endMinute);
  return buildTimeBlockAccessibleLabel(
    startMinutes,
    endMinutes,
    normalizeTimeMapRuleMode(block.dataset.blockMode),
    typeof block.dataset.titleOverride === "string" ? block.dataset.titleOverride.trim() : ""
  );
}

function getTimeBlockTitleOverride(block) {
  return typeof block?.dataset?.titleOverride === "string"
    ? block.dataset.titleOverride.trim()
    : "";
}

function createTimeBlockTitleOverrideIndicator(titleOverride) {
  const indicator = document.createElement("span");
  const label = `Task title override: ${titleOverride}`;
  indicator.className = "timemap-block-title-override-indicator";
  indicator.setAttribute("aria-label", label);
  indicator.setAttribute("data-skedpal-tooltip", label);
  indicator.setAttribute("role", "img");
  indicator.setAttribute("data-test-skedpal", "timemap-block-title-override-indicator");

  const pencil = document.createElement("span");
  pencil.className = "timemap-block-title-override-indicator__pencil";
  pencil.innerHTML = titleOverridePencilIconSvg;
  pencil.setAttribute("data-test-skedpal", "timemap-block-title-override-indicator-pencil");

  const badge = document.createElement("span");
  badge.className = "timemap-block-title-override-indicator__badge";
  badge.innerHTML = favoriteIconSvg;
  badge.setAttribute("data-test-skedpal", "timemap-block-title-override-indicator-badge");

  indicator.appendChild(pencil);
  indicator.appendChild(badge);
  return indicator;
}

export function syncTimeBlockTitleOverrideIndicator(block) {
  if (!block) {return;}
  const titleOverride = getTimeBlockTitleOverride(block);
  const existing = block.querySelector?.("[data-test-skedpal='timemap-block-title-override-indicator']");
  if (!titleOverride) {
    existing?.remove?.();
    syncTimeBlockAccessibleLabel(block);
    return;
  }
  if (existing) {
    const label = `Task title override: ${titleOverride}`;
    existing.setAttribute("aria-label", label);
    existing.setAttribute("data-skedpal-tooltip", label);
  } else {
    block.appendChild(createTimeBlockTitleOverrideIndicator(titleOverride));
  }
  syncTimeBlockAccessibleLabel(block);
}

function normalizeTimelineRowActions(rowActions) {
  if (Array.isArray(rowActions)) {
    return rowActions;
  }
  return rowActions ? [rowActions] : [];
}

function syncTimeBlockAccessibleLabel(block) {
  const label = buildTimeBlockAccessibleLabelFromDataset(block);
  block.setAttribute("aria-label", label);
  block.setAttribute("data-skedpal-tooltip", label);
}

function buildCompactTimeLabel(minutes) {
  const value = minutesToTimeString(minutes);
  return value.endsWith(":00") ? value.slice(0, TWO) : value;
}

function buildCompactTimeRangeLabel(startMinutes, endMinutes) {
  return `${buildCompactTimeLabel(startMinutes)}-${buildCompactTimeLabel(endMinutes)}`;
}

export function syncTimeMapTimelineHeader() {
  const header = document.getElementById("timemap-timeline-header");
  if (!header) {return;}
  const track = header.querySelector?.("[data-test-skedpal='timemap-timeline-header-track']") || header;
  track.innerHTML = "";
  TIME_MAP_LABEL_HOURS.forEach((hour) => {
    const tick = document.createElement("span");
    tick.className = "timemap-timeline-tick";
    tick.style.left = `${(hour / HOURS_PER_DAY) * ONE_HUNDRED}%`;
    tick.textContent = String(hour).padStart(TWO, "0");
    tick.setAttribute("data-test-skedpal", "timemap-timeline-tick");
    track.appendChild(tick);
  });
}

function syncTimeBlockPosition(block) {
  const startMinutes = Number(block.dataset.startMinute);
  const endMinutes = Number(block.dataset.endMinute);
  if (!Number.isFinite(startMinutes) || !Number.isFinite(endMinutes)) {return;}
  const duration = Math.max(endMinutes - startMinutes, TIME_MAP_MINUTE_STEP);
  const left = (startMinutes / TIME_MAP_MINUTES_IN_DAY) * ONE_HUNDRED;
  const width = (duration / TIME_MAP_MINUTES_IN_DAY) * ONE_HUNDRED;
  const isCompact = width < TIME_MAP_COMPACT_LABEL_THRESHOLD_PERCENT;
  const fullLabel = buildTimeRangeLabel(startMinutes, endMinutes);
  block.style.left = `${left}%`;
  block.style.width = `${width}%`;
  block.dataset.blockCompact = String(isCompact);
  const label = block.querySelector("[data-block-label]");
  if (label) {
    label.textContent = isCompact
      ? buildCompactTimeRangeLabel(startMinutes, endMinutes)
      : fullLabel;
  }
  syncTimeBlockAccessibleLabel(block);
}

export function setTimeBlockMinutes(block, startMinutes, endMinutes) {
  const normalized = normalizeTimeRange(startMinutes, endMinutes);
  block.dataset.startMinute = String(normalized.start);
  block.dataset.endMinute = String(normalized.end);
  syncTimeBlockPosition(block);
}

export function setTimeBlockMode(block, mode) {
  if (!block) {return;}
  const normalizedMode = normalizeTimeMapRuleMode(mode);
  block.dataset.blockMode = normalizedMode;
  block.classList.toggle(
    "timemap-block-range--fallback",
    normalizedMode === TIME_MAP_RULE_MODE_FALLBACK
  );
  syncTimeBlockPosition(block);
}

export function createTimeBlock(day, block = {
  startTime: TIME_MAP_DEFAULT_START,
  endTime: TIME_MAP_DEFAULT_END,
  mode: TIME_MAP_RULE_MODE_REGULAR
}, options = {}) {
  const startMinutes = timeStringToMinutes(
    block.startTime,
    timeStringToMinutes(TIME_MAP_DEFAULT_START, ZERO)
  );
  const endMinutes = timeStringToMinutes(
    block.endTime,
    timeStringToMinutes(TIME_MAP_DEFAULT_END, TIME_MAP_MINUTE_STEP)
  );
  const wrapper = document.createElement("div");
  wrapper.className = "timemap-block-range";
  wrapper.tabIndex = 0;
  wrapper.setAttribute("role", "button");
  wrapper.dataset.block = day;
  if (options.allowTitleOverride) {
    Object.assign(wrapper.dataset, { titleOverrideEnabled: "true", titleOverride: "" },
      getTimeMapRuleContentOverrides(block));
  }
  wrapper.setAttribute("data-test-skedpal", "timemap-block");

  const startHandle = document.createElement("span");
  startHandle.className = "timemap-block-handle timemap-block-handle--start";
  startHandle.setAttribute("data-timeline-handle", "start");
  startHandle.setAttribute("data-test-skedpal", "timemap-block-handle-start");

  const endHandle = document.createElement("span");
  endHandle.className = "timemap-block-handle timemap-block-handle--end";
  endHandle.setAttribute("data-timeline-handle", "end");
  endHandle.setAttribute("data-test-skedpal", "timemap-block-handle-end");

  const label = document.createElement("span");
  label.className = "timemap-block-label";
  label.setAttribute("data-block-label", "true");
  label.setAttribute("data-test-skedpal", "timemap-block-label");

  wrapper.appendChild(startHandle);
  wrapper.appendChild(label);
  wrapper.appendChild(endHandle);
  syncTimeBlockTitleOverrideIndicator(wrapper);
  setTimeBlockMinutes(wrapper, startMinutes, endMinutes);
  setTimeBlockMode(wrapper, block?.mode);
  return wrapper;
}

export function createTimelineRow(
  day,
  block = {
    startTime: TIME_MAP_DEFAULT_START,
    endTime: TIME_MAP_DEFAULT_END,
    mode: TIME_MAP_RULE_MODE_REGULAR
  },
  options = {}
) {
  const timelineRow = document.createElement("div");
  timelineRow.className = "timemap-timeline-row";
  timelineRow.setAttribute("data-test-skedpal", "timemap-timeline-row");
  const dragHandle = buildIconButton({
    label: "Reorder time range",
    iconSvg: dragHandleIconSvg,
    className: "timemap-block-drag-handle",
    dataset: { timelineRowDrag: "true" },
    testId: "timemap-block-drag-handle",
    iconTestId: "timemap-block-drag-handle-icon",
    labelTestId: "timemap-block-drag-handle-label"
  });
  dragHandle.draggable = true;
  const timeline = document.createElement("div");
  timeline.className = "timemap-timeline";
  timeline.dataset.timeline = day;
  timeline.setAttribute("data-test-skedpal", "timemap-timeline");
  const timeBlock = createTimeBlock(day, block, options);
  timeline.appendChild(timeBlock);
  const removeBtn = buildIconButton({
    label: options.removeWholeDay ? TIME_MAP_RANGE_COMMAND_LABELS.removeDay : TIME_MAP_RANGE_COMMAND_LABELS.remove,
    preset: "delete",
    className: "timemap-block-remove",
    dataset: { blockRemove: "true", ...(options.removeWholeDay && { dayRemove: "true" }) },
    testId: "timemap-block-remove",
    iconTestId: "timemap-block-remove-icon",
    labelTestId: "timemap-block-remove-label"
  });
  const actions = document.createElement("div");
  actions.className = "timemap-timeline-actions";
  actions.setAttribute("data-test-skedpal", "timemap-timeline-actions");
  const extraActions = normalizeTimelineRowActions(options.rowActions);
  extraActions.forEach((action) => {
    if (action) {
      actions.appendChild(action);
    }
  });
  actions.appendChild(removeBtn);
  timelineRow.appendChild(dragHandle);
  timelineRow.appendChild(timeline);
  timelineRow.appendChild(actions);
  return timelineRow;
}

export function createTimeline(day, blocks, options = {}) {
  const timelineStack = document.createElement("div");
  timelineStack.className = "grid gap-2";
  timelineStack.dataset.timelineStack = String(day);
  timelineStack.setAttribute("data-test-skedpal", "timemap-timeline-stack");
  const safeBlocks = Array.isArray(blocks) && blocks.length
    ? blocks
    : [{ startTime: TIME_MAP_DEFAULT_START, endTime: TIME_MAP_DEFAULT_END }];
  safeBlocks.forEach((block, index) => {
    timelineStack.appendChild(createTimelineRow(day, block, {
      rowActions: index === safeBlocks.length - 1 ? options.rowActions : null,
      allowTitleOverride: Boolean(options.allowTitleOverride),
      removeWholeDay: options.removeWholeDay
    }));
  });
  return timelineStack;
}

function getEventTargetElement(event) {
  if (!event?.target) {return null;}
  if (typeof Element === "undefined") {return null;}
  return event.target instanceof Element ? event.target : null;
}

function findTimelineRow(target) {
  return target?.closest?.("[data-test-skedpal='timemap-timeline-row']") || null;
}

function isTimelineRowActionTarget(target) {
  return Boolean(
    target?.closest?.("[data-block-remove]")
    || target?.closest?.("[data-block-add]")
    || target?.closest?.("[data-day-duplicate]")
    || target?.closest?.("[data-day-duplicate-picker]")
    || target?.closest?.("[data-block-time-editor]")
  );
}

function findTimelineStack(row) {
  return row?.parentElement || null;
}

function getTimelineActions(timelineRow) {
  return timelineRow?.querySelector?.("[data-test-skedpal='timemap-timeline-actions']")
    || [...(timelineRow?.children || [])].find(
      (child) => child?.attributes?.["data-test-skedpal"] === "timemap-timeline-actions"
    )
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
  return [...(getTimelineActions(timelineRow)?.children || [])].filter(isDayActionNode);
}

function appendBeforeRemove(actions, action) {
  const removeButton = actions?.querySelector?.("[data-block-remove]")
    || [...(actions?.children || [])].find((child) => child?.dataset?.blockRemove !== undefined)
    || null;
  if (removeButton && typeof actions.insertBefore === "function") {
    actions.insertBefore(action, removeButton);
    return;
  }
  actions?.appendChild?.(action);
}

function syncDayActionsToLastTimelineRow(timelineRow) {
  const timelineStack = findTimelineStack(timelineRow);
  const rows = [...(timelineStack?.children || [])];
  const lastRow = rows[rows.length - 1] || null;
  const targetActions = getTimelineActions(lastRow);
  if (!targetActions) {return;}
  rows.forEach((row) => {
    if (row === lastRow) {return;}
    getDayActionNodes(row).forEach((action) => {
      appendBeforeRemove(targetActions, action);
    });
  });
}

function shouldInsertTimelineRowBefore(activeIndex, targetIndex, targetRow, clientY) {
  const rect = targetRow.getBoundingClientRect?.() || null;
  const hasVerticalMetrics = Number.isFinite(rect?.top) && Number.isFinite(rect?.height);
  if (!hasVerticalMetrics) {
    return targetIndex < activeIndex;
  }
  return clientY < rect.top + (rect.height / TWO);
}

function getTimelineRowInsertReference(siblings, activeIndex, targetIndex, targetRow, clientY) {
  const insertBefore = shouldInsertTimelineRowBefore(
    activeIndex,
    targetIndex,
    targetRow,
    clientY
  );
  return insertBefore ? targetRow : siblings[targetIndex + 1] || null;
}

function getTimelineRowDropPosition(activeRow, targetRow, clientY) {
  if (!activeRow || !targetRow || activeRow === targetRow) {return null;}
  const stack = findTimelineStack(activeRow);
  if (!stack || stack !== findTimelineStack(targetRow)) {return null;}
  const siblings = [...(stack.children || [])];
  const activeIndex = siblings.indexOf(activeRow);
  const targetIndex = siblings.indexOf(targetRow);
  if (activeIndex === INDEX_NOT_FOUND || targetIndex === INDEX_NOT_FOUND) {return null;}
  return shouldInsertTimelineRowBefore(activeIndex, targetIndex, targetRow, clientY)
    ? "before"
    : "after";
}

function createRowDropIndicatorController() {
  let row = null;
  let position = "";

  function clear() {
    if (!row) {return;}
    row.classList.remove("timemap-timeline-row--drop-before");
    row.classList.remove("timemap-timeline-row--drop-after");
    row = null;
    position = "";
  }

  function sync(nextRow, nextPosition) {
    if (row === nextRow && position === nextPosition) {return;}
    clear();
    if (!nextRow || !nextPosition) {return;}
    nextRow.classList.add(
      nextPosition === "before"
        ? "timemap-timeline-row--drop-before"
        : "timemap-timeline-row--drop-after"
    );
    row = nextRow;
    position = nextPosition;
  }

  return { clear, sync };
}

function findTimelineBlock(timeline) {
  if (!timeline) {return null;}
  const queryMatch = timeline.querySelector?.("[data-block]");
  if (queryMatch) {return queryMatch;}
  return [...(timeline.children || [])].find((child) => child?.dataset?.block !== undefined) || null;
}

function clientXToTimelineMinutes(timeline, clientX) {
  const rect = timeline?.getBoundingClientRect?.();
  const width = rect?.width || ZERO;
  if (!width) {return ZERO;}
  const rawOffset = clientX - (rect.left || ZERO);
  const offset = clampNumber(rawOffset, ZERO, width);
  return (offset / width) * TIME_MAP_MINUTES_IN_DAY;
}

function resolveDragTarget(event) {
  if (event.pointerType === "mouse" && event.button !== ZERO) {return null;}
  const target = getEventTargetElement(event);
  if (!target || isTimelineRowActionTarget(target)) {
    return null;
  }
  if (target.closest?.("[data-timeline-row-drag]")) {
    return null;
  }
  const timeline = target.closest?.("[data-timeline]")
    || findTimelineRow(target)?.querySelector?.("[data-timeline]")
    || null;
  if (!timeline) {return null;}
  const block = target.closest?.("[data-block]") || null;
  return { target, block, timeline };
}

function reorderTimelineRow(activeRow, targetRow, clientY) {
  if (!activeRow || !targetRow || activeRow === targetRow) {return;}
  const stack = findTimelineStack(activeRow);
  if (!stack || stack !== findTimelineStack(targetRow)) {return;}
  const siblings = [...(stack.children || [])];
  const activeIndex = siblings.indexOf(activeRow);
  const targetIndex = siblings.indexOf(targetRow);
  if (activeIndex === INDEX_NOT_FOUND || targetIndex === INDEX_NOT_FOUND) {return;}
  const nextSibling = getTimelineRowInsertReference(
    siblings,
    activeIndex,
    targetIndex,
    targetRow,
    clientY
  );
  if (nextSibling === activeRow) {return;}
  stack.insertBefore(activeRow, nextSibling);
}

function buildDragState(target, block, timeline, event) {
  const nextBlock = block || findTimelineBlock(timeline);
  if (!nextBlock) {return null;}
  const startMinutes = Number(nextBlock.dataset.startMinute);
  const endMinutes = Number(nextBlock.dataset.endMinute);
  if (!Number.isFinite(startMinutes) || !Number.isFinite(endMinutes)) {return null;}
  const handle = target.closest?.("[data-timeline-handle]");
  const pointerMinutes = snapMinutes(clientXToTimelineMinutes(timeline, event.clientX));
  const durationMinutes = endMinutes - startMinutes;
  const isTrackDrag = !block;
  return {
    block: nextBlock,
    timeline,
    mode: handle?.dataset?.timelineHandle || "move",
    startX: event.clientX,
    startMinutes,
    endMinutes,
    pointerId: event.pointerId,
    durationMinutes,
    dragGaps: getTimeMapDragGaps(nextBlock),
    isTrackDrag,
    hasMoved: false,
    pointerOffsetMinutes: isTrackDrag
      ? durationMinutes / TWO
      : pointerMinutes - startMinutes
  };
}

export function setupTimeMapTimelineInteractions(container) {
  const dragHelpers = {
    clampNumber,
    clientXToTimelineMinutes,
    setTimeBlockMinutes,
    snapMinutes,
    timeMapMinuteStep: TIME_MAP_MINUTE_STEP,
    timeMapMinutesInDay: TIME_MAP_MINUTES_IN_DAY
  };
  return setupTimeMapTimelineInteractionController({
    applyDragUpdate: (active, clientX) => applyTimeMapDragUpdate(active, clientX, dragHelpers),
    buildDragState,
    container,
    createEditorHelpers: (block) => ({
      baseTaskLinks: container?.dataset?.linkOverrideBaseTaskLinks,
      baseTaskNotes: container?.dataset?.notesOverrideBaseTaskNotes,
      baseTaskTitle: String(container?.dataset?.titleOverrideBaseTaskTitle || ""),
      isFallback: () => normalizeTimeMapRuleMode(block.dataset.blockMode) === TIME_MAP_RULE_MODE_FALLBACK,
      onToggleFallback: () => toggleTimeBlockMode(block),
      setTimeBlockMinutes
    }),
    dragThresholdPx: TIME_MAP_DRAG_THRESHOLD_PX,
    resolveDragTarget
  });
}

export function setupTimeMapTimelineRowReorderInteractions(container) {
  let activeRow = null;
  const dropIndicator = createRowDropIndicatorController();

  function clearActiveRow() {
    dropIndicator.clear();
    if (!activeRow) {return;}
    activeRow.classList.remove("timemap-timeline-row--dragging");
    syncDayActionsToLastTimelineRow(activeRow);
    activeRow = null;
  }

  function handleDragStart(event) {
    const target = getEventTargetElement(event);
    const handle = target?.closest?.("[data-timeline-row-drag]") || null;
    const row = findTimelineRow(handle);
    if (!row) {return;}
    activeRow = row;
    activeRow.classList.add("timemap-timeline-row--dragging");
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData?.("text/plain", "timemap-timeline-row");
    }
  }

  function handleDragOver(event) {
    const target = getEventTargetElement(event);
    const row = findTimelineRow(target);
    if (!activeRow || !row || row === activeRow || findTimelineStack(row) !== findTimelineStack(activeRow)) {
      dropIndicator.clear();
      return;
    }
    event.preventDefault?.();
    dropIndicator.sync(row, getTimelineRowDropPosition(activeRow, row, event.clientY));
    reorderTimelineRow(activeRow, row, event.clientY);
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
  }

  function handleDrop(event) {
    if (!activeRow) {return;}
    const target = getEventTargetElement(event);
    const row = findTimelineRow(target);
    if (!row || findTimelineStack(row) !== findTimelineStack(activeRow)) {
      clearActiveRow();
      return;
    }
    event.preventDefault?.();
    reorderTimelineRow(activeRow, row, event.clientY);
    clearActiveRow();
  }

  function handleDragEnd() {
    clearActiveRow();
  }

  container.addEventListener("dragstart", handleDragStart);
  container.addEventListener("dragover", handleDragOver);
  container.addEventListener("drop", handleDrop);
  container.addEventListener("dragend", handleDragEnd);
  return () => {
    container.removeEventListener("dragstart", handleDragStart);
    container.removeEventListener("dragover", handleDragOver);
    container.removeEventListener("drop", handleDrop);
    container.removeEventListener("dragend", handleDragEnd);
    clearActiveRow();
  };
}

export function toggleTimeBlockMode(trigger) {
  const block = trigger?.dataset?.block !== undefined
    ? trigger
    : trigger?.closest?.("[data-block]") || null;
  if (!block) {return null;}
  const nextMode = normalizeTimeMapRuleMode(block.dataset.blockMode) === TIME_MAP_RULE_MODE_FALLBACK
    ? TIME_MAP_RULE_MODE_REGULAR
    : TIME_MAP_RULE_MODE_FALLBACK;
  setTimeBlockMode(block, nextMode);
  return nextMode;
}
