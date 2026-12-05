import {
  addDays,
  addMonths,
  buildQuickPickSections,
  formatLongDateTimeLabel,
  formatLongDateLabel,
  parseDateInputValue,
  parseDatePickerValue,
  toDateInputValue,
  toDateTimeInputValue
} from "./date-picker-utils.js";
import { BULK_EDIT_HOLD_DATE_INPUT_TEST_ID, DATE_PICKER_UNTIL_RELEASE_LABEL, ENTER_KEY, ESC_KEY, NEXT_MONTH_OFFSET, SPACE_KEY } from "../constants.js";
import { buildReportDelaySuggestions } from "./date-picker-suggestions.js";
import { isModalSuspended } from "./modal-stack.js";
import {
  bindDatePickerReminderControls,
  buildIndefiniteQuickPickOption,
  captureDatePickerReminderOptions,
  isIndefiniteInputValue,
  isIndefiniteQuickPickValue,
  syncDatePickerReminderRepeatField
} from "./date-picker-custom-options.js";
import {
  getTimeControlDateValue,
  renderTimeControls,
  setDatePickerTimePart,
  stepDatePickerTime
} from "./date-picker-time-controls.js";
import { bindDatePickerTimeInputs, bindDatePickerTimeSpinner } from "./date-picker-time-spinner.js";
import { createQuickOption, isQuickOptionSelected } from "./date-picker-quick-options.js";
import { resolveDefaultNextDaySelection } from "./date-picker-defaults.js";
import {
  bindDatePickerYearInput,
  buildQuickPickMap,
  clearNode,
  createFragment,
  renderCalendar,
  replaceNodeChildren,
  setNodeText
} from "./date-picker-rendering.js";
import { state as pageState } from "./state/page-state.js";

const PREV_MONTH_OFFSET = -1;
const DATE_ONLY_VALUE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

let datePickerCleanup = null;
let openDatePickerInput = null;

function resolveNodes() {
  const modal = document.getElementById("date-picker-modal");
  if (!modal) {return null;}
  return {
    modal,
    title: modal.querySelector("#date-picker-title"),
    summaryValue: modal.querySelector("#date-picker-summary-value"),
    monthLabel: modal.querySelector("#date-picker-month"),
    monthName: modal.querySelector("#date-picker-month-name"),
    yearInput: modal.querySelector("#date-picker-year"),
    grid: modal.querySelector("#date-picker-grid"),
    quickSuggested: modal.querySelector("#date-picker-quick-suggested"),
    suggestedCard: modal.querySelector("[data-test-skedpal='date-picker-card-suggested']"),
    quickSoon: modal.querySelector("#date-picker-quick-soon"),
    quickMonth: modal.querySelector("#date-picker-quick-month"),
    quickLater: modal.querySelector("#date-picker-quick-later"),
    prevBtn: modal.querySelector("[data-date-picker-prev]"),
    nextBtn: modal.querySelector("[data-date-picker-next]"),
    jumpBtn: modal.querySelector("#date-picker-jump"),
    timeSection: modal.querySelector("[data-test-skedpal='date-picker-time-section']"),
    timeToggle: modal.querySelector("[data-test-skedpal='date-picker-time-toggle']"),
    timeCaption: modal.querySelector("[data-test-skedpal='date-picker-time-caption']"),
    timeQuick: modal.querySelector("#date-picker-time-quick"),
    timeSpinner: modal.querySelector("[data-test-skedpal='date-picker-time-spinner']"),
    timeHour: modal.querySelector("[data-test-skedpal='date-picker-time-hour']"),
    timeMinute: modal.querySelector("[data-test-skedpal='date-picker-time-minute']"),
    timeMeridiem: modal.querySelector("[data-test-skedpal='date-picker-time-meridiem']"),
    closeBtn: modal.querySelector("[data-date-picker-close]"),
    cancelBtn: modal.querySelector("[data-date-picker-cancel]"),
    applyBtn: modal.querySelector("[data-date-picker-apply]"),
    footer: modal.querySelector("[data-test-skedpal='date-picker-footer']"),
    reminderRepeatField: modal.querySelector("[data-test-skedpal='date-picker-reminder-repeat-field']"),
    reminderInterval: modal.querySelector("#date-picker-reminder-repeat-days"),
    reminderPreview: modal.querySelector("[data-test-skedpal='date-picker-reminder-preview']"),
    reminderMessageField: modal.querySelector("[data-test-skedpal='date-picker-reminder-message']"),
    reminderMessageToggle: modal.querySelector("[data-test-skedpal='date-picker-reminder-message-toggle']"),
    reminderMessage: modal.querySelector("[data-test-skedpal='date-picker-reminder-message-input']"),
    deadlineNotificationField: modal.querySelector("[data-test-skedpal='task-deadline-notification-field']")
  };
}

