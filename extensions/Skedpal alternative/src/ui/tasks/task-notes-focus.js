import { addNotesFocusButton } from "../notes-focus-button.js";
import { TASK_NOTES_CHECKLIST_SELECTION, TASK_NOTES_EDITOR_SELECTOR } from "../constants.js";
import {
  TASK_NOTES_BULK_ALL_ATTRIBUTE,
  TASK_NOTES_BULK_CONTROLS_SELECTOR,
  TASK_NOTES_DIALOG_CONTAINED_EVENTS,
  TASK_NOTES_DIALOG_TEST_ID,
  TASK_NOTES_EXPANDED_ATTRIBUTE,
  TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR,
  TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR
} from "./task-notes-constants.js";

function buildNotesFocusHeader(ownerDocument, taskTitle) {
  const header = ownerDocument.createElement("header");
  header.className = "notes-focus__header";
  header.setAttribute("data-test-skedpal", "notes-focus-header");
  const heading = ownerDocument.createElement("h2");
  heading.className = "notes-focus__label";
  heading.setAttribute("data-test-skedpal", "notes-focus-label");
  heading.textContent = "Notes";
  header.appendChild(heading);
  if (taskTitle) {
    const title = ownerDocument.createElement("span");
    title.className = "notes-focus__title";
    title.setAttribute("data-test-skedpal", "notes-focus-title");
    title.textContent = taskTitle;
    header.appendChild(title);
  }
  return header;
}

function isEditorHandlingEscape(body, target) {
  if (target?.closest?.(TASK_NOTES_BULK_CONTROLS_SELECTOR)) {return true;}
  if (body.querySelector?.(TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR)) {return true;}
  if (body.querySelector?.(TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR)) {return true;}
  const editor = target?.closest?.(TASK_NOTES_EDITOR_SELECTOR);
  return Boolean(editor?.hasAttribute?.(TASK_NOTES_BULK_ALL_ATTRIBUTE)
    || editor?.querySelector?.(`[data-test-skedpal="${TASK_NOTES_CHECKLIST_SELECTION.selectionTestId}"]`));
}

function isNotesActionMenuOpen(body) {
  return Boolean(body.querySelector?.('[data-test-skedpal="task-notes-action-menu"]:popover-open'));
}

export function setupTaskNotesFocus(body, actions, { buttonTestId = "task-notes-expand", taskTitle = "" } = {}) {
  const ownerDocument = body.ownerDocument;
  const dialog = ownerDocument?.createElement("dialog");
  if (typeof dialog?.showModal !== "function") {return () => {};}
  const escapeTarget = ownerDocument.defaultView ?? ownerDocument;
  dialog.className = "notes-focus-dialog";
  dialog.setAttribute("data-test-skedpal", TASK_NOTES_DIALOG_TEST_ID);
  dialog.setAttribute("aria-label", "Expanded notes");
  const header = buildNotesFocusHeader(ownerDocument, taskTitle);
  body.classList.add("notes-focus-panel");
  body.appendChild(header);
  let restoreButton = null;

  function closeExpandedNotes() {
    if (!restoreButton) {return;}
    dialog.close();
    body.removeAttribute(TASK_NOTES_EXPANDED_ATTRIBUTE);
    if (body.parentNode === dialog) {dialog.parentNode?.insertBefore(body, dialog);}
    dialog.remove();
    escapeTarget.removeEventListener("keydown", handleEscape, true);
    restoreButton = null;
  }

  function handleEscape(event) {
    if (event.key !== "Escape" || event.defaultPrevented) {return;}
    if (isNotesActionMenuOpen(body)) {return;}
    // Observe Escape before Editor.js closes its own menu and before the dialog can cancel.
    event.preventDefault();
    if (isEditorHandlingEscape(body, event.target)) {return;}
    event.stopPropagation();
    restoreButton?.click();
  }

  function handleCancel(event) {
    event.preventDefault();
    if (!isNotesActionMenuOpen(body) && !isEditorHandlingEscape(body, ownerDocument.activeElement)) {
      restoreButton?.click();
    }
  }

  function containDialogEvent(event) {
    if (event.target === dialog || event.type === "keydown") {event.stopPropagation();}
  }

  function toggleExpandedNotes(expanded, button) {
    if (expanded) {
      restoreButton = button;
      body.parentNode.insertBefore(dialog, body);
      dialog.appendChild(body);
      body.setAttribute(TASK_NOTES_EXPANDED_ATTRIBUTE, "");
      dialog.showModal();
      escapeTarget.addEventListener("keydown", handleEscape, true);
    } else {
      closeExpandedNotes();
    }
    button.focus({ preventScroll: true });
  }

  const cleanupButton = addNotesFocusButton(actions, buttonTestId, toggleExpandedNotes);
  dialog.addEventListener("cancel", handleCancel);
  TASK_NOTES_DIALOG_CONTAINED_EVENTS.forEach((type) => dialog.addEventListener(type, containDialogEvent));
  return () => {
    closeExpandedNotes();
    cleanupButton();
    dialog.removeEventListener("cancel", handleCancel);
    TASK_NOTES_DIALOG_CONTAINED_EVENTS.forEach((type) => dialog.removeEventListener(type, containDialogEvent));
    header.remove();
    body.classList.remove("notes-focus-panel");
  };
}
