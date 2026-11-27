import { domRefs } from "./constants.js";
import {
  getStartDate,
  renderRepeatUI,
  repeatStore
} from "./repeat.js";
import {
  normalizeWeeklyCount,
  normalizeWeeklyMinimumGapHours,
  syncRepeatWeekdaySelection
} from "./repeat-weekly.js";
import { parseWeekdayPresetDays } from "./weekday-preset-picker.js";
import { attachNumberFieldStepper } from "./duration-stepper.js";

function getRepeatWeeklyEventRefs() {
  return {
    taskRepeatWeekdays: domRefs.taskRepeatWeekdays,
    taskRepeatWeeklyModeAny: domRefs.taskRepeatWeeklyModeAny,
    taskRepeatWeeklyModeAll: domRefs.taskRepeatWeeklyModeAll,
    taskRepeatWeeklyAnyCount: domRefs.taskRepeatWeeklyAnyCount,
    taskRepeatWeeklyAllCount: domRefs.taskRepeatWeeklyAllCount,
    taskRepeatWeeklyMinimumGap: domRefs.taskRepeatWeeklyMinimumGap
  };
}

function handleRepeatWeekdaysClick(event) {
  const btn = event.target.closest("button[data-day-value]");
  const presetBtn = event.target.closest("button[data-weekday-preset]");
  if (!btn && !presetBtn) {return;}
  let set = new Set(repeatStore.repeatState.weeklyDays || []);
  if (btn) {
    const day = Number(btn.dataset.dayValue);
    if (set.has(day)) {
      set.delete(day);
    } else {
      set.add(day);
    }
  } else {
    const days = parseWeekdayPresetDays(presetBtn.dataset.weekdayPreset);
    const presetIsSelected = days.length > 0 && days.every((day) => set.has(day));
    if (presetIsSelected) {
      days.forEach((day) => set.delete(day));
    } else {
      days.forEach((day) => set.add(day));
    }
  }
  if (set.size === 0) {set.add(getStartDate().getDay());}
  repeatStore.repeatState.weeklyDays = Array.from(set).sort((a, b) => a - b);
  syncRepeatWeekdaySelection(
    domRefs.taskRepeatWeekdays,
    repeatStore.repeatState.weeklyDays
  );
}

function handleRepeatWeeklyModeAnyChange() {
  const { taskRepeatWeeklyModeAny } = getRepeatWeeklyEventRefs();
  if (!taskRepeatWeeklyModeAny) {return;}
  if (taskRepeatWeeklyModeAny.checked) {
    repeatStore.repeatState.weeklyMode = "any";
    renderRepeatUI();
  }
}

function handleRepeatWeeklyModeAllChange() {
  const { taskRepeatWeeklyModeAll } = getRepeatWeeklyEventRefs();
  if (!taskRepeatWeeklyModeAll) {return;}
  if (taskRepeatWeeklyModeAll.checked) {
    repeatStore.repeatState.weeklyMode = "all";
    renderRepeatUI();
  }
}

function handleRepeatWeeklyAnyCountInput() {
  const { taskRepeatWeeklyAnyCount } = getRepeatWeeklyEventRefs();
  if (!taskRepeatWeeklyAnyCount) {return;}
  const value = normalizeWeeklyCount(taskRepeatWeeklyAnyCount.value);
  repeatStore.repeatState.weeklyAnyCount = value;
  taskRepeatWeeklyAnyCount.value = value;
  renderRepeatUI();
}

function handleRepeatWeeklyAllCountInput() {
  const { taskRepeatWeeklyAllCount } = getRepeatWeeklyEventRefs();
  if (!taskRepeatWeeklyAllCount) {return;}
  const value = normalizeWeeklyCount(taskRepeatWeeklyAllCount.value);
  repeatStore.repeatState.weeklyAllCount = value;
  taskRepeatWeeklyAllCount.value = value;
  renderRepeatUI();
}