function createDatePickerState() {
  return {
    activeInput: null,
    selectedDate: null,
    selectedValue: "",
    supportsTime: false,
    timeEnabled: false,
    quickPickBaseDate: null,
    usesContextQuickPicks: false,
    timeQuickBaseDate: null,
    excludedDate: null,
    viewDate: new Date()
  };
}

function valueIncludesTime(value) { return Boolean(value && !DATE_ONLY_VALUE_PATTERN.test(value) && parseDatePickerValue(value)); }

function updateSummary(state, nodes) {
  if (!nodes.summaryValue) {return;}
  if (isIndefiniteQuickPickValue(state, state.selectedValue)) {
    setNodeText(nodes.summaryValue, DATE_PICKER_UNTIL_RELEASE_LABEL);
    return;
  }
  if (!state.selectedDate) {
    setNodeText(nodes.summaryValue, "Pick a date");
    return;
  }
  setNodeText(
    nodes.summaryValue,
    state.supportsTime && state.timeEnabled
      ? formatLongDateTimeLabel(state.selectedDate)
      : formatLongDateLabel(state.selectedDate)
  );
}

function setFooterVisibility(nodes, visible) {
  if (!nodes.footer) {return;}
  nodes.footer.classList.toggle("hidden", !visible);
  nodes.footer.hidden = !visible;
  if (nodes.footer.style) {
    nodes.footer.style.display = visible ? "" : "none";
  }
}

function setJumpTodayVisibility(nodes, visible) {
  if (!nodes.jumpBtn) {return;}
  nodes.jumpBtn.classList?.toggle("hidden", !visible);
  nodes.jumpBtn.hidden = !visible;
}

function setDeadlineNotificationPickerVisibility(nodes, input) {
  if (!nodes.deadlineNotificationField) {return;}
  const visible = input?.id === "task-deadline";
  nodes.deadlineNotificationField.classList.toggle("hidden", !visible);
  nodes.deadlineNotificationField.setAttribute("aria-hidden", visible ? "false" : "true");
  if (visible) {
    nodes.modal.dataset.datePickerActiveInputId = input.id;
    return;
  }
  delete nodes.modal.dataset.datePickerActiveInputId;
}

function updateInputValue(state, date, value = "") {
  if (!state.activeInput) {return;}
  const nextValue = value || toDateInputValue(date);
  state.activeInput.value = nextValue;
  state.activeInput.dispatchEvent(new Event("input", { bubbles: true }));
  state.activeInput.dispatchEvent(new Event("change", { bubbles: true }));
}

function renderQuickPicks(state, nodes, quickPickMap) {
  const now = new Date();
  const base = state.quickPickBaseDate || now;
  const sections = buildQuickPickSections(base, {
    todayBase: now,
    nextDayLabel: state.usesContextQuickPicks ? "Next day" : "Tomorrow"
  });
  sections.forEach((section) => {
    const wrap = quickPickMap.get(section.id);
    if (!wrap) {return;}
    const fragment = createFragment(wrap);
    const options = section.options.filter((option) => !isSameDate(option.date, state.excludedDate));
    const customOption = buildIndefiniteQuickPickOption(state, section.id);
    if (customOption) {
      options.push(customOption);
    }
    if (fragment) {
      options.forEach((option) => {
        fragment.appendChild(createQuickOption(option, isQuickOptionSelected(option, state)));
      });
      replaceNodeChildren(wrap, fragment);
      return;
    }
    clearNode(wrap);
    options.forEach((option) => {
      wrap.appendChild(createQuickOption(option, isQuickOptionSelected(option, state)));
    });
  });
}

function renderSuggestedQuickPicks(state, nodes) {
  if (!nodes.suggestedCard || !nodes.quickSuggested) {return;}
  const taskId = state.activeInput?.dataset?.reportDelayTask || "";
  const task = taskId && Array.isArray(pageState.tasksCache)
    ? pageState.tasksCache.find((entry) => entry?.id === taskId)
    : null;
  const options = task ? buildReportDelaySuggestions(task, new Date()) : [];
  if (!options.length) {
    nodes.suggestedCard.classList.add("hidden");
    clearNode(nodes.quickSuggested);
    return;
  }
  nodes.suggestedCard.classList.remove("hidden");
  clearNode(nodes.quickSuggested);
  options.forEach((option) => {
    nodes.quickSuggested.appendChild(createQuickOption(option));
  });
}

