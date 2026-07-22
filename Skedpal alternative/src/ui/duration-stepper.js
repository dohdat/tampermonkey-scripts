import {
  DURATION_STEPPER_DECREMENT,
  DURATION_STEPPER_HOLD_DELAY_MS,
  DURATION_STEPPER_HOLD_INTERVAL_MS,
  DURATION_STEPPER_INCREMENT,
  NUMBER_STEPPER_MAX_DECIMAL_PLACES,
  STRING_INDEX_NOT_FOUND
} from "./constants.js";
import { formatMinutesInputValue } from "./duration-utils.js";
import { stepMinutesInputValue } from "./duration-utils.js";

function getDecimalPlaces(value) {
  const text = String(value);
  const decimalIndex = text.indexOf(".");
  return decimalIndex === STRING_INDEX_NOT_FOUND ? 0 : text.length - decimalIndex + STRING_INDEX_NOT_FOUND;
}

function formatSteppedNumber(value, step) {
  const precision = Math.min(NUMBER_STEPPER_MAX_DECIMAL_PLACES, getDecimalPlaces(step));
  return precision ? value.toFixed(precision).replace(/\.?0+$/, "") : String(Math.round(value));
}

function resolveNumberStep(input) {
  const rawStep = input.step === "any" ? 1 : Number(input.step);
  return Number.isFinite(rawStep) && rawStep > 0 ? rawStep : 1;
}

function resolveNumberLimit(value, fallback) {
  if (value === "") {return fallback;}
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function resolveNumberBase(input, min) {
  const current = Number(input.value);
  if (Number.isFinite(current)) {return current;}
  if (Number.isFinite(min)) {return min;}
  return 0;
}

function stepNumberInputValue(input, direction) {
  if (!input) {return;}
  const step = resolveNumberStep(input);
  const min = resolveNumberLimit(input.min, -Infinity);
  const max = resolveNumberLimit(input.max, Infinity);
  const base = resolveNumberBase(input, min);
  const next = base + (direction > 0 ? step : -step);
  const clamped = Math.min(max, Math.max(min, next));
  input.value = formatSteppedNumber(clamped, step);
}

function createStepperButton({ label, modifierClass, testId }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `field-stepper-btn ${modifierClass}`;
  button.setAttribute("aria-label", label);
  button.setAttribute("data-test-skedpal", testId);
  return button;
}

function bindStepperButton({ button, input, direction, onChange, stepInputValue = stepMinutesInputValue } = {}) {
  const cleanupFns = [];
  let holdDelayId = null;
  let holdRepeatId = null;
  let suppressNextClick = false;

  function stepButton() {
    stepInputValue(input, direction);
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

export function bindNumberStepper({ input, increaseBtn, decreaseBtn, onChange } = {}) {
  const cleanupFns = [];

  cleanupFns.push(bindStepperButton({
    button: increaseBtn,
    input,
    direction: DURATION_STEPPER_INCREMENT,
    onChange,
    stepInputValue: stepNumberInputValue
  }));
  cleanupFns.push(bindStepperButton({
    button: decreaseBtn,
    input,
    direction: DURATION_STEPPER_DECREMENT,
    onChange,
    stepInputValue: stepNumberInputValue
  }));

  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

export function attachNumberFieldStepper({ input, onChange, testId, wrapClassName = "" } = {}) {
  if (!input?.parentNode || input.dataset?.numberStepperAttached === "true") {
    return () => {};
  }
  const parent = input.parentNode;
  const nextSibling = input.nextSibling;
  const wrap = document.createElement("span");
  wrap.className = `field-input-wrap field-number-stepper-wrap ${wrapClassName}`.trim();
  wrap.setAttribute("data-test-skedpal", `${testId}-wrap`);
  const stepper = document.createElement("span");
  stepper.className = "field-stepper";
  stepper.setAttribute("data-test-skedpal", `${testId}-stepper`);
  const increase = createStepperButton({
    label: `Increase ${input.getAttribute?.("aria-label") || "value"}`,
    modifierClass: "field-stepper-btn--up",
    testId: `${testId}-increase`
  });
  const decrease = createStepperButton({
    label: `Decrease ${input.getAttribute?.("aria-label") || "value"}`,
    modifierClass: "field-stepper-btn--down",
    testId: `${testId}-decrease`
  });

  parent.insertBefore(wrap, input);
  wrap.appendChild(input);
  stepper.appendChild(increase);
  stepper.appendChild(decrease);
  wrap.appendChild(stepper);
  input.dataset.numberStepperAttached = "true";

  const cleanupStepper = bindNumberStepper({
    input,
    increaseBtn: increase,
    decreaseBtn: decrease,
    onChange
  });

  return () => {
    cleanupStepper();
    delete input.dataset.numberStepperAttached;
    if (wrap.parentNode) {
      wrap.parentNode.insertBefore(input, wrap);
      wrap.remove();
      return;
    }
    if (!input.parentNode && parent.insertBefore) {
      parent.insertBefore(input, nextSibling);
    }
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
