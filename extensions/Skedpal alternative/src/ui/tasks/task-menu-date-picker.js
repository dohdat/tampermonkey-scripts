import { openDatePickerForInput } from "../date-picker.js";
import { toDateTimeInputValue } from "../date-picker-utils.js";

let activeTaskMenuDatePickerCleanup = null;

const TASK_MENU_START_FROM_PICKER_CONFIG = Object.freeze({
  idKey: "openTaskStartFromPickerId",
  field: "startFrom",
  ariaLabel: "Pick task start from date",
  testId: "task-menu-start-from-date-input",
  className: "task-menu-start-from-date-input sr-only",
  applyKey: "applyStartFromUpdateFn"
});

const TASK_MENU_DUE_PICKER_CONFIG = Object.freeze({
  idKey: "openTaskDeadlinePickerId",
  field: "deadline",
  ariaLabel: "Pick task due date",
  testId: "task-menu-due-date-input",
  className: "task-menu-due-date-input sr-only",
  applyKey: "applyDeadlineUpdateFn"
});

const TASK_MENU_REMINDER_PICKER_CONFIG = Object.freeze({
  idKey: "openTaskReminderPickerId",
  ariaLabel: "Pick reminder date and time",
  testId: "task-menu-reminder-date-input",
  className: "sr-only",
  applyKey: "applyReminderDateFn",
  timeEnabled: true,
  reminder: true
});

function cleanupActiveTaskMenuDatePicker() {
  if (typeof activeTaskMenuDatePickerCleanup === "function") {
    activeTaskMenuDatePickerCleanup();
  }
}

function getTaskMenuDatePickerConfig(action = {}) {
  if (action.openTaskStartFromPickerId) {return TASK_MENU_START_FROM_PICKER_CONFIG;}
  if (action.openTaskDeadlinePickerId) {return TASK_MENU_DUE_PICKER_CONFIG;}
  if (action.openTaskReminderPickerId) {return TASK_MENU_REMINDER_PICKER_CONFIG;}
  return null;
}

function findTaskForMenuDatePicker(tasks, taskId) {
  if (!taskId || !Array.isArray(tasks)) {return null;}
  return tasks.find((task) => task.id === taskId) || null;
}

export function promptForTaskMenuDate(
  currentValue = "",
  {
    ariaLabel = "Pick task date",
    testId = "task-menu-date-input",
    className = "task-menu-date-input sr-only",
    timeEnabled = false,
    reminder = false,
    openDatePickerForInputFn = openDatePickerForInput
  } = {}
) {
  if (typeof document === "undefined" || !document.body) {return Promise.resolve(null);}
  cleanupActiveTaskMenuDatePicker();
  return new Promise((resolve) => {
    const input = document.createElement("input");
    let settled = false;
    input.type = "text";
    input.value = currentValue || "";
    input.dataset.datePicker = "true";
    input.dataset.datePickerHours = "true";
    input.dataset.datePickerTimeEnabled = String(timeEnabled);
    input.dataset.datePickerManual = "true";
    if (reminder) {input.dataset.datePickerReminder = "true";}
    input.className = className;
    input.setAttribute("aria-label", ariaLabel);
    input.setAttribute("data-test-skedpal", testId);

    function cleanupTaskMenuDatePickerInput() {
      input.removeEventListener("change", handleTaskMenuDateChange);
      input.removeEventListener("date-picker-close", handleTaskMenuDatePickerClose);
      if (typeof input.remove === "function") {
        input.remove();
      } else {
        input.parentNode?.removeChild?.(input);
      }
      if (activeTaskMenuDatePickerCleanup === finishWithoutSelection) {
        activeTaskMenuDatePickerCleanup = null;
      }
    }

    function finishTaskMenuDatePicker(value) {
      if (settled) {return;}
      settled = true;
      cleanupTaskMenuDatePickerInput();
      resolve(value || null);
    }

    function finishWithoutSelection() {
      finishTaskMenuDatePicker(null);
    }

    function handleTaskMenuDateChange() {
      if (!reminder) {
        finishTaskMenuDatePicker(input.value);
        return;
      }
      const repeatDays = Number(input.dataset.datePickerReminderRepeatDays);
      const selection = repeatDays ? { repeatDays } : input.value && { date: input.value };
      const message = input.dataset.datePickerReminderMessage;
      if (selection && message) {selection.message = message;}
      finishTaskMenuDatePicker(selection);
    }

    function handleTaskMenuDatePickerClose() {
      finishWithoutSelection();
    }

    input.addEventListener("change", handleTaskMenuDateChange);
    input.addEventListener("date-picker-close", handleTaskMenuDatePickerClose);
    document.body.appendChild(input);
    activeTaskMenuDatePickerCleanup = finishWithoutSelection;
    if (!openDatePickerForInputFn(input)) {
      finishWithoutSelection();
    }
  });
}

export function promptForTaskMenuReminder(options = {}) {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return promptForTaskMenuDate(toDateTimeInputValue(tomorrow), {
    ...TASK_MENU_REMINDER_PICKER_CONFIG,
    ...options
  });
}

export async function handleTaskMenuDatePickerAction(action = {}, options = {}) {
  const config = getTaskMenuDatePickerConfig(action);
  if (!config) {return false;}
  const taskId = action[config.idKey] || "";
  const task = findTaskForMenuDatePicker(options.tasks, taskId);
  if (!task) {return false;}
  options.closeTaskActionMenusFn?.();
  const pickerOptions = { ...config, openDatePickerForInputFn: options.openDatePickerForInputFn };
  const selectedDate = config.reminder
    ? await promptForTaskMenuReminder(pickerOptions)
    : await promptForTaskMenuDate(task[config.field] || "", pickerOptions);
  if (!selectedDate) {return true;}
  await options[config.applyKey]?.(taskId, selectedDate);
  return true;
}
