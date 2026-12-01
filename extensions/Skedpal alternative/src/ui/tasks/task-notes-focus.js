import { addNotesFocusButton } from "../notes-focus-button.js";
import { TASK_NOTES_CHECKLIST_SELECTION, TASK_NOTES_EDITOR_SELECTOR } from "../constants.js";
import {
  TASK_NOTES_BULK_ALL_ATTRIBUTE,
  TASK_NOTES_BULK_CONTROLS_SELECTOR,
  TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR
} from "./task-notes-constants.js";

export function setupTaskNotesFocus(body, actions, { buttonTestId = "task-notes-expand", taskTitle = "" } = {}) {
  if (typeof body.showPopover !== "function") {return () => {};}
  const ownerDocument = body.ownerDocument;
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
  body.classList.add("notes-focus-panel");
  body.appendChild(header);
  let restoreButton = null;

  function closeExpandedNotes() {
    if (!restoreButton) {return;}
    if (body.isConnected !== false) {body.hidePopover();}
    body.removeAttribute("popover");
    body.removeAttribute("role");
    body.removeAttribute("aria-label");
    ownerDocument.removeEventListener("keydown", handleEscape, true);
    restoreButton = null;
  }

  function handleEscape(event) {
    if (event.key !== "Escape" || event.defaultPrevented) {return;}
    if (event.target?.closest?.(TASK_NOTES_BULK_CONTROLS_SELECTOR)) {return;}
    if (body.querySelector?.('[data-test-skedpal="task-notes-action-menu"]:popover-open')) {return;}
    const editor = event.target?.closest?.(TASK_NOTES_EDITOR_SELECTOR);
    if (editor?.querySelector(TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR)) {return;}
    if (editor?.hasAttribute?.(TASK_NOTES_BULK_ALL_ATTRIBUTE)) {return;}
    if (editor?.querySelector(`[data-test-skedpal="${TASK_NOTES_CHECKLIST_SELECTION.selectionTestId}"]`)) {return;}
    event.preventDefault();
    event.stopPropagation();
    restoreButton?.click();
  }

  function toggleExpandedNotes(expanded, button) {
    if (expanded) {
      restoreButton = button;
      body.setAttribute("popover", "manual");
      body.setAttribute("role", "region");
      body.setAttribute("aria-label", "Expanded notes");
      body.showPopover();
      ownerDocument.addEventListener("keydown", handleEscape, true);
    } else {
      closeExpandedNotes();
    }
    button.focus({ preventScroll: true });
  }

  const cleanupButton = addNotesFocusButton(actions, buttonTestId, toggleExpandedNotes);
  return () => {
    closeExpandedNotes();
    cleanupButton();
    header.remove();
    body.classList.remove("notes-focus-panel");
  };
}
