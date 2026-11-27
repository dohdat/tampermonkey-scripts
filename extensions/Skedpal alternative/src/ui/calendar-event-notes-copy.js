import {
  CALENDAR_EVENT_NOTES_COPY_ERROR_MS,
  CALENDAR_EVENT_NOTES_COPY_FEEDBACK_MS,
  copyIconSvg,
  grammarSuccessIconSvg
} from "./constants.js";
import { writeTextToClipboard } from "./clipboard.js";

function setCopyNotesButtonIcon(button, iconSvg, iconTestId) {
  button.innerHTML = iconSvg.replace("<svg ", `<svg data-test-skedpal="${iconTestId}" `);
}

function setCopyNotesButtonLabel(button, label) {
  button.setAttribute("aria-label", label);
  button.setAttribute("data-skedpal-tooltip", label);
}

function showCalendarEventCopyNotesFeedback(button) {
  button.classList?.add("task-notes-copy--copied");
  setCopyNotesButtonIcon(
    button,
    grammarSuccessIconSvg,
    "calendar-event-modal-copy-notes-success-icon"
  );
  setCopyNotesButtonLabel(button, "Copied");
}

function clearCalendarEventCopyNotesFeedback(button) {
  button.classList?.remove("task-notes-copy--copied");
  setCopyNotesButtonIcon(button, copyIconSvg, "calendar-event-modal-copy-notes-icon");
  setCopyNotesButtonLabel(button, "Copy notes");
}

export function createCalendarEventNotesCopyButton(notesText, { notify } = {}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "calendar-event-modal__icon-btn calendar-event-modal__notes-copy-btn";
  button.setAttribute("data-test-skedpal", "calendar-event-modal-copy-notes");
  clearCalendarEventCopyNotesFeedback(button);
  let copyResetTimer = null;

  async function handleCopyNotesClick(event) {
    event?.preventDefault?.();
    try {
      await writeTextToClipboard(notesText);
      showCalendarEventCopyNotesFeedback(button);
      if (copyResetTimer) {
        clearTimeout(copyResetTimer);
      }
      copyResetTimer = setTimeout(() => {
        copyResetTimer = null;
        clearCalendarEventCopyNotesFeedback(button);
      }, CALENDAR_EVENT_NOTES_COPY_FEEDBACK_MS);
    } catch (error) {
      console.warn("Failed to copy task notes from calendar modal.", error);
      clearCalendarEventCopyNotesFeedback(button);
      notify?.("Couldn't copy notes.", { autoHideMs: CALENDAR_EVENT_NOTES_COPY_ERROR_MS });
    }
  }

  button.addEventListener("click", handleCopyNotesClick);

  return {
    button,
    cleanup: () => {
      if (copyResetTimer) {
        clearTimeout(copyResetTimer);
        copyResetTimer = null;
      }
      button.removeEventListener("click", handleCopyNotesClick);
    }
  };
}
