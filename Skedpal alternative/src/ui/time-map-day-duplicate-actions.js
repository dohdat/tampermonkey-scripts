import { TIMEMAP_DUPLICATE_APPLY_LABEL, TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX } from "./constants.js";

let openDuplicatePicker = null;

function getDuplicatePickerEventElement(target) {
  if (!target) {return null;}
  if (typeof target.closest === "function") {return target;}
  return target.parentElement || target.parentNode || null;
}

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
  picker.removeEventListener("click", handleFloatingDuplicatePickerClick);
  picker.classList.remove("timemap-day-duplicate-picker--above");
  picker.classList.remove("timemap-day-duplicate-picker--floating");
  picker.style.left = "";
  picker.style.top = "";
  picker.style.right = "";
  picker.style.bottom = "";
  picker.style.position = "";
  picker.hidden = true;
  picker.setAttribute("aria-hidden", "true");
  const returnParent = picker.__timemapDuplicateReturnParent;
  const returnBefore = picker.__timemapDuplicateReturnBefore;
  if (returnParent && picker.parentNode !== returnParent) {
    if (
      returnBefore
      && returnBefore.parentNode === returnParent
      && typeof returnParent.insertBefore === "function"
    ) {
      returnParent.insertBefore(picker, returnBefore);
    } else {
      returnParent.appendChild(picker);
    }
  }
  picker.__timemapDuplicateReturnParent = null;
  picker.__timemapDuplicateReturnBefore = null;
  picker.__timemapDuplicateSourceDayRow = null;
  picker.__timemapDuplicateRows = null;
  picker.__timemapDuplicateApplySelection = null;
  if (openDuplicatePicker === picker) {
    openDuplicatePicker = null;
  }
}

function closeOtherDuplicateDayPickers(rows, activePicker) {
  if (openDuplicatePicker && openDuplicatePicker !== activePicker) {
    closeDuplicateDayPicker(openDuplicatePicker);
  }
  rows?.querySelectorAll?.("[data-day-duplicate-picker]")?.forEach((picker) => {
    if (picker !== activePicker) {
      closeDuplicateDayPicker(picker);
    }
  });
}

function closeAllDuplicateDayPickers(rows) {
  if (openDuplicatePicker) {
    closeDuplicateDayPicker(openDuplicatePicker);
  }
  rows?.querySelectorAll?.("[data-day-duplicate-picker]")?.forEach(closeDuplicateDayPicker);
}

function isDuplicateDayPickerClick(target) {
  const element = getDuplicatePickerEventElement(target);
  return Boolean(
    element?.closest?.("[data-day-duplicate-picker]")
    || element?.closest?.("[data-day-duplicate]")
  );
}

function getDuplicatePickerViewportBottom() {
  const viewportHeight = typeof window !== "undefined" ? Number(window.innerHeight) : 0;
  const documentHeight = typeof document !== "undefined"
    ? Number(document.documentElement?.clientHeight)
    : 0;
  return viewportHeight || documentHeight || 0;
}

function getDuplicatePickerViewportWidth() {
  const viewportWidth = typeof window !== "undefined" ? Number(window.innerWidth) : 0;
  const documentWidth = typeof document !== "undefined"
    ? Number(document.documentElement?.clientWidth)
    : 0;
  return viewportWidth || documentWidth || 0;
}

function clampDuplicatePickerLeft(left, width) {
  const viewportWidth = getDuplicatePickerViewportWidth();
  if (!viewportWidth) {return Math.max(TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX, left);}
  const maxLeft = viewportWidth - width - TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX;
  return Math.max(TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX, Math.min(left, maxLeft));
}

function handleFloatingDuplicatePickerClick(event) {
  const picker = event.currentTarget;
  if (!picker) {return;}
  if (handleDuplicateDayPickerClick(
    event.target,
    picker.__timemapDuplicateRows,
    picker.__timemapDuplicateApplySelection
  )) {
    event.stopPropagation();
  }
}

function rememberDuplicatePickerReturnSlot(picker) {
  if (picker.__timemapDuplicateReturnParent) {return;}
  picker.__timemapDuplicateReturnParent = picker.parentNode || picker.parentElement || null;
  picker.__timemapDuplicateReturnBefore = picker.nextSibling || null;
}

function bindFloatingDuplicatePicker(picker, rows, applySelection) {
  picker.__timemapDuplicateRows = rows || null;
  picker.__timemapDuplicateApplySelection = applySelection || null;
  picker.removeEventListener("click", handleFloatingDuplicatePickerClick);
  picker.addEventListener("click", handleFloatingDuplicatePickerClick);
}

function prepareDuplicatePickerPortal(picker, button, dayRow, rows, applySelection) {
  if (!picker || typeof document === "undefined" || !document.body) {return;}
  rememberDuplicatePickerReturnSlot(picker);
  if (button) {
    button.__timemapDuplicatePicker = picker;
  }
  picker.__timemapDuplicateSourceDayRow = dayRow || null;
  bindFloatingDuplicatePicker(picker, rows, applySelection);
  document.body.appendChild(picker);
  picker.classList.add("timemap-day-duplicate-picker--floating");
  picker.style.position = "fixed";
  picker.style.right = "auto";
  picker.style.bottom = "auto";
  openDuplicatePicker = picker;
}

