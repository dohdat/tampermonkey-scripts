import {
  DEFAULT_TASK_REPEAT,
  TASK_REPEAT_NONE,
  THIRTY_ONE,
  calendarIconSvg,
  domRefs
} from "./constants.js";
import { getLocalDateKey, getNthWeekday } from "./utils.js";
import { getDateParts, syncYearlyRangeInputs } from "./repeat-yearly.js";
import { updateMonthlyRangeState } from "./repeat-monthly.js";
import {
  buildRepeatFromState,
  cancelRepeatModalChanges,
  closeRepeatModal,
  getStartDate,
  openRepeatModal,
  renderRepeatUI,
  repeatStore,
  setRepeatDraftFromSelection,
  setRepeatFromSelection,
  syncRepeatSelectLabel,
  syncSubsectionRepeatLabel
} from "./repeat.js";
import { registerRepeatWeeklyHandlers } from "./repeat-weekly-events.js";
import { attachNumberFieldStepper } from "./duration-stepper.js";
import { initModalBackdropClose } from "./modal-backdrop.js";
import { canSaveCalendarRepeat, registerCalendarRepeatHandlers } from "./repeat-calendar.js";

function getRepeatEventRefs() {
  return {
    taskRepeatSelect: domRefs.taskRepeatSelect,
    taskRepeatUnit: domRefs.taskRepeatUnit,
    taskRepeatInterval: domRefs.taskRepeatInterval,
    taskRepeatSubtasksInOrder: domRefs.taskRepeatSubtasksInOrder,
    taskRepeatDayMode: domRefs.taskRepeatDayMode,
    taskRepeatMonthlyMode: domRefs.taskRepeatMonthlyMode,
    taskRepeatMonthlyDay: domRefs.taskRepeatMonthlyDay,
    taskRepeatMonthlyNth: domRefs.taskRepeatMonthlyNth,
    taskRepeatMonthlyWeekday: domRefs.taskRepeatMonthlyWeekday,
    taskRepeatMonthlyRangeStart: domRefs.taskRepeatMonthlyRangeStart,
    taskRepeatMonthlyRangeEnd: domRefs.taskRepeatMonthlyRangeEnd,
    taskRepeatYearlyRangeStart: domRefs.taskRepeatYearlyRangeStart,
    taskRepeatYearlyRangeEnd: domRefs.taskRepeatYearlyRangeEnd,
    taskRepeatEndNever: domRefs.taskRepeatEndNever,
    taskRepeatEndOn: domRefs.taskRepeatEndOn,
    taskRepeatEndAfter: domRefs.taskRepeatEndAfter,
    taskRepeatEndDate: domRefs.taskRepeatEndDate,
    taskRepeatEndCount: domRefs.taskRepeatEndCount,
    repeatModal: domRefs.repeatModal,
    repeatModalCloseBtns: domRefs.repeatModalCloseBtns || [],
    repeatModalSaveBtn: domRefs.repeatModalSaveBtn
  };
}

function getSubsectionRepeatSelect() {
  return domRefs.subsectionTaskRepeatSelect;
}

function handleTaskRepeatSelectChange() {
  const { taskRepeatSelect } = getRepeatEventRefs();
  if (!taskRepeatSelect) {return;}
  const value = taskRepeatSelect.value;
  const baseSelection =
    repeatStore.lastRepeatSelection?.type === "custom"
      ? repeatStore.lastRepeatSelection
      : { ...DEFAULT_TASK_REPEAT };
  if (value === "custom" || value === "custom-new") {
    repeatStore.repeatTarget = "task";
    repeatStore.repeatSelectionBeforeModal = baseSelection;
    const initial =
      repeatStore.lastRepeatSelection?.type === "custom"
        ? repeatStore.lastRepeatSelection
        : {
          type: "custom",
          unit:
            repeatStore.repeatState.unit === TASK_REPEAT_NONE
              ? "week"
              : repeatStore.repeatState.unit
        };
    setRepeatDraftFromSelection(initial);
    openRepeatModal();
  } else {
    setRepeatFromSelection({ ...DEFAULT_TASK_REPEAT });
  }
}

