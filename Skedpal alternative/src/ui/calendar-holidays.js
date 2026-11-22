import {
  CALENDAR_HOLIDAY_RANGE_MAX_DAYS,
  SIX,
  calendarIconSvg,
  closeIconSvg
} from "./constants.js";
import { addCalendarDays, getDateFromDayKey, getDayKey } from "./calendar-utils.js";
import { buildIconButton } from "./icon-button.js";
import { buildSwitchControl } from "./switch-control.js";
import { openDatePickerForInput } from "./date-picker.js";

let holidayRangeSelectionStartDate = "";

export function normalizeHolidayDates(holidayDates = []) {
  return (Array.isArray(holidayDates) ? holidayDates : [])
    .map((dateKey) => String(dateKey || "").trim())
    .filter((dateKey) => /^\d{4}-\d{2}-\d{2}$/.test(dateKey));
}

function isWeekday(date) {
  const day = date.getDay();
  return day > 0 && day < SIX;
}

function normalizeDateRange(startDateKey = "", endDateKey = "") {
  const start = getDateFromDayKey(startDateKey);
  const end = getDateFromDayKey(endDateKey);
  if (!start || !end) {return null;}
  return start.getTime() <= end.getTime()
    ? { start, end }
    : { start: end, end: start };
}

function formatHolidayRangeDateLabel(dateKey = "") {
  const date = getDateFromDayKey(dateKey);
  if (!date) {return "";}
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

function formatHolidayRangeShortLabel(dateKey = "") {
  const date = getDateFromDayKey(dateKey);
  if (!date) {return "";}
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric"
  });
}

function formatHolidayRangeSubtitle(dateKey = "", isHoliday = false) {
  const date = getDateFromDayKey(dateKey);
  if (!date) {return "";}
  const label = date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric"
  });
  return isHoliday ? `${label} · Holiday` : label;
}

function formatHolidayRangeCount(count) {
  const safeCount = Math.max(0, Number(count) || 0);
  return `${safeCount} day${safeCount === 1 ? "" : "s"} selected`;
}

export function buildHolidayDateRangeKeys(startDateKey = "", endDateKey = "", options = {}) {
  const range = normalizeDateRange(startDateKey, endDateKey);
  if (!range) {return [];}
  const keys = [];
  for (
    let day = new Date(range.start);
    day.getTime() <= range.end.getTime() && keys.length < CALENDAR_HOLIDAY_RANGE_MAX_DAYS;
    day = addCalendarDays(day, 1)
  ) {
    if (options.weekdaysOnly && !isWeekday(day)) {continue;}
    keys.push(getDayKey(day));
  }
  return keys;
}

function buildHolidayRangeSummary(startDateKey = "", endDateKey = "", options = {}) {
  const keys = buildHolidayDateRangeKeys(startDateKey, endDateKey, options);
  const range = normalizeDateRange(startDateKey, endDateKey);
  const startLabel = formatHolidayRangeShortLabel(getDayKey(range?.start || ""));
  const endLabel = formatHolidayRangeShortLabel(getDayKey(range?.end || ""));
  return {
    selectedKeys: keys,
    countLabel: formatHolidayRangeCount(keys.length),
    rangeLabel: startDateKey !== endDateKey && startLabel && endLabel ? `${startLabel} → ${endLabel}` : startLabel
  };
}

export function buildHolidayDateRangeUpdate(settings = {}, startDateKey = "", endDateKey = "", options = {}) {
  const holidayDateSet = new Set(normalizeHolidayDates(settings.holidayDates));
  const rangeKeys = buildHolidayDateRangeKeys(startDateKey, endDateKey);
  const selectedKeys = new Set(buildHolidayDateRangeKeys(startDateKey, endDateKey, options));
  if (options.action === "unmark") {
    selectedKeys.forEach((dateKey) => {
      holidayDateSet.delete(dateKey);
    });
  } else {
    if (options.weekdaysOnly) {
      rangeKeys.forEach((dateKey) => {
        if (!selectedKeys.has(dateKey)) {
          holidayDateSet.delete(dateKey);
        }
      });
    }
    selectedKeys.forEach((dateKey) => {
      holidayDateSet.add(dateKey);
    });
  }
  return {
    ...settings,
    holidayDates: [...holidayDateSet].sort()
  };
}

