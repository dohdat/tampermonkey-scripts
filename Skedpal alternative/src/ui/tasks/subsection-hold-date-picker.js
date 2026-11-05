import { openDatePickerForInput } from "../date-picker.js";
import { SUBSECTION_HOLD_UNTIL_RELEASE } from "../../constants.js";
import { applyTaskMenuHoldUpdate } from "./task-menu-action-updates.js";

let activeHoldPickerCleanup = null;

function cleanupActiveHoldPicker() {
  if (typeof activeHoldPickerCleanup === "function") {
    activeHoldPickerCleanup();
  }
}

export function promptForSchedulingHoldUntil(
  currentValue = "",
  {
    ariaLabel = "Put subsection on hold until",
    testId = "subsection-hold-date-input",
    className = "subsection-hold-date-input sr-only"
  } = {}
) {
  if (typeof document === "undefined" || !document.body) {return Promise.resolve(null);}
  cleanupActiveHoldPicker();
  return new Promise((resolve) => {
    const input = document.createElement("input");
    let settled = false;
    input.type = "text";
    input.value = currentValue || SUBSECTION_HOLD_UNTIL_RELEASE;
    input.dataset.datePicker = "true";
    input.dataset.datePickerHours = "true";
    input.dataset.datePickerManual = "true";
    input.dataset.datePickerIndefinite = "true";
    input.dataset.datePickerIndefiniteValue = SUBSECTION_HOLD_UNTIL_RELEASE;
    input.className = className;
    input.setAttribute("aria-label", ariaLabel);
    input.setAttribute("data-test-skedpal", testId);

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

export function promptForSubsectionHoldUntil(currentValue = "") {
  return promptForSchedulingHoldUntil(currentValue);
}

export async function handleTaskHoldMenuAction(
  action,
  {
    applyTaskMenuHoldUpdateFn = applyTaskMenuHoldUpdate,
    promptForSchedulingHoldUntilFn = promptForSchedulingHoldUntil
  } = {}
) {
  if (action.taskHoldActive === "true") {
    await applyTaskMenuHoldUpdateFn(action.setTaskHoldId, "");
    return;
  }
  const holdUntil = await promptForSchedulingHoldUntilFn(action.taskHoldUntil || "", {
    ariaLabel: "Put task on hold until",
    testId: "task-hold-date-input",
    className: "task-hold-date-input sr-only"
  });
  if (holdUntil) {
    await applyTaskMenuHoldUpdateFn(action.setTaskHoldId, holdUntil);
  }
}
