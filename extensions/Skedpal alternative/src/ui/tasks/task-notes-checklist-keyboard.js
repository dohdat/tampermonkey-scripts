import { TASK_NOTES_CHECKLIST_SELECTION, TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR } from "../constants.js";
import {
  TASK_NOTES_BLOCK_CONTENT_SELECTOR,
  TASK_NOTES_BLOCK_WITH_ID_SELECTOR,
  TASK_NOTES_LIST_ROW_SELECTOR,
  TASK_NOTES_OPEN_DIALOG_SELECTOR,
  TASK_NOTES_ROW_MIDPOINT
} from "./task-notes-constants.js";
import { resolveTaskNotesRangeFromPoint } from "./task-notes-mousedown-state.js";

const { rootSelector, contentSelector } = TASK_NOTES_CHECKLIST_SELECTION;

function isChecklistReorderShortcut(event) {
  return event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey &&
    !event.defaultPrevented && !event.isComposing && (event.key === "ArrowUp" || event.key === "ArrowDown");
}

function findHoveredChecklistInput(holder, target) {
  const dialog = holder.closest(TASK_NOTES_OPEN_DIALOG_SELECTOR);
  if (!dialog || (target !== holder.ownerDocument.body && !dialog.contains(target))) {return null;}
  return holder.querySelector(`${rootSelector} ${contentSelector}:hover, ${rootSelector} ${TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR}:hover`);
}

function resolveChecklistInput(holder, target) {
  if (holder.contains(target) && target !== holder) {
    return target.closest(`${contentSelector},${TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR}`);
  }
  if (target.isContentEditable || target.matches?.("input,textarea,select")) {return null;}
  const hovered = findHoveredChecklistInput(holder, target);
  return hovered?.matches(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR) ? hovered.nextElementSibling : hovered;
}

function getAdjacentChecklist(list, moveUp) {
  const block = list.closest(TASK_NOTES_BLOCK_WITH_ID_SELECTOR);
  const adjacent = moveUp ? block?.previousElementSibling : block?.nextElementSibling;
  const content = adjacent?.querySelector(TASK_NOTES_BLOCK_CONTENT_SELECTOR);
  return content?.matches(rootSelector) ? content : null;
}

function getChecklistRowNeighbor(row, list, moveUp) {
  const neighbor = moveUp ? row.previousElementSibling : row.nextElementSibling;
  if (neighbor || row.parentElement !== list) {return neighbor;}
  const adjacent = getAdjacentChecklist(list, moveUp);
  return moveUp ? adjacent?.lastElementChild : adjacent?.firstElementChild;
}

function swapRowsAcrossChecklistBlocks(row, neighbor, target, selection) {
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  const destination = neighbor.parentElement;
  const next = neighbor.nextElementSibling;
  row.parentElement.insertBefore(neighbor, row);
  destination.insertBefore(row, next);
  target.focus({ preventScroll: true });
  if (target.contains(anchorNode) && target.contains(focusNode)) {
    selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
  }
}

export function setupTaskNotesChecklistReorder(holder, { before, after }) {
  const { ownerDocument } = holder;
  if (!ownerDocument) {return () => {};}

  function handleChecklistReorder(event) {
    if (!isChecklistReorderShortcut(event)) {return;}
    const target = resolveChecklistInput(holder, event.target);
    const row = target?.closest(TASK_NOTES_LIST_ROW_SELECTOR);
    const list = row?.closest(rootSelector);
    if (!list || row.querySelector(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR)?.getAttribute("aria-disabled") === "true") {return;}
    event.preventDefault();
    event.stopImmediatePropagation();

    const moveUp = event.key === "ArrowUp";
    const neighbor = getChecklistRowNeighbor(row, list, moveUp);
    if (!neighbor?.matches(TASK_NOTES_LIST_ROW_SELECTOR)) {return;}
    before();
    if (target !== ownerDocument.activeElement) {target.focus({ preventScroll: true });}
    if (neighbor.parentElement === row.parentElement) {
      // Move the neighbor to keep the active row and its caret connected.
      row.parentElement.insertBefore(neighbor, moveUp ? row.nextElementSibling : row);
    } else {
      swapRowsAcrossChecklistBlocks(row, neighbor, target, ownerDocument.getSelection());
    }
    after();
    target.scrollIntoView({ block: "nearest" });
  }

  ownerDocument.addEventListener("keydown", handleChecklistReorder, true);
  return () => ownerDocument.removeEventListener("keydown", handleChecklistReorder, true);
}