export async function persistHolidayDateRange(startDateKey, endDateKey, rangeOptions = {}, options = {}) {
  const {
    settings = {},
    saveSettingsFn,
    applySettingsFn,
    renderCalendarFn
  } = options;
  const nextSettings = buildHolidayDateRangeUpdate(settings, startDateKey, endDateKey, rangeOptions);
  await saveSettingsFn(nextSettings);
  applySettingsFn(nextSettings);
  renderCalendarFn();
}

function createHolidayRangeLabel(text, testId) {
  const label = document.createElement("span");
  label.className = "calendar-holiday-range-popover__label";
  label.id = testId;
  label.textContent = text;
  label.setAttribute("data-test-skedpal", testId);
  return label;
}

function createHolidayRangeDateInput({ id, label, value, testId }) {
  const field = document.createElement("div");
  field.className = "calendar-holiday-range-popover__field";
  field.setAttribute("data-test-skedpal", `${testId}-field`);
  field.appendChild(createHolidayRangeLabel(label, `${testId}-label`));
  const control = document.createElement("button");
  control.type = "button";
  control.className = "calendar-holiday-range-popover__date-control";
  control.setAttribute("aria-labelledby", `${testId}-label ${testId}-display`);
  control.dataset.holidayRangePicker = id;
  control.setAttribute("data-holiday-range-picker", id);
  control.setAttribute("data-test-skedpal", `${testId}-control`);
  const icon = document.createElement("span");
  icon.className = "calendar-holiday-range-popover__date-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = calendarIconSvg;
  icon.setAttribute("data-test-skedpal", `${testId}-icon`);
  control.appendChild(icon);
  const display = document.createElement("span");
  display.className = "calendar-holiday-range-popover__date-text";
  display.id = `${testId}-display`;
  display.textContent = formatHolidayRangeDateLabel(value);
  display.setAttribute("data-holiday-range-display", id);
  display.setAttribute("data-test-skedpal", `${testId}-display`);
  control.appendChild(display);
  const input = document.createElement("input");
  input.type = "text";
  input.className = "calendar-holiday-range-popover__date-input";
  input.value = value;
  input.readOnly = true;
  input.tabIndex = -1;
  input.setAttribute("value", value);
  input.setAttribute("data-date-picker", "true");
  input.setAttribute("data-holiday-range-input", id);
  input.setAttribute("data-test-skedpal", testId);
  field.appendChild(control);
  field.appendChild(input);
  return field;
}

function shouldDefaultHolidayRangeToWeekdaysOnly(dateKey = "") {
  const date = getDateFromDayKey(dateKey);
  return !date || isWeekday(date);
}

function createHolidayRangeWeekdaysOption(checked = true) {
  const label = document.createElement("label");
  label.className = "calendar-holiday-range-popover__checkbox";
  label.setAttribute("data-test-skedpal", "calendar-holiday-range-weekdays-label");
  const { control, input } = buildSwitchControl("calendar-holiday-range-weekdays", Boolean(checked));
  input.setAttribute("data-holiday-range-input", "weekdaysOnly");
  const title = document.createElement("span");
  title.textContent = "Weekdays only";
  title.setAttribute("data-test-skedpal", "calendar-holiday-range-weekdays-text");
  label.appendChild(title);
  label.appendChild(control);
  return label;
}

function createHolidayRangeAction(action, label, variant) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `btn ${variant} calendar-holiday-range-popover__action`;
  button.dataset.holidayRangeAction = action;
  button.setAttribute("data-holiday-range-action", action);
  button.setAttribute("data-test-skedpal", `calendar-holiday-range-${action}`);
  const text = document.createElement("span");
  text.textContent = label;
  text.setAttribute("data-test-skedpal", `calendar-holiday-range-${action}-text`);
  button.appendChild(text);
  return button;
}

