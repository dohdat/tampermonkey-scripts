import { addNotesFocusButton } from "../notes-focus-button.js";
import { MODAL_SUSPENDED_ATTR, TASK_NOTES_CHECKLIST_SELECTION, TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR, TASK_NOTES_EDITOR_SELECTOR } from "../constants.js";
import { setManagedDialogOpen } from "../modal-micromodal.js";
import {
  TASK_NOTES_ATTACHMENT_IMAGE_SELECTOR,
  TASK_NOTES_AUTO_EXPAND_CONTROL_SELECTOR,
  TASK_NOTES_BULK_ALL_ATTRIBUTE,
  TASK_NOTES_BULK_CONTROLS_SELECTOR,
  TASK_NOTES_DIALOG_CONTAINED_EVENTS,
  TASK_NOTES_DIALOG_TEST_ID,
  TASK_NOTES_EXPANDED_ATTRIBUTE,
  TASK_NOTES_IMAGE_EXPAND_DELAY_MS,
  TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR,
  TASK_NOTES_OPEN_DIALOG_SELECTOR,
  TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR
} from "./task-notes-constants.js";

const originByExpandedNotesDialog = new WeakMap();

export function isTargetInExpandedNotesFor(target, owner) {
  const dialog = target?.closest?.(TASK_NOTES_OPEN_DIALOG_SELECTOR);
  const origin = originByExpandedNotesDialog.get(dialog);
  return Boolean(origin && owner.contains?.(origin));
}

