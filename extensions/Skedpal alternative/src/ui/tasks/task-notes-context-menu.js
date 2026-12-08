import { showNotificationBanner } from "../notifications.js";
import {
  TASK_NOTES_BLOCK_CONTEXT_ACTIONS,
  TASK_NOTES_BLOCK_CONTEXT_TARGET_SELECTOR,
  TASK_NOTES_BLOCK_WITH_ID_SELECTOR,
  TASK_NOTES_BULK_ALL_ATTRIBUTE,
  TASK_NOTES_CONTEXT_MENU_OPEN_ATTRIBUTE,
  TASK_NOTES_CONTEXT_MENU_SELECTOR,
  TASK_NOTES_CONTEXT_MOUSE_BUTTON,
  TASK_NOTES_INLINE_TOOLBAR_SELECTOR,
  TASK_NOTES_REDACTOR_SELECTOR,
  TASK_NOTES_TEXT_CONTEXT_ACTIONS,
  TASK_NOTES_TEXT_INPUT_SELECTOR
} from "./task-notes-constants.js";
import { resolveTaskNotesInlineToolbarPosition } from "./task-notes-toolbar-position.js";

function openClickedBlockSettings(target, getEditor) {
  const content = target?.closest?.(TASK_NOTES_BLOCK_CONTEXT_TARGET_SELECTOR);
  const id = content?.closest(TASK_NOTES_BLOCK_WITH_ID_SELECTOR)?.dataset.id;
  if (!id) {return false;}
  const editor = getEditor();
  if (!editor?.toolbar || !editor.caret.setToBlock(id, "start")) {return false;}
  editor.toolbar.toggleBlockSettings(true);
  return true;
}

function findContextSelection(holder, target) {
  const document = holder.ownerDocument;
  const selection = document.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) {return null;}
  const range = selection.getRangeAt(0);
  if (!holder.contains(range.commonAncestorContainer)) {return null;}
  if (holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE)) {return { range, input: holder, blocks: true };}
  const input = target?.closest?.(TASK_NOTES_TEXT_INPUT_SELECTOR);
  if (!input?.closest(TASK_NOTES_REDACTOR_SELECTOR) || !input.contains(range.commonAncestorContainer)) {return null;}
  return { range, input, blocks: false };
}

function buildActionButton(document, { id, label, shortcut }, modifier) {
  const button = document.createElement("button");
  button.type = "button";
  button.tabIndex = -1;
  button.className = "task-action-menu-item";
  button.setAttribute("role", "menuitem");
  button.setAttribute("data-test-skedpal", `task-notes-context-${id}`);
  button.dataset.notesContextAction = id;
  button.textContent = label;
  if (shortcut) {
    const hint = document.createElement("kbd");
    hint.className = "task-action-menu-shortcut";
    hint.setAttribute("aria-hidden", "true");
    hint.setAttribute("data-test-skedpal", "task-notes-context-shortcut");
    hint.textContent = `${modifier}+${shortcut}`;
    button.appendChild(hint);
  }
  return button;
}

function buildMenu(document, mode) {
  const menu = document.createElement("div");
  menu.className = "task-actions-menu task-notes-context-menu";
  menu.setAttribute("data-test-skedpal", "task-notes-context-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", mode.blocks ? "Selected Notes blocks" : "Selected Notes text");
  const groups = mode.blocks ? TASK_NOTES_BLOCK_CONTEXT_ACTIONS : TASK_NOTES_TEXT_CONTEXT_ACTIONS;
  const modifier = /Mac/i.test(document.defaultView.navigator.platform) ? "⌘" : "Ctrl";
  groups.forEach((group, index) => {
    if (index) {
      const divider = document.createElement("div");
      divider.className = "task-action-menu-divider";
      divider.setAttribute("role", "separator");
      divider.setAttribute("data-test-skedpal", "task-notes-context-divider");
      menu.appendChild(divider);
    }
    group.forEach((action) => menu.appendChild(buildActionButton(document, action, modifier)));
  });
  return menu;
}