function createHolidayRangeCloseButton() {
  const closeButton = buildIconButton({
    label: "Close holiday options",
    iconSvg: closeIconSvg,
    className: "modal-close-btn calendar-holiday-range-popover__close",
    dataset: { holidayRangeAction: "close" },
    testId: "calendar-holiday-range-close",
    iconTestId: "calendar-holiday-range-close-icon",
    labelTestId: "calendar-holiday-range-close-label"
  });
  closeButton.setAttribute("data-holiday-range-action", "close");
  return closeButton;
}

function buildHolidayRangePopoverHeader(dateKey, isHoliday) {
  const header = document.createElement("div");
  header.className = "calendar-holiday-range-popover__header";
  header.setAttribute("data-test-skedpal", "calendar-holiday-range-header");
  const titleWrap = document.createElement("div");
  titleWrap.className = "calendar-holiday-range-popover__title-wrap";
  titleWrap.setAttribute("data-test-skedpal", "calendar-holiday-range-title-wrap");
  const title = document.createElement("h3");
  title.className = "calendar-holiday-range-popover__title";
  title.textContent = "Holiday range";
  title.setAttribute("data-test-skedpal", "calendar-holiday-range-title");
  titleWrap.appendChild(title);
  const subtitle = document.createElement("p");
  subtitle.className = "calendar-holiday-range-popover__subtitle";
  subtitle.textContent = formatHolidayRangeSubtitle(dateKey, isHoliday);
  subtitle.setAttribute("data-test-skedpal", "calendar-holiday-range-subtitle");
  titleWrap.appendChild(subtitle);
  header.appendChild(titleWrap);
  header.appendChild(createHolidayRangeCloseButton());
  return header;
}

function buildHolidayRangeFields(dateKey) {
  const fields = document.createElement("div");
  fields.className = "calendar-holiday-range-popover__fields";
  fields.setAttribute("data-test-skedpal", "calendar-holiday-range-fields");
  fields.appendChild(createHolidayRangeDateInput({
    id: "start",
    label: "Start",
    value: dateKey,
    testId: "calendar-holiday-range-start"
  }));
  fields.appendChild(createHolidayRangeDateInput({
    id: "end",
    label: "End",
    value: dateKey,
    testId: "calendar-holiday-range-end"
  }));
  return fields;
}

function buildHolidayRangeSummaryNode(initialSummary) {
  const summary = document.createElement("div");
  summary.className = "calendar-holiday-range-popover__summary";
  summary.setAttribute("role", "status");
  summary.setAttribute("data-test-skedpal", "calendar-holiday-range-summary");
  const count = document.createElement("span");
  count.textContent = initialSummary.countLabel;
  count.setAttribute("data-holiday-range-summary", "count");
  count.setAttribute("data-test-skedpal", "calendar-holiday-range-summary-count");
  const rangeLabel = document.createElement("span");
  rangeLabel.textContent = initialSummary.rangeLabel;
  rangeLabel.setAttribute("data-holiday-range-summary", "range");
  rangeLabel.setAttribute("data-test-skedpal", "calendar-holiday-range-summary-range");
  summary.appendChild(count);
  summary.appendChild(rangeLabel);
  return summary;
}

function buildHolidayRangePopoverBody(dateKey) {
  const weekdaysOnly = shouldDefaultHolidayRangeToWeekdaysOnly(dateKey);
  const body = document.createElement("div");
  body.className = "calendar-holiday-range-popover__body";
  body.setAttribute("data-test-skedpal", "calendar-holiday-range-body");
  body.appendChild(buildHolidayRangeFields(dateKey));
  body.appendChild(buildHolidayRangeSummaryNode(buildHolidayRangeSummary(dateKey, dateKey, { weekdaysOnly })));
  body.appendChild(createHolidayRangeWeekdaysOption(weekdaysOnly));
  return body;
}

