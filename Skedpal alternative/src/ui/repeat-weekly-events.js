import { domRefs } from "./constants.js";
import {
  getStartDate,
  renderRepeatUI,
  repeatStore
} from "./repeat.js";
import { normalizeWeeklyCount } from "./repeat-weekly.js";

function getRepeatWeeklyEventRefs() {
  return {
    taskRepeatWeekdays: domRefs.taskRepeatWeekdays,
    taskRepeatWeeklyModeAny: domRefs.taskRepeatWeeklyModeAny,
    taskRepeatWeeklyModeAll: domRefs.taskRepeatWeeklyModeAll,
    taskRepeatWeeklyAnyCount: domRefs.taskRepeatWeeklyAnyCount,
    taskRepeatWeeklyAllCount: domRefs.taskRepeatWeeklyAllCount
  };
}

function handleRepeatWeekdaysClick(event) {
  const btn = event.target.closest("button[data-day-value]");
  if (!btn) {return;}
  const day = Number(btn.dataset.dayValue);
  const set = new Set(repeatStore.repeatState.weeklyDays || []);
  if (set.has(day)) {
    set.delete(day);
  } else {
    set.add(day);
  }
  if (set.size === 0) {set.add(getStartDate().getDay());}
  repeatStore.repeatState.weeklyDays = Array.from(set);
  renderRepeatUI();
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
}

function handleRepeatWeeklyAllCountInput() {
  const { taskRepeatWeeklyAllCount } = getRepeatWeeklyEventRefs();
  if (!taskRepeatWeeklyAllCount) {return;}
  const value = normalizeWeeklyCount(taskRepeatWeeklyAllCount.value);
  repeatStore.repeatState.weeklyAllCount = value;
  taskRepeatWeeklyAllCount.value = value;
}

export function registerRepeatWeeklyHandlers() {
  const cleanupFns = [];
  const {
    taskRepeatWeekdays,
    taskRepeatWeeklyModeAny,
    taskRepeatWeeklyModeAll,
    taskRepeatWeeklyAnyCount,
    taskRepeatWeeklyAllCount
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
    taskRepeatWeeklyAnyCount.addEventListener("input", handleRepeatWeeklyAnyCountInput);
    cleanupFns.push(() =>
      taskRepeatWeeklyAnyCount.removeEventListener("input", handleRepeatWeeklyAnyCountInput)
    );
  }
  if (taskRepeatWeeklyAllCount) {
    taskRepeatWeeklyAllCount.addEventListener("input", handleRepeatWeeklyAllCountInput);
    cleanupFns.push(() =>
      taskRepeatWeeklyAllCount.removeEventListener("input", handleRepeatWeeklyAllCountInput)
    );
  }
  return cleanupFns;
}
