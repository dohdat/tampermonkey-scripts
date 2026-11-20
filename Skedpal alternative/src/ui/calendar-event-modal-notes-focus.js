import { addNotesFocusButton } from "./notes-focus-button.js";

export function addCalendarNotesFocusButton(actions) {
  return addNotesFocusButton(actions, "calendar-event-modal-notes-expand");
}

export function restoreCalendarNotesFocus(modal) {
  const button = modal?.querySelector?.('[data-test-skedpal="calendar-event-modal-notes-expand"][aria-expanded="true"]');
  if (!button) {return false;}
  button.click();
  button.focus();
  return true;
}
