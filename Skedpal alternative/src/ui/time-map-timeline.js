import {
  HOURS_PER_DAY,
  MINUTES_PER_HOUR,
  ONE_HUNDRED,
  TIME_MAP_RULE_FALLBACK_SUFFIX,
  TIME_MAP_COMPACT_LABEL_THRESHOLD_PERCENT,
  TWELVE,
  TWO,
  TIME_MAP_HANDLE_ICON_SVG,
  ZERO,
  TIME_MAP_DEFAULT_END,
  TIME_MAP_DEFAULT_START,
  TIME_MAP_LABEL_HOURS,
  TIME_MAP_MINUTES_IN_DAY,
  TIME_MAP_MINUTE_STEP,
  removeIconSvg
} from "./constants.js";
import {
  TIME_MAP_RULE_MODE_FALLBACK,
  TIME_MAP_RULE_MODE_REGULAR
} from "../constants.js";
import { buildIconButton } from "./icon-button.js";

const clampNumber = (value, min, max) => Math.min(Math.max(value, min), max);
const snapMinutes = (value) => Math.round(value / TIME_MAP_MINUTE_STEP) * TIME_MAP_MINUTE_STEP;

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

function buildTimeBlockTitle(startMinutes, endMinutes, mode) {
  const suffix = mode === TIME_MAP_RULE_MODE_FALLBACK ? TIME_MAP_RULE_FALLBACK_SUFFIX : "";
  return `${buildTooltipTimeRangeLabel(startMinutes, endMinutes)}${suffix}`;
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
  block.title = buildTimeBlockTitle(
    startMinutes,
    endMinutes,
    normalizeTimeMapRuleMode(block.dataset.blockMode)
  );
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
}) {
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
  wrapper.dataset.block = day;
  wrapper.setAttribute("data-test-skedpal", "timemap-block");

  const startHandle = document.createElement("span");
  startHandle.className = "timemap-block-handle timemap-block-handle--start";
  startHandle.setAttribute("data-timeline-handle", "start");
  startHandle.setAttribute("data-test-skedpal", "timemap-block-handle-start");
  startHandle.innerHTML = TIME_MAP_HANDLE_ICON_SVG;

  const endHandle = document.createElement("span");
  endHandle.className = "timemap-block-handle timemap-block-handle--end";
  endHandle.setAttribute("data-timeline-handle", "end");
  endHandle.setAttribute("data-test-skedpal", "timemap-block-handle-end");
  endHandle.innerHTML = TIME_MAP_HANDLE_ICON_SVG;

  const label = document.createElement("span");
  label.className = "timemap-block-label";
  label.setAttribute("data-block-label", "true");
  label.setAttribute("data-test-skedpal", "timemap-block-label");

  wrapper.appendChild(startHandle);
  wrapper.appendChild(label);
  wrapper.appendChild(endHandle);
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
  }
) {
  const timelineRow = document.createElement("div");
  timelineRow.className = "timemap-timeline-row";
  timelineRow.setAttribute("data-test-skedpal", "timemap-timeline-row");
  const timeline = document.createElement("div");
  timeline.className = "timemap-timeline";
  timeline.dataset.timeline = day;
  timeline.setAttribute("data-test-skedpal", "timemap-timeline");
  const timeBlock = createTimeBlock(day, block);
  timeline.appendChild(timeBlock);
  const removeBtn = buildIconButton({
    label: "Remove time range",
    iconSvg: removeIconSvg,
    className: "timemap-block-remove",
    dataset: { blockRemove: "true" },
    testId: "timemap-block-remove",
    iconTestId: "timemap-block-remove-icon",
    labelTestId: "timemap-block-remove-label"
  });
  timelineRow.appendChild(timeline);
  timelineRow.appendChild(removeBtn);
  return timelineRow;
}

