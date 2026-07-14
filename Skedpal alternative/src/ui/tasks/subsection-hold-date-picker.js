import { openDatePickerForInput } from "../date-picker.js";
import { SUBSECTION_HOLD_UNTIL_RELEASE } from "../../constants.js";

let activeHoldPickerCleanup = null;

function cleanupActiveHoldPicker() {
  if (typeof activeHoldPickerCleanup === "function") {
    activeHoldPickerCleanup();
  }
}

export function promptForSubsectionHoldUntil(currentValue = "") {
  if (typeof document === "undefined" || !document.body) {return Promise.resolve(null);}
  cleanupActiveHoldPicker();
  return new Promise((resolve) => {
    const input = document.createElement("input");
    let settled = false;
    input.type = "text";
    input.value = currentValue || "";
    input.dataset.datePicker = "true";
    input.dataset.datePickerHours = "true";
    input.dataset.datePickerManual = "true";
    input.dataset.datePickerIndefinite = "true";
    input.dataset.datePickerIndefiniteValue = SUBSECTION_HOLD_UNTIL_RELEASE;
    input.className = "subsection-hold-date-input sr-only";
    input.setAttribute("aria-label", "Put subsection on hold until");
    input.setAttribute("data-test-skedpal", "subsection-hold-date-input");

    function cleanupHoldPickerInput() {
      input.removeEventListener("change", handleHoldDateChange);
      input.removeEventListener("date-picker-close", handleHoldPickerClose);
      if (typeof input.remove === "function") {
        input.remove();
      } else {
        input.parentNode?.removeChild?.(input);
      }
      if (activeHoldPickerCleanup === finishWithoutSelection) {
        activeHoldPickerCleanup = null;
      }
    }

    function finishHoldPicker(value) {
      if (settled) {return;}
      settled = true;
      cleanupHoldPickerInput();
      resolve(value || null);
    }

    function finishWithoutSelection() {
      finishHoldPicker(null);
    }

    function handleHoldDateChange() {
      finishHoldPicker(input.value);
    }

    function handleHoldPickerClose() {
      finishWithoutSelection();
    }

    input.addEventListener("change", handleHoldDateChange);
    input.addEventListener("date-picker-close", handleHoldPickerClose);
    document.body.appendChild(input);
    activeHoldPickerCleanup = finishWithoutSelection;
    if (!openDatePickerForInput(input)) {
      finishWithoutSelection();
    }
  });
}
