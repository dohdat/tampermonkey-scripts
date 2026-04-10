import {
  DURATION_STEPPER_DECREMENT,
  DURATION_STEPPER_INCREMENT
} from "./constants.js";
import { formatMinutesInputValue } from "./duration-utils.js";
import { stepMinutesInputValue } from "./duration-utils.js";

export function bindMinutesStepper({ input, increaseBtn, decreaseBtn, onChange } = {}) {
  const cleanupFns = [];

  function handleIncreaseClick() {
    stepMinutesInputValue(input, DURATION_STEPPER_INCREMENT);
    onChange?.(input);
  }

  function handleDecreaseClick() {
    stepMinutesInputValue(input, DURATION_STEPPER_DECREMENT);
    onChange?.(input);
  }

  if (increaseBtn) {
    increaseBtn.addEventListener("click", handleIncreaseClick);
    cleanupFns.push(() => increaseBtn.removeEventListener("click", handleIncreaseClick));
  }
  if (decreaseBtn) {
    decreaseBtn.addEventListener("click", handleDecreaseClick);
    cleanupFns.push(() => decreaseBtn.removeEventListener("click", handleDecreaseClick));
  }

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