function buildHolidayRangePopoverFooter(showUnmark) {
  const footer = document.createElement("div");
  footer.className = "calendar-holiday-range-popover__footer";
  footer.setAttribute("data-test-skedpal", "calendar-holiday-range-footer");
  const actions = document.createElement("div");
  actions.className = "calendar-holiday-range-popover__actions";
  actions.setAttribute("data-test-skedpal", "calendar-holiday-range-actions");
  const unmark = createHolidayRangeAction("unmark", "Unmark range", "ghost");
  unmark.hidden = !showUnmark;
  actions.appendChild(unmark);
  actions.appendChild(createHolidayRangeAction("mark", "Mark range", "primary"));
  footer.appendChild(actions);
  return footer;
}

function configureHolidayRangePopover(popover) {
  popover.className = "calendar-holiday-range-popover";
  popover.dataset.holidayRangePopover = "true";
  popover.setAttribute("data-holiday-range-popover", "true");
  popover.setAttribute("data-test-skedpal", "calendar-holiday-range-popover");
  popover.setAttribute("role", "dialog");
  popover.setAttribute("aria-label", "Holiday range");
}

export function buildHolidayRangePopover(dateKey = "", settings = {}) {
  const isHoliday = normalizeHolidayDates(settings.holidayDates).includes(dateKey);
  const popover = document.createElement("div");
  configureHolidayRangePopover(popover);
  popover.appendChild(buildHolidayRangePopoverHeader(dateKey, isHoliday));
  popover.appendChild(buildHolidayRangePopoverBody(dateKey));
  popover.appendChild(buildHolidayRangePopoverFooter(isHoliday));
  return popover;
}

function closeHolidayRangePopovers(root) {
  root?.querySelectorAll?.('[data-holiday-range-popover="true"]')
    ?.forEach((popover) => popover.remove());
}

function findHolidayRangeRoot(trigger, options = {}) {
  return options.holidayRangeRoot || options.calendarGrid ||
    trigger?.closest?.('[data-test-skedpal="calendar-grid"]') || document;
}

function openHolidayRangePopover(trigger, dateKey, options = {}) {
  const header = trigger?.closest?.('[data-test-skedpal="calendar-day-header"]') || trigger?.parentElement;
  if (!header) {return false;}
  const root = findHolidayRangeRoot(trigger, options);
  const existing = header.querySelector?.('[data-holiday-range-popover="true"]');
  closeHolidayRangePopovers(root);
  if (existing) {return true;}
  holidayRangeSelectionStartDate = dateKey;
  header.appendChild(buildHolidayRangePopover(dateKey, options.settings || {}));
  return true;
}

function handleHolidayRangeShiftClick(dateKey, options = {}) {
  if (!holidayRangeSelectionStartDate || holidayRangeSelectionStartDate === dateKey) {return false;}
  persistHolidayDateRange(
    holidayRangeSelectionStartDate,
    dateKey,
    { action: "mark" },
    options
  ).catch(options.onError);
  holidayRangeSelectionStartDate = "";
  return true;
}

function getHolidayRangeInputValue(popover, id) {
  return popover?.querySelector?.(`[data-holiday-range-input="${id}"]`)?.value || "";
}

function isHolidayRangeWeekdaysOnly(popover) {
  return Boolean(popover?.querySelector?.('[data-holiday-range-input="weekdaysOnly"]')?.checked);
}