function refreshPickerSelection(state, nodes) {
  renderQuickPicks(state, nodes, buildQuickPickMap(nodes));
  renderTimeControls(state, nodes);
}

export function applyJumpToToday(state, nodes, now = new Date()) {
  selectDate(state, nodes, now, toDateInputValue(now));
}

function resolveInitialPickerValue(input) {
  const inputValue = input.value || "";
  const initialValue = input.dataset?.datePickerInitialValue || "";
  const parsedInitialDate = parseDatePickerValue(initialValue);
  if (parsedInitialDate) {
    return { selectedDate: parsedInitialDate, selectedValue: initialValue };
  }
  return {
    selectedDate: parseDatePickerValue(inputValue),
    selectedValue: inputValue
  };
}

function resolveInitialPickerSelection(input, now, supportsTime, timeEnabled = false) {
  if (isIndefiniteInputValue(input)) {return { selectedDate: now, selectedValue: input.value };}
  const initialSelection = resolveInitialPickerValue(input);
  const selectedValue = initialSelection.selectedValue;
  const selectedDate = initialSelection.selectedDate || now;
  if (supportsTime && DATE_ONLY_VALUE_PATTERN.test(selectedValue)) {
    selectedDate.setHours(now.getHours(), now.getMinutes(), 0, 0);
  }
  if (supportsTime && timeEnabled) {return { selectedDate, selectedValue: toDateTimeInputValue(selectedDate) };}
  return { selectedDate, selectedValue: selectedValue || toDateInputValue(selectedDate) };
}

function resolveQuickPickBaseDate(input) {
  return parseDatePickerValue(input?.dataset?.datePickerQuickBaseValue || "");
}

function resolveExcludedDate(input) {
  return parseDatePickerValue(input?.dataset?.datePickerExcludedValue || "");
}

function isSameDate(a, b) {
  if (!a || !b) {return false;}
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function resolveExcludedInitialSelection(selection, excludedDate, now) {
  if (!isSameDate(selection.selectedDate, excludedDate)) {return selection;}
  const fallbackDate = isSameDate(now, excludedDate) ? addDays(excludedDate, 1) : now;
  return {
    selectedDate: fallbackDate,
    selectedValue: toDateInputValue(fallbackDate)
  };
}

function setDatePickerOpenAnimationState(nodes, input) {
  if (!nodes?.modal?.dataset) {return;}
  const isOpeningHidden = nodes.modal.classList?.contains?.("hidden");
  if (!isOpeningHidden) {return;}
  if (input?.dataset?.datePickerSkipOpenAnimation === "true") {
    nodes.modal.dataset.datePickerSkipOpenAnimation = "true";
    return;
  }
  delete nodes.modal.dataset.datePickerSkipOpenAnimation;
}

function openDatePicker(state, nodes, quickPickMap, input) {
  if (!input) {return;}
  const now = new Date();
  const excludedDate = resolveExcludedDate(input);
  state.activeInput = input;
  state.supportsTime = input.dataset.datePickerHours === "true";
  state.timeEnabled = state.supportsTime &&
    input.dataset.datePickerTimeEnabled !== "false" &&
    valueIncludesTime(input.value);
  const initialSelection = resolveDefaultNextDaySelection(
    input,
    resolveExcludedInitialSelection(
      resolveInitialPickerSelection(input, now, state.supportsTime, state.timeEnabled),
      excludedDate,
      now
    ),
    now,
    state.supportsTime,
    state.timeEnabled
  );
  const quickPickBaseDate = resolveQuickPickBaseDate(input);
  state.selectedDate = initialSelection.selectedDate;
  state.quickPickBaseDate = quickPickBaseDate || now;
  state.usesContextQuickPicks = Boolean(quickPickBaseDate);
  state.timeQuickBaseDate = now;
  state.excludedDate = excludedDate;
  state.selectedValue = initialSelection.selectedValue;
  state.viewDate = new Date(state.selectedDate.getFullYear(), state.selectedDate.getMonth(), 1);
  nodes.activeInput = input;
  renderQuickPicks(state, nodes, quickPickMap);
  renderTimeControls(state, nodes);
  renderSuggestedQuickPicks(state, nodes);
  renderCalendar(state, nodes);
  updateSummary(state, nodes);
  setFooterVisibility(nodes, true);
  setJumpTodayVisibility(nodes, !isSameDate(now, excludedDate));
  setDeadlineNotificationPickerVisibility(nodes, input);
  syncDatePickerReminderRepeatField(nodes, input);
  setDatePickerOpenAnimationState(nodes, input);
  nodes.modal.classList.remove("hidden");
  nodes.modal.setAttribute("aria-hidden", "false");
  input.dispatchEvent?.(new Event("date-picker-open", { bubbles: true }));
}

function closeDatePicker(state, nodes) {
  const closingInput = state.activeInput;
  nodes.modal.classList.add("hidden");
  nodes.modal.setAttribute("aria-hidden", "true");
  delete nodes.modal.dataset.datePickerSkipOpenAnimation;
  setFooterVisibility(nodes, true);
  setJumpTodayVisibility(nodes, true);
  setDeadlineNotificationPickerVisibility(nodes, null);
  if (state.activeInput?.dataset?.reportDelayTask) {
    state.activeInput.dataset.reportDelayTask = "";
  }
  state.activeInput = null;
  state.selectedValue = "";
  state.supportsTime = false;
  state.timeEnabled = false;
  state.quickPickBaseDate = null;
  state.usesContextQuickPicks = false;
  state.timeQuickBaseDate = null;
  state.excludedDate = null;
  nodes.activeInput = null;
  if (closingInput && typeof Event === "function") {closingInput.dispatchEvent(new Event("date-picker-close", { bubbles: true }));}
}

function selectDate(state, nodes, date, value = "") {
  if (!date) {return;}
  const nextDate = state.supportsTime
    ? new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      state.selectedDate?.getHours?.() || 0,
      state.selectedDate?.getMinutes?.() || 0,
      0,
      0
    )
    : date;
  state.selectedDate = nextDate;
  state.selectedValue = state.supportsTime && state.timeEnabled
    ? nextDate.toISOString()
    : (value || toDateInputValue(date));
  state.viewDate = new Date(date.getFullYear(), date.getMonth(), 1);
  refreshPickerSelection(state, nodes);
  renderCalendar(state, nodes);
  updateSummary(state, nodes);
}

