import {
  formatShortDateLabel,
  toDateInputValue
} from "./date-picker-utils.js";
import { isIndefiniteQuickPickValue } from "./date-picker-custom-options.js";

function isSameQuickOptionDate(a, b) {
  if (!a || !b) {return false;}
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function createQuickOption(option, selected = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "date-picker-quick-option";
  button.setAttribute("data-date-picker-quick", option.value || toDateInputValue(option.date));
  button.setAttribute("data-test-skedpal", "date-picker-quick-option");
  button.setAttribute("aria-selected", selected ? "true" : "false");

  const label = document.createElement("span");
  label.className = "date-picker-quick-label";
  label.setAttribute("data-test-skedpal", "date-picker-quick-label");
  label.textContent = option.label;

  const meta = document.createElement("span");
  meta.className = "date-picker-quick-date";
  meta.setAttribute("data-test-skedpal", "date-picker-quick-date");
  meta.textContent = option.metaLabel || formatShortDateLabel(option.date);

  button.appendChild(label);
  button.appendChild(meta);
  return button;
}

export function isQuickOptionSelected(option, state) {
  if (isIndefiniteQuickPickValue(state, state.selectedValue)) {
    return option?.value === state.selectedValue;
  }
  if (option?.value && option.value === state.selectedValue) {return true;}
  if (!option?.date || !state.selectedDate) {return false;}
  return isSameQuickOptionDate(option.date, state.selectedDate);
}