function handleRepeatWeeklyMinimumGapInput() {
  const { taskRepeatWeeklyMinimumGap } = getRepeatWeeklyEventRefs();
  if (!taskRepeatWeeklyMinimumGap) {return;}
  const value = normalizeWeeklyMinimumGapHours(taskRepeatWeeklyMinimumGap.value);
  repeatStore.repeatState.weeklyMinimumGapHours = value;
  taskRepeatWeeklyMinimumGap.value = value;
}

export function registerRepeatWeeklyHandlers() {
  const cleanupFns = [];
  const {
    taskRepeatWeekdays,
    taskRepeatWeeklyModeAny,
    taskRepeatWeeklyModeAll,
    taskRepeatWeeklyAnyCount,
    taskRepeatWeeklyAllCount,
    taskRepeatWeeklyMinimumGap
  } = getRepeatWeeklyEventRefs();
  if (taskRepeatWeekdays) {
    taskRepeatWeekdays.addEventListener("click", handleRepeatWeekdaysClick);
    cleanupFns.push(() =>
      taskRepeatWeekdays.removeEventListener("click", handleRepeatWeekdaysClick)
    );
  }
  if (taskRepeatWeeklyModeAny) {
    taskRepeatWeeklyModeAny.addEventListener("change", handleRepeatWeeklyModeAnyChange);
    cleanupFns.push(() =>
      taskRepeatWeeklyModeAny.removeEventListener("change", handleRepeatWeeklyModeAnyChange)
    );
  }
  if (taskRepeatWeeklyModeAll) {
    taskRepeatWeeklyModeAll.addEventListener("change", handleRepeatWeeklyModeAllChange);
    cleanupFns.push(() =>
      taskRepeatWeeklyModeAll.removeEventListener("change", handleRepeatWeeklyModeAllChange)
    );
  }
  if (taskRepeatWeeklyAnyCount) {
    cleanupFns.push(attachNumberFieldStepper({
      input: taskRepeatWeeklyAnyCount,
      onChange: handleRepeatWeeklyAnyCountInput,
      testId: "task-repeat-weekly-any-count",
      wrapClassName: "task-repeat-number-wrap task-repeat-weekly-count-wrap"
    }));
    taskRepeatWeeklyAnyCount.addEventListener("input", handleRepeatWeeklyAnyCountInput);
    cleanupFns.push(() =>
      taskRepeatWeeklyAnyCount.removeEventListener("input", handleRepeatWeeklyAnyCountInput)
    );
  }
  if (taskRepeatWeeklyAllCount) {
    cleanupFns.push(attachNumberFieldStepper({
      input: taskRepeatWeeklyAllCount,
      onChange: handleRepeatWeeklyAllCountInput,
      testId: "task-repeat-weekly-all-count",
      wrapClassName: "task-repeat-number-wrap task-repeat-weekly-count-wrap"
    }));
    taskRepeatWeeklyAllCount.addEventListener("input", handleRepeatWeeklyAllCountInput);
    cleanupFns.push(() =>
      taskRepeatWeeklyAllCount.removeEventListener("input", handleRepeatWeeklyAllCountInput)
    );
  }
  if (taskRepeatWeeklyMinimumGap) {
    cleanupFns.push(attachNumberFieldStepper({
      input: taskRepeatWeeklyMinimumGap,
      onChange: handleRepeatWeeklyMinimumGapInput,
      testId: "task-repeat-weekly-minimum-gap",
      wrapClassName: "task-repeat-number-wrap task-repeat-weekly-count-wrap"
    }));
    taskRepeatWeeklyMinimumGap.addEventListener("input", handleRepeatWeeklyMinimumGapInput);
    cleanupFns.push(() =>
      taskRepeatWeeklyMinimumGap.removeEventListener("input", handleRepeatWeeklyMinimumGapInput)
    );
  }
  return cleanupFns;
}