function selectDateTime(state, nodes, date, value = "") {
  if (!date) {return;}
  state.selectedDate = date;
  state.timeEnabled = true;
  state.selectedValue = value || toDateTimeInputValue(date);
  state.viewDate = new Date(date.getFullYear(), date.getMonth(), 1);
  refreshPickerSelection(state, nodes);
  renderCalendar(state, nodes);
  updateSummary(state, nodes);
}

function setTimeEnabled(state, nodes, enabled) {
  if (!state.supportsTime) {return;}
  state.timeEnabled = enabled;
  state.selectedValue = getTimeControlDateValue(state);
  refreshPickerSelection(state, nodes);
  updateSummary(state, nodes);
  setFooterVisibility(nodes, true);
}

function applySelectedDate(state, nodes) {
  if (!state.selectedDate || !captureDatePickerReminderOptions(nodes, state.activeInput)) {return;}
  updateInputValue(state, state.selectedDate, state.selectedValue);
  closeDatePicker(state, nodes);
}

function createCancelHandler(state, nodes) {
  function onCancelClick() {
    closeDatePicker(state, nodes);
  }
  return onCancelClick;
}

function createApplyHandler(state, nodes) {
  function onApplyClick() {
    applySelectedDate(state, nodes);
  }
  return onApplyClick;
}

function createQuickPickHandler(state, nodes) {
  function onQuickClick(event) {
    const btn = event.target.closest("[data-date-picker-quick]");
    if (!btn) {return;}
    const value = btn.dataset.datePickerQuick || "";
    if (isIndefiniteQuickPickValue(state, value)) {
      state.selectedValue = value;
      if (!state.selectedDate) {state.selectedDate = new Date();}
      refreshPickerSelection(state, nodes);
      updateSummary(state, nodes);
      return;
    }
    const date = parseDatePickerValue(value);
    if (!date) {return;}
    selectDate(state, nodes, date, value);
  }
  return onQuickClick;
}

function createDayGridHandler(state, nodes) {
  function onDayGridClick(event) {
    const btn = event.target.closest("[data-date-picker-day]");
    if (!btn) {return;}
    if (btn.disabled) {return;}
    const date = parseDateInputValue(btn.dataset.datePickerDay);
    if (!date) {return;}
    selectDate(state, nodes, date);
  }
  return onDayGridClick;
}

