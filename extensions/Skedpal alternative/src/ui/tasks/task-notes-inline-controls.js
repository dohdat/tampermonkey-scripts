import {
  TASK_NOTES_INLINE_TOOLBAR_BUTTON_SELECTOR,
  TASK_NOTES_INLINE_TOOLBAR_SELECTOR,
  TASK_NOTES_OPEN_INLINE_CONVERSION_SELECTOR,
  TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR
} from "./task-notes-constants.js";

class InlineDecorationTool {
  static isInline = true;

  constructor({ config = {} } = {}) {
    this.config = config;
  }

  static get sanitize() {
    return this.format.sanitize;
  }

  render() {
    const { id, title, path, command } = this.constructor.format;
    return {
      name: id,
      hint: { title },
      icon: `<svg role="img" aria-label="${title}" data-test-skedpal="task-notes-${id}-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path data-test-skedpal="task-notes-${id}-path" d="${path}"/>
      </svg>`,
      isActive: () => document.queryCommandState(command),
      onActivate: () => {
        this.config.onBeforeInlineFormat?.();
        if (document.execCommand(command)) {this.config.onBlockMutation?.();}
      }
    };
  }
}

export class UnderlineInlineTool extends InlineDecorationTool {
  static format = {
    id: "underline", title: "Underline", command: "underline", sanitize: { u: {} },
    path: "M8.5 7v4a3.5 3.5 0 0 0 7 0V7M8 17.5h8"
  };
}

export class StrikethroughInlineTool extends InlineDecorationTool {
  static format = {
    id: "strikethrough", title: "Strikethrough", command: "strikeThrough", sanitize: { s: {}, strike: {}, del: {} },
    path: "M15.5 8.25C14.65 7.45 13.4 7 12 7c-2.1 0-3.5 1-3.5 2.45 0 1.1.9 1.9 2.6 2.55m1.8 0c1.7.65 2.6 1.45 2.6 2.55C15.5 16 14.1 17 12 17c-1.55 0-3.05-.5-4-1.4M6.5 12h11"
  };
}

export function setupTaskNotesInlineControls(holder, getEditor) {
  const document = holder.ownerDocument;
  if (!document?.getSelection || !holder.querySelector) {return () => {};}

  function preserveConversionSelection(event) {
    const menu = holder.querySelector(TASK_NOTES_OPEN_INLINE_CONVERSION_SELECTOR);
    if (!menu) {return;}
    const { activeElement } = document;
    const selection = document.getSelection();
    // Editor.js colors the selected text while opening Convert to, which fires selectionchange.
    // Its listener rebuilds the toolbar and immediately destroys the conversion submenu.
    if (menu.contains(activeElement) || (holder.contains(activeElement) && !selection?.isCollapsed && activeElement?.contains(selection?.anchorNode))) {
      event.stopImmediatePropagation();
    }
  }

  function handleOutsidePointer(event) {
    if (!holder.querySelector(TASK_NOTES_OPEN_INLINE_CONVERSION_SELECTOR)) {return;}
    if (holder.querySelector(TASK_NOTES_INLINE_TOOLBAR_SELECTOR)?.contains(event.target)) {return;}
    getEditor()?.inlineToolbar?.close();
  }

  function preserveTextFocus(event) {
    if (event.button === 0 && event.target?.closest?.(TASK_NOTES_INLINE_TOOLBAR_BUTTON_SELECTOR)) {
      event.preventDefault();
    }
  }

  function handleEscape(event) {
    if (event.key !== "Escape" || !holder.querySelector(TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR)) {return;}
    event.preventDefault();
    event.stopImmediatePropagation();
    getEditor()?.inlineToolbar?.close();
    const selection = document.getSelection();
    if (holder.contains(selection?.anchorNode)) {selection.collapseToEnd();}
  }

  document.addEventListener("selectionchange", preserveConversionSelection, true);
  document.addEventListener("pointerdown", handleOutsidePointer, true);
  holder.addEventListener("mousedown", preserveTextFocus, true);
  holder.addEventListener("keydown", handleEscape, true);
  return () => {
    document.removeEventListener("selectionchange", preserveConversionSelection, true);
    document.removeEventListener("pointerdown", handleOutsidePointer, true);
    holder.removeEventListener("mousedown", preserveTextFocus, true);
    holder.removeEventListener("keydown", handleEscape, true);
  };
}
