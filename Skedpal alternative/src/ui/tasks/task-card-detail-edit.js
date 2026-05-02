import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  MINUTES_PER_HOUR,
  PRIORITY_MAX,
  PRIORITY_MIN
} from "../constants.js";
import { getPriorityShortLabel } from "./task-priority-dropdown.js";

const durationOptions = [
  { label: "15m", value: 15 },
  { label: "30m", value: 30 },
  { label: "45m", value: 45 },
  { label: "1h", value: 60 },
  { label: "1h30", value: 90 },
  { label: "2h", value: 120 },
  { label: "2h30", value: 150 },
  { label: "3h", value: 180 }
];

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
  durationOptions.forEach((optionDef) => {
    const option = document.createElement("option");
    option.value = String(optionDef.value);
    option.textContent = optionDef.label;
    option.setAttribute(
      "data-test-skedpal",
      `task-detail-duration-option-${optionDef.value}`
    );
    select.appendChild(option);
  });
  const currentDuration = Number(task.durationMin) || 0;
  if (!durationOptions.some((optionDef) => optionDef.value === currentDuration)) {
    const option = document.createElement("option");
    option.value = String(currentDuration);
    option.textContent = formatDurationLabel(currentDuration);
    option.setAttribute(
      "data-test-skedpal",
      `task-detail-duration-option-${currentDuration}`
    );
    select.appendChild(option);
  }
  select.value = String(currentDuration || durationOptions[1].value);
  valueEl.textContent = "";
  valueEl.appendChild(select);

  async function handleDurationChange() {
    const nextDuration = Number(select.value);
    if (!Number.isFinite(nextDuration)) {return;}
    if (nextDuration === Number(task.durationMin)) {return;}
    try {
      await onUpdate({ durationMin: nextDuration });
    } catch (error) {
      select.value = String(task.durationMin || durationOptions[1].value);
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

export function buildMinBlockDetailItem({
  task,
  buildDetailItemElement,
  iconSvg,
  onUpdate,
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
  durationOptions.forEach((optionDef) => {
    const option = document.createElement("option");
    option.value = String(optionDef.value);
    option.textContent = optionDef.label;
    option.setAttribute(
      "data-test-skedpal",
      `task-detail-min-block-option-${optionDef.value}`
    );
    select.appendChild(option);
  });
  const currentMinBlock = getCurrentMinBlock(task);
  if (!durationOptions.some((optionDef) => optionDef.value === currentMinBlock)) {
    const option = document.createElement("option");
    option.value = String(currentMinBlock);
    option.textContent = formatDurationLabel(currentMinBlock);
    option.setAttribute(
      "data-test-skedpal",
      `task-detail-min-block-option-${currentMinBlock}`
    );
    select.appendChild(option);
  }
  select.value = String(currentMinBlock);
  valueEl.textContent = "";
  valueEl.appendChild(select);

  async function handleMinBlockChange() {
    const nextMinBlock = Number(select.value);
    if (!Number.isFinite(nextMinBlock)) {return;}
    if (nextMinBlock === getCurrentMinBlock(task)) {return;}
    try {
      await onUpdate({ minBlockMin: nextMinBlock });
    } catch (error) {
      select.value = String(getCurrentMinBlock(task));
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
  const noneOption = document.createElement("option");
  noneOption.value = "";
  noneOption.textContent = "None";
  noneOption.setAttribute("data-test-skedpal", "task-detail-timemap-option-none");
  select.appendChild(noneOption);

  const timeMapList = Array.isArray(timeMapOptions) ? timeMapOptions : [];
  timeMapList.forEach((timeMap) => {
    const option = document.createElement("option");
    option.value = timeMap.id;
    option.textContent = timeMap.label;
    option.setAttribute(
      "data-test-skedpal",
      `task-detail-timemap-option-${buildSafeTestToken(timeMap.id)}`
    );
    select.appendChild(option);
  });

  const timeMapIds = Array.isArray(task.timeMapIds) ? task.timeMapIds : [];
  if (timeMapIds.length > 1) {
    const multiOption = document.createElement("option");
    multiOption.value = "__multiple__";
    multiOption.textContent = "Multiple";
    multiOption.disabled = true;
    multiOption.selected = true;
    multiOption.setAttribute("data-test-skedpal", "task-detail-timemap-option-multiple");
    select.appendChild(multiOption);
    select.value = "__multiple__";
  } else {
    const selected = timeMapIds[0] || "";
    select.value = String(selected);
  }

  valueEl.textContent = "";
  valueEl.appendChild(select);

  async function handleTimeMapChange() {
    const nextValue = select.value;
    if (nextValue === "__multiple__") {return;}
    const nextIds = nextValue ? [nextValue] : [];
    const currentIds = Array.isArray(task.timeMapIds) ? task.timeMapIds : [];
    if (
      currentIds.length === nextIds.length &&
      currentIds[0] === nextIds[0]
    ) {
      return;
    }
    try {
      await onUpdate({ timeMapIds: nextIds });
    } catch (error) {
      select.value = currentIds[0] || "";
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

export function buildRepeatDetailItem({
  buildDetailItemElement,
  iconSvg,
  repeatSummary,
  isRepeating,
  onClear,
  disableInteractions = false
}) {
  const { item, valueEl } = buildDetailItemElement({
    key: "repeat",
    label: "Repeat",
    iconSvg,
    valueTestId: "task-repeat"
  });
  valueEl.textContent = "";
  const valueWrap = document.createElement("span");
  valueWrap.className = "task-detail-value-wrap";
  valueWrap.setAttribute("data-test-skedpal", "task-repeat-value");
  valueWrap.textContent = repeatSummary;
  valueEl.appendChild(valueWrap);
  if (!isRepeating) {
    return { item, cleanup: () => {} };
  }
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "task-detail-clear-btn";
  clearBtn.setAttribute("aria-label", "Clear repeat");
  clearBtn.setAttribute("data-test-skedpal", "task-repeat-clear");
  clearBtn.textContent = "x";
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