function createTimeQuickHandler(state, nodes) {
  function onTimeQuickClick(event) {
    const btn = event.target.closest("[data-date-picker-time-quick]");
    if (!btn) {return;}
    const value = btn.dataset.datePickerTimeQuick || "";
    const date = parseDatePickerValue(value);
    if (!date) {return;}
    selectDateTime(state, nodes, date, value);
  }
  return onTimeQuickClick;
}

function createTimeToggleHandler(state, nodes) {
  function onTimeToggleChange(event) {
    setTimeEnabled(state, nodes, event.currentTarget.checked);
  }
  return onTimeToggleChange;
}

function createTimeSpinnerStepHandler(state, nodes) {
  function onTimeSpinnerStep(part, direction) {
    const date = stepDatePickerTime(state, part, direction);
    if (!date) {return;}
    selectDateTime(state, nodes, date, toDateTimeInputValue(date));
  }
  return onTimeSpinnerStep;
}

function createTimeSpinnerInputHandler(state, nodes) {
  function onTimeInput(part, value) {
    const date = setDatePickerTimePart(state, part, value);
    if (date) {selectDateTime(state, nodes, date, toDateTimeInputValue(date)); return;}
    renderTimeControls(state, nodes);
  }
  return onTimeInput;
}

function bindInputListeners(inputs, handlers, cleanupFns) {
  const { onInputClick, onInputKeydown } = handlers;
  inputs.forEach((input) => {
    input.readOnly = true;
    input.addEventListener("click", onInputClick);
    input.addEventListener("keydown", onInputKeydown);
    cleanupFns.push(() => input.removeEventListener("click", onInputClick));
    cleanupFns.push(() => input.removeEventListener("keydown", onInputKeydown));
  });
}

function bindQuickPickListeners(nodes, handlers, cleanupFns) {
  const { onQuickClick } = handlers;
  [nodes.quickSuggested, nodes.quickSoon, nodes.quickMonth, nodes.quickLater].forEach((section) => {
    if (!section) {return;}
    section.addEventListener("click", onQuickClick);
    cleanupFns.push(() => section.removeEventListener("click", onQuickClick));
  });
}

function bindCalendarListeners(nodes, handlers, cleanupFns) {
  const {
    onDayGridClick,
    onPrevClick,
    onNextClick,
    onJumpClick,
    onTimeQuickClick,
    onTimeSpinnerStep,
    onTimeSpinnerInput,
    onTimeToggleChange
  } = handlers;
  nodes.grid?.addEventListener("click", onDayGridClick);
  cleanupFns.push(() => nodes.grid?.removeEventListener("click", onDayGridClick));

  nodes.prevBtn?.addEventListener("click", onPrevClick);
  cleanupFns.push(() => nodes.prevBtn?.removeEventListener("click", onPrevClick));

  nodes.nextBtn?.addEventListener("click", onNextClick);
  cleanupFns.push(() => nodes.nextBtn?.removeEventListener("click", onNextClick));

  nodes.jumpBtn?.addEventListener("click", onJumpClick);
  cleanupFns.push(() => nodes.jumpBtn?.removeEventListener("click", onJumpClick));

  nodes.timeQuick?.addEventListener("click", onTimeQuickClick);
  cleanupFns.push(() => nodes.timeQuick?.removeEventListener("click", onTimeQuickClick));

  cleanupFns.push(bindDatePickerTimeSpinner({ spinner: nodes.timeSpinner, onStep: onTimeSpinnerStep }));
  cleanupFns.push(bindDatePickerTimeInputs({
    hourInput: nodes.timeHour,
    minuteInput: nodes.timeMinute,
    onChange: onTimeSpinnerInput
  }));

  nodes.timeToggle?.addEventListener("change", onTimeToggleChange);
  cleanupFns.push(() => nodes.timeToggle?.removeEventListener("change", onTimeToggleChange));
}

function bindModalListeners(nodes, handlers, cleanupFns) {
  const {
    onCloseClick,
    onCancelClick,
    onApplyClick,
    onKeydown,
    onPageHide
  } = handlers;
  nodes.closeBtn?.addEventListener("click", onCloseClick);
  cleanupFns.push(() => nodes.closeBtn?.removeEventListener("click", onCloseClick));

  nodes.cancelBtn?.addEventListener("click", onCancelClick);
  cleanupFns.push(() => nodes.cancelBtn?.removeEventListener("click", onCancelClick));

  nodes.applyBtn?.addEventListener("click", onApplyClick);
  cleanupFns.push(() => nodes.applyBtn?.removeEventListener("click", onApplyClick));

  document.addEventListener("keydown", onKeydown);
  cleanupFns.push(() => document.removeEventListener("keydown", onKeydown));

  window.addEventListener("pagehide", onPageHide);
  cleanupFns.push(() => window.removeEventListener("pagehide", onPageHide));
}

