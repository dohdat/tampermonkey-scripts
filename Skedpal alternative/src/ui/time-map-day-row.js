import {
  dayOptions,
  duplicateIconSvg,
  plusIconSvg,
  TIMEMAP_DUPLICATE_DAY_PRESETS,
  TIMEMAP_DUPLICATE_APPLY_LABEL,
  TIMEMAP_DUPLICATE_BUTTON_LABEL,
  TIMEMAP_DUPLICATE_CANCEL_LABEL,
  TIMEMAP_DUPLICATE_PICKER_LABEL
} from "./constants.js";
import { createTimeline } from "./time-map-timeline.js";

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
  text.textContent = label;
  text.setAttribute("data-test-skedpal", `timemap-day-${actionName}-label`);

  button.appendChild(icon);
  button.appendChild(text);
  return button;
}

function createDayLabel(day) {
  const label = document.createElement("span");
  label.className = "timemap-day-label";
  label.textContent = dayOptions.find((opt) => opt.value === Number(day))?.label || String(day);
  label.setAttribute("data-test-skedpal", "timemap-day-label");
  return label;
}

function createDayActions(day) {
  const actions = document.createElement("div");
  actions.className = "timemap-day-footer";
  actions.setAttribute("data-test-skedpal", "timemap-day-actions");

  const addBlockBtn = createInlineActionButton({
    actionName: "block-add",
    label: "Add time range",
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

function createDuplicateDayPicker(day) {
  const picker = document.createElement("div");
  picker.className = "timemap-day-duplicate-picker";
  picker.hidden = true;
  picker.setAttribute("aria-hidden", "true");
  picker.setAttribute("data-day-duplicate-picker", "true");
  picker.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker");

  const label = document.createElement("span");
  label.className = "timemap-day-duplicate-picker__label";
  label.textContent = TIMEMAP_DUPLICATE_PICKER_LABEL;
  label.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-label");
  picker.appendChild(label);

  const presets = document.createElement("div");
  presets.className = "timemap-day-duplicate-picker__presets";
  presets.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-presets");
  TIMEMAP_DUPLICATE_DAY_PRESETS.forEach((preset) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "timemap-day-duplicate-picker__preset";
    button.textContent = preset.label;
    button.dataset.duplicateDayPreset = preset.days.join(",");
    button.dataset.selected = "false";
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", `Select ${preset.label}`);
    button.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-preset");
    presets.appendChild(button);
  });
  picker.appendChild(presets);

  const options = document.createElement("div");
  options.className = "timemap-day-duplicate-picker__days";
  options.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-days");
  dayOptions.forEach((option) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "timemap-day-duplicate-picker__day";
    button.textContent = option.label;
    button.dataset.duplicateTargetDay = String(option.value);
    button.dataset.selected = "true";
    button.setAttribute("aria-pressed", "true");
    button.setAttribute("aria-label", `Duplicate to ${option.label}`);
    button.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-day");
    if (Number(option.value) === Number(day)) {
      button.dataset.sourceDay = "true";
    }
    options.appendChild(button);
  });
  picker.appendChild(options);

  const applyButton = document.createElement("button");
  applyButton.type = "button";
  applyButton.className = "timemap-day-duplicate-picker__apply";
  applyButton.textContent = TIMEMAP_DUPLICATE_APPLY_LABEL;
  applyButton.setAttribute("data-day-duplicate-apply", "true");
  applyButton.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-apply");

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.className = "timemap-day-duplicate-picker__cancel";
  cancelButton.textContent = TIMEMAP_DUPLICATE_CANCEL_LABEL;
  cancelButton.setAttribute("data-day-duplicate-cancel", "true");
  cancelButton.setAttribute("data-test-skedpal", "timemap-day-duplicate-picker-cancel");

  picker.appendChild(applyButton);
  picker.appendChild(cancelButton);
  return picker;
}

function createDayBody(day, blocks) {
  const body = document.createElement("div");
  body.className = "timemap-day-body";
  body.setAttribute("data-test-skedpal", "timemap-day-body");
  body.appendChild(createTimeline(day, blocks));
  body.appendChild(createDayActions(day));
  return body;
}

function createDayLayout(day, blocks) {
  const layout = document.createElement("div");
  layout.className = "timemap-day-layout";
  layout.setAttribute("data-test-skedpal", "timemap-day-header");
  const label = createDayLabel(day);
  const body = createDayBody(day, blocks);
  layout.appendChild(label);
  layout.appendChild(body);
  return layout;
}

export function createTimeMapDayRow(day, blocks = []) {
  const row = document.createElement("div");
  row.dataset.dayRow = String(day);
  row.className = "timemap-day-row";
  row.setAttribute("data-test-skedpal", "timemap-day-row");
  row.appendChild(createDayLayout(day, blocks));
  return row;
}
