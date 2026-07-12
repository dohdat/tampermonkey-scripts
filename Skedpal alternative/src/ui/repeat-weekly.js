import { ONE, WEEKLY_REPEAT_MINIMUM_GAP_DEFAULT_HOURS, ZERO, dayOptions } from "./constants.js";
import { getWeekdayShortLabel } from "./utils.js";

export function renderRepeatWeekdayOptions(container, selected = []) {
  if (!container) {return;}
  container.innerHTML = "";
  dayOptions.forEach((day) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.dayValue = String(day.value);
    btn.dataset.testSkedpal = "task-repeat-weekday-btn";
    btn.className =
      "rounded-lg border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200";
    btn.textContent = getWeekdayShortLabel(day.value);
    if (selected.includes(day.value)) {
      btn.classList.add("bg-lime-400/10", "border-lime-400", "text-lime-300");
    }
    container.appendChild(btn);
  });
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
