import {
  TASK_NOTES_BULK_ALL_ATTRIBUTE,
  TASK_NOTES_INLINE_TOOLBAR_BUTTON_SELECTOR,
  TASK_NOTES_REDACTOR_SELECTOR,
  TASK_NOTES_TEXT_INPUT_SELECTOR
} from "./task-notes-constants.js";

function isSelectAllShortcut(event) {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
    && !event.defaultPrevented && !event.isComposing && event.key.toLowerCase() === "a";
}

function selectContents(document, element) {
  const range = document.createRange();
  range.selectNodeContents(element);
  const selection = document.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

export function createTaskNotesSelectAll(holder, getEditor) {
  const document = holder.ownerDocument;
  let selectedInput;

  function reset() {
    selectedInput = null;
  }

  function isInlineTool(node) {
    const button = node?.closest?.(TASK_NOTES_INLINE_TOOLBAR_BUTTON_SELECTOR);
    return Boolean(button && holder.contains(button));
  }

  function isTextSelected() {
    if (!selectedInput || (document.activeElement !== selectedInput && !isInlineTool(document.activeElement))) {return false;}
    if (selectedInput.tagName === "TEXTAREA") {
      return selectedInput.selectionStart === 0 && selectedInput.selectionEnd === selectedInput.value.length;
    }
    const selection = document.getSelection();
    if (!selection?.rangeCount) {return false;}
    // The toolbar can restore the same text selection using a new range inside an inline tag.
    const range = selection.getRangeAt(0);
    return selectedInput.contains(range.commonAncestorContainer) && range.toString() === selectedInput.textContent;
  }

  function selectText(input) {
    // Editor.js opens its inline toolbar in response to the native text selection change.
    if (input.tagName === "TEXTAREA") {input.select();}
    else {selectContents(document, input);}
    selectedInput = input;
  }

  function selectBlocks(redactor) {
    reset();
    getEditor()?.inlineToolbar?.close();
    holder.setAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE, "");
    holder.focus({ preventScroll: true });
    selectContents(document, redactor);
  }

  function handleKeydown(event) {
    if (!isSelectAllShortcut(event)) {
      if (!["Alt", "AltGraph", "Control", "Meta", "Shift", "Unidentified"].includes(event.key)) {reset();}
      return false;
    }
    const redactor = event.target === holder || isInlineTool(event.target)
      ? holder.querySelector(TASK_NOTES_REDACTOR_SELECTOR)
      : event.target?.closest?.(TASK_NOTES_REDACTOR_SELECTOR);
    if (!redactor) {return false;}
    event.preventDefault();
    event.stopImmediatePropagation();
    // A held shortcut advances to block selection once, then leaves it in place.
    if (holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE)) {return false;}
    const input = event.target?.closest?.(TASK_NOTES_TEXT_INPUT_SELECTOR);
    if (input && !isTextSelected()) {selectText(input);}
    else {selectBlocks(redactor);}
    return true;
  }

  return { handleKeydown, reset, isTextSelected };
}