function buildHandlers(state, nodes, quickPickMap, cleanup) {
  function onInputClick(event) {
    event.preventDefault();
    openDatePicker(state, nodes, quickPickMap, event.currentTarget);
  }

  function onInputKeydown(event) {
    if (event.key !== ENTER_KEY && event.key !== SPACE_KEY) {return;}
    event.preventDefault();
    openDatePicker(state, nodes, quickPickMap, event.currentTarget);
  }

  function onCloseClick() {
    closeDatePicker(state, nodes);
  }

  const onCancelClick = createCancelHandler(state, nodes);
  const onApplyClick = createApplyHandler(state, nodes);
  const onQuickClick = createQuickPickHandler(state, nodes);
  const onDayGridClick = createDayGridHandler(state, nodes);
  const onTimeQuickClick = createTimeQuickHandler(state, nodes);
  const onTimeSpinnerStep = createTimeSpinnerStepHandler(state, nodes);
  const onTimeSpinnerInput = createTimeSpinnerInputHandler(state, nodes);
  const onTimeToggleChange = createTimeToggleHandler(state, nodes);

  function onPrevClick() {
    state.viewDate = addMonths(state.viewDate, PREV_MONTH_OFFSET);
    renderCalendar(state, nodes);
  }

  function onNextClick() {
    state.viewDate = addMonths(state.viewDate, NEXT_MONTH_OFFSET);
    renderCalendar(state, nodes);
  }

  function onJumpClick() {
    if (isSameDate(new Date(), state.excludedDate)) {return;}
    applyJumpToToday(state, nodes);
  }

  function onKeydown(event) {
    if (event.defaultPrevented || event.key !== ESC_KEY) {return;}
    if (nodes.modal.classList.contains("hidden") || isModalSuspended(nodes.modal)) {return;}
    if (state.activeInput?.dataset?.testSkedpal === BULK_EDIT_HOLD_DATE_INPUT_TEST_ID) {event.preventDefault?.();}
    closeDatePicker(state, nodes);
  }

  function onPageHide() {
    cleanup();
  }

  return {
    onInputClick,
    onInputKeydown,
    onCloseClick,
    onCancelClick,
    onApplyClick,
    onQuickClick,
    onDayGridClick,
    onTimeQuickClick,
    onTimeSpinnerStep,
    onTimeSpinnerInput,
    onTimeToggleChange,
    onPrevClick,
    onNextClick,
    onJumpClick,
    onKeydown,
    onPageHide
  };
}

function setupDatePicker(nodes) {
  const state = createDatePickerState();
  const cleanupFns = [];
  const quickPickMap = buildQuickPickMap(nodes);
  const cleanup = () => {
    cleanupFns.forEach((fn) => fn());
    cleanupFns.length = 0;
    datePickerCleanup = null;
    openDatePickerInput = null;
  };
  const handlers = buildHandlers(state, nodes, quickPickMap, cleanup);
  const inputs = [...document.querySelectorAll("input[data-date-picker]")];
  openDatePickerInput = (input) => openDatePicker(state, nodes, quickPickMap, input);

  bindInputListeners(inputs, handlers, cleanupFns);
  bindQuickPickListeners(nodes, handlers, cleanupFns);
  bindCalendarListeners(nodes, handlers, cleanupFns);
  cleanupFns.push(bindDatePickerYearInput(state, nodes));
  bindModalListeners(nodes, handlers, cleanupFns);
  cleanupFns.push(bindDatePickerReminderControls(nodes));

  return cleanup;
}

export function initDatePicker() {
  if (datePickerCleanup) {return datePickerCleanup;}
  const nodes = resolveNodes();
  if (!nodes) {return () => {};}
  datePickerCleanup = setupDatePicker(nodes);
  return datePickerCleanup;
}

export function openDatePickerForInput(input) { if (!input) {return false;} if (!datePickerCleanup) {initDatePicker();} if (typeof openDatePickerInput !== "function") {return false;} openDatePickerInput(input); return true; }

export function cleanupDatePicker() { if (!datePickerCleanup) {return;} datePickerCleanup(); openDatePickerInput = null; }
