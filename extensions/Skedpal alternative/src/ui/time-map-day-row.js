import {
  dayOptions,
  duplicateIconSvg,
  plusIconSvg,
  TIMEMAP_DUPLICATE_APPLY_LABEL,
  TIMEMAP_DUPLICATE_BUTTON_LABEL,
  TIMEMAP_DUPLICATE_CANCEL_LABEL,
  TIMEMAP_DUPLICATE_PICKER_LABEL,
  TIMEMAP_DUPLICATE_PICKER_SUBTITLE_PREFIX,
  TIME_MAP_RANGE_COMMAND_LABELS
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { createTimeline } from "./time-map-timeline.js";
import { createTimeMapRangePicker, syncTimeMapRangeState } from "./time-map-range-picker.js";
import {
  createWeekdayPresetPicker,
  getWeekdayPresetForDay
} from "./weekday-preset-picker.js";

function getDayOptionLabel(day) {
  return dayOptions.find((opt) => opt.value === Number(day))?.label || String(day);
}

function createInlineActionButton({ actionName, label, iconSvg, testId }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "timemap-day-inline-action";
  button.setAttribute("aria-label", label);
  button.setAttribute("data-test-skedpal", testId || `timemap-day-${actionName}`);
  button.setAttribute(`data-day-${actionName}`, "true");

  const icon = document.createElement("span");
  icon.className = "pointer-events-none timemap-day-inline-action__icon";
  icon.setAttribute("data-test-skedpal", `timemap-day-${actionName}-icon`);
  icon.innerHTML = iconSvg;

  const text = document.createElement("span");
  text.className = "sr-only";
  text.textContent = label;
  text.setAttribute("data-test-skedpal", `timemap-day-${actionName}-label`);

  button.appendChild(icon);
  button.appendChild(text);
  return button;
}

function createDayLabel(day) {
  const label = document.createElement("span");
  label.className = "timemap-day-label";
  label.textContent = getDayOptionLabel(day);
  label.setAttribute("data-test-skedpal", "timemap-day-label");
  return label;
}

function createDayActions(day) {
  const actions = document.createElement("div");
  actions.className = "timemap-day-footer";
  actions.setAttribute("data-test-skedpal", "timemap-day-actions");

  const addBlockBtn = createInlineActionButton({
    actionName: "block-add",
    label: TIME_MAP_RANGE_COMMAND_LABELS.add,
    iconSvg: plusIconSvg,
    testId: "timemap-block-add"
  });
  addBlockBtn.dataset.day = String(day);
  addBlockBtn.setAttribute("data-block-add", "true");

  const duplicateDayBtn = createInlineActionButton({
    actionName: "duplicate",
    label: TIMEMAP_DUPLICATE_BUTTON_LABEL,
    iconSvg: duplicateIconSvg
  });
  duplicateDayBtn.dataset.day = String(day);

  const duplicatePicker = createDuplicateDayPicker(day);

  actions.appendChild(addBlockBtn);
  actions.appendChild(duplicateDayBtn);
  actions.appendChild(duplicatePicker);
  return actions;
}

function createDuplicateDayPickerHeader(day) {
  const header = document.createElement("div");
  header.className = "timemap-day-duplicate-picker__header";
  header.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-header");

  const heading = document.createElement("div");
  heading.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-heading");
  const label = document.createElement("span");
  label.className = "timemap-day-duplicate-picker__label";
  label.textContent = TIMEMAP_DUPLICATE_PICKER_LABEL;
  label.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-label");
  heading.appendChild(label);

  const subtitle = document.createElement("span");
  subtitle.className = "timemap-day-duplicate-picker__subtitle";
  subtitle.textContent = `${TIMEMAP_DUPLICATE_PICKER_SUBTITLE_PREFIX} ${getDayOptionLabel(day)}`;
  subtitle.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-subtitle");
  heading.appendChild(subtitle);
  header.appendChild(heading);

  const cancelButton = buildIconButton({
    label: TIMEMAP_DUPLICATE_CANCEL_LABEL,
    preset: "dialogClose",
    testId: "timemap-day-duplicate-picker-cancel",
    iconTestId: "timemap-day-duplicate-picker-cancel-icon",
    labelTestId: "timemap-day-duplicate-picker-cancel-label"
  });
  cancelButton.setAttribute("data-day-duplicate-cancel", "true");
  header.appendChild(cancelButton);
  return header;
}

function createDuplicateDayPicker(day) {
  const sourceDay = Number(day);
  const defaultPreset = getWeekdayPresetForDay(sourceDay);
  const defaultTargetDays = new Set((defaultPreset?.days || [])
    .filter((presetDay) => Number(presetDay) !== sourceDay));
  const picker = document.createElement("div");
  picker.className = "timemap-day-duplicate-picker";
  picker.hidden = true;
  picker.dataset.duplicatePresetMode = "true";
  picker.setAttribute("aria-hidden", "true");
  picker.setAttribute("data-day-duplicate-picker", "true");
  picker.setAttribute("data-skedpal-tooltip-ignore", "true");
  picker.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker");

  picker.appendChild(createDuplicateDayPickerHeader(day));

  picker.appendChild(createWeekdayPresetPicker({
    className: "timemap-day-duplicate-picker__presets",
    testId: "timemap-day-duplicate-picker-presets",
    buttonClassName: "timemap-day-duplicate-picker__preset",
    buttonTestId: "timemap-day-duplicate-picker-preset",
    presetDataset: "duplicateDayPreset",
    selectedDays: defaultTargetDays,
    excludedDays: [sourceDay],
    ariaLabel: (label) => `Select ${label}`
  }));

  const options = document.createElement("div");
  options.className = "timemap-day-duplicate-picker__days";
  options.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-days");
  options.setAttribute("role", "group");
  options.setAttribute("aria-label", "Destination days");
  dayOptions.forEach((option) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "timemap-day-duplicate-picker__day";
    button.textContent = option.label;
    button.dataset.duplicateTargetDay = String(option.value);
    const isSourceDay = Number(option.value) === sourceDay;
    const isSelected = defaultTargetDays.has(Number(option.value));
    button.dataset.selected = isSelected ? "true" : "false";
    button.setAttribute("aria-pressed", isSelected ? "true" : "false");
    button.setAttribute("aria-label", isSourceDay ? `${option.label}, source day` : `Copy to ${option.label}`);
    button.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-day");
    if (isSourceDay) {
      button.dataset.sourceDay = "true";
      button.disabled = true;
      button.setAttribute("aria-disabled", "true");
    }
    options.appendChild(button);
  });
  picker.appendChild(options);

  const applyButton = document.createElement("button");
  applyButton.type = "button";
  applyButton.className = "btn primary";
  applyButton.textContent = `${TIMEMAP_DUPLICATE_APPLY_LABEL} ${defaultTargetDays.size} day${defaultTargetDays.size === 1 ? "" : "s"}`;
  applyButton.disabled = defaultTargetDays.size === 0;
  applyButton.setAttribute("aria-disabled", defaultTargetDays.size === 0 ? "true" : "false");
  applyButton.setAttribute("data-day-duplicate-apply", "true");
  applyButton.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-apply");

  const footer = document.createElement("div");
  footer.className = "task-modal__actions timemap-day-duplicate-picker__footer";
  footer.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-footer");
  footer.appendChild(applyButton);
  picker.appendChild(footer);
  return picker;
}

