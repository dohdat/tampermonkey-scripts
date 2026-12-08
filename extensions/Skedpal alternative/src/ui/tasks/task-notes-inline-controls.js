import {
  TASK_NOTES_INLINE_TOOLBAR_BUTTON_SELECTOR,
  TASK_NOTES_INLINE_TOOLBAR_LEFT,
  TASK_NOTES_INLINE_TOOLBAR_SELECTOR,
  TASK_NOTES_INLINE_TOOLBAR_SURFACE_SELECTOR,
  TASK_NOTES_INLINE_TOOLBAR_TEST_ID,
  TASK_NOTES_INLINE_TOOLBAR_TOP,
  TASK_NOTES_OPEN_INLINE_CONVERSION_SELECTOR,
  TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR
} from "./task-notes-constants.js";
import { resolveTaskNotesInlineToolbarPosition, resolveTaskNotesSelectionAnchorRect } from "./task-notes-toolbar-position.js";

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

export class ClearFormattingInlineTool extends InlineDecorationTool {
  static format = {
    id: "clear-formatting", title: "Clear formatting", command: "removeFormat", sanitize: {},
    path: "M4 7h12m-9 12 5-12m3 8 5 5m0-5-5 5"
  };
}

function getInlineToolbarBounds(holder) {
  const { left, top, right, bottom } = holder.getBoundingClientRect();
  const viewport = holder.ownerDocument.documentElement;
  return {
    left: Math.max(0, left),
    top: Math.max(0, top),
    right: Math.min(viewport.clientWidth, right),
    bottom: Math.min(viewport.clientHeight, bottom)
  };
}

function positionInlineToolbar(holder, popover, selection) {
  const toolbar = popover.parentElement;
  const parent = toolbar.offsetParent;
  const surface = popover.querySelector(TASK_NOTES_INLINE_TOOLBAR_SURFACE_SELECTOR);
  if (!parent || !surface || !holder.contains(selection?.anchorNode)) {return;}
  const selected = resolveTaskNotesSelectionAnchorRect(selection);
  if (!selected) {return;}
  const bounds = getInlineToolbarBounds(holder);
  if (selected.bottom <= bounds.top || selected.top >= bounds.bottom) {return;}
  const position = resolveTaskNotesInlineToolbarPosition(bounds, selected, surface.getBoundingClientRect());
  const origin = parent.getBoundingClientRect();
  toolbar.setAttribute("data-test-skedpal", TASK_NOTES_INLINE_TOOLBAR_TEST_ID);
  toolbar.style.setProperty(TASK_NOTES_INLINE_TOOLBAR_LEFT, `${position.left - origin.left - parent.clientLeft}px`);
  toolbar.style.setProperty(TASK_NOTES_INLINE_TOOLBAR_TOP, `${position.top - origin.top - parent.clientTop}px`);
}

function setupInlineToolbarPositioning(holder) {
  const document = holder.ownerDocument;
  const view = document.defaultView;
  if (!view) {return () => {};}
  let frame;
  let toolbar;

  function syncPosition() {
    const popover = holder.querySelector(TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR);
    if (popover) {
      toolbar = popover.parentElement;
      positionInlineToolbar(holder, popover, document.getSelection());
    } else {
      toolbar?.removeAttribute("data-test-skedpal");
      toolbar = null;
    }
  }

  function schedulePosition() {
    if (!toolbar || frame !== undefined) {return;}
    frame = view.requestAnimationFrame(() => {
      frame = undefined;
      syncPosition();
    });
  }

  function handlePopoverMutation(records) {
    if (records.some(({ target }) => target.matches?.(TASK_NOTES_INLINE_TOOLBAR_SELECTOR) ||
      target.parentElement?.matches(TASK_NOTES_INLINE_TOOLBAR_SELECTOR))) {syncPosition();}
  }

  // Editor.js opens the popover asynchronously after the selection event.
  const observer = new view.MutationObserver(handlePopoverMutation);
  observer.observe(holder, { childList: true, subtree: true, attributeFilter: ["class"] });
  document.addEventListener("scroll", schedulePosition, true);
  view.addEventListener("resize", schedulePosition);
  return () => {
    observer.disconnect();
    document.removeEventListener("scroll", schedulePosition, true);
    view.removeEventListener("resize", schedulePosition);
    if (frame !== undefined) {view.cancelAnimationFrame(frame);}
    toolbar?.removeAttribute("data-test-skedpal");
  };
}

export function setupTaskNotesInlineControls(holder, getEditor) {
  const document = holder.ownerDocument;
  if (!document?.getSelection || !holder.querySelector) {return () => {};}
  const cleanupPositioning = setupInlineToolbarPositioning(holder);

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
    cleanupPositioning();
    document.removeEventListener("selectionchange", preserveConversionSelection, true);
    document.removeEventListener("pointerdown", handleOutsidePointer, true);
    holder.removeEventListener("mousedown", preserveTextFocus, true);
    holder.removeEventListener("keydown", handleEscape, true);
  };
}
