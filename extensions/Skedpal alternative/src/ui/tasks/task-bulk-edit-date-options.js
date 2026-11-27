import { ONE, TASK_DATE_QUICK_OPTIONS, TWO } from "../constants.js";
import { openDatePickerForInput } from "../date-picker.js";
import {
  BULK_EDIT_DATE_MODE_CLEAR,
  BULK_EDIT_DATE_MODE_KEEP,
  BULK_EDIT_DATE_MODE_SET,
  getBulkEditDateMode,
  setBulkEditDateMode,
  syncBulkEditDateField
} from "./task-bulk-edit-form.js";

function isBulkEditDateFieldKey(key = "") {
  return key === "deadline" || key === "startFrom";
}

function formatBulkEditLocalDateInput(date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + ONE}`.padStart(TWO, "0");
  const day = `${date.getDate()}`.padStart(TWO, "0");
  return `${year}-${month}-${day}`;
}

function buildBulkEditDateQuickInputValue(offsetDays) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return formatBulkEditLocalDateInput(date);
}

function getBulkEditDateInputKey(value = "") {
  const text = String(value || "").trim();
  const match = text.match(/^\d{4}-\d{2}-\d{2}/);
  if (match) {return match[0];}
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? "" : formatBulkEditLocalDateInput(date);
}

function prepareBulkEditDatePickerInput(input) {
  if (!input?.dataset) {return;}
  input.dataset.datePicker = "true";
  input.dataset.datePickerManual = "true";
}

function handleBulkEditCustomDateClick(nodes, custom, fieldDefs, callbacks = {}) {
  if (!custom) {return false;}
  const def = fieldDefs.find((candidate) => candidate.key === custom.dataset.bulkEditDateCustom);
  const input = def ? nodes?.[def.inputKey] : null;
  if (!input) {return false;}
  prepareBulkEditDatePickerInput(input);
  const openPicker = callbacks.openDatePickerForInput || openDatePickerForInput;
  if (openPicker(input)) {
    callbacks.onCustomSelect?.();
    return true;
  }
  input.focus?.({ preventScroll: true });
  return true;
}

function getBulkEditDateOptionKey(input, option) {
  if (option.offsetDays === null) {
    return getBulkEditDateMode(input) === BULK_EDIT_DATE_MODE_CLEAR ? "clear" : "";
  }
  if (getBulkEditDateMode(input) !== BULK_EDIT_DATE_MODE_SET) {return "";}
  const currentKey = getBulkEditDateInputKey(input?.value || "");
  const optionKey = buildBulkEditDateQuickInputValue(option.offsetDays);
  return currentKey && currentKey === optionKey ? String(option.offsetDays) : "";
}

export function syncBulkEditDateQuickOptions(nodes, def, panel) {
  if (!isBulkEditDateFieldKey(def?.key)) {return;}
  const input = nodes?.[def.inputKey];
  const list = panel?.querySelector?.(`[data-test-skedpal="${def.triggerTestId}-quick-options"]`);
  if (!input || !list) {return;}
  Array.from(list.querySelectorAll?.("[data-bulk-edit-date-option]") || []).forEach((button) => {
    const optionValue = button.dataset?.bulkEditDateOptionValue || "";
    const isActive = TASK_DATE_QUICK_OPTIONS.some((option) => (
      optionValue === getBulkEditDateOptionKey(input, option)
    ));
    button.setAttribute?.("aria-pressed", isActive ? "true" : "false");
  });
  list.querySelector?.("[data-bulk-edit-date-custom]")?.setAttribute?.("aria-pressed", "false");
}

export function ensureBulkEditDateQuickOptions(nodes, def, field) {
  if (!isBulkEditDateFieldKey(def?.key)) {return;}
  field.classList?.add?.("task-bulk-edit-date-backing-field");
  if (field.parentNode?.querySelector?.(`[data-test-skedpal="${def.triggerTestId}-quick-options"]`)) {return;}
  const list = document.createElement("div");
  list.className = "task-bulk-edit-select-list task-bulk-edit-date-options";
  list.setAttribute("data-bulk-edit-date-options", def.key);
  list.setAttribute("data-test-skedpal", `${def.triggerTestId}-quick-options`);
  TASK_DATE_QUICK_OPTIONS.forEach((option) => {
    const optionValue = option.offsetDays === null ? "clear" : String(option.offsetDays);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "task-bulk-edit-select-option task-bulk-edit-date-option";
    button.textContent = option.label;
    button.setAttribute("aria-label", option.label);
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("data-bulk-edit-date-option", def.key);
    button.setAttribute("data-bulk-edit-date-option-value", optionValue);
    button.setAttribute("data-test-skedpal", `${def.triggerTestId}-option-${optionValue}`);
    list.appendChild(button);
  });
  const customButton = document.createElement("button");
  customButton.type = "button";
  customButton.className = "task-bulk-edit-select-option task-bulk-edit-date-option";
  customButton.textContent = "Custom...";
  customButton.setAttribute("aria-label", "Custom date");
  customButton.setAttribute("aria-pressed", "false");
  customButton.setAttribute("data-bulk-edit-date-custom", def.key);
  customButton.setAttribute("data-test-skedpal", `${def.triggerTestId}-option-custom`);
  list.appendChild(customButton);
  field.parentNode?.insertBefore?.(list, field);
  syncBulkEditDateQuickOptions(nodes, def, field.parentNode);
}

export function handleBulkEditDateQuickOptionClick(nodes, event, fieldDefs, callbacks = {}) {
  const option = event?.target?.closest?.("[data-bulk-edit-date-option]");
  if (option) {
    const def = fieldDefs.find((candidate) => candidate.key === option.dataset.bulkEditDateOption);
    const input = def ? nodes?.[def.inputKey] : null;
    const clearBtn = def?.key === "deadline" ? nodes?.deadlineClearBtn : nodes?.startFromClearBtn;
    if (!input) {return false;}
    const optionValue = option.dataset.bulkEditDateOptionValue || "";
    if (optionValue === "clear") {
      input.value = "";
      setBulkEditDateMode(input, BULK_EDIT_DATE_MODE_CLEAR);
    } else {
      input.value = buildBulkEditDateQuickInputValue(Number(optionValue));
      setBulkEditDateMode(input, BULK_EDIT_DATE_MODE_SET);
    }
    syncBulkEditDateField(input, clearBtn);
    callbacks.onQuickSelect?.();
    return true;
  }
  const custom = event?.target?.closest?.("[data-bulk-edit-date-custom]");
  return handleBulkEditCustomDateClick(nodes, custom, fieldDefs, callbacks);
}

export function syncBulkEditDateInputChange(input, clearBtn, onChange) {
  if (!input) {return;}
  const hasValue = Boolean((input.value || "").trim());
  setBulkEditDateMode(input, hasValue ? BULK_EDIT_DATE_MODE_SET : BULK_EDIT_DATE_MODE_KEEP);
  syncBulkEditDateField(input, clearBtn);
  onChange?.();
}

export function syncBulkEditDateClearClick(input, clearBtn, onChange) {
  if (!input) {return;}
  input.value = "";
  setBulkEditDateMode(input, BULK_EDIT_DATE_MODE_CLEAR);
  syncBulkEditDateField(input, clearBtn);
  onChange?.();
  input.focus({ preventScroll: true });
}
