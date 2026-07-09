import {
  DURATION_STEPPER_DECREMENT,
  DURATION_STEPPER_HOLD_DELAY_MS,
  DURATION_STEPPER_HOLD_INTERVAL_MS,
  DURATION_STEPPER_INCREMENT
} from "./constants.js";
import { formatMinutesInputValue } from "./duration-utils.js";
import { stepMinutesInputValue } from "./duration-utils.js";

function bindStepperButton({ button, input, direction, onChange } = {}) {
  const cleanupFns = [];
  let holdDelayId = null;
  let holdRepeatId = null;
  let suppressNextClick = false;

  function stepButton() {
    stepMinutesInputValue(input, direction);
    onChange?.(input);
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
    stepButton();
    holdRepeatId = setTimeout(runHoldRepeat, DURATION_STEPPER_HOLD_INTERVAL_MS);
  }

  function startHoldRepeat() {
    holdDelayId = null;
    suppressNextClick = true;
    stepButton();
    holdRepeatId = setTimeout(runHoldRepeat, DURATION_STEPPER_HOLD_INTERVAL_MS);
  }

  function handlePointerDown(event) {
    if (Number(event?.button || 0) !== 0) {return;}
    clearHoldTimers();
    suppressNextClick = false;
    holdDelayId = setTimeout(startHoldRepeat, DURATION_STEPPER_HOLD_DELAY_MS);
  }

  function handlePointerEnd() {
    clearHoldTimers();
  }

  function handleClick(event) {
    if (suppressNextClick) {
      suppressNextClick = false;
      event?.preventDefault?.();
      event?.stopPropagation?.();
      return;
    }
    stepButton();
  }

  if (!button) {
    return () => {};
  }

  button.addEventListener("click", handleClick);
  button.addEventListener("pointerdown", handlePointerDown);
  button.addEventListener("pointerup", handlePointerEnd);
  button.addEventListener("pointerleave", handlePointerEnd);
  button.addEventListener("pointercancel", handlePointerEnd);
  cleanupFns.push(() => button.removeEventListener("click", handleClick));
  cleanupFns.push(() => button.removeEventListener("pointerdown", handlePointerDown));
  cleanupFns.push(() => button.removeEventListener("pointerup", handlePointerEnd));
  cleanupFns.push(() => button.removeEventListener("pointerleave", handlePointerEnd));
  cleanupFns.push(() => button.removeEventListener("pointercancel", handlePointerEnd));

  return () => {
    clearHoldTimers();
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

export function bindMinutesStepper({ input, increaseBtn, decreaseBtn, onChange } = {}) {
  const cleanupFns = [];

  cleanupFns.push(bindStepperButton({
    button: increaseBtn,
    input,
    direction: DURATION_STEPPER_INCREMENT,
    onChange
  }));
  cleanupFns.push(bindStepperButton({
    button: decreaseBtn,
    input,
    direction: DURATION_STEPPER_DECREMENT,
    onChange
  }));

  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

export function setupMinutesFieldControls({
  input,
  increaseBtn,
  decreaseBtn,
  onChange,
  allowBlank = false
} = {}) {
  const cleanupFns = [];

  function handleFieldChange() {
    formatMinutesInputValue(input, { allowBlank });
    onChange?.(input);
  }

  if (input) {
    input.addEventListener("blur", handleFieldChange);
    input.addEventListener("change", handleFieldChange);
    cleanupFns.push(() => input.removeEventListener("blur", handleFieldChange));
    cleanupFns.push(() => input.removeEventListener("change", handleFieldChange));
  }

  cleanupFns.push(
    bindMinutesStepper({
      input,
      increaseBtn,
      decreaseBtn,
      onChange
    })
  );

  handleFieldChange();

  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