function shouldPlaceDuplicatePickerAbove(top, pickerHeight, boundaryBottom) {
  return Boolean(
    pickerHeight
    && boundaryBottom
    && top + pickerHeight > boundaryBottom - TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX
  );
}

function canMeasureDuplicatePickerAnchor(picker, button) {
  return Boolean(
    picker
    && button
    && typeof picker.getBoundingClientRect === "function"
    && typeof button.getBoundingClientRect === "function"
  );
}

function syncFloatingDuplicatePickerPlacement(picker, button) {
  if (!canMeasureDuplicatePickerAnchor(picker, button)) {
    return;
  }
  picker.classList.remove("timemap-day-duplicate-picker--above");
  picker.style.left = "0px";
  picker.style.top = "0px";
  const buttonRect = button.getBoundingClientRect();
  const pickerRect = picker.getBoundingClientRect();
  const pickerWidth = Number(pickerRect?.width) || 0;
  const pickerHeight = Number(pickerRect?.height) || 0;
  const gap = TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX;
  const boundaryBottom = getDuplicatePickerViewportBottom();
  let top = Number(buttonRect?.bottom) + gap;
  let left = Number(buttonRect?.right) - pickerWidth;
  if (shouldPlaceDuplicatePickerAbove(top, pickerHeight, boundaryBottom)) {
    const aboveTop = Number(buttonRect?.top) - pickerHeight - gap;
    if (aboveTop >= TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX) {
      top = aboveTop;
      picker.classList.add("timemap-day-duplicate-picker--above");
    }
  }
  if (!Number.isFinite(top)) {top = TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX;}
  if (!Number.isFinite(left)) {left = TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX;}
  picker.style.left = `${clampDuplicatePickerLeft(left, pickerWidth)}px`;
  picker.style.top = `${Math.max(TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX, top)}px`;
}

function toggleDuplicateDayPicker(button, rows, applySelection) {
  const dayRow = button?.closest?.("[data-day-row]");
  const picker = button?.__timemapDuplicatePicker || dayRow?.querySelector?.("[data-day-duplicate-picker]");
  if (!picker) {return;}
  const willOpen = Boolean(picker.hidden);
  if (!willOpen) {
    closeDuplicateDayPicker(picker);
    return;
  }
  closeOtherDuplicateDayPickers(rows, picker);
  prepareDuplicatePickerPortal(picker, button, dayRow, rows, applySelection);
  picker.hidden = false;
  picker.setAttribute("aria-hidden", "false");
  updateDuplicateApplyLabel(picker);
  syncFloatingDuplicatePickerPlacement(picker, button);
}

function handleDuplicateTargetDayClick(button) {
  if (button?.dataset?.sourceDay === "true") {return;}
  const nextSelected = button?.dataset?.selected !== "true";
  button.dataset.selected = nextSelected ? "true" : "false";
  button.setAttribute("aria-pressed", nextSelected ? "true" : "false");
}

function getDuplicateDayPresetDays(button) {
  return String(button.dataset.duplicateDayPreset || "")
    .split(",")
    .filter((value) => value.trim() !== "")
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
  const dayRow = button?.closest?.("[data-day-row]") || picker.__timemapDuplicateSourceDayRow || null;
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
  const element = getDuplicatePickerEventElement(target);
  const duplicateDayPresetBtn = element?.closest?.("[data-duplicate-day-preset]");
  if (duplicateDayPresetBtn) {
    handleDuplicateDayPresetClick(duplicateDayPresetBtn);
    return true;
  }
  const duplicateTargetDayBtn = element?.closest?.("[data-duplicate-target-day]");
  if (duplicateTargetDayBtn) {
    handleDuplicateTargetDayClick(duplicateTargetDayBtn);
    updateDuplicateDayPresetSelections(duplicateTargetDayBtn.closest?.("[data-day-duplicate-picker]"));
    return true;
  }
  const duplicateApplyBtn = element?.closest?.("[data-day-duplicate-apply]");
  if (duplicateApplyBtn) {
    applyDuplicateDaySelection(duplicateApplyBtn, applySelection);
    return true;
  }
  const duplicateCancelBtn = element?.closest?.("[data-day-duplicate-cancel]");
  if (duplicateCancelBtn) {
    closeDuplicateDayPicker(duplicateCancelBtn.closest?.("[data-day-duplicate-picker]"));
    return true;
  }
  const duplicateDayBtn = element?.closest?.("[data-day-duplicate]");
  if (!duplicateDayBtn) {return false;}
  toggleDuplicateDayPicker(duplicateDayBtn, rows, applySelection);
  return true;
}

export function setupDuplicateDayPickerOutsideDismiss(rows, cleanupFns = [], _applySelection) {
  if (!rows || typeof document === "undefined") {return () => {};}
  function handleDuplicateDayPickerDocumentClick(event) {
    const target = getDuplicatePickerEventElement(event?.target);
    if (target?.closest?.("[data-day-duplicate-picker]")) {
      return;
    }
    if (isDuplicateDayPickerClick(target)) {return;}
    closeAllDuplicateDayPickers(rows);
  }
  document.addEventListener("click", handleDuplicateDayPickerDocumentClick, true);
  const cleanup = () =>
    document.removeEventListener("click", handleDuplicateDayPickerDocumentClick, true);
  cleanupFns.push(cleanup);
  return cleanup;
}
