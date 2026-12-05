import { addNotesFocusButton } from "../notes-focus-button.js";
import { TASK_NOTES_CHECKLIST_SELECTION, TASK_NOTES_EDITOR_SELECTOR } from "../constants.js";
import { setManagedDialogOpen } from "../modal-micromodal.js";
import {
  TASK_NOTES_BULK_ALL_ATTRIBUTE,
  TASK_NOTES_BULK_CONTROLS_SELECTOR,
  TASK_NOTES_DIALOG_CONTAINED_EVENTS,
  TASK_NOTES_DIALOG_TEST_ID,
  TASK_NOTES_EXPANDED_ATTRIBUTE,
  TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR,
  TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR
} from "./task-notes-constants.js";

function buildNotesFocusHeader(ownerDocument, taskTitle, label) {
  const header = ownerDocument.createElement("header");
  header.className = "notes-focus__header";
  header.setAttribute("data-test-skedpal", "notes-focus-header");
  const heading = ownerDocument.createElement("h2");
  heading.className = "notes-focus__label";
  heading.setAttribute("data-test-skedpal", "notes-focus-label");
  heading.textContent = label;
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

export function isTaskNotesEditorHandlingEscape(body, target) {
  if (target?.closest?.(TASK_NOTES_BULK_CONTROLS_SELECTOR)) {return true;}
  if (body.querySelector?.(TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR)) {return true;}
  if (body.querySelector?.(TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR)) {return true;}
  const editor = target?.closest?.(TASK_NOTES_EDITOR_SELECTOR);
  return Boolean(editor?.hasAttribute?.(TASK_NOTES_BULK_ALL_ATTRIBUTE)
    || editor?.querySelector?.(`[data-test-skedpal="${TASK_NOTES_CHECKLIST_SELECTION.selectionTestId}"]`));
}

export function setupTaskNotesFocus(body, actions, { buttonTestId = "task-notes-expand", taskTitle = "", label = "Notes" } = {}) {
  const ownerDocument = body.ownerDocument;
  const dialog = ownerDocument?.createElement("div");
  if (!dialog) {return () => {};}
  const escapeTarget = ownerDocument.defaultView ?? ownerDocument;
  dialog.className = "task-modal hidden notes-focus-dialog";
  dialog.hidden = true;
  dialog.setAttribute("data-test-skedpal", TASK_NOTES_DIALOG_TEST_ID);
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-label", `Expanded ${label.toLowerCase()}`);
  const header = buildNotesFocusHeader(ownerDocument, taskTitle, label);
  const placeholder = ownerDocument.createElement("div");
  placeholder.className = "notes-focus-placeholder";
  placeholder.setAttribute("data-test-skedpal", "notes-focus-placeholder");
  placeholder.setAttribute("aria-hidden", "true");
  body.classList.add("notes-focus-panel");
  body.appendChild(header);
  let restoreButton = null;

  function closeExpandedNotes() {
    if (!restoreButton) {return;}
    setManagedDialogOpen(dialog, false);
    body.removeAttribute(TASK_NOTES_EXPANDED_ATTRIBUTE);
    if (body.parentNode === dialog) {
      placeholder.parentNode?.insertBefore(body, placeholder);
    }
    placeholder.remove();
    dialog.remove();
    escapeTarget.removeEventListener("keydown", handleEscape, true);
    restoreButton = null;
  }

  function handleEscape(event) {
    if (event.key !== "Escape" || event.defaultPrevented) {return;}
    // Observe Escape before Editor.js closes its own menu and before the dialog can cancel.
    event.preventDefault();
    if (isTaskNotesEditorHandlingEscape(body, event.target)) {return;}
    event.stopPropagation();
    restoreButton?.click();
  }

  function containDialogEvent(event) {
    if (event.target === dialog || event.type === "keydown") {event.stopPropagation();}
  }

  function toggleExpandedNotes(expanded, button) {
    if (expanded) {
      const parent = body.parentNode;
      if (!parent) {return;}
      // Keep the original scroll range while the editor is in the dialog.
      const inlineStyle = ownerDocument.defaultView?.getComputedStyle(body);
      if (inlineStyle) {
        placeholder.style.blockSize = inlineStyle.blockSize;
        placeholder.style.marginBlockStart = inlineStyle.marginBlockStart;
        placeholder.style.marginBlockEnd = inlineStyle.marginBlockEnd;
      }
      restoreButton = button;
      parent.insertBefore(placeholder, body);
      (ownerDocument.body ?? parent).appendChild(dialog);
      dialog.appendChild(body);
      body.setAttribute(TASK_NOTES_EXPANDED_ATTRIBUTE, "");
      setManagedDialogOpen(dialog, true);
      escapeTarget.addEventListener("keydown", handleEscape, true);
    } else {
      closeExpandedNotes();
    }
    button.focus({ preventScroll: true });
  }

  const cleanupButton = addNotesFocusButton(actions, buttonTestId, toggleExpandedNotes);
  TASK_NOTES_DIALOG_CONTAINED_EVENTS.forEach((type) => dialog.addEventListener(type, containDialogEvent));
  return () => {
    closeExpandedNotes();
    cleanupButton();
    TASK_NOTES_DIALOG_CONTAINED_EVENTS.forEach((type) => dialog.removeEventListener(type, containDialogEvent));
    header.remove();
    body.classList.remove("notes-focus-panel");
  };
}
