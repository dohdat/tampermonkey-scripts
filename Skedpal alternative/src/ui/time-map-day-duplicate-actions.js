import { TIMEMAP_DUPLICATE_APPLY_LABEL, TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX } from "./constants.js";

function getSelectedDuplicateTargetDays(picker) {
  return [...(picker?.querySelectorAll?.("[data-duplicate-target-day]") || [])]
    .filter((button) => button?.dataset?.selected === "true" && button?.dataset?.sourceDay !== "true")
    .map((button) => Number(button.dataset.duplicateTargetDay))
    .filter((day) => Number.isFinite(day));
}

function getDuplicateDaySourceDay(picker) {
  const sourceButton = picker?.querySelector?.("[data-source-day=\"true\"]");
  const sourceDay = Number(sourceButton?.dataset?.duplicateTargetDay);
  return Number.isFinite(sourceDay) ? sourceDay : null;
}

function getDuplicateDaySelectablePresetDays(button) {
  const picker = button?.closest?.("[data-day-duplicate-picker]");
  const sourceDay = getDuplicateDaySourceDay(picker);
  return getDuplicateDayPresetDays(button).filter((day) => day !== sourceDay);
}

function updateDuplicateApplyLabel(picker) {
  const applyButton = picker?.querySelector?.("[data-day-duplicate-apply]");
  if (!applyButton) {return;}
  const count = getSelectedDuplicateTargetDays(picker).length;
  applyButton.textContent = `${TIMEMAP_DUPLICATE_APPLY_LABEL} ${count} day${count === 1 ? "" : "s"}`;
  applyButton.disabled = count === 0;
  applyButton.setAttribute("aria-disabled", count === 0 ? "true" : "false");
}

function closeDuplicateDayPicker(picker) {
  if (!picker) {return;}
  picker.classList?.remove?.("timemap-day-duplicate-picker--above");
  picker.hidden = true;
  picker.setAttribute("aria-hidden", "true");
}

function closeOtherDuplicateDayPickers(rows, activePicker) {
  rows?.querySelectorAll?.("[data-day-duplicate-picker]")?.forEach((picker) => {
    if (picker !== activePicker) {
      closeDuplicateDayPicker(picker);
    }
  });
}

function closeAllDuplicateDayPickers(rows) {
  rows?.querySelectorAll?.("[data-day-duplicate-picker]")?.forEach(closeDuplicateDayPicker);
}

function isDuplicateDayPickerClick(target) {
  return Boolean(
    target?.closest?.("[data-day-duplicate-picker]")
    || target?.closest?.("[data-day-duplicate]")
  );
}

function getDuplicatePickerViewportBottom() {
  const viewportHeight = typeof window !== "undefined" ? Number(window.innerHeight) : 0;
  const documentHeight = typeof document !== "undefined"
    ? Number(document.documentElement?.clientHeight)
    : 0;
  return viewportHeight || documentHeight || 0;
}

function getDuplicatePickerNodeStyle(node) {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return null;
  }
  return window.getComputedStyle(node);
}

function isDuplicatePickerClippingNode(node) {
  const style = getDuplicatePickerNodeStyle(node);
  const overflowY = `${style?.overflowY || ""} ${style?.overflow || ""}`;
  return /(auto|scroll|hidden|clip)/u.test(overflowY)
    && typeof node?.getBoundingClientRect === "function";
}

function getDuplicatePickerBoundaryRect(picker) {
  let node = picker?.parentElement || picker?.parentNode;
  const body = typeof document !== "undefined" ? document.body : null;
  while (node && node !== body) {
    if (isDuplicatePickerClippingNode(node)) {
      return node.getBoundingClientRect();
    }
    node = node.parentElement || node.parentNode;
  }
  return { top: 0, bottom: getDuplicatePickerViewportBottom() };
}

function getDuplicatePickerBoundaryTop(boundaryRect) {
  const top = Number(boundaryRect?.top);
  return Number.isFinite(top) ? top : 0;
}

function syncDuplicatePickerPlacement(picker) {
  if (typeof picker?.getBoundingClientRect !== "function") {return;}
  picker.classList?.remove?.("timemap-day-duplicate-picker--above");
  const pickerRect = picker.getBoundingClientRect();
  const boundaryRect = getDuplicatePickerBoundaryRect(picker);
  const boundaryBottom = Number(boundaryRect?.bottom) || getDuplicatePickerViewportBottom();
  if (pickerRect.bottom > boundaryBottom - TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX) {
    picker.classList?.add?.("timemap-day-duplicate-picker--above");
    const flippedRect = picker.getBoundingClientRect();
    const boundaryTop = getDuplicatePickerBoundaryTop(boundaryRect);
    const flippedTop = Number(flippedRect?.top);
    if (
      Number.isFinite(flippedTop)
      && flippedTop < boundaryTop + TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX
    ) {
      picker.classList?.remove?.("timemap-day-duplicate-picker--above");
    }
  }
}

function toggleDuplicateDayPicker(button, rows) {
  const dayRow = button?.closest?.("[data-day-row]");
  const picker = dayRow?.querySelector?.("[data-day-duplicate-picker]");
  if (!picker) {return;}
  const willOpen = Boolean(picker.hidden);
  if (!willOpen) {
    closeDuplicateDayPicker(picker);
    return;
  }
  closeOtherDuplicateDayPickers(rows, picker);
  picker.hidden = false;
  picker.setAttribute("aria-hidden", "false");
  updateDuplicateApplyLabel(picker);
  syncDuplicatePickerPlacement(picker);
}

