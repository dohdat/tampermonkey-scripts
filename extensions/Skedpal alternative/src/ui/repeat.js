import {
  DEFAULT_TASK_REPEAT,
  ONE,
  TASK_REPEAT_DAY_MODE_DEFAULT,
  TASK_REPEAT_NONE,
  TASK_REPEAT_SCHEDULE_LABELS,
  TEN,
  domRefs
} from "./constants.js";
import { formatRRuleDate, getNthWeekday } from "./utils.js";
export { registerRepeatEventHandlers } from "./repeat-events.js";
import {
  buildMonthlyRule,
  normalizeMonthlyRange,
  resolveMonthlyDay,
  resolveMonthlyMode,
  resolveMonthlyNth,
  resolveMonthlyRangeEnd,
  resolveMonthlyRangeStart,
  syncMonthlyModeText,
  syncMonthlyModeVisibility,
  syncMonthlyRangeInputs
} from "./repeat-monthly.js";
import {
  buildRepeatSummary,
  resolveWeeklyDays
} from "./repeat-summary.js";
import { getDateParts, syncYearlyRangeInputs } from "./repeat-yearly.js";
import {
  renderRepeatWeekdayOptions,
  normalizeWeeklyCount,
  normalizeWeeklyMinimumGapHours,
  resolveWeeklyMode,
  syncWeeklyModeInputs,
  syncWeeklyModeLabels,
  syncWeeklyMinimumGap
} from "./repeat-weekly.js";
import { closeTaskCustomSelectMenus, syncTaskCustomSelects } from "./tasks/task-custom-select.js";
import { setRepeatModalBodyLock } from "./repeat-modal-body-lock.js";
import { syncRepeatSubtasksInOrderControl } from "./repeat-ordered.js";
import { CALENDAR_REPEAT_UNIT } from "../core/constants.js";
import { buildCalendarRepeatFromState, clearCalendarRepeatControls, syncCalendarRepeatControls } from "./repeat-calendar.js";
import { stopWatchingEditorDraft, watchEditorDraft } from "./unsaved-changes.js";
let repeatStoreReady = false;
function getRepeatRefs() {
  return {
    taskDeadlineInput: domRefs.taskDeadlineInput,
    taskRepeatSelect: domRefs.taskRepeatSelect,
    taskStreakEnabledWrap: domRefs.taskStreakEnabledWrap,
    taskStreakEnabledInput: domRefs.taskStreakEnabledInput,
    taskSuppressMissedRepeatNotificationsField: domRefs.taskSuppressMissedRepeatNotificationsField,
    taskSuppressMissedRepeatNotificationsInput: domRefs.taskSuppressMissedRepeatNotificationsInput,
    taskRepeatUnit: domRefs.taskRepeatUnit,
    taskRepeatInterval: domRefs.taskRepeatInterval,
    taskRepeatDayMode: domRefs.taskRepeatDayMode,
    taskRepeatWeekdays: domRefs.taskRepeatWeekdays,
    taskRepeatWeeklyModeAny: domRefs.taskRepeatWeeklyModeAny,
    taskRepeatWeeklyModeAll: domRefs.taskRepeatWeeklyModeAll,
    taskRepeatWeeklyAnyCount: domRefs.taskRepeatWeeklyAnyCount,
    taskRepeatWeeklyAllCount: domRefs.taskRepeatWeeklyAllCount,
    taskRepeatWeeklyMinimumGapWrap: domRefs.taskRepeatWeeklyMinimumGapWrap,
    taskRepeatWeeklyMinimumGap: domRefs.taskRepeatWeeklyMinimumGap,
    taskRepeatMonthlyMode: domRefs.taskRepeatMonthlyMode,
    taskRepeatMonthlyDay: domRefs.taskRepeatMonthlyDay,
    taskRepeatMonthlyNth: domRefs.taskRepeatMonthlyNth,
    taskRepeatMonthlyWeekday: domRefs.taskRepeatMonthlyWeekday,
    taskRepeatMonthlyRangeStart: domRefs.taskRepeatMonthlyRangeStart,
    taskRepeatMonthlyRangeEnd: domRefs.taskRepeatMonthlyRangeEnd,
    taskRepeatDaySection: domRefs.taskRepeatDaySection,
    taskRepeatWeeklySection: domRefs.taskRepeatWeeklySection,
    taskRepeatMonthlySection: domRefs.taskRepeatMonthlySection,
    taskRepeatYearlySection: domRefs.taskRepeatYearlySection,
    taskRepeatYearlyRangeStart: domRefs.taskRepeatYearlyRangeStart,
    taskRepeatYearlyRangeEnd: domRefs.taskRepeatYearlyRangeEnd,
    taskRepeatSubtasksInOrder: domRefs.taskRepeatSubtasksInOrder, taskRepeatOrderedField: domRefs.taskRepeatOrderedField,
    taskRepeatMonthlyDayWrap: domRefs.taskRepeatMonthlyDayWrap,
    taskRepeatMonthlyNthWrap: domRefs.taskRepeatMonthlyNthWrap,
    taskRepeatMonthlyRangeWrap: domRefs.taskRepeatMonthlyRangeWrap,
    taskRepeatEndNever: domRefs.taskRepeatEndNever,
    taskRepeatEndOn: domRefs.taskRepeatEndOn,
    taskRepeatEndAfter: domRefs.taskRepeatEndAfter,
    taskRepeatEndDate: domRefs.taskRepeatEndDate,
    taskRepeatEndCount: domRefs.taskRepeatEndCount,
    repeatModal: domRefs.repeatModal,
    taskFormWrap: domRefs.taskFormWrap,
    subsectionFormWrap: domRefs.subsectionFormWrap,
    subsectionTaskRepeatSelect: domRefs.subsectionTaskRepeatSelect
  };
}
export function getStartDate() {
  if (repeatStoreReady && repeatStore.repeatTarget === "task-detail") {
    const taskDate = repeatStore.taskDetailRepeatTask?.startFrom || repeatStore.taskDetailRepeatTask?.deadline;
    const parsedTaskDate = taskDate ? new Date(taskDate) : null;
    if (parsedTaskDate && !Number.isNaN(parsedTaskDate.getTime())) {
      return parsedTaskDate;
    }
  }
  const { taskDeadlineInput } = getRepeatRefs();
  const raw = taskDeadlineInput?.value;
  const date = raw ? new Date(raw) : new Date();
  return Number.isNaN(date) ? new Date() : date;
}
export function defaultRepeatState(startDate = getStartDate()) {
  const monthDay = startDate.getDate();
  const { nth, weekday } = getNthWeekday(startDate);
  return {
    unit: TASK_REPEAT_NONE,
    interval: 1,
    dayMode: TASK_REPEAT_DAY_MODE_DEFAULT,
    weeklyDays: [weekday],
    weeklyMode: "all",
    weeklyAnyCount: ONE,
    weeklyAllCount: ONE,
    weeklyMinimumGapHours: normalizeWeeklyMinimumGapHours(),
    monthlyMode: "day",
    monthlyDay: monthDay,
    monthlyNth: nth,
    monthlyWeekday: weekday,
    monthlyRangeStart: monthDay,
    monthlyRangeEnd: monthDay,
    monthlyRangeStartDate: "",
    monthlyRangeEndDate: "",
    yearlyMonth: startDate.getMonth() + 1,
    yearlyDay: monthDay,
    yearlyRangeStartDate: "",
    yearlyRangeEndDate: "",
    end: { type: "never", date: "", count: 1 }
  };
}
export const repeatStore = {
  repeatState: defaultRepeatState(),
  lastRepeatSelection: { ...DEFAULT_TASK_REPEAT },
  repeatSelectionBeforeModal: { ...DEFAULT_TASK_REPEAT },
  repeatTarget: "task",
  subsectionRepeatSelection: { ...DEFAULT_TASK_REPEAT },
  subsectionRepeatBeforeModal: { ...DEFAULT_TASK_REPEAT },
  taskDetailRepeatTask: null,
  taskDetailRepeatTaskId: ""
};
repeatStoreReady = true;
function setModalSuspendedByRepeat(modal, suspended) {
  if (!modal || modal.classList?.contains("hidden")) {return;}
  modal.classList?.toggle("task-modal--under-repeat", suspended);
  modal.setAttribute?.("aria-hidden", suspended ? "true" : "false");
}
function setParentModalsSuspended(suspended) {
  const { taskFormWrap, subsectionFormWrap } = getRepeatRefs();
  setModalSuspendedByRepeat(taskFormWrap, suspended);
  setModalSuspendedByRepeat(subsectionFormWrap, suspended);
}
export function openRepeatModal() {
  const { repeatModal } = getRepeatRefs();
  if (repeatModal) {
    repeatModal.classList.remove("hidden");
    setRepeatModalBodyLock(true);
  }
  setParentModalsSuspended(true);
  syncCalendarRepeatControls(repeatStore.repeatState, repeatStore.repeatTarget, repeatStore.taskDetailRepeatTask);
  watchEditorDraft(repeatModal, () => repeatStore.repeatState);
}
export function closeRepeatModal() {
  closeTaskCustomSelectMenus();
  setParentModalsSuspended(false);
  const { repeatModal } = getRepeatRefs();
  stopWatchingEditorDraft(repeatModal);
  if (repeatModal) {repeatModal.classList.add("hidden");}
  clearCalendarRepeatControls();
  setRepeatModalBodyLock(false);
}
export function cancelRepeatModalChanges() {
  closeRepeatModal();
  if (repeatStore.repeatTarget === "subsection") {
    const prev = repeatStore.subsectionRepeatBeforeModal || { ...DEFAULT_TASK_REPEAT };
    setRepeatFromSelection(prev, "subsection");
    const { subsectionTaskRepeatSelect } = getRepeatRefs();
    if (subsectionTaskRepeatSelect) {
      subsectionTaskRepeatSelect.value = prev.type === "custom" ? "custom" : TASK_REPEAT_NONE;
    }
    syncSubsectionRepeatLabel();
  } else if (repeatStore.repeatTarget === "task-detail") {
    repeatStore.taskDetailRepeatTask = null;
    repeatStore.taskDetailRepeatTaskId = "";
  } else {
    const prev = repeatStore.repeatSelectionBeforeModal || { ...DEFAULT_TASK_REPEAT };
    setRepeatFromSelection(prev, "task");
    const { taskRepeatSelect } = getRepeatRefs();
    if (taskRepeatSelect) {
      taskRepeatSelect.value = prev.type === "custom" ? "custom" : TASK_REPEAT_NONE;
      syncRepeatSelectLabel();
    }
  }
  syncTaskCustomSelects();
  repeatStore.repeatTarget = "task";
}
function isRepeatDisabled(repeat) {
  return !repeat || repeat.type === TASK_REPEAT_NONE;
}
export function getRepeatSummary(repeat) {
  if (isRepeatDisabled(repeat)) {return "Does not repeat";}
  return buildRepeatSummary(repeat, []);
}
function syncRepeatEndControls(repeatState) {
  const {
    taskRepeatEndNever,
    taskRepeatEndOn,
    taskRepeatEndAfter,
    taskRepeatEndDate,
    taskRepeatEndCount
  } = getRepeatRefs();
  const endType = repeatState.end?.type || "never";
  if (!taskRepeatEndNever || !taskRepeatEndOn || !taskRepeatEndAfter) {return;}
  taskRepeatEndNever.checked = endType === "never";
  taskRepeatEndOn.checked = endType === "on";
  taskRepeatEndAfter.checked = endType === "after";
  if (taskRepeatEndDate) {
    taskRepeatEndDate.value = repeatState.end?.date ? repeatState.end.date.slice(0, TEN) : "";
  }
  if (taskRepeatEndCount) {
    taskRepeatEndCount.value = repeatState.end?.count ? Number(repeatState.end.count) : 1;
  }
}
function syncRepeatTargetSelect(target) {
  const { taskRepeatSelect, subsectionTaskRepeatSelect } = getRepeatRefs();
  if (target === "task") {
    if (!taskRepeatSelect) {return;}
    taskRepeatSelect.value =
      repeatStore.lastRepeatSelection.type === "custom" ? "custom" : TASK_REPEAT_NONE;
    syncRepeatSelectLabel();
    return;
  }
  if (target === "subsection") {
    if (subsectionTaskRepeatSelect) {
      subsectionTaskRepeatSelect.value =
        repeatStore.subsectionRepeatSelection.type === "custom"
          ? "custom"
          : TASK_REPEAT_NONE;
    }
    syncSubsectionRepeatLabel();
  }
}
function syncTaskStreakEnabledControl() {
  const { taskStreakEnabledWrap, taskStreakEnabledInput } = getRepeatRefs();
  if (!taskStreakEnabledWrap || !taskStreakEnabledInput) {return;}
  const isRepeating = repeatStore.lastRepeatSelection?.type === "custom";
  taskStreakEnabledWrap.classList.toggle("hidden", !isRepeating);
  taskStreakEnabledInput.disabled = !isRepeating;
}
function syncTaskMissedRepeatAlertsControl() {
  const {
    taskSuppressMissedRepeatNotificationsField,
    taskSuppressMissedRepeatNotificationsInput
  } = getRepeatRefs();
  if (!taskSuppressMissedRepeatNotificationsField) {return;}
  const isTaskRepeatDraft =
    repeatStore.repeatTarget === "task" &&
    repeatStore.repeatState?.unit &&
    repeatStore.repeatState.unit !== TASK_REPEAT_NONE;
  taskSuppressMissedRepeatNotificationsField.classList.toggle("hidden", !isTaskRepeatDraft);
  if (taskSuppressMissedRepeatNotificationsInput) {
    taskSuppressMissedRepeatNotificationsInput.disabled = !isTaskRepeatDraft;
  }
}
export function renderRepeatUI(target = repeatStore.repeatTarget) {
  const {
    taskRepeatUnit,
    taskRepeatInterval,
    taskRepeatDaySection,
    taskRepeatDayMode,
    taskRepeatWeeklySection,
    taskRepeatMonthlySection,
    taskRepeatYearlySection,
    taskRepeatWeekdays,
    taskRepeatWeeklyModeAny,
    taskRepeatWeeklyModeAll,
    taskRepeatWeeklyAnyCount,
    taskRepeatWeeklyAllCount,
    taskRepeatWeeklyMinimumGapWrap,
    taskRepeatWeeklyMinimumGap,
    taskRepeatMonthlyMode,
    taskRepeatMonthlyDay,
    taskRepeatMonthlyNth,
    taskRepeatMonthlyWeekday,
    taskRepeatMonthlyRangeStart,
    taskRepeatMonthlyRangeEnd,
    taskRepeatMonthlyDayWrap,
    taskRepeatMonthlyNthWrap,
    taskRepeatMonthlyRangeWrap,
    taskRepeatYearlyRangeStart,
    taskRepeatYearlyRangeEnd
  } = getRepeatRefs();
  if (!taskRepeatUnit) {return;}
  const repeatState = repeatStore.repeatState;
  normalizeMonthlyRange(repeatState, getStartDate());
  taskRepeatUnit.value = repeatState.unit === TASK_REPEAT_NONE ? "week" : repeatState.unit;
  taskRepeatInterval.value = repeatState.interval;
  taskRepeatDaySection.classList.toggle("hidden", repeatState.unit !== "day");
  setInputValue(taskRepeatDayMode, repeatState.dayMode || TASK_REPEAT_DAY_MODE_DEFAULT);
  taskRepeatWeeklySection.classList.toggle("hidden", repeatState.unit !== "week");
  taskRepeatMonthlySection.classList.toggle("hidden", repeatState.unit !== "month");
  taskRepeatYearlySection.classList.toggle("hidden", repeatState.unit !== "year");
  renderRepeatWeekdayOptions(taskRepeatWeekdays, repeatState.weeklyDays || []);
  syncWeeklyModeInputs(repeatState, taskRepeatWeeklyModeAny, taskRepeatWeeklyModeAll);
  syncWeeklyModeLabels(repeatState, taskRepeatWeeklyAnyCount, taskRepeatWeeklyAllCount);
  syncWeeklyMinimumGap(repeatState, taskRepeatWeeklyMinimumGapWrap, taskRepeatWeeklyMinimumGap);
  setInputValue(taskRepeatMonthlyMode, repeatState.monthlyMode || "day");
  setInputValue(taskRepeatMonthlyDay, repeatState.monthlyDay || 1);
  setInputValue(taskRepeatMonthlyNth, String(repeatState.monthlyNth || 1));
  setInputValue(taskRepeatMonthlyWeekday, String(repeatState.monthlyWeekday ?? 0));
  syncMonthlyRangeInputs(repeatState, getStartDate(), taskRepeatMonthlyRangeStart, taskRepeatMonthlyRangeEnd);
  syncMonthlyModeText(repeatState, taskRepeatMonthlyMode);
  syncMonthlyModeVisibility(repeatState, {
    taskRepeatMonthlyDay,
    taskRepeatMonthlyNth,
    taskRepeatMonthlyWeekday,
    taskRepeatMonthlyRangeStart,
    taskRepeatMonthlyRangeEnd,
    taskRepeatMonthlyDayWrap,
    taskRepeatMonthlyNthWrap,
    taskRepeatMonthlyRangeWrap
  });
  syncYearlyRangeInputs(repeatState, getStartDate(), taskRepeatYearlyRangeStart, taskRepeatYearlyRangeEnd);
  syncRepeatEndControls(repeatState);
  syncRepeatTargetSelect(target);
  syncTaskStreakEnabledControl();
  syncTaskMissedRepeatAlertsControl();
  const { taskRepeatOrderedField, taskRepeatSubtasksInOrder } = getRepeatRefs();
  syncRepeatSubtasksInOrderControl(repeatStore, taskRepeatOrderedField, taskRepeatSubtasksInOrder);
  syncCalendarRepeatControls(repeatState, target, repeatStore.taskDetailRepeatTask);
  syncTaskCustomSelects();
}
function resolveRepeatUnit(repeat, target) {
  if (repeat.unit) {return target === "subsection" && repeat.unit === CALENDAR_REPEAT_UNIT ? "week" : repeat.unit;}
  const frequencyMap = { daily: "day", weekly: "week", monthly: "month", yearly: "year" };
  return frequencyMap[repeat.frequency] || "week";
}
function resolveMonthlyWeekday(repeat, base) {
  if (repeat.monthlyWeekday !== undefined && repeat.monthlyWeekday !== null) {
    return repeat.monthlyWeekday;
  }
  if (Array.isArray(repeat.byWeekdays) && repeat.byWeekdays.length) {
    return repeat.byWeekdays[0];
  }
  return base.monthlyWeekday;
}
function resolveRepeatSelectionTarget(target, selection) {
  if (target === "task") {
    repeatStore.lastRepeatSelection = selection;
  } else {
    repeatStore.subsectionRepeatSelection = selection;
  }
}
function setInputValue(input, value) {
  if (input) {
    input.value = value;
  }
}
function findSelectOption(select, value) {
  if (!select) {return null;}
  if (typeof select.querySelector === "function") {
    return select.querySelector(`option[value="${value}"]`);
  }
  let options = [];
  if (Array.isArray(select.options)) {
    options = select.options;
  } else if (Array.isArray(select.children)) {
    options = select.children;
  }
  return (
    options.find((option) => {
      const optionValue = option?.value ?? option?.attributes?.value;
      return optionValue === value;
    }) || null
  );
}
function setRepeatOptionAvailability(option, isAvailable) {
  if (!option) {return;}
  option.hidden = !isAvailable;
  option.disabled = !isAvailable;
  option.removeAttribute?.("aria-hidden");
}
function resolveRepeatInterval(repeat) {
  return Math.max(1, Number(repeat.interval) || 1);
}
function resolveWeeklyCount(repeat, key, base) {
  return normalizeWeeklyCount(repeat[key] ?? base[key]);
}
function resolveDayMode(repeat, base) {
  if (repeat.dayMode === "anchor") {return "anchor";}
  if (repeat.dayMode === "completion") {return "completion";}
  return base.dayMode;
}
function resolveYearlyMonth(repeat, base) {
  const rangeParts = getDateParts(repeat.yearlyRangeEndDate);
  if (rangeParts) {return rangeParts.month;}
  return repeat.yearlyMonth || repeat.byMonth || base.yearlyMonth;
}
function resolveYearlyDay(repeat, base) {
  const rangeParts = getDateParts(repeat.yearlyRangeEndDate);
  if (rangeParts) {return rangeParts.day;}
  return repeat.yearlyDay || repeat.byMonthDay || base.yearlyDay;
}
function resolveRepeatEnd(repeat) {
  return repeat.end || { type: "never", date: "", count: 1 };
}
function applyRepeatSelection(
  repeat = { ...DEFAULT_TASK_REPEAT },
  target = repeatStore.repeatTarget || "task",
  { commit = true } = {}
) {
  const base = defaultRepeatState();
  if (isRepeatDisabled(repeat)) {
    repeatStore.repeatState = { ...base, unit: TASK_REPEAT_NONE };
    if (commit) {
      resolveRepeatSelectionTarget(target, { ...DEFAULT_TASK_REPEAT });
    }
    renderRepeatUI(target);
    return;
  }
  const unit = resolveRepeatUnit(repeat, target);
  const dayMode = resolveDayMode(repeat, base);
  const weeklyDays = resolveWeeklyDays(repeat, base.weeklyDays);
  const weeklyMode = resolveWeeklyMode(repeat, base.weeklyMode);
  const monthlyMode = resolveMonthlyMode(repeat);
  repeatStore.repeatState = {
    ...base,
    ...repeat,
    unit,
    interval: resolveRepeatInterval(repeat),
    dayMode,
    weeklyDays,
    weeklyMode,
    weeklyAnyCount: resolveWeeklyCount(repeat, "weeklyAnyCount", base),
    weeklyAllCount: resolveWeeklyCount(repeat, "weeklyAllCount", base),
    weeklyMinimumGapHours: normalizeWeeklyMinimumGapHours(
      repeat.weeklyMinimumGapHours ?? base.weeklyMinimumGapHours
    ),
    monthlyMode,
    monthlyDay: resolveMonthlyDay(repeat, base),
    monthlyNth: resolveMonthlyNth(repeat, base),
    monthlyWeekday: resolveMonthlyWeekday(repeat, base),
    monthlyRangeStart: resolveMonthlyRangeStart(repeat, base),
    monthlyRangeEnd: resolveMonthlyRangeEnd(repeat, base),
    monthlyRangeStartDate: repeat.monthlyRangeStartDate || base.monthlyRangeStartDate,
    monthlyRangeEndDate: repeat.monthlyRangeEndDate || base.monthlyRangeEndDate,
    yearlyMonth: resolveYearlyMonth(repeat, base),
    yearlyDay: resolveYearlyDay(repeat, base),
    yearlyRangeStartDate: repeat.yearlyRangeStartDate || base.yearlyRangeStartDate,
    yearlyRangeEndDate: repeat.yearlyRangeEndDate || base.yearlyRangeEndDate,
    end: resolveRepeatEnd(repeat),
    repeatSubtasksInOrder: Boolean(repeat.repeatSubtasksInOrder)
  };
  if (commit) {
    resolveRepeatSelectionTarget(target, buildRepeatFromState());
  }
  renderRepeatUI(target);
}
export function setRepeatDraftFromSelection(
  repeat = { ...DEFAULT_TASK_REPEAT },
  target = repeatStore.repeatTarget || "task"
) {
  applyRepeatSelection(repeat, target, { commit: false });
}
export function setRepeatFromSelection(
  repeat = { ...DEFAULT_TASK_REPEAT },
  target = repeatStore.repeatTarget || "task"
) {
  applyRepeatSelection(repeat, target, { commit: true });
}
function syncRepeatOptions(select, selection) {
  const noneOpt = findSelectOption(select, TASK_REPEAT_NONE);
  const customOpt = findSelectOption(select, "custom");
  const editOption = findSelectOption(select, "custom-new");
  const hasSavedRepeat = selection.type === "custom";
  if (noneOpt) {noneOpt.textContent = "Does not repeat";}
  if (customOpt) {
    setRepeatOptionAvailability(customOpt, hasSavedRepeat);
    customOpt.textContent = hasSavedRepeat ? getRepeatSummary(selection) : "Saved pattern";
  }
  if (editOption) {
    setRepeatOptionAvailability(editOption, true);
    editOption.textContent = hasSavedRepeat ? TASK_REPEAT_SCHEDULE_LABELS.edit : TASK_REPEAT_SCHEDULE_LABELS.create;
  }
}
export function syncRepeatSelectLabel() {
  const { taskRepeatSelect } = getRepeatRefs();
  syncRepeatOptions(taskRepeatSelect, repeatStore.lastRepeatSelection);
}
export function syncSubsectionRepeatLabel() {
  const { subsectionTaskRepeatSelect } = getRepeatRefs();
  syncRepeatOptions(subsectionTaskRepeatSelect, repeatStore.subsectionRepeatSelection);
}
function buildDailyRule(interval) {
  return `FREQ=DAILY;INTERVAL=${interval}`;
}
function buildWeeklyRule(repeatState, startDate, interval, byDayCodes) {
  const days = (repeatState.weeklyDays || [startDate.getDay()]).map((d) => byDayCodes[d]);
  return `FREQ=WEEKLY;INTERVAL=${interval};BYDAY=${days.join(",")}`;
}
function buildYearlyRule(repeatState, startDate, interval) {
  const month = repeatState.yearlyMonth || startDate.getMonth() + 1;
  const day = repeatState.yearlyDay || startDate.getDate();
  return `FREQ=YEARLY;INTERVAL=${interval};BYMONTH=${month};BYMONTHDAY=${day}`;
}
function appendRepeatEnd(rule, end) {
  if (end.type === "after" && end.count) {
    return `${rule};COUNT=${end.count}`;
  }
  if (end.type === "on" && end.date) {
    const until = formatRRuleDate(end.date);
    if (until) {return `${rule};UNTIL=${until}`;}
  }
  return rule;
}
export function buildRepeatFromState() {
  const repeatState = repeatStore.repeatState;
  if (!repeatState || repeatState.unit === TASK_REPEAT_NONE) {return { ...DEFAULT_TASK_REPEAT };}
  return repeatState.unit === CALENDAR_REPEAT_UNIT ? buildCalendarRepeatFromState(repeatState) : buildStandardRepeat(repeatState);
}
function buildStandardRepeat(repeatState) {
  const startDate = getStartDate();
  const unit = repeatState.unit;
  const interval = Math.max(1, Number(repeatState.interval) || 1);
  const end = repeatState.end || { type: "never" };
  const yearlyRangeParts = getDateParts(repeatState.yearlyRangeEndDate);
  const yearlyMonth = yearlyRangeParts?.month || repeatState.yearlyMonth;
  const yearlyDay = yearlyRangeParts?.day || repeatState.yearlyDay;
  const byDayCodes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const ruleBuilders = {
    day: () => buildDailyRule(interval),
    week: () => buildWeeklyRule(repeatState, startDate, interval, byDayCodes),
    month: () => buildMonthlyRule(repeatState, startDate, interval, byDayCodes),
    year: () =>
      buildYearlyRule(
        { ...repeatState, yearlyMonth, yearlyDay },
        startDate,
        interval
      )
  };
  const ruleBuilder = ruleBuilders[unit];
  const rule = ruleBuilder ? appendRepeatEnd(ruleBuilder(), end) : "";
  return {
    type: "custom",
    unit,
    interval,
    ...(unit === "day"
      ? { dayMode: repeatState.dayMode || TASK_REPEAT_DAY_MODE_DEFAULT }
      : {}),
    weeklyDays: repeatState.weeklyDays,
    weeklyMode: repeatState.weeklyMode,
    weeklyAnyCount: normalizeWeeklyCount(repeatState.weeklyAnyCount),
    weeklyAllCount: normalizeWeeklyCount(repeatState.weeklyAllCount),
    weeklyMinimumGapHours: normalizeWeeklyMinimumGapHours(repeatState.weeklyMinimumGapHours),
    monthlyMode: repeatState.monthlyMode,
    monthlyDay: repeatState.monthlyDay,
    monthlyNth: repeatState.monthlyNth,
    monthlyWeekday: repeatState.monthlyWeekday,
    monthlyRangeStart: repeatState.monthlyRangeStart,
    monthlyRangeEnd: repeatState.monthlyRangeEnd,
    monthlyRangeStartDate: repeatState.monthlyRangeStartDate,
    monthlyRangeEndDate: repeatState.monthlyRangeEndDate,
    yearlyMonth,
    yearlyDay,
    yearlyRangeStartDate: repeatState.yearlyRangeStartDate,
    yearlyRangeEndDate: repeatState.yearlyRangeEndDate,
    end,
    repeatSubtasksInOrder: Boolean(repeatState.repeatSubtasksInOrder),
    rrule: rule
  };
}

export function enableDeadlinePicker() {
  const { taskDeadlineInput } = getRepeatRefs();
  if (!taskDeadlineInput) {return () => {};}
  const openPicker = (event) => {
    if (!event?.isTrusted) {return;}
    if (typeof taskDeadlineInput.showPicker === "function") {
      try {
        taskDeadlineInput.showPicker();
      } catch (_err) {
        // Some browsers block showPicker without a direct gesture; ignore.
      }
    } else {
      taskDeadlineInput.focus();
    }
  };
  const handleKeyDown = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      openPicker(event);
    }
  };
  taskDeadlineInput.addEventListener("click", openPicker);
  taskDeadlineInput.addEventListener("keydown", handleKeyDown);
  return () => {
    taskDeadlineInput.removeEventListener("click", openPicker);
    taskDeadlineInput.removeEventListener("keydown", handleKeyDown);
  };
}