export function createTimeline(day, blocks) {
  const timelineStack = document.createElement("div");
  timelineStack.className = "grid gap-2";
  timelineStack.dataset.timelineStack = String(day);
  timelineStack.setAttribute("data-test-skedpal", "timemap-timeline-stack");
  const safeBlocks = Array.isArray(blocks) && blocks.length
    ? blocks
    : [{ startTime: TIME_MAP_DEFAULT_START, endTime: TIME_MAP_DEFAULT_END }];
  safeBlocks.forEach((block) => {
    timelineStack.appendChild(createTimelineRow(day, block));
  });
  return timelineStack;
}

function getEventTargetElement(event) {
  if (!event?.target) {return null;}
  if (typeof Element === "undefined") {return null;}
  return event.target instanceof Element ? event.target : null;
}

function resolveDragTarget(event) {
  if (event.pointerType === "mouse" && event.button !== ZERO) {return null;}
  const target = getEventTargetElement(event);
  if (!target || target.closest?.("[data-block-remove]")) {
    return null;
  }
  const block = target.closest?.("[data-block]");
  const timeline = target.closest?.("[data-timeline]");
  if (!block || !timeline) {return null;}
  return { target, block, timeline };
}

function buildDragState(target, block, timeline, event) {
  const startMinutes = Number(block.dataset.startMinute);
  const endMinutes = Number(block.dataset.endMinute);
  if (!Number.isFinite(startMinutes) || !Number.isFinite(endMinutes)) {return null;}
  const handle = target.closest?.("[data-timeline-handle]");
  return {
    block,
    timeline,
    mode: handle?.dataset?.timelineHandle || "move",
    startX: event.clientX,
    startMinutes,
    endMinutes,
    pointerId: event.pointerId
  };
}

function applyDragUpdate(active, deltaX) {
  const rect = active.timeline.getBoundingClientRect();
  if (!rect.width) {return;}
  const deltaMinutes = (deltaX / rect.width) * TIME_MAP_MINUTES_IN_DAY;
  const snappedDelta = snapMinutes(deltaMinutes);
  if (active.mode === "move") {
    const duration = active.endMinutes - active.startMinutes;
    const nextStart = clampNumber(
      active.startMinutes + snappedDelta,
      ZERO,
      TIME_MAP_MINUTES_IN_DAY - duration
    );
    setTimeBlockMinutes(active.block, nextStart, nextStart + duration);
    return;
  }
  if (active.mode === "start") {
    const nextStart = clampNumber(
      active.startMinutes + snappedDelta,
      ZERO,
      active.endMinutes - TIME_MAP_MINUTE_STEP
    );
    setTimeBlockMinutes(active.block, nextStart, active.endMinutes);
    return;
  }
  const nextEnd = clampNumber(
    active.endMinutes + snappedDelta,
    active.startMinutes + TIME_MAP_MINUTE_STEP,
    TIME_MAP_MINUTES_IN_DAY
  );
  setTimeBlockMinutes(active.block, active.startMinutes, nextEnd);
}

export function setupTimeMapTimelineInteractions(container) {
  let active = null;

  function clearActiveDrag() {
    if (active?.block) {
      active.block.classList.remove("timemap-block--dragging");
    }
    active = null;
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerUp);
  }

  function handlePointerMove(event) {
    if (!active || event.pointerId !== active.pointerId) {return;}
    applyDragUpdate(active, event.clientX - active.startX);
  }

  function handlePointerUp(event) {
    if (!active || event.pointerId !== active.pointerId) {return;}
    clearActiveDrag();
  }

  function handlePointerDown(event) {
    const resolved = resolveDragTarget(event);
    if (!resolved) {return;}
    const nextState = buildDragState(resolved.target, resolved.block, resolved.timeline, event);
    if (!nextState) {return;}
    resolved.block.classList.add("timemap-block--dragging");
    active = nextState;
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
  }

  function handleTimelineDoubleClick(event) {
    const target = getEventTargetElement(event);
    if (!target || target.closest?.("[data-block-remove]")) {return;}
    toggleTimeBlockMode(target);
  }

  container.addEventListener("pointerdown", handlePointerDown);
  container.addEventListener("dblclick", handleTimelineDoubleClick);
  return () => {
    container.removeEventListener("pointerdown", handlePointerDown);
    container.removeEventListener("dblclick", handleTimelineDoubleClick);
    clearActiveDrag();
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
