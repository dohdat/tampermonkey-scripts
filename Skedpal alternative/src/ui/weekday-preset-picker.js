import { TIMEMAP_DUPLICATE_DAY_PRESETS } from "./constants.js";

function setPresetButtonSelection(button, isSelected) {
  button.dataset.selected = isSelected ? "true" : "false";
  button.setAttribute("aria-pressed", button.dataset.selected);
}

export function parseWeekdayPresetDays(value) {
  return String(value || "")
    .split(",")
    .filter((day) => day.trim() !== "")
    .map((day) => Number(day))
    .filter((day) => Number.isFinite(day));
}

export function getWeekdayPresetForDay(day) {
  return TIMEMAP_DUPLICATE_DAY_PRESETS.find((preset) => preset.days.includes(Number(day))) ||
    TIMEMAP_DUPLICATE_DAY_PRESETS[0];
}

export function createWeekdayPresetPicker({
  className,
  testId,
  buttonClassName,
  buttonTestId,
  presetDataset,
  selectedDays = [],
  excludedDays = [],
  ariaLabel
}) {
  const selected = new Set(selectedDays);
  const excluded = new Set(excludedDays);
  const presets = document.createElement("div");
  presets.className = className;
  presets.setAttribute("data-test-skedpal", testId);
  TIMEMAP_DUPLICATE_DAY_PRESETS.forEach((preset) => {
    const button = document.createElement("button");
    const selectableDays = preset.days.filter((day) => !excluded.has(day));
    const isSelected = selectableDays.length > 0 && selectableDays.every((day) => selected.has(day));
    button.type = "button";
    button.className = buttonClassName;
    button.textContent = preset.label;
    button.dataset[presetDataset] = preset.days.join(",");
    setPresetButtonSelection(button, isSelected);
    button.setAttribute("aria-label", ariaLabel(preset.label));
    button.setAttribute("data-test-skedpal", buttonTestId);
    presets.appendChild(button);
  });
  return presets;
}
