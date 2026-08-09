import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  MINUTES_PER_HOUR,
  TASK_ACTION_MENU_DURATION_PRESET_COUNT,
  TASK_DETAIL_SUBTASK_SCHEDULE_OPTIONS,
  TASK_DURATION_PRESET_MINUTES,
  SUBTASK_SCHEDULE_PARALLEL,
  PRIORITY_MAX,
  PRIORITY_MIN
} from "../constants.js";
import { getPriorityShortLabel } from "./task-priority-dropdown.js";
import { setTaskDurationSyncButtonState } from "./task-duration-listeners.js";

const TASK_DETAIL_CUSTOM_DURATION_VALUE = "__custom__";
const TASK_DETAIL_CUSTOM_DURATION_LABEL = "Custom...";
const TASK_DETAIL_CUSTOM_TIMEMAP_VALUE = "__custom__";
const TASK_DETAIL_CUSTOM_TIMEMAP_LABEL = "Custom...";
const TASK_DETAIL_MULTIPLE_TIMEMAP_VALUE = "__multiple__";
const TASK_DETAIL_DURATION_PRESET_OPTIONS = Object.freeze(
  TASK_DURATION_PRESET_MINUTES.slice(0, TASK_ACTION_MENU_DURATION_PRESET_COUNT)
);

export { buildRepeatDetailItem } from "./task-card-repeat-detail-edit.js";

function formatDurationLabel(minutes) {
  const total = Number(minutes) || 0;
  if (total <= 0) {return "0m";}
  if (total < MINUTES_PER_HOUR) {return `${total}m`;}
  const hours = Math.floor(total / MINUTES_PER_HOUR);
  const mins = total % MINUTES_PER_HOUR;
  if (mins === 0) {return `${hours}h`;}
  return `${hours}h${mins}`;
}

