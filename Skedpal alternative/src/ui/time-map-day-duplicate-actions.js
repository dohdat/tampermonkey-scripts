function getSelectedDuplicateTargetDays(picker) {
  return [...(picker?.querySelectorAll?.("[data-duplicate-target-day]") || [])]
    .filter((button) => button?.dataset?.selected === "true")
    .map((button) => Number(button.dataset.duplicateTargetDay))
    .filter((day) => Number.isFinite(day));
}

function closeDuplicateDayPicker(picker) {
  if (!picker) {return;}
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

function toggleDuplicateDayPicker(button, rows) {
  const dayRow = button?.closest?.("[data-day-row]");
  const picker = dayRow?.querySelector?.("[data-day-duplicate-picker]");
  if (!picker) {return;}
  const willOpen = Boolean(picker.hidden);
  closeOtherDuplicateDayPickers(rows, picker);
  picker.hidden = !willOpen;
  picker.setAttribute("aria-hidden", willOpen ? "false" : "true");
}

function handleDuplicateTargetDayClick(button) {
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

function setDuplicateTargetDaySelections(picker, days) {
  const selectedDays = new Set(days);
  picker?.querySelectorAll?.("[data-duplicate-target-day]")?.forEach((button) => {
    const isSelected = selectedDays.has(Number(button.dataset.duplicateTargetDay));
    button.dataset.selected = isSelected ? "true" : "false";
    button.setAttribute("aria-pressed", isSelected ? "true" : "false");
  });
}

function handleDuplicateDayPresetClick(button) {
  const picker = button?.closest?.("[data-day-duplicate-picker]");
  setDuplicateTargetDaySelections(picker, getDuplicateDayPresetDays(button));
}

function applyDuplicateDaySelection(button, applySelection) {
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