function handleSubsectionRepeatSelectChange() {
  const subsectionTaskRepeatSelect = getSubsectionRepeatSelect();
  if (!subsectionTaskRepeatSelect) {return;}
  const value = subsectionTaskRepeatSelect.value;
  const baseSelection =
    repeatStore.subsectionRepeatSelection?.type === "custom"
      ? repeatStore.subsectionRepeatSelection
      : { ...DEFAULT_TASK_REPEAT };
  if (value === "custom" || value === "custom-new") {
    repeatStore.repeatTarget = "subsection";
    repeatStore.subsectionRepeatBeforeModal = baseSelection;
    const initial =
      repeatStore.subsectionRepeatSelection?.type === "custom"
        ? repeatStore.subsectionRepeatSelection
        : {
          type: "custom",
          unit:
            repeatStore.repeatState.unit === TASK_REPEAT_NONE
              ? "week"
              : repeatStore.repeatState.unit
        };
    setRepeatDraftFromSelection(initial, "subsection");
    openRepeatModal();
  } else {
    repeatStore.repeatTarget = "subsection";
    setRepeatFromSelection({ ...DEFAULT_TASK_REPEAT }, "subsection");
    syncSubsectionRepeatLabel();
  }
}

function handleRepeatUnitChange() {
  const { taskRepeatUnit } = getRepeatEventRefs();
  if (!taskRepeatUnit) {return;}
  const unit = taskRepeatUnit.value || "week";
  repeatStore.repeatState.unit = unit;
  if (unit === "week" && (!repeatStore.repeatState.weeklyDays || repeatStore.repeatState.weeklyDays.length === 0)) {
    repeatStore.repeatState.weeklyDays = [getStartDate().getDay()];
  }
  if (unit === "month") {
    const start = getStartDate();
    repeatStore.repeatState.monthlyDay = start.getDate();
    const { nth, weekday } = getNthWeekday(start);
    repeatStore.repeatState.monthlyNth = nth;
    repeatStore.repeatState.monthlyWeekday = weekday;
    repeatStore.repeatState.monthlyRangeStart = start.getDate();
    repeatStore.repeatState.monthlyRangeEnd = start.getDate();
    repeatStore.repeatState.monthlyRangeStartDate = "";
    repeatStore.repeatState.monthlyRangeEndDate = "";
  }
  if (unit === "year") {
    const start = getStartDate();
    repeatStore.repeatState.yearlyMonth = start.getMonth() + 1;
    repeatStore.repeatState.yearlyDay = start.getDate();
    const fallback = getLocalDateKey(start);
    repeatStore.repeatState.yearlyRangeStartDate = fallback;
    repeatStore.repeatState.yearlyRangeEndDate = fallback;
  }
  renderRepeatUI();
}

function handleRepeatIntervalInput() {
  const { taskRepeatInterval } = getRepeatEventRefs();
  if (!taskRepeatInterval) {return;}
  const parsed = Math.max(1, Number(taskRepeatInterval.value) || 1);
  repeatStore.repeatState.interval = parsed;
  taskRepeatInterval.value = parsed;
}

function selectRepeatIntervalValue() {
  const { taskRepeatInterval } = getRepeatEventRefs();
  if (!taskRepeatInterval || typeof taskRepeatInterval.select !== "function") {return;}
  taskRepeatInterval.select();
}

function handleRepeatIntervalFocus() {
  selectRepeatIntervalValue();
}

function handleRepeatIntervalClick() {
  selectRepeatIntervalValue();
}

function handleRepeatDayModeChange() {
  const { taskRepeatDayMode } = getRepeatEventRefs();
  if (!taskRepeatDayMode) {return;}
  repeatStore.repeatState.dayMode =
    taskRepeatDayMode.value === "completion" ? "completion" : "anchor";
}