function buildSafeTestToken(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeTaskDetailSubtaskScheduleMode(value) {
  return TASK_DETAIL_SUBTASK_SCHEDULE_OPTIONS.some((option) => option.value === value)
    ? value
    : SUBTASK_SCHEDULE_PARALLEL;
}

function appendDurationPresetOptions(select, testPrefix) {
  TASK_DETAIL_DURATION_PRESET_OPTIONS.forEach((duration) => {
    const option = document.createElement("option");
    option.value = String(duration);
    option.textContent = formatDurationLabel(duration);
    option.setAttribute(
      "data-test-skedpal",
      `${testPrefix}-option-${duration}`
    );
    select.appendChild(option);
  });
  const customOption = document.createElement("option");
  customOption.value = TASK_DETAIL_CUSTOM_DURATION_VALUE;
  customOption.textContent = TASK_DETAIL_CUSTOM_DURATION_LABEL;
  customOption.setAttribute("data-test-skedpal", `${testPrefix}-option-custom`);
  select.appendChild(customOption);
}

function getDurationSelectValue(minutes) {
  const value = Number(minutes) || DEFAULT_TASK_DURATION_MIN;
  return TASK_DETAIL_DURATION_PRESET_OPTIONS.includes(value)
    ? String(value)
    : TASK_DETAIL_CUSTOM_DURATION_VALUE;
}

function getTaskTimeMapIds(task) {
  return Array.isArray(task?.timeMapIds) ? task.timeMapIds : [];
}

function getTimeMapSelectValue(task) {
  const timeMapIds = getTaskTimeMapIds(task);
  return timeMapIds.length > 1
    ? TASK_DETAIL_MULTIPLE_TIMEMAP_VALUE
    : timeMapIds[0] || "";
}

function appendTimeMapOption(select, timeMap) {
  const option = document.createElement("option");
  option.value = timeMap.id;
  option.textContent = timeMap.label;
  option.setAttribute(
    "data-test-skedpal",
    `task-detail-timemap-option-${buildSafeTestToken(timeMap.id)}`
  );
  select.appendChild(option);
}

function appendCustomTimeMapOption(select) {
  const customOption = document.createElement("option");
  customOption.value = TASK_DETAIL_CUSTOM_TIMEMAP_VALUE;
  customOption.textContent = TASK_DETAIL_CUSTOM_TIMEMAP_LABEL;
  customOption.setAttribute("data-test-skedpal", "task-detail-timemap-option-custom");
  select.appendChild(customOption);
}

function appendMultipleTimeMapOption(select) {
  const multiOption = document.createElement("option");
  multiOption.value = TASK_DETAIL_MULTIPLE_TIMEMAP_VALUE;
  multiOption.textContent = "Multiple";
  multiOption.disabled = true;
  multiOption.selected = true;
  multiOption.setAttribute("data-test-skedpal", "task-detail-timemap-option-multiple");
  select.appendChild(multiOption);
}

function appendTimeMapDetailOptions(select, timeMapOptions, task) {
  const timeMapList = Array.isArray(timeMapOptions) ? timeMapOptions : [];
  timeMapList.forEach((timeMap) => appendTimeMapOption(select, timeMap));
  if (getTaskTimeMapIds(task).length > 1) {
    appendMultipleTimeMapOption(select);
  }
  appendCustomTimeMapOption(select);
  select.value = getTimeMapSelectValue(task);
}

function hasSameTimeMapSelection(currentIds, nextIds) {
  return currentIds.length === nextIds.length && currentIds[0] === nextIds[0];
}

export function buildPriorityDetailItem({
  task,
  buildDetailItemElement,
  iconSvg,
  applyPrioritySelectColor,
  onUpdate,
  disableInteractions = false
}) {
  const { item, valueEl } = buildDetailItemElement({
    key: "priority",
    label: "Priority",
    iconSvg,
    valueTestId: "task-priority"
  });
  const select = document.createElement("select");
  select.className = "task-detail-select priority-select";
  select.setAttribute("data-test-skedpal", "task-detail-priority-select");
  for (let priority = PRIORITY_MAX; priority >= PRIORITY_MIN; priority -= 1) {
    const option = document.createElement("option");
    option.value = String(priority);
    option.textContent = getPriorityShortLabel(priority);
    option.setAttribute("data-test-skedpal", `task-detail-priority-option-${priority}`);
    select.appendChild(option);
  }
  select.value = Number.isFinite(Number(task.priority))
    ? String(task.priority)
    : String(PRIORITY_MIN);
  applyPrioritySelectColor(select);
  valueEl.textContent = "";
  valueEl.appendChild(select);

  async function handlePriorityChange() {
    const nextPriority = Number(select.value);
    if (!Number.isFinite(nextPriority)) {return;}
    if (nextPriority === Number(task.priority)) {return;}
    try {
      await onUpdate({ priority: nextPriority });
      applyPrioritySelectColor(select);
    } catch (error) {
      // revert on failure to avoid stale UI
      select.value = String(task.priority || PRIORITY_MIN);
      applyPrioritySelectColor(select);
      console.error("Failed to update task priority", error);
    }
  }

  if (!disableInteractions) {
    select.addEventListener("change", handlePriorityChange);
    // Some browsers fire only 'input' when options are programmatically set; listen to both.
    select.addEventListener("input", handlePriorityChange);
  }

  return {
    item,
    cleanup: () => {
      if (disableInteractions) {return;}
      select.removeEventListener("change", handlePriorityChange);
      select.removeEventListener("input", handlePriorityChange);
    }
  };
}

export function buildDurationDetailItem({
  task,
  buildDetailItemElement,
  iconSvg,
  onUpdate,
  onCustom,
  disableInteractions = false
}) {
  const { item, valueEl } = buildDetailItemElement({
    key: "duration",
    label: "Duration",
    iconSvg,
    valueTestId: "task-duration-detail"
  });
  const select = document.createElement("select");
  select.className = "task-detail-select task-duration-select";
  select.setAttribute("data-test-skedpal", "task-detail-duration-select");
  const currentDuration = Number(task.durationMin) || 0;
  appendDurationPresetOptions(select, "task-detail-duration");
  select.value = getDurationSelectValue(currentDuration);
  valueEl.textContent = "";
  valueEl.appendChild(select);

  async function handleDurationChange() {
    if (select.value === TASK_DETAIL_CUSTOM_DURATION_VALUE) {
      select.value = getDurationSelectValue(currentDuration);
      await onCustom?.();
      return;
    }
    const nextDuration = Number(select.value);
    if (!Number.isFinite(nextDuration)) {return;}
    if (nextDuration === Number(task.durationMin)) {return;}
    try {
      await onUpdate(buildDurationUpdatePayload(task, nextDuration));
    } catch (error) {
      select.value = getDurationSelectValue(task.durationMin);
      console.error("Failed to update task duration", error);
    }
  }

  if (!disableInteractions) {
    select.addEventListener("change", handleDurationChange);
    select.addEventListener("input", handleDurationChange);
  }

  return {
    item,
    cleanup: () => {
      if (disableInteractions) {return;}
      select.removeEventListener("change", handleDurationChange);
      select.removeEventListener("input", handleDurationChange);
    }
  };
}

function getCurrentMinBlock(task) {
  const currentDuration = Number(task.durationMin) || DEFAULT_TASK_DURATION_MIN;
  const currentMinBlock = Number(task.minBlockMin);
  if (Number.isFinite(currentMinBlock) && currentMinBlock > 0) {
    return Math.min(currentMinBlock, currentDuration);
  }
  return Math.min(DEFAULT_TASK_MIN_BLOCK_MIN, currentDuration);
}

function isDurationLinked(task) {
  return Number(task.durationMin) === getCurrentMinBlock(task);
}

function buildDurationUpdatePayload(task, nextDuration) {
  const updates = { durationMin: nextDuration };
  if (isDurationLinked(task)) {
    updates.minBlockMin = nextDuration;
  }
  return updates;
}

function buildMinBlockUpdatePayload(task, nextMinBlock) {
  const updates = { minBlockMin: nextMinBlock };
  if (isDurationLinked(task)) {
    updates.durationMin = nextMinBlock;
  }
  return updates;
}

function getUnlinkedMinBlock(task) {
  const currentDuration = Number(task.durationMin) || DEFAULT_TASK_DURATION_MIN;
  return Math.min(DEFAULT_TASK_MIN_BLOCK_MIN, currentDuration);
}

export function buildDurationSyncDetailItem({
  task,
  onUpdate,
  disableInteractions = false
}) {
  const item = document.createElement("span");
  item.className = "task-detail-duration-sync-slot";
  item.setAttribute("data-test-skedpal", "task-detail-duration-sync");

  const button = document.createElement("button");
  button.type = "button";
  button.className = "title-icon-btn task-duration-sync-btn task-detail-duration-sync-btn";
  button.setAttribute("data-test-skedpal", "task-detail-duration-sync-btn");

  const icon = document.createElement("span");
  icon.setAttribute("data-test-skedpal", "task-duration-sync-icon");
  button.appendChild(icon);

  const label = document.createElement("span");
  label.className = "sr-only";
  label.setAttribute("data-test-skedpal", "task-detail-duration-sync-label");
  label.textContent = "Connect duration and minimum block length";
  button.appendChild(label);

  setTaskDurationSyncButtonState(button, isDurationLinked(task));
  item.appendChild(button);

  async function handleDurationSyncClick(event) {
    event?.preventDefault?.();
    const nextMinBlock = isDurationLinked(task)
      ? getUnlinkedMinBlock(task)
      : Number(task.durationMin) || DEFAULT_TASK_DURATION_MIN;
    if (nextMinBlock === getCurrentMinBlock(task)) {return;}
    try {
      await onUpdate({ minBlockMin: nextMinBlock });
    } catch (error) {
      setTaskDurationSyncButtonState(button, isDurationLinked(task));
      console.error("Failed to update task duration sync", error);
    }
  }

  if (!disableInteractions) {
    button.addEventListener("click", handleDurationSyncClick);
  } else {
    button.disabled = true;
  }

  return {
    item,
    cleanup: () => {
      if (disableInteractions) {return;}
      button.removeEventListener("click", handleDurationSyncClick);
    }
  };
}

export function buildMinBlockDetailItem({
  task,
  buildDetailItemElement,
  iconSvg,
  onUpdate,
  onCustom,
  disableInteractions = false
}) {
  const { item, valueEl } = buildDetailItemElement({
    key: "min-block",
    label: "Min",
    iconSvg,
    valueTestId: "task-min-block"
  });
  const select = document.createElement("select");
  select.className = "task-detail-select task-min-block-select";
  select.setAttribute("data-test-skedpal", "task-detail-min-block-select");
  const currentMinBlock = getCurrentMinBlock(task);
  appendDurationPresetOptions(select, "task-detail-min-block");
  select.value = getDurationSelectValue(currentMinBlock);
  valueEl.textContent = "";
  valueEl.appendChild(select);

  async function handleMinBlockChange() {
    if (select.value === TASK_DETAIL_CUSTOM_DURATION_VALUE) {
      select.value = getDurationSelectValue(currentMinBlock);
      await onCustom?.();
      return;
    }
    const nextMinBlock = Number(select.value);
    if (!Number.isFinite(nextMinBlock)) {return;}
    if (nextMinBlock === getCurrentMinBlock(task)) {return;}
    try {
      await onUpdate(buildMinBlockUpdatePayload(task, nextMinBlock));
    } catch (error) {
      select.value = getDurationSelectValue(getCurrentMinBlock(task));
      console.error("Failed to update task minimum duration", error);
    }
  }

  if (!disableInteractions) {
    select.addEventListener("change", handleMinBlockChange);
    select.addEventListener("input", handleMinBlockChange);
  }

  return {
    item,
    cleanup: () => {
      if (disableInteractions) {return;}
      select.removeEventListener("change", handleMinBlockChange);
      select.removeEventListener("input", handleMinBlockChange);
    }
  };
}

export function buildTimeMapDetailItem({
  task,
  buildDetailItemElement,
  iconSvg,
  timeMapOptions,
  onUpdate,
  onCustom,
  disableInteractions = false
}) {
  const { item, valueEl } = buildDetailItemElement({
    key: "timemaps",
    label: "Maps",
    iconSvg,
    valueTestId: "task-timemaps"
  });
  const select = document.createElement("select");
  select.className = "task-detail-select task-timemap-select";
  select.setAttribute("data-test-skedpal", "task-detail-timemap-select");

  appendTimeMapDetailOptions(select, timeMapOptions, task);

  valueEl.textContent = "";
  valueEl.appendChild(select);

  async function handleTimeMapChange() {
    const nextValue = select.value;
    const currentIds = getTaskTimeMapIds(task);
    if (nextValue === TASK_DETAIL_CUSTOM_TIMEMAP_VALUE) {
      select.value = getTimeMapSelectValue(task);
      await onCustom?.();
      return;
    }
    if (nextValue === TASK_DETAIL_MULTIPLE_TIMEMAP_VALUE) {return;}
    const nextIds = nextValue ? [nextValue] : [];
    if (hasSameTimeMapSelection(currentIds, nextIds)) {return;}
    try {
      await onUpdate({ timeMapIds: nextIds });
    } catch (error) {
      select.value = getTimeMapSelectValue(task);
      console.error("Failed to update task timemap", error);
    }
  }

  if (!disableInteractions) {
    select.addEventListener("change", handleTimeMapChange);
    select.addEventListener("input", handleTimeMapChange);
  }

  return {
    item,
    cleanup: () => {
      if (disableInteractions) {return;}
      select.removeEventListener("change", handleTimeMapChange);
      select.removeEventListener("input", handleTimeMapChange);
    }
  };
}

export function buildSubtaskScheduleDetailItem({
  task,
  buildDetailItemElement,
  iconSvg,
  onUpdate,
  disableInteractions = false
}) {
  const { item, valueEl } = buildDetailItemElement({
    key: "subtask-schedule",
    label: "Subtasks",
    iconSvg,
    valueTestId: "task-subtask-schedule-detail"
  });
  const select = document.createElement("select");
  select.className = "task-detail-select task-subtask-schedule-select";
  select.setAttribute("data-test-skedpal", "task-detail-subtask-schedule-select");
  TASK_DETAIL_SUBTASK_SCHEDULE_OPTIONS.forEach((scheduleMode) => {
    const option = document.createElement("option");
    option.value = scheduleMode.value;
    option.textContent = scheduleMode.label;
    option.setAttribute(
      "data-test-skedpal",
      `task-detail-subtask-schedule-option-${buildSafeTestToken(scheduleMode.value)}`
    );
    select.appendChild(option);
  });
  const currentMode = normalizeTaskDetailSubtaskScheduleMode(task?.subtaskScheduleMode);
  select.value = currentMode;
  valueEl.textContent = "";
  valueEl.appendChild(select);

  async function handleSubtaskScheduleChange() {
    const nextMode = normalizeTaskDetailSubtaskScheduleMode(select.value);
    if (nextMode === currentMode) {return;}
    try {
      await onUpdate({ subtaskScheduleMode: nextMode });
    } catch (error) {
      select.value = currentMode;
      console.error("Failed to update task subtask scheduling", error);
    }
  }

  if (!disableInteractions) {
    select.addEventListener("change", handleSubtaskScheduleChange);
    select.addEventListener("input", handleSubtaskScheduleChange);
  }

  return {
    item,
    cleanup: () => {
      if (disableInteractions) {return;}
      select.removeEventListener("change", handleSubtaskScheduleChange);
      select.removeEventListener("input", handleSubtaskScheduleChange);
    }
  };
}

export function buildStartFromDetailItem({
  task,
  buildDetailItemElement,
  iconSvg,
  formatDateTime,
  onClear,
  disableInteractions = false
}) {
  if (!task.startFrom) {return { item: null, cleanup: () => {} };}
  const { item, valueEl } = buildDetailItemElement({
    key: "start-from",
    label: "Start",
    iconSvg,
    valueTestId: "task-start-from"
  });
  valueEl.textContent = "";
  const valueWrap = document.createElement("span");
  valueWrap.className = "task-detail-value-wrap";
  valueWrap.setAttribute("data-test-skedpal", "task-start-from-value");
  valueWrap.textContent = formatDateTime(task.startFrom);
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "task-detail-clear-btn";
  clearBtn.setAttribute("aria-label", "Clear start from");
  clearBtn.setAttribute("data-test-skedpal", "task-start-from-clear");
  clearBtn.textContent = "x";
  valueEl.appendChild(valueWrap);
  valueEl.appendChild(clearBtn);

  function handleClearClick(event) {
    event.preventDefault();
    onClear();
  }

  if (!disableInteractions) {
    clearBtn.addEventListener("click", handleClearClick);
  }

  return {
    item,
    cleanup: () => {
      if (disableInteractions) {return;}
      clearBtn.removeEventListener("click", handleClearClick);
    }
  };
}

export function buildDeadlineDetailItem({
  task,
  buildDetailItemElement,
  iconSvg,
  formatDateTime,
  onClear,
  disableInteractions = false
}) {
  if (!task.deadline) {return { item: null, cleanup: () => {} };}
  const { item, valueEl } = buildDetailItemElement({
    key: "deadline",
    label: "Due",
    iconSvg,
    valueTestId: "task-deadline"
  });
  valueEl.textContent = "";
  const valueWrap = document.createElement("span");
  valueWrap.className = "task-detail-value-wrap";
  valueWrap.setAttribute("data-test-skedpal", "task-deadline-value");
  valueWrap.textContent = formatDateTime(task.deadline);
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "task-detail-clear-btn";
  clearBtn.setAttribute("aria-label", "Clear deadline");
  clearBtn.setAttribute("data-test-skedpal", "task-deadline-clear");
  clearBtn.textContent = "x";
  valueEl.appendChild(valueWrap);
  valueEl.appendChild(clearBtn);

  function handleClearClick(event) {
    event.preventDefault();
    onClear();
  }

  if (!disableInteractions) {
    clearBtn.addEventListener("click", handleClearClick);
  }

  return {
    item,
    cleanup: () => {
      if (disableInteractions) {return;}
      clearBtn.removeEventListener("click", handleClearClick);
    }
  };
}