function createDayBody(day, blocks, options = {}) {
  const body = document.createElement("div");
  body.className = "timemap-day-body";
  body.setAttribute("data-test-skedpal", "timemap-day-body");
  const timeline = createTimeline(day, blocks, {
    rowActions: [...createDayActions(day).children],
    allowTitleOverride: Boolean(options.allowTitleOverride),
    removeWholeDay: options.removeWholeDay
  });
  body.appendChild(timeline);
  body.appendChild(createTimeMapRangePicker());
  syncTimeMapRangeState(timeline);
  return body;
}

function createDayLayout(day, blocks, options = {}) {
  const layout = document.createElement("div");
  layout.className = "timemap-day-layout";
  layout.setAttribute("data-test-skedpal", "timemap-day-header");
  const label = createDayLabel(day);
  const body = createDayBody(day, blocks, options);
  layout.appendChild(label);
  layout.appendChild(body);
  return layout;
}

export function createTimeMapDayRow(day, blocks = [], options = {}) {
  const row = document.createElement("div");
  row.dataset.dayRow = String(day);
  if (options.allowTitleOverride) {
    row.dataset.allowTitleOverride = "true";
  }
  if (options.removeWholeDay) {
    row.dataset.removeWholeDay = "true";
  }
  row.className = "timemap-day-row";
  row.setAttribute("data-test-skedpal", "timemap-day-row");
  row.appendChild(createDayLayout(day, blocks, options));
  return row;
}
