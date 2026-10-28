import {
  DATE_PICKER_TIME_HOLD_DELAY_MS,
  DATE_PICKER_TIME_HOLD_INTERVAL_MS
} from "./constants.js";

const TIME_STEP_HOUR = "hour";
const TIME_STEP_MINUTE = "minute";

function getStepButton(event) {
  return event?.target?.closest?.("[data-date-picker-time-step]") || null;
}

function isRepeatableStepButton(button) {
  return button?.dataset?.datePickerTimeStep === TIME_STEP_HOUR ||
    button?.dataset?.datePickerTimeStep === TIME_STEP_MINUTE;
}

function getStepDirection(button) {
  return Number(button?.dataset?.datePickerTimeDirection || 1);
}

export function bindDatePickerTimeSpinner({ spinner, onStep } = {}) {
  if (!spinner || typeof onStep !== "function") {return () => {};}

  let holdDelayId = null;
  let holdRepeatId = null;
  let heldButton = null;
  let suppressNextClick = false;

  function stepButton(button) {
    if (!button) {return;}
    onStep(button.dataset.datePickerTimeStep, getStepDirection(button));
  }

  function clearHoldTimers() {
    if (holdDelayId !== null) {
      clearTimeout(holdDelayId);
      holdDelayId = null;
    }
    if (holdRepeatId !== null) {
      clearTimeout(holdRepeatId);
      holdRepeatId = null;
    }
  }

  function runHoldRepeat() {
    stepButton(heldButton);
    holdRepeatId = setTimeout(runHoldRepeat, DATE_PICKER_TIME_HOLD_INTERVAL_MS);
  }

  function startHoldRepeat() {
    holdDelayId = null;
    suppressNextClick = true;
    stepButton(heldButton);
    holdRepeatId = setTimeout(runHoldRepeat, DATE_PICKER_TIME_HOLD_INTERVAL_MS);
  }

  function onSpinnerPointerDown(event) {
    if (Number(event?.button || 0) !== 0) {return;}
    const button = getStepButton(event);
    if (!isRepeatableStepButton(button)) {return;}
    clearHoldTimers();
    heldButton = button;
    suppressNextClick = false;
    holdDelayId = setTimeout(startHoldRepeat, DATE_PICKER_TIME_HOLD_DELAY_MS);
  }

  function onSpinnerPointerEnd() {
    clearHoldTimers();
    heldButton = null;
  }

  function onSpinnerClick(event) {
    const button = getStepButton(event);
    if (!button) {return;}
    if (suppressNextClick) {
      suppressNextClick = false;
      event?.preventDefault?.();
      event?.stopPropagation?.();
      return;
    }
    stepButton(button);
  }

  spinner.addEventListener("click", onSpinnerClick);
  spinner.addEventListener("pointerdown", onSpinnerPointerDown);
  spinner.addEventListener("pointerup", onSpinnerPointerEnd);
  spinner.addEventListener("pointerleave", onSpinnerPointerEnd);
  spinner.addEventListener("pointercancel", onSpinnerPointerEnd);

  return () => {
    clearHoldTimers();
    heldButton = null;
    spinner.removeEventListener("click", onSpinnerClick);
    spinner.removeEventListener("pointerdown", onSpinnerPointerDown);
    spinner.removeEventListener("pointerup", onSpinnerPointerEnd);
    spinner.removeEventListener("pointerleave", onSpinnerPointerEnd);
    spinner.removeEventListener("pointercancel", onSpinnerPointerEnd);
  };
}

export function bindDatePickerTimeInputs({ hourInput, minuteInput, onChange } = {}) {
  if (typeof onChange !== "function") {return () => {};}
  const inputs = [hourInput, minuteInput].filter(Boolean);

  function onTimeInputChange(event) {
    const input = event.currentTarget;
    onChange(input?.dataset?.datePickerTimeInput, input?.value || "");
  }

  function onTimeInputKeydown(event) {
    if (event.key !== "Enter") {return;}
    event.preventDefault();
    onTimeInputChange(event);
    event.currentTarget?.blur?.();
  }

  function onTimeInputFocus(event) {
    event.currentTarget?.select?.();
  }

  inputs.forEach((input) => {
    input.addEventListener("change", onTimeInputChange);
    input.addEventListener("keydown", onTimeInputKeydown);
    input.addEventListener("focus", onTimeInputFocus);
  });

  return () => {
    inputs.forEach((input) => {
      input.removeEventListener("change", onTimeInputChange);
      input.removeEventListener("keydown", onTimeInputKeydown);
      input.removeEventListener("focus", onTimeInputFocus);
    });
  };
}