function handleRepeatMonthlyModeChange() {
  const { taskRepeatMonthlyMode } = getRepeatEventRefs();
  if (!taskRepeatMonthlyMode) {return;}
  repeatStore.repeatState.monthlyMode = taskRepeatMonthlyMode.value || "day";
  renderRepeatUI();
}

function handleRepeatMonthlyDayInput() {
  const { taskRepeatMonthlyDay } = getRepeatEventRefs();
  if (!taskRepeatMonthlyDay) {return;}
  const val = Math.min(THIRTY_ONE, Math.max(1, Number(taskRepeatMonthlyDay.value) || 1));
  repeatStore.repeatState.monthlyDay = val;
  taskRepeatMonthlyDay.value = val;
}

function handleRepeatMonthlyNthChange() {
  const { taskRepeatMonthlyNth } = getRepeatEventRefs();
  if (!taskRepeatMonthlyNth) {return;}
  repeatStore.repeatState.monthlyNth = Number(taskRepeatMonthlyNth.value) || 1;
}

function handleRepeatMonthlyWeekdayChange() {
  const { taskRepeatMonthlyWeekday } = getRepeatEventRefs();
  if (!taskRepeatMonthlyWeekday) {return;}
  repeatStore.repeatState.monthlyWeekday = Number(taskRepeatMonthlyWeekday.value) || 0;
}

function resolveMonthlyRangeDay(value, fallbackDay) {
  if (!value) {return fallbackDay;}
  if (typeof value === "string") {
    const match = value.match(/^\d{4}-\d{2}-(\d{2})/);
    if (match) {
      const parsed = Number(match[1]);
      return Number.isFinite(parsed) ? parsed : fallbackDay;
    }
    const dayMatch = value.match(/^\d{1,2}$/);
    if (dayMatch) {
      const parsed = Number(dayMatch[0]);
      return Number.isFinite(parsed) ? parsed : fallbackDay;
    }
  }
  const date = new Date(value);
  if (!Number.isNaN(date.getTime())) {return date.getDate();}
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallbackDay;
}

function resolveMonthlyRangeDateValue(value) {
  if (typeof value !== "string") {return "";}
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value : "";
}

function handleRepeatMonthlyRangeStartInput() {
  const { taskRepeatMonthlyRangeStart, taskRepeatMonthlyRangeEnd } = getRepeatEventRefs();
  if (!taskRepeatMonthlyRangeStart) {return;}
  const baseDate = getStartDate();
  const startValue = taskRepeatMonthlyRangeStart.value || "";
  const endValue = taskRepeatMonthlyRangeEnd?.value || "";
  const fallbackStart = repeatStore.repeatState.monthlyRangeStart || baseDate.getDate();
  const fallbackEnd = repeatStore.repeatState.monthlyRangeEnd || fallbackStart;
  const startDay = resolveMonthlyRangeDay(startValue, fallbackStart);
  const endDay = resolveMonthlyRangeDay(endValue, fallbackEnd);
  updateMonthlyRangeState(
    repeatStore.repeatState,
    baseDate,
    startDay,
    endDay,
    taskRepeatMonthlyRangeStart,
    taskRepeatMonthlyRangeEnd,
    resolveMonthlyRangeDateValue(startValue),
    resolveMonthlyRangeDateValue(endValue)
  );
}

