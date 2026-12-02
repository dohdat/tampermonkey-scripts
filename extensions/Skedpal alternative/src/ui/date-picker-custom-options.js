import { DATE_PICKER_ONE_TIME_HEIGHT_PROPERTY, DATE_PICKER_UNTIL_RELEASE_LABEL, SUBSECTION_HOLD_UNTIL_RELEASE } from "../constants.js";
import { attachNumberFieldStepper } from "./duration-stepper.js";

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

function updateReminderPreview({ reminderInterval: interval, reminderPreview: preview }) {
  if (!preview) {return;}
  const days = Number(interval?.value);
  preview.textContent = Number.isSafeInteger(days) && days > 0
    ? `First reminder after ${days} ${days === 1 ? "day" : "days"}`
    : "";
}

function observeOneTimePickerHeight({ modal, reminderRepeatField: field }) {
  const panel = modal?.querySelector("[data-test-skedpal='date-picker-panel']");
  const Observer = modal?.ownerDocument?.defaultView?.ResizeObserver;
  if (!panel || !field || !Observer) {return () => {};}
  const observer = new Observer(([entry]) => {
    if (field.hidden || field.querySelector('input[value="repeat"]:checked')) {return;}
    const height = entry?.borderBoxSize?.[0]?.blockSize;
    if (height > 0) {modal.style.setProperty(DATE_PICKER_ONE_TIME_HEIGHT_PROPERTY, `${height}px`);}
  });
  observer.observe(panel, { box: "border-box" });
  return () => {
    observer.disconnect();
    modal.style.removeProperty(DATE_PICKER_ONE_TIME_HEIGHT_PROPERTY);
  };
}

export function bindDatePickerReminderControls(nodes) {
  const { reminderInterval: interval } = nodes;
  function refreshPreview() {updateReminderPreview(nodes);}
  const cleanupStepper = attachNumberFieldStepper({
    input: interval,
    testId: "date-picker-reminder-repeat-days",
    onChange: refreshPreview
  });
  const cleanupObserver = observeOneTimePickerHeight(nodes);
  interval?.addEventListener("input", refreshPreview);
  return () => {
    interval?.removeEventListener("input", refreshPreview);
    cleanupStepper();
    cleanupObserver();
  };
}

function resetReminderMessage({ reminderMessageField, reminderMessageToggle, reminderMessage }, isReminder) {
  if (reminderMessageField) {reminderMessageField.hidden = !isReminder;}
  if (reminderMessageToggle) {reminderMessageToggle.checked = false;}
  if (reminderMessage) {reminderMessage.value = "";}
}

export function syncDatePickerReminderRepeatField(nodes, input) {
  const { modal, reminderRepeatField: field, reminderInterval: interval, title, applyBtn } = nodes;
  if (!field) {return;}
  const isReminder = input?.dataset?.datePickerReminder === "true";
  field.hidden = !isReminder;
  resetReminderMessage(nodes, isReminder);
  if (title) {title.textContent = isReminder ? "Add reminder" : "Choose a date";}
  if (applyBtn) {applyBtn.textContent = isReminder ? "Save reminder" : "Apply";}
  if (isReminder) {modal?.removeAttribute("aria-describedby");}
  else {modal?.setAttribute("aria-describedby", "date-picker-summary-value");}
  const oneTime = field.querySelector('input[value="once"]');
  if (oneTime) {oneTime.checked = true;}
  if (interval) {interval.value = interval.defaultValue;}
  updateReminderPreview(nodes);
}

function captureDatePickerReminderRepeat(field, interval, input) {
  if (!field.querySelector('input[value="repeat"]:checked')) {
    delete input.dataset.datePickerReminderRepeatDays;
    return true;
  }
  if (!interval) {return true;}
  if (!interval.reportValidity()) {return false;}
  input.dataset.datePickerReminderRepeatDays = interval.value;
  return true;
}

export function captureDatePickerReminderOptions(nodes, input) {
  const { reminderRepeatField: field, reminderInterval, reminderMessageToggle, reminderMessage } = nodes;
  if (!field || input?.dataset?.datePickerReminder !== "true") {return true;}
  if (!captureDatePickerReminderRepeat(field, reminderInterval, input)) {return false;}
  const message = reminderMessageToggle?.checked ? reminderMessage?.value.trim() : "";
  if (message) {input.dataset.datePickerReminderMessage = message;}
  else {delete input.dataset.datePickerReminderMessage;}
  return true;
}