function showMenu(menu, holder, event, mode) {
  if (typeof menu.showPopover === "function") {menu.setAttribute("popover", "manual");}
  holder.appendChild(menu);
  menu.showPopover?.();
  const view = holder.ownerDocument.defaultView;
  const bounds = { left: 0, top: 0, right: view.innerWidth, bottom: view.innerHeight };
  const anchor = event.clientX || event.clientY
    ? { left: event.clientX, right: event.clientX, top: event.clientY, bottom: event.clientY }
    : mode.range.getBoundingClientRect();
  const { left, top } = resolveTaskNotesInlineToolbarPosition(bounds, anchor, menu.getBoundingClientRect());
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.querySelector("button")?.focus({ preventScroll: true });
}

function restoreSelection(holder, mode) {
  if (!holder.contains(mode.range.commonAncestorContainer)) {return false;}
  mode.input.focus({ preventScroll: true });
  const selection = holder.ownerDocument.getSelection();
  selection.removeAllRanges();
  selection.addRange(mode.range);
  return true;
}

function runTextAction(holder, id, getEditor, mutation) {
  if (id === "link" || id === "convert-to") {
    getEditor()?.inlineToolbar?.open();
    holder.querySelector(`${TASK_NOTES_INLINE_TOOLBAR_SELECTOR} [data-item-name="${id}"]`)?.click();
    return;
  }
  const writes = id !== "copy";
  if (writes) {mutation.before?.();}
  if (holder.ownerDocument.execCommand(id)) {
    if (writes) {mutation.after?.();}
  } else if (id === "cut" || id === "copy" || id === "paste") {
    showNotificationBanner("Use the keyboard shortcut to access the clipboard.");
  }
}

function focusMenuItem(menu, event) {
  const buttons = [...menu.querySelectorAll("button")];
  const index = buttons.indexOf(event.target);
  const movements = { ArrowDown: 1, ArrowUp: -1, Home: -index, End: buttons.length - index - 1 };
  if (!Object.hasOwn(movements, event.key)) {return;}
  event.preventDefault();
  event.stopPropagation();
  const next = (index + movements[event.key] + buttons.length) % buttons.length;
  buttons[next]?.focus({ preventScroll: true });
}

export function setupTaskNotesContextMenu(holder, getEditor, { bulk, before, after }) {
  const document = holder.ownerDocument;
  if (!document?.getSelection || !document.defaultView) {return () => {};}
  let menu, mode;

  function close(restore = false) {
    if (!menu) {return;}
    menu.remove();
    menu = null;
    holder.removeAttribute(TASK_NOTES_CONTEXT_MENU_OPEN_ATTRIBUTE);
    if (restore) {restoreSelection(holder, mode);}
    mode = null;
  }

  function preserveSelection(event) {
    if (event.button === TASK_NOTES_CONTEXT_MOUSE_BUTTON && findContextSelection(holder, event.target)) {event.preventDefault();}
  }

  function open(event) {
    const next = findContextSelection(holder, event.target);
    if (!next && !openClickedBlockSettings(event.target, getEditor)) {return;}
    event.preventDefault();
    event.stopPropagation();
    close();
    if (!next) {return;}
    mode = { ...next, range: next.range.cloneRange() };
    holder.setAttribute(TASK_NOTES_CONTEXT_MENU_OPEN_ATTRIBUTE, "");
    menu = buildMenu(document, mode);
    showMenu(menu, holder, event, mode);
  }

  function handleClick(event) {
    const button = event.target?.closest?.("[data-notes-context-action]");
    if (!menu?.contains(button)) {return;}
    event.stopImmediatePropagation();
    const { notesContextAction: id } = button.dataset;
    const action = mode.blocks ? bulk?.[id] : () => runTextAction(holder, id, getEditor, { before, after });
    const current = mode;
    close();
    if (restoreSelection(holder, current)) {action?.();}
  }

  function handleKeydown(event) {
    if (!menu?.contains(event.target)) {return;}
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopImmediatePropagation();
      close(true);
      return;
    }
    focusMenuItem(menu, event);
  }

  function dismissOutside(event) {
    if (!event.target?.closest?.(TASK_NOTES_CONTEXT_MENU_SELECTOR)) {close();}
  }

  const listeners = [
    [holder, "mousedown", preserveSelection], [holder, "contextmenu", open], [holder, "click", handleClick],
    [holder, "keydown", handleKeydown], [document, "pointerdown", dismissOutside], [document, "scroll", dismissOutside]
  ];
  listeners.forEach(([target, type, listener]) => target.addEventListener(type, listener, true));
  return () => {
    listeners.forEach(([target, type, listener]) => target.removeEventListener(type, listener, true));
    close();
  };
}