function handleRepeatMonthlyRangeEndInput() {
  const { taskRepeatMonthlyRangeStart, taskRepeatMonthlyRangeEnd } = getRepeatEventRefs();
  if (!taskRepeatMonthlyRangeEnd) {return;}
  const baseDate = getStartDate();
  const startValue = taskRepeatMonthlyRangeStart?.value || "";
  const endValue = taskRepeatMonthlyRangeEnd.value || "";
  const fallbackStart = repeatStore.repeatState.monthlyRangeStart || baseDate.getDate();
  const fallbackEnd = repeatStore.repeatState.monthlyRangeEnd || fallbackStart;
  const startDay = resolveMonthlyRangeDay(startValue, fallbackStart);
  const endDay = resolveMonthlyRangeDay(endValue, fallbackEnd);
  updateMonthlyRangeState(
    repeatStore.repeatState,
    baseDate,
    startDay,
    endDay,
    taskRepeatMonthlyRangeStart,
    taskRepeatMonthlyRangeEnd,
    resolveMonthlyRangeDateValue(startValue),
    resolveMonthlyRangeDateValue(endValue)
  );
}

function handleRepeatYearlyRangeStartInput() {
  const { taskRepeatYearlyRangeStart, taskRepeatYearlyRangeEnd } = getRepeatEventRefs();
  if (!taskRepeatYearlyRangeStart) {return;}
  const baseDate = getStartDate();
  repeatStore.repeatState.yearlyRangeStartDate =
    taskRepeatYearlyRangeStart.value || getLocalDateKey(baseDate);
  syncYearlyRangeInputs(repeatStore.repeatState, baseDate, taskRepeatYearlyRangeStart, taskRepeatYearlyRangeEnd);
}

function handleRepeatYearlyRangeEndInput() {
  const { taskRepeatYearlyRangeStart, taskRepeatYearlyRangeEnd } = getRepeatEventRefs();
  if (!taskRepeatYearlyRangeEnd) {return;}
  const baseDate = getStartDate();
  const endValue = taskRepeatYearlyRangeEnd.value || getLocalDateKey(baseDate);
  repeatStore.repeatState.yearlyRangeEndDate = endValue;
  const parts = getDateParts(endValue);
  if (parts) {
    repeatStore.repeatState.yearlyMonth = parts.month;
    repeatStore.repeatState.yearlyDay = parts.day;
  }
  syncYearlyRangeInputs(repeatStore.repeatState, baseDate, taskRepeatYearlyRangeStart, taskRepeatYearlyRangeEnd);
}

function updateRepeatEnd() {
  const {
    taskRepeatEndAfter,
    taskRepeatEndCount,
    taskRepeatEndOn,
    taskRepeatEndDate
  } = getRepeatEventRefs();
  if (taskRepeatEndAfter.checked) {
    repeatStore.repeatState.end = {
      type: "after",
      count: Math.max(1, Number(taskRepeatEndCount.value) || 1)
    };
  } else if (taskRepeatEndOn.checked) {
    repeatStore.repeatState.end = { type: "on", date: taskRepeatEndDate.value };
  } else {
    repeatStore.repeatState.end = { type: "never", date: "", count: 1 };
  }
}

function handleRepeatEndCountInput() {
  const { taskRepeatEndCount } = getRepeatEventRefs();
  if (!taskRepeatEndCount) {return;}
  taskRepeatEndCount.value = Math.max(1, Number(taskRepeatEndCount.value) || 1);
  updateRepeatEnd();
}

function handleRepeatModalCloseClick() {
  cancelRepeatModalChanges();
}

function handleRepeatSubtasksInOrderChange() {
  const { taskRepeatSubtasksInOrder } = getRepeatEventRefs();
  if (!taskRepeatSubtasksInOrder) {return;}
  repeatStore.repeatState.repeatSubtasksInOrder = Boolean(taskRepeatSubtasksInOrder.checked);
}

