import {
  getRepeatCompleteSelection,
  setRepeatCompleteSelection
} from "./repeat-complete.js";
import {
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND
} from "../constants.js";
import { parseDateInputValue, toDateInputValue } from "../date-picker-utils.js";
import {
  handleRepeatOccurrenceComplete,
  handleRepeatOccurrenceRemove
} from "./tasks-actions.js";
import { handleRepeatOccurrenceMove } from "./repeat-occurrence-move.js";

function toggleRepeatCompleteSection(separator) {
  const targetId = separator.getAttribute("aria-controls");
  if (!targetId) {return;}
  const target = document.getElementById(targetId);
  if (!target) {return;}
  const isHidden = target.classList.contains("hidden");
  if (isHidden) {
    target.classList.remove("hidden");
    separator.classList.add("repeat-complete-separator--open");
    separator.setAttribute("aria-expanded", "true");
    return;
  }
  target.classList.add("hidden");
  separator.classList.remove("repeat-complete-separator--open");
  separator.setAttribute("aria-expanded", "false");
}

function getRepeatCompleteDatePickerInput() {
  return document.getElementById("repeat-complete-date-picker");
}

function dateInputValueToOccurrenceIso(value) {
  const date = parseDateInputValue(value);
  if (!date) {return "";}
  date.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  return date.toISOString();
}

function resetRepeatCompleteDatePickerInput(input) {
  if (!input) {return;}
  delete input.dataset.repeatCompleteMoveTask;
  delete input.dataset.repeatCompleteMoveFrom;
  input.value = "";
}

function openRepeatCompleteDatePicker(taskId, occurrenceIso) {
  const input = getRepeatCompleteDatePickerInput();
  if (!input) {return false;}
  input.dataset.repeatCompleteMoveTask = taskId;
  input.dataset.repeatCompleteMoveFrom = occurrenceIso;
  input.value = toDateInputValue(new Date(occurrenceIso));
  input.click();
  return true;
}

export async function handleRepeatCompleteListClick(event) {
  const target = event.target instanceof Element ? event.target : event.target.parentElement;
  if (!target) {return;}
  if (await handleRepeatCompleteHistoryAction(target)) {return;}
  if (handleRepeatCompleteSectionClick(target)) {return;}
  handleRepeatCompleteOptionClick(target);
}

async function handleRepeatCompleteHistoryAction(target) {
  const removeBtn = target.closest("[data-repeat-complete-remove-date]");
  if (removeBtn) {
    await handleRepeatOccurrenceRemove(
      removeBtn.dataset.repeatCompleteRemoveTask,
      removeBtn.dataset.repeatCompleteRemoveDate
    );
    return true;
  }
  const editBtn = target.closest("[data-repeat-complete-edit-date]");
  if (editBtn) {
    const taskId = editBtn.dataset.repeatCompleteEditTask;
    const occurrenceIso = editBtn.dataset.repeatCompleteEditDate;
    openRepeatCompleteDatePicker(taskId, occurrenceIso);
    return true;
  }
  return false;
}

function handleRepeatCompleteSectionClick(target) {
  const separator = target.closest("[data-repeat-complete-separator]");
  if (!separator) {return false;}
  toggleRepeatCompleteSection(separator);
  return true;
}

function handleRepeatCompleteOptionClick(target) {
  const optionBtn = target.closest("[data-repeat-complete-selectable]");
  if (!optionBtn) {return;}
  setRepeatCompleteSelection(
    optionBtn.dataset.repeatCompleteTask,
    optionBtn.dataset.repeatCompleteDate,
    optionBtn.dataset.repeatCompleteOccurrenceId || ""
  );
}

export async function handleRepeatCompleteConfirm() {
  const selection = getRepeatCompleteSelection();
  if (!selection.taskId || !selection.occurrenceIso) {return;}
  await handleRepeatOccurrenceComplete(selection.taskId, selection.occurrenceIso, {
    completionDateMode: "previous-interval",
    occurrenceId: selection.occurrenceId
  });
}

export async function handleRepeatCompleteDatePickerChange(event) {
  const input = event.currentTarget;
  if (!input) {return;}
  const taskId = input.dataset.repeatCompleteMoveTask;
  const fromOccurrenceIso = input.dataset.repeatCompleteMoveFrom;
  const toOccurrenceIso = dateInputValueToOccurrenceIso(input.value);
  resetRepeatCompleteDatePickerInput(input);
  if (!taskId || !fromOccurrenceIso || !toOccurrenceIso) {return;}
  await handleRepeatOccurrenceMove(taskId, fromOccurrenceIso, toOccurrenceIso);
}