function buildNotesFocusHeader(ownerDocument, taskTitle, label) {
  const header = ownerDocument.createElement("header");
  header.className = "notes-focus__header";
  header.setAttribute("data-test-skedpal", "notes-focus-header");
  const heading = ownerDocument.createElement(taskTitle ? "span" : "h2");
  heading.className = "notes-focus__label";
  heading.setAttribute("data-test-skedpal", "notes-focus-label");
  heading.textContent = label;
  header.appendChild(heading);
  if (taskTitle) {
    const title = ownerDocument.createElement("h2");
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

function buildNotesFocusDialog(ownerDocument, label) {
  const dialog = ownerDocument.createElement("div");
  dialog.className = "task-modal hidden notes-focus-dialog";
  dialog.hidden = true;
  dialog.setAttribute("data-test-skedpal", TASK_NOTES_DIALOG_TEST_ID);
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-label", `Expanded ${label.toLowerCase()}`);
  return dialog;
}

function showNotesFocusDialog(dialog, usePopover) {
  setManagedDialogOpen(dialog, true);
  if (usePopover) {
    dialog.setAttribute("popover", "manual");
    dialog.showPopover();
  }
}

function captureNotesClickFocus(editor, selection) {
  const document = editor.ownerDocument;
  const active = editor.contains(document.activeElement) ? document.activeElement : editor;
  const { anchorNode, anchorOffset } = selection ?? {};
  const scrollTop = editor.scrollTop;
  return () => {
    active.focus({ preventScroll: true });
    // Moving the editor resets its DOM selection. Restore the clicked caret.
    if (anchorNode && active.contains(anchorNode)) {
      const range = document.createRange();
      range.setStart(anchorNode, anchorOffset);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    editor.scrollTop = scrollTop;
  };
}

function setupNotesOverflowExpansion(body, expand) {
  const editor = body.querySelector?.(`:scope > ${TASK_NOTES_EDITOR_SELECTOR}`);
  if (!editor) {return () => {};}
  const document = editor.ownerDocument;
  let imageClickTimer;

  function canExpand() {
    return !body.hasAttribute(TASK_NOTES_EXPANDED_ATTRIBUTE) && editor.clientHeight > 0 && editor.scrollHeight > editor.clientHeight;
  }

  function expandEditor() {
    if (!canExpand()) {return;}
    const selection = document.getSelection();
    if (selection?.isCollapsed === false) {return;}
    expand(captureNotesClickFocus(editor, selection));
  }

  function cancelImageExpansion() {
    clearTimeout(imageClickTimer);
    imageClickTimer = undefined;
  }

  function handleNotesClick(event) {
    cancelImageExpansion();
    if (!canExpand() || event.defaultPrevented || event.detail > 1) {return;}
    const control = event.target?.closest?.(`${TASK_NOTES_AUTO_EXPAND_CONTROL_SELECTOR},${TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR}`);
    if (!control) {expandEditor(); return;}
    // Give the image its double-click gesture before moving the editor.
    if (control.matches?.(TASK_NOTES_ATTACHMENT_IMAGE_SELECTOR)) {
      imageClickTimer = setTimeout(expandEditor, TASK_NOTES_IMAGE_EXPAND_DELAY_MS);
    }
  }

  editor.addEventListener("click", handleNotesClick);
  document.addEventListener("pointerdown", cancelImageExpansion, true);
  return () => {
    cancelImageExpansion();
    document.removeEventListener("pointerdown", cancelImageExpansion, true);
    editor.removeEventListener("click", handleNotesClick);
  };
}

export function setupTaskNotesFocus(body, actions, { buttonTestId = "task-notes-expand", taskTitle = "", label = "Notes", expandOnOverflowClick = false } = {}) {
  const ownerDocument = body.ownerDocument;
  if (!ownerDocument) {return () => {};}
  const dialog = buildNotesFocusDialog(ownerDocument, label);
  const escapeTarget = ownerDocument.defaultView ?? ownerDocument;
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
    if (dialog.matches?.(":popover-open")) {dialog.hidePopover();}
    setManagedDialogOpen(dialog, false);
    body.removeAttribute(TASK_NOTES_EXPANDED_ATTRIBUTE);
    if (body.parentNode === dialog) {
      placeholder.parentNode?.insertBefore(body, placeholder);
    }
    placeholder.remove();
    dialog.remove();
    dialog.removeAttribute("popover");
    originByExpandedNotesDialog.delete(dialog);
    escapeTarget.removeEventListener("keydown", handleEscape, true);
    restoreButton = null;
  }

  function handleEscape(event) {
    if (event.key !== "Escape" || event.defaultPrevented || dialog.hasAttribute(MODAL_SUSPENDED_ATTR)) {return;}
    // Observe Escape before Editor.js closes its own menu and before the dialog can cancel.
    event.preventDefault();
    if (isTaskNotesEditorHandlingEscape(body, event.target)) {return;}
    event.stopPropagation();
    restoreButton?.click();
  }

  function containDialogEvent(event) {
    if (event.target === dialog || event.type === "keydown") {event.stopPropagation();}
  }

  function toggleExpandedNotes(expanded, button, restoreEditorFocus) {
    if (expanded) {
      const parent = body.parentNode;
      if (!parent) {return;}
      const openAbovePopover = body.closest?.(":popover-open");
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
      originByExpandedNotesDialog.set(dialog, placeholder);
      body.setAttribute(TASK_NOTES_EXPANDED_ATTRIBUTE, "");
      showNotesFocusDialog(dialog, Boolean(openAbovePopover));
      escapeTarget.addEventListener("keydown", handleEscape, true);
    } else {
      const wasAbovePopover = dialog.matches?.(":popover-open");
      closeExpandedNotes();
      if (wasAbovePopover) {
        // The modal stack restores the containing dialog after it observes this close.
        queueMicrotask(() => { if (button.isConnected) {button.focus({ preventScroll: true });} });
        return;
      }
    }
    if (restoreEditorFocus) {restoreEditorFocus();}
    else {button.focus({ preventScroll: true });}
  }

  const { expand, cleanup: cleanupButton } = addNotesFocusButton(actions, buttonTestId, toggleExpandedNotes);
  const cleanupOverflowExpansion = expandOnOverflowClick && setupNotesOverflowExpansion(body, expand);
  TASK_NOTES_DIALOG_CONTAINED_EVENTS.forEach((type) => dialog.addEventListener(type, containDialogEvent));
  return () => {
    closeExpandedNotes();
    if (cleanupOverflowExpansion) {cleanupOverflowExpansion();}
    cleanupButton();
    TASK_NOTES_DIALOG_CONTAINED_EVENTS.forEach((type) => dialog.removeEventListener(type, containDialogEvent));
    header.remove();
    body.classList.remove("notes-focus-panel");
  };
}