async function handleRepeatModalSaveClick() {
  if (!canSaveCalendarRepeat(repeatStore.repeatState)) {return;}
  const repeat = buildRepeatFromState();
  const repeatTarget = repeatStore.repeatTarget;
  if (repeatTarget === "task-detail") {
    const taskId = repeatStore.taskDetailRepeatTaskId || "";
    const [{ state }, { updateTaskDetailField }, { resolveRepeatAnchor }] = await Promise.all([
      import("./state/page-state.js"),
      import("./tasks/task-detail-updates.js"),
      import("./utils.js")
    ]);
    const task =
      state.tasksCache?.find?.((entry) => entry?.id === taskId) ||
      repeatStore.taskDetailRepeatTask;
    if (task) {
      await updateTaskDetailField(task, {
        repeat,
        repeatAnchor: resolveRepeatAnchor({
          repeat,
          startFrom: task.startFrom,
          deadline: task.deadline,
          existingAnchor: task.repeatAnchor
        })
      });
    }
  } else if (repeatTarget === "subsection") {
    repeatStore.subsectionRepeatSelection = repeat;
    setRepeatFromSelection(repeat, "subsection");
    const subsectionTaskRepeatSelect = getSubsectionRepeatSelect();
    if (subsectionTaskRepeatSelect) {
      subsectionTaskRepeatSelect.value = "custom";
    }
    syncSubsectionRepeatLabel();
  } else {
    repeatStore.lastRepeatSelection = repeat;
    setRepeatFromSelection(repeat, "task");
    const { taskRepeatSelect } = getRepeatEventRefs();
    if (!taskRepeatSelect) {
      closeRepeatModal();
      repeatStore.repeatTarget = "task";
      return;
    }
    taskRepeatSelect.value = "custom";
    syncRepeatSelectLabel();
  }
  closeRepeatModal();
  if (repeatTarget === "task-detail") {
    repeatStore.taskDetailRepeatTask = null;
    repeatStore.taskDetailRepeatTaskId = "";
  }
  repeatStore.repeatTarget = "task";
}

