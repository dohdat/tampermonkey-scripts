import { TASK_NOTES_INLINE_COMMAND_TAGS } from "./task-notes-constants.js";

const TASK_NOTES_TEXT_NODE = 3;
const TASK_NOTES_INLINE_STYLE_MATCHERS = Object.freeze({
  bold: (node, computedStyle) => /^(bold|bolder|[6-9]00)$/.test(
    String(computedStyle?.fontWeight || node?.style?.fontWeight || "")
  ),
  italic: (node, computedStyle) => String(
    computedStyle?.fontStyle || node?.style?.fontStyle || ""
  ).includes("italic"),
  underline: (node, computedStyle) => String(
    computedStyle?.textDecorationLine ||
    computedStyle?.textDecoration ||
    node?.style?.textDecorationLine ||
    node?.style?.textDecoration ||
    ""
  ).includes("underline"),
  strikethrough: (node, computedStyle) => String(
    computedStyle?.textDecorationLine ||
    computedStyle?.textDecoration ||
    node?.style?.textDecorationLine ||
    node?.style?.textDecoration ||
    ""
  ).includes("line-through")
});

function selectionBelongsToTaskNotesEditor(taskNotesEditor, selection) {
  if (!taskNotesEditor || !selection) {return false;}
  const anchorNode = selection.anchorNode || null;
  if (!anchorNode) {return false;}
  if (typeof taskNotesEditor.contains === "function") {
    return taskNotesEditor.contains(anchorNode);
  }
  return anchorNode === taskNotesEditor;
}

function getTaskNotesSelectionAnchorNode(selection) {
  if (!selection) {return null;}
  if (selection.rangeCount) {
    const range = selection.getRangeAt?.(0);
    if (range?.startContainer) {return range.startContainer;}
  }
  return selection.anchorNode || null;
}

function getTaskNotesSelectionElement(node) {
  return node?.nodeType === TASK_NOTES_TEXT_NODE ? node.parentNode || null : node || null;
}

function getTaskNotesComputedStyle(node) {
  if (!node || typeof window?.getComputedStyle !== "function") {return null;}
  return window.getComputedStyle(node);
}

function hasTaskNotesInlineStyleMatch(commandId, node, computedStyle) {
  const matcher = TASK_NOTES_INLINE_STYLE_MATCHERS[commandId];
  return typeof matcher === "function" ? matcher(node, computedStyle) : false;
}

function getTaskNotesInlineStateStartNode(taskNotesEditor, commandId, selection) {
  if (!taskNotesEditor || !commandId || !selectionBelongsToTaskNotesEditor(taskNotesEditor, selection)) {
    return null;
  }
  return getTaskNotesSelectionElement(getTaskNotesSelectionAnchorNode(selection));
}

export function getTaskNotesInlineCommandState(taskNotesEditor, commandId, selection) {
  let current = getTaskNotesInlineStateStartNode(taskNotesEditor, commandId, selection);
  if (!current) {return null;}
  while (current && current !== taskNotesEditor) {
    const tagName = String(current.tagName || "").toLowerCase();
    if ((TASK_NOTES_INLINE_COMMAND_TAGS[commandId] || []).includes(tagName)) {
      return true;
    }
    if (hasTaskNotesInlineStyleMatch(commandId, current, getTaskNotesComputedStyle(current))) {
      return true;
    }
    current = current.parentNode || null;
  }
  return false;
}
