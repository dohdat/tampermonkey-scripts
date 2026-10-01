import {
  ONE,
  TIMEMAP_DUPLICATE_DAY_PRESETS,
  WEEKLY_REPEAT_MINIMUM_GAP_DEFAULT_HOURS,
  ZERO,
  dayOptions
} from "./constants.js";
import { getWeekdayShortLabel } from "./utils.js";

function setRepeatWeekdayButtonSelection(button, isSelected) {
  if (!button) {return;}
  button.dataset.selected = isSelected ? "true" : "false";
  button.setAttribute("aria-pressed", button.dataset.selected);
}

function getRepeatWeekdayPresetDays(button) {
  return String(button?.dataset?.weekdayPreset || "")
    .split(",")
    .map((value) => Number(value))
    .filter((day) => Number.isFinite(day));
}

export function syncRepeatWeekdaySelection(container, selected = []) {
  if (!container) {return;}
  const selectedDays = new Set(selected);
  container.querySelectorAll?.("[data-weekday-preset]").forEach((button) => {
    const presetDays = getRepeatWeekdayPresetDays(button);
    setRepeatWeekdayButtonSelection(
      button,
      presetDays.length > 0 && presetDays.every((day) => selectedDays.has(day))
    );
  });
  container.querySelectorAll?.("[data-day-value]").forEach((button) => {
    setRepeatWeekdayButtonSelection(button, selectedDays.has(Number(button.dataset.dayValue)));
  });
}

export function renderRepeatWeekdayOptions(container, selected = []) {
  if (!container) {return;}
  container.innerHTML = "";

  const selectedDays = new Set(selected);
  const presets = document.createElement("div");
  presets.className = "repeat-weekday-picker__presets";
  presets.setAttribute("data-test-skedpal", "task-repeat-weekday-presets");
  TIMEMAP_DUPLICATE_DAY_PRESETS.forEach((preset) => {
    const button = document.createElement("button");
    const isSelected = preset.days.every((day) => selectedDays.has(day));
    button.type = "button";
    button.className = "repeat-weekday-picker__preset";
    button.textContent = preset.label;
    button.dataset.weekdayPreset = preset.days.join(",");
    setRepeatWeekdayButtonSelection(button, isSelected);
    button.setAttribute("aria-label", `Toggle ${preset.label}`);
    button.setAttribute("data-test-skedpal", "task-repeat-weekday-preset");
    presets.appendChild(button);
  });
  container.appendChild(presets);

  const days = document.createElement("div");
  days.className = "repeat-weekday-picker__days";
  days.setAttribute("data-test-skedpal", "task-repeat-weekday-days");
  dayOptions.forEach((day) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.dayValue = String(day.value);
    btn.dataset.testSkedpal = "task-repeat-weekday-btn";
    btn.className = "repeat-weekday-picker__day";
    btn.textContent = getWeekdayShortLabel(day.value);
    setRepeatWeekdayButtonSelection(btn, selectedDays.has(day.value));
    btn.setAttribute("aria-label", `Toggle ${day.label}`);
    days.appendChild(btn);
  });
  container.appendChild(days);
}

export function resolveWeeklyMode(repeat, fallback = "all") {
  return repeat.weeklyMode || fallback;
}

export function normalizeWeeklyCount(value) {
  return Math.max(ONE, Number(value) || ONE);
}

export function normalizeWeeklyMinimumGapHours(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? Math.max(ZERO, numeric)
    : WEEKLY_REPEAT_MINIMUM_GAP_DEFAULT_HOURS;
}

function getActiveWeeklyCount(repeatState) {
  return repeatState.weeklyMode === "any"
    ? normalizeWeeklyCount(repeatState.weeklyAnyCount)
    : normalizeWeeklyCount(repeatState.weeklyAllCount);
}

export function shouldShowWeeklyMinimumGap(repeatState) {
  return getActiveWeeklyCount(repeatState) > ONE;
}

export function syncWeeklyModeInputs(repeatState, anyInput, allInput) {
  if (anyInput) {anyInput.checked = repeatState.weeklyMode === "any";}
  if (allInput) {allInput.checked = repeatState.weeklyMode !== "any";}
}

function setWeeklyCountValue(input, value) {
  if (!input) {return;}
  const label = String(normalizeWeeklyCount(value));
  if ("value" in input) {
    input.value = label;
  } else {
    input.textContent = label;
  }
}

export function syncWeeklyModeLabels(repeatState, anyCountInput, allCountInput) {
  setWeeklyCountValue(anyCountInput, repeatState.weeklyAnyCount);
  setWeeklyCountValue(allCountInput, repeatState.weeklyAllCount);
}

export function syncWeeklyMinimumGap(repeatState, gapWrap, gapInput) {
  const isVisible = shouldShowWeeklyMinimumGap(repeatState);
  if (gapWrap) {
    gapWrap.classList.toggle("hidden", !isVisible);
  }
  if (gapInput) {
    gapInput.disabled = !isVisible;
    gapInput.value = String(normalizeWeeklyMinimumGapHours(repeatState.weeklyMinimumGapHours));
  }
}