export function registerRepeatEventHandlers() {
  const cleanupFns = [
    ...registerRepeatSelectHandlers(),
    ...registerRepeatStateHandlers(),
    ...registerRepeatModalHandlers()
  ];
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

function registerRepeatSelectHandlers() {
  const cleanupFns = [];
  const { taskRepeatSelect } = getRepeatEventRefs();
  if (taskRepeatSelect) {
    taskRepeatSelect.addEventListener("change", handleTaskRepeatSelectChange);
    cleanupFns.push(() =>
      taskRepeatSelect.removeEventListener("change", handleTaskRepeatSelectChange)
    );
  }
  const subsectionTaskRepeatSelect = getSubsectionRepeatSelect();
  if (subsectionTaskRepeatSelect) {
    subsectionTaskRepeatSelect.addEventListener("change", handleSubsectionRepeatSelectChange);
    cleanupFns.push(() =>
      subsectionTaskRepeatSelect.removeEventListener("change", handleSubsectionRepeatSelectChange)
    );
  }
  return cleanupFns;
}

function registerRepeatUnitHandlers() {
  const cleanupFns = [];
  const { taskRepeatUnit } = getRepeatEventRefs();
  if (taskRepeatUnit) {
    taskRepeatUnit.addEventListener("change", handleRepeatUnitChange);
    cleanupFns.push(() => taskRepeatUnit.removeEventListener("change", handleRepeatUnitChange));
  }
  return cleanupFns;
}

function registerRepeatIntervalHandlers() {
  const cleanupFns = [];
  const { taskRepeatInterval, taskRepeatDayMode } = getRepeatEventRefs();
  if (taskRepeatInterval) {
    cleanupFns.push(attachNumberFieldStepper({
      input: taskRepeatInterval,
      onChange: handleRepeatIntervalInput,
      testId: "task-repeat-interval",
      wrapClassName: "task-repeat-number-wrap"
    }));
    taskRepeatInterval.addEventListener("input", handleRepeatIntervalInput);
    taskRepeatInterval.addEventListener("focus", handleRepeatIntervalFocus);
    taskRepeatInterval.addEventListener("click", handleRepeatIntervalClick);
    cleanupFns.push(() =>
      taskRepeatInterval.removeEventListener("input", handleRepeatIntervalInput)
    );
    cleanupFns.push(() =>
      taskRepeatInterval.removeEventListener("focus", handleRepeatIntervalFocus)
    );
    cleanupFns.push(() =>
      taskRepeatInterval.removeEventListener("click", handleRepeatIntervalClick)
    );
  }
  if (taskRepeatDayMode) {
    taskRepeatDayMode.addEventListener("change", handleRepeatDayModeChange);
    cleanupFns.push(() =>
      taskRepeatDayMode.removeEventListener("change", handleRepeatDayModeChange)
    );
  }
  return cleanupFns;
}

function registerRepeatMonthlyHandlers() {
  const cleanupFns = [];
  const {
    taskRepeatMonthlyMode,
    taskRepeatMonthlyDay,
    taskRepeatMonthlyNth,
    taskRepeatMonthlyWeekday,
    taskRepeatMonthlyRangeStart,
    taskRepeatMonthlyRangeEnd
  } = getRepeatEventRefs();
  if (taskRepeatMonthlyMode) {
    taskRepeatMonthlyMode.addEventListener("change", handleRepeatMonthlyModeChange);
    cleanupFns.push(() =>
      taskRepeatMonthlyMode.removeEventListener("change", handleRepeatMonthlyModeChange)
    );
  }
  if (taskRepeatMonthlyDay) {
    cleanupFns.push(attachNumberFieldStepper({
      input: taskRepeatMonthlyDay,
      onChange: handleRepeatMonthlyDayInput,
      testId: "task-repeat-monthly-day",
      wrapClassName: "task-repeat-number-wrap"
    }));
    taskRepeatMonthlyDay.addEventListener("input", handleRepeatMonthlyDayInput);
    cleanupFns.push(() =>
      taskRepeatMonthlyDay.removeEventListener("input", handleRepeatMonthlyDayInput)
    );
  }
  if (taskRepeatMonthlyNth) {
    taskRepeatMonthlyNth.addEventListener("change", handleRepeatMonthlyNthChange);
    cleanupFns.push(() =>
      taskRepeatMonthlyNth.removeEventListener("change", handleRepeatMonthlyNthChange)
    );
  }
  if (taskRepeatMonthlyWeekday) {
    taskRepeatMonthlyWeekday.addEventListener("change", handleRepeatMonthlyWeekdayChange);
    cleanupFns.push(() =>
      taskRepeatMonthlyWeekday.removeEventListener("change", handleRepeatMonthlyWeekdayChange)
    );
  }
  if (taskRepeatMonthlyRangeStart) {
    taskRepeatMonthlyRangeStart.addEventListener("input", handleRepeatMonthlyRangeStartInput);
    cleanupFns.push(() =>
      taskRepeatMonthlyRangeStart.removeEventListener("input", handleRepeatMonthlyRangeStartInput)
    );
  }
  if (taskRepeatMonthlyRangeEnd) {
    taskRepeatMonthlyRangeEnd.addEventListener("input", handleRepeatMonthlyRangeEndInput);
    cleanupFns.push(() =>
      taskRepeatMonthlyRangeEnd.removeEventListener("input", handleRepeatMonthlyRangeEndInput)
    );
  }
  return cleanupFns;
}

function registerRepeatYearlyHandlers() {
  const cleanupFns = [];
  const { taskRepeatYearlyRangeStart, taskRepeatYearlyRangeEnd } = getRepeatEventRefs();
  if (taskRepeatYearlyRangeStart) {
    taskRepeatYearlyRangeStart.addEventListener("input", handleRepeatYearlyRangeStartInput);
    cleanupFns.push(() =>
      taskRepeatYearlyRangeStart.removeEventListener("input", handleRepeatYearlyRangeStartInput)
    );
  }
  if (taskRepeatYearlyRangeEnd) {
    taskRepeatYearlyRangeEnd.addEventListener("input", handleRepeatYearlyRangeEndInput);
    cleanupFns.push(() =>
      taskRepeatYearlyRangeEnd.removeEventListener("input", handleRepeatYearlyRangeEndInput)
    );
  }
  return cleanupFns;
}

function registerRepeatEndHandlers() {
  const cleanupFns = [];
  const {
    taskRepeatEndNever,
    taskRepeatEndOn,
    taskRepeatEndAfter,
    taskRepeatEndDate,
    taskRepeatEndCount
  } = getRepeatEventRefs();
  if (taskRepeatEndNever) {
    taskRepeatEndNever.addEventListener("change", updateRepeatEnd);
    cleanupFns.push(() => taskRepeatEndNever.removeEventListener("change", updateRepeatEnd));
  }
  if (taskRepeatEndOn) {
    taskRepeatEndOn.addEventListener("change", updateRepeatEnd);
    cleanupFns.push(() => taskRepeatEndOn.removeEventListener("change", updateRepeatEnd));
  }
  if (taskRepeatEndAfter) {
    taskRepeatEndAfter.addEventListener("change", updateRepeatEnd);
    cleanupFns.push(() => taskRepeatEndAfter.removeEventListener("change", updateRepeatEnd));
  }
  if (taskRepeatEndDate) {
    const dateIcon = taskRepeatEndDate.parentElement?.querySelector('[data-test-skedpal="task-repeat-end-date-icon"]');
    if (dateIcon) {
      dateIcon.innerHTML = calendarIconSvg;
      dateIcon.firstElementChild?.setAttribute("data-test-skedpal", "field-date-icon-svg");
    }
    taskRepeatEndDate.addEventListener("input", updateRepeatEnd);
    cleanupFns.push(() => taskRepeatEndDate.removeEventListener("input", updateRepeatEnd));
  }
  if (taskRepeatEndCount) {
    cleanupFns.push(attachNumberFieldStepper({
      input: taskRepeatEndCount,
      onChange: handleRepeatEndCountInput,
      testId: "task-repeat-end-count",
      wrapClassName: "task-repeat-number-wrap"
    }));
    taskRepeatEndCount.addEventListener("input", handleRepeatEndCountInput);
    cleanupFns.push(() =>
      taskRepeatEndCount.removeEventListener("input", handleRepeatEndCountInput)
    );
  }
  return cleanupFns;
}

function registerRepeatStateHandlers() {
  return [
    ...registerRepeatUnitHandlers(),
    ...registerCalendarRepeatHandlers(),
    ...registerRepeatIntervalHandlers(),
    ...registerRepeatWeeklyHandlers(),
    ...registerRepeatMonthlyHandlers(),
    ...registerRepeatYearlyHandlers(),
    ...registerRepeatEndHandlers(),
    ...registerRepeatSubtasksInOrderHandlers()
  ];
}

function registerRepeatSubtasksInOrderHandlers() {
  const { taskRepeatSubtasksInOrder } = getRepeatEventRefs();
  if (!taskRepeatSubtasksInOrder) {return [];}
  taskRepeatSubtasksInOrder.addEventListener("change", handleRepeatSubtasksInOrderChange);
  return [() =>
    taskRepeatSubtasksInOrder.removeEventListener("change", handleRepeatSubtasksInOrderChange)
  ];
}

function registerRepeatModalHandlers() {
  const cleanupFns = [];
  const { repeatModal, repeatModalCloseBtns, repeatModalSaveBtn } = getRepeatEventRefs();
  cleanupFns.push(initModalBackdropClose(repeatModal, handleRepeatModalCloseClick));
  repeatModalCloseBtns.forEach((btn) => {
    btn.addEventListener("click", handleRepeatModalCloseClick);
    cleanupFns.push(() => btn.removeEventListener("click", handleRepeatModalCloseClick));
  });
  if (repeatModalSaveBtn) {
    repeatModalSaveBtn.addEventListener("click", handleRepeatModalSaveClick);
    cleanupFns.push(() =>
      repeatModalSaveBtn.removeEventListener("click", handleRepeatModalSaveClick)
    );
  }
  return cleanupFns;
}