function handleDuplicateTargetDayClick(button) {
  if (button?.dataset?.sourceDay === "true") {return;}
  const nextSelected = button?.dataset?.selected !== "true";
  button.dataset.selected = nextSelected ? "true" : "false";
  button.setAttribute("aria-pressed", nextSelected ? "true" : "false");
}

function getDuplicateDayPresetDays(button) {
  return String(button?.dataset?.duplicateDayPreset || "")
    .split(",")
    .map((value) => Number(value))
    .filter((day) => Number.isFinite(day));
}

function isDuplicateDayPresetMode(picker) {
  return picker?.dataset?.duplicatePresetMode === "true";
}

function setDuplicateDayPresetButtonState(button, selectedDays, presetMode) {
  const presetDays = getDuplicateDaySelectablePresetDays(button);
  const isSelected = Boolean(presetMode)
    && presetDays.length > 0
    && presetDays.every((day) => selectedDays.has(day));
  button.dataset.selected = isSelected ? "true" : "false";
  button.setAttribute("aria-pressed", isSelected ? "true" : "false");
}

function updateDuplicateDayPresetSelections(picker) {
  const selectedDays = new Set(getSelectedDuplicateTargetDays(picker));
  const presetMode = isDuplicateDayPresetMode(picker);
  picker?.querySelectorAll?.("[data-duplicate-day-preset]")?.forEach((button) => {
    setDuplicateDayPresetButtonState(button, selectedDays, presetMode);
  });
  updateDuplicateApplyLabel(picker);
}

function setDuplicateTargetDaySelections(picker, days) {
  const selectedDays = new Set(days);
  picker?.querySelectorAll?.("[data-duplicate-target-day]")?.forEach((button) => {
    const isSelected = button.dataset.sourceDay !== "true"
      && selectedDays.has(Number(button.dataset.duplicateTargetDay));
    button.dataset.selected = isSelected ? "true" : "false";
    button.setAttribute("aria-pressed", isSelected ? "true" : "false");
  });
  updateDuplicateDayPresetSelections(picker);
}

function handleDuplicateDayPresetClick(button) {
  const picker = button?.closest?.("[data-day-duplicate-picker]");
  const presetDays = getDuplicateDaySelectablePresetDays(button);
  const selectedDays = isDuplicateDayPresetMode(picker)
    ? new Set(getSelectedDuplicateTargetDays(picker))
    : new Set();
  const presetIsSelected = presetDays.every((day) => selectedDays.has(day));
  if (presetIsSelected) {
    presetDays.forEach((day) => selectedDays.delete(day));
  } else {
    presetDays.forEach((day) => selectedDays.add(day));
  }
  if (picker?.dataset) {
    picker.dataset.duplicatePresetMode = "true";
  }
  setDuplicateTargetDaySelections(picker, selectedDays);
}

function applyDuplicateDaySelection(button, applySelection) {
  if (button?.disabled || button?.getAttribute?.("aria-disabled") === "true") {return;}
  const picker = button?.closest?.("[data-day-duplicate-picker]");
  const dayRow = button?.closest?.("[data-day-row]");
  const didApply = applySelection?.({
    dayRow,
    picker,
    selectedDays: getSelectedDuplicateTargetDays(picker)
  });
  if (didApply) {
    closeDuplicateDayPicker(picker);
  }
}

export function handleDuplicateDayPickerClick(target, rows, applySelection) {
  const duplicateDayPresetBtn = target?.closest?.("[data-duplicate-day-preset]");
  if (duplicateDayPresetBtn) {
    handleDuplicateDayPresetClick(duplicateDayPresetBtn);
    return true;
  }
  const duplicateTargetDayBtn = target?.closest?.("[data-duplicate-target-day]");
  if (duplicateTargetDayBtn) {
    handleDuplicateTargetDayClick(duplicateTargetDayBtn);
    updateDuplicateDayPresetSelections(duplicateTargetDayBtn.closest?.("[data-day-duplicate-picker]"));
    return true;
  }
  const duplicateApplyBtn = target?.closest?.("[data-day-duplicate-apply]");
  if (duplicateApplyBtn) {
    applyDuplicateDaySelection(duplicateApplyBtn, applySelection);
    return true;
  }
  const duplicateCancelBtn = target?.closest?.("[data-day-duplicate-cancel]");
  if (duplicateCancelBtn) {
    closeDuplicateDayPicker(duplicateCancelBtn.closest?.("[data-day-duplicate-picker]"));
    return true;
  }
  const duplicateDayBtn = target?.closest?.("[data-day-duplicate]");
  if (!duplicateDayBtn) {return false;}
  toggleDuplicateDayPicker(duplicateDayBtn, rows);
  return true;
}

export function setupDuplicateDayPickerOutsideDismiss(rows, cleanupFns = []) {
  if (!rows || typeof document === "undefined") {return () => {};}
  function handleDuplicateDayPickerDocumentClick(event) {
    if (isDuplicateDayPickerClick(event?.target)) {return;}
    closeAllDuplicateDayPickers(rows);
  }
  document.addEventListener("click", handleDuplicateDayPickerDocumentClick);
  const cleanup = () =>
    document.removeEventListener("click", handleDuplicateDayPickerDocumentClick);
  cleanupFns.push(cleanup);
  return cleanup;
}
