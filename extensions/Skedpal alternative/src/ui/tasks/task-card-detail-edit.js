import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  MINUTES_PER_HOUR,
  TASK_ACTION_MENU_DURATION_PRESET_COUNT,
  TASK_DETAIL_SUBTASK_SCHEDULE_OPTIONS,
  TASK_DURATION_PRESET_MINUTES,
  TASK_DURATION_SYNC_LABEL,
  TASK_FIELD_LABELS,
  TASK_MIN_BLOCK_LABEL,
  SUBTASK_SCHEDULE_PARALLEL,
  PRIORITY_MAX,
  PRIORITY_MIN
} from "../constants.js";
import { getPriorityShortLabel } from "./task-priority-dropdown.js";
import { setTaskDurationSyncButtonState } from "./task-duration-listeners.js";
import { buildTaskDetailMenuButton, buildTaskDetailSelect } from "./task-card-detail-controls.js";
import {
  buildDurationUpdatePayload,
  buildMinBlockUpdatePayload,
  getCurrentMinBlock,
  isDurationLinked
} from "./task-duration-rules.js";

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
  const select = buildTaskDetailSelect("priority-select", "task-detail-priority-select");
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
  const select = buildTaskDetailSelect("task-duration-select", "task-detail-duration-select");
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
  button.className = "title-icon-btn task-duration-sync-btn task-duration-sync-btn--labeled";
  button.setAttribute("data-test-skedpal", "task-detail-duration-sync-btn");

  const label = document.createElement("span");
  label.className = "task-duration-sync-label";
  label.setAttribute("data-test-skedpal", "task-detail-duration-sync-label");
  label.textContent = TASK_DURATION_SYNC_LABEL;
  button.appendChild(label);

  const track = document.createElement("span");
  track.className = "settings-switch__track";
  track.setAttribute("aria-hidden", "true");
  track.setAttribute("data-test-skedpal", "task-detail-duration-sync-track");
  const thumb = document.createElement("span");
  thumb.className = "settings-switch__thumb";
  thumb.setAttribute("data-test-skedpal", "task-detail-duration-sync-thumb");
  track.appendChild(thumb);
  button.appendChild(track);

  setTaskDurationSyncButtonState(button, isDurationLinked(task));
  button.setAttribute("data-skedpal-tooltip", isDurationLinked(task)
    ? "Stop syncing with duration"
    : TASK_DURATION_SYNC_LABEL);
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
    label: TASK_MIN_BLOCK_LABEL,
    iconSvg,
    valueTestId: "task-min-block"
  });
  const select = buildTaskDetailSelect("task-min-block-select", "task-detail-min-block-select");
  const currentMinBlock = getCurrentMinBlock(task);
  appendDurationPresetOptions(select, "task-detail-min-block");
  select.value = getDurationSelectValue(currentMinBlock);
  valueEl.textContent = "";
  valueEl.appendChild(select);
  const durationSync = buildDurationSyncDetailItem({ task, onUpdate, disableInteractions });
  valueEl.appendChild(durationSync.item);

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
      console.error("Failed to update task min block", error);
    }
  }

  if (!disableInteractions) {
    select.addEventListener("change", handleMinBlockChange);
    select.addEventListener("input", handleMinBlockChange);
  }

  return {
    item,
    cleanup: () => {
      durationSync.cleanup();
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
    label: TASK_FIELD_LABELS.allowedTimeMaps,
    iconSvg,
    valueTestId: "task-timemaps"
  });
  const select = buildTaskDetailSelect("task-timemap-select", "task-detail-timemap-select");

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
    label: TASK_FIELD_LABELS.subtaskSchedule,
    iconSvg,
    valueTestId: "task-subtask-schedule-detail"
  });
  const select = buildTaskDetailSelect("task-subtask-schedule-select", "task-detail-subtask-schedule-select");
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

export function buildDateDetailItem({
  task,
  field,
  buildDetailItemElement,
  iconSvg,
  formatDateTime,
  disableInteractions = false
}) {
  const date = task[field];
  if (!date) {return null;}
  const isStartFrom = field === "startFrom";
  const key = isStartFrom ? "start-from" : "deadline";
  const { item, valueEl } = buildDetailItemElement({
    key,
    label: isStartFrom ? TASK_FIELD_LABELS.startFrom : TASK_FIELD_LABELS.deadline,
    iconSvg,
    valueTestId: `task-${key}`
  });
  valueEl.textContent = "";
  valueEl.classList.add("task-details__value--date");
  const valueWrap = document.createElement("span");
  valueWrap.className = "task-detail-value-wrap";
  valueWrap.setAttribute("data-test-skedpal", `task-${key}-value`);
  valueWrap.textContent = formatDateTime(date);
  valueEl.appendChild(valueWrap);
  valueEl.appendChild(buildTaskDetailMenuButton({
    anchor: item,
    label: isStartFrom ? "Edit start from" : "Edit deadline",
    testId: `task-${key}-edit`,
    panelKey: isStartFrom ? "start-from" : "due",
    taskId: task.id,
    disabled: disableInteractions
  }));
  return item;
}