function isChecklistNavigationKey(event) {
  return !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey &&
    !event.defaultPrevented && !event.isComposing && (event.key === "ArrowUp" || event.key === "ArrowDown");
}

function getChecklistInputNeighbor(input, list, moveUp) {
  const inputs = Array.from(list.querySelectorAll(contentSelector));
  const index = inputs.indexOf(input);
  const neighbor = moveUp ? inputs[index - 1] : inputs[index + 1];
  if (neighbor) {return neighbor;}
  const adjacent = getAdjacentChecklist(list, moveUp);
  if (!adjacent) {return null;}
  const adjacentInputs = adjacent.querySelectorAll(contentSelector);
  return moveUp ? adjacentInputs[adjacentInputs.length - 1] : adjacentInputs[0];
}

function getChecklistEdgeLine(input, last) {
  const content = input.ownerDocument.createRange();
  content.selectNodeContents(input);
  const lines = Array.from(content.getClientRects()).filter((rect) => rect.height > 0);
  return last ? lines[lines.length - 1] : lines[0];
}

function getVerticalCenter(rect) {
  return rect.top + rect.height * TASK_NOTES_ROW_MIDPOINT;
}

function canMoveCaretWithinItem(input, caret, moveUp) {
  if (!caret.height) {return false;}
  const edgeLine = getChecklistEdgeLine(input, !moveUp);
  if (!edgeLine) {return false;}
  const y = getVerticalCenter(caret);
  return moveUp ? y > edgeLine.bottom : y < edgeLine.top;
}

function getCollapsedChecklistSelection(input) {
  const selection = input.ownerDocument.getSelection();
  if (!selection?.isCollapsed || !selection.rangeCount || !input.contains(selection.anchorNode)) {return null;}
  return selection;
}

function getChecklistNavigationContext(target, moveUp) {
  const input = target.closest?.(contentSelector);
  if (!input?.isContentEditable) {return null;}
  const list = input.closest(rootSelector);
  if (!list) {return null;}
  const selection = getCollapsedChecklistSelection(input);
  if (!selection) {return null;}
  const caret = selection.getRangeAt(0).getBoundingClientRect();
  // Let the browser move between visual lines of a wrapped item.
  if (canMoveCaretWithinItem(input, caret, moveUp)) {return null;}
  const next = getChecklistInputNeighbor(input, list, moveUp);
  return next?.isContentEditable ? { selection, input, caret, next } : null;
}

function getChecklistCaretColumn(context, previousMove) {
  const { selection, input, caret } = context;
  if (previousMove?.node === selection.anchorNode && previousMove.offset === selection.anchorOffset) {return previousMove.x;}
  return caret.height ? caret.left : input.getBoundingClientRect().left;
}

function setChecklistCaret(input, x, moveUp, selection) {
  input.focus({ preventScroll: true });
  input.scrollIntoView({ block: "nearest" });
  const bounds = input.getBoundingClientRect();
  const line = getChecklistEdgeLine(input, moveUp) ?? bounds;
  const point = Math.min(Math.max(x, bounds.left), bounds.right - 1);
  const caret = resolveTaskNotesRangeFromPoint(point, getVerticalCenter(line), input.ownerDocument);
  if (caret && input.contains(caret.startContainer)) {
    selection.collapse(caret.startContainer, caret.startOffset);
    return;
  }
  const edge = input.ownerDocument.createRange();
  edge.selectNodeContents(input);
  edge.collapse(!moveUp);
  selection.collapse(edge.startContainer, edge.startOffset);
}

export function setupTaskNotesChecklistNavigation(holder) {
  if (typeof holder.addEventListener !== "function" || typeof holder.removeEventListener !== "function") {return () => {};}
  let lastMove = null;

  function navigateChecklist(event) {
    const previousMove = lastMove;
    lastMove = null;
    if (!isChecklistNavigationKey(event)) {return;}
    const moveUp = event.key === "ArrowUp";
    const context = getChecklistNavigationContext(event.target, moveUp);
    if (!context) {return;}

    event.preventDefault();
    event.stopImmediatePropagation();
    const { selection, next } = context;
    const x = getChecklistCaretColumn(context, previousMove);
    setChecklistCaret(next, x, moveUp, selection);
    lastMove = { node: selection.anchorNode, offset: selection.anchorOffset, x };
  }

  holder.addEventListener("keydown", navigateChecklist, true);
  return () => holder.removeEventListener("keydown", navigateChecklist, true);
}
