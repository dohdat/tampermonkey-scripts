import {
  addDays,
  toDateInputValue,
  toDateTimeInputValue
} from "./date-picker-utils.js";

function isSameDate(a, b) {
  if (!a || !b) {return false;}
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function resolveDefaultNextDaySelection(input, selection, now, supportsTime, timeEnabled) {
  if (
    input?.dataset?.datePickerDefaultNextDayWhenToday !== "true" ||
    !isSameDate(selection.selectedDate, now)
  ) {
    return selection;
  }
  const selectedDate = addDays(selection.selectedDate, 1);
  return {
    selectedDate,
    selectedValue: supportsTime && timeEnabled
      ? toDateTimeInputValue(selectedDate)
      : toDateInputValue(selectedDate)
  };
}
