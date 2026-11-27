import { DATE_PICKER_UNTIL_RELEASE_LABEL, SUBSECTION_HOLD_UNTIL_RELEASE } from "../constants.js";

export function shouldRenderIndefiniteQuickPick(state) {
  return state?.activeInput?.dataset?.datePickerIndefinite === "true";
}

export function getIndefiniteQuickPickValue(input) {
  return input?.dataset?.datePickerIndefiniteValue || SUBSECTION_HOLD_UNTIL_RELEASE;
}

export function isIndefiniteInputValue(input) {
  return (
    input?.dataset?.datePickerIndefinite === "true" &&
    Boolean(input?.value) &&
    input.value === getIndefiniteQuickPickValue(input)
  );
}

export function isIndefiniteQuickPickValue(state, value) {
  return shouldRenderIndefiniteQuickPick(state) && value === getIndefiniteQuickPickValue(state.activeInput);
}

export function buildIndefiniteQuickPickOption(state, sectionId) {
  if (sectionId !== "later" || !shouldRenderIndefiniteQuickPick(state)) {return null;}
  return {
    label: DATE_PICKER_UNTIL_RELEASE_LABEL,
    metaLabel: "Indefinite",
    value: getIndefiniteQuickPickValue(state.activeInput)
  };
}