function syncHolidayRangePopoverSummary(popover, holidayDates) {
  if (!popover) {return false;}
  const startValue = getHolidayRangeInputValue(popover, "start");
  const endValue = getHolidayRangeInputValue(popover, "end");
  const summary = buildHolidayRangeSummary(startValue, endValue, {
    weekdaysOnly: isHolidayRangeWeekdaysOnly(popover)
  });
  const startDisplay = popover.querySelector?.('[data-holiday-range-display="start"]');
  const endDisplay = popover.querySelector?.('[data-holiday-range-display="end"]');
  const count = popover.querySelector?.('[data-holiday-range-summary="count"]');
  const range = popover.querySelector?.('[data-holiday-range-summary="range"]');
  const unmark = popover.querySelector?.('[data-holiday-range-action="unmark"]');
  if (startDisplay) {startDisplay.textContent = formatHolidayRangeDateLabel(startValue);}
  if (endDisplay) {endDisplay.textContent = formatHolidayRangeDateLabel(endValue);}
  if (count) {count.textContent = summary.countLabel;}
  if (range) {range.textContent = summary.rangeLabel;}
  if (unmark) {
    const markedDates = new Set(normalizeHolidayDates(holidayDates));
    unmark.hidden = !summary.selectedKeys.some((dateKey) => markedDates.has(dateKey));
  }
  return true;
}

export function handleHolidayRangeInputChange(event, settings = {}) {
  const target = event?.target?.closest?.("[data-holiday-range-input]");
  const popover = target?.closest?.('[data-holiday-range-popover="true"]');
  if (!target || !popover) {return false;}
  return syncHolidayRangePopoverSummary(popover, settings.holidayDates);
}

function openHolidayRangeDatePicker(input, options = {}) {
  if (!input) {return false;}
  const openPicker = options.openDatePickerForInputFn || openDatePickerForInput;
  if (openPicker(input)) {
    return true;
  }
  input.focus?.();
  return true;
}

function handleHolidayRangeDatePickerTarget(target, options = {}) {
  const picker = target?.closest?.("[data-holiday-range-picker]");
  const popover = picker?.closest?.('[data-holiday-range-popover="true"]');
  const id = picker?.dataset?.holidayRangePicker || "";
  if (!picker || !popover || !id) {return false;}
  const input = popover.querySelector?.(`[data-holiday-range-input="${id}"]`);
  return openHolidayRangeDatePicker(input, options);
}

export function handleHolidayRangePickerKeydown(event, options = {}) {
  const key = String(event?.key || "");
  if (key !== "Enter" && key !== " ") {return false;}
  if (!handleHolidayRangeDatePickerTarget(event?.target, options)) {return false;}
  event.preventDefault?.();
  event.stopPropagation?.();
  return true;
}

function handleHolidayRangeAction(actionButton, options = {}) {
  const action = actionButton?.dataset?.holidayRangeAction || "";
  const popover = actionButton?.closest?.('[data-holiday-range-popover="true"]');
  if (!action || !popover) {return false;}
  if (action === "close") {
    popover.remove();
    return true;
  }
  persistHolidayDateRange(
    getHolidayRangeInputValue(popover, "start"),
    getHolidayRangeInputValue(popover, "end"),
    {
      action,
      weekdaysOnly: isHolidayRangeWeekdaysOnly(popover)
    },
    options
  ).catch(options.onError);
  return true;
}

export function handleHolidayToggleClick(event, options = {}) {
  if (handleHolidayRangeDatePickerTarget(event?.target, options)) {
    event.stopPropagation?.();
    return true;
  }
  const actionTarget = event?.target?.closest?.("[data-holiday-range-action]");
  if (actionTarget) {
    event.preventDefault?.();
    event.stopPropagation?.();
    return handleHolidayRangeAction(actionTarget, options);
  }
  const trigger = event?.target?.closest?.("[data-holiday-range-trigger]");
  const dateKey = trigger?.dataset?.holidayRangeTrigger || "";
  if (dateKey) {
    event.preventDefault?.();
    event.stopPropagation?.();
    if (event?.shiftKey && handleHolidayRangeShiftClick(dateKey, options)) {
      return true;
    }
    return openHolidayRangePopover(trigger, dateKey, options);
  }
  if (event?.target?.closest?.('[data-holiday-range-popover="true"]')) {
    return true;
  }
  return false;
}
