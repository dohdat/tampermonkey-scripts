const CALENDAR_EVENT_MODAL_UNDER_DATE_PICKER_CLASS = "calendar-event-modal-overlay--under-date-picker";

function setCalendarEventModalDatePickerSuspended(modal, suspended) {
  if (!modal?.classList) {return;}
  if (suspended && modal.classList.contains("hidden")) {return;}
  modal.classList.toggle(CALENDAR_EVENT_MODAL_UNDER_DATE_PICKER_CLASS, suspended);
}

export function clearCalendarEventModalDatePickerSuspension(modal) {
  setCalendarEventModalDatePickerSuspended(modal, false);
}

export function setCalendarEventModalDeferPickerContext(input, value) {
  if (!input?.dataset) {return;}
  if (value) {
    input.dataset.datePickerInitialValue = value;
    input.dataset.datePickerQuickBaseValue = value;
    input.dataset.datePickerExcludedValue = value;
    return;
  }
  delete input.dataset.datePickerInitialValue;
  delete input.dataset.datePickerQuickBaseValue;
  delete input.dataset.datePickerExcludedValue;
}

export function bindCalendarEventModalDeferInput(input, onChange, getModal) {
  function handleDatePickerOpen() {
    setCalendarEventModalDatePickerSuspended(getModal?.(), true);
  }

  function handleDatePickerClose() {
    clearCalendarEventModalDatePickerSuspension(getModal?.());
  }

  input.addEventListener("change", onChange);
  input.addEventListener("date-picker-open", handleDatePickerOpen);
  input.addEventListener("date-picker-close", handleDatePickerClose);

  return () => {
    input.removeEventListener("change", onChange);
    input.removeEventListener("date-picker-open", handleDatePickerOpen);
    input.removeEventListener("date-picker-close", handleDatePickerClose);
  };
}
