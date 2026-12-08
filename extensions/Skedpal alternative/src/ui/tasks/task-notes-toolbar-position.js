import { TASK_NOTES_INLINE_TOOLBAR_VERTICAL_GAP, TASK_NOTES_TOOLBAR_GAP, TASK_NOTES_TOOLBAR_PADDING } from "./task-notes-constants.js";

const TASK_NOTES_DIVISOR_TWO = 2;

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeRectValue(value) {
  return isFiniteNumber(value) ? value : 0;
}

function normalizeRect(rect) {
  if (!rect) {return null;}
  const left = normalizeRectValue(rect.left);
  const top = normalizeRectValue(rect.top);
  const width = normalizeRectValue(rect.width);
  const height = normalizeRectValue(rect.height);
  const right = isFiniteNumber(rect.right) ? rect.right : left + width;
  const bottom = isFiniteNumber(rect.bottom) ? rect.bottom : top + height;
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(0, right - left || width),
    height: Math.max(0, bottom - top || height)
  };
}

function isVisibleRect(rect) {
  return Boolean(rect) && rect.width > 0 && rect.height > 0;
}

function mergeRectBounds(bounds, rect) {
  if (!isVisibleRect(rect)) {return bounds;}
  if (!bounds) {
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom
    };
  }
  return {
    left: Math.min(bounds.left, rect.left),
    top: Math.min(bounds.top, rect.top),
    right: Math.max(bounds.right, rect.right),
    bottom: Math.max(bounds.bottom, rect.bottom)
  };
}

function buildRectFromBounds(bounds) {
  if (!bounds) {return null;}
  return normalizeRect({
    left: bounds.left,
    top: bounds.top,
    right: bounds.right,
    bottom: bounds.bottom
  });
}

export function resolveTaskNotesSelectionAnchorRect(selection) {
  if (!selection?.rangeCount || selection.isCollapsed) {return null;}
  const range = selection.getRangeAt?.(0);
  if (!range) {return null;}
  const boundingRect = normalizeRect(range.getBoundingClientRect?.());
  if (isVisibleRect(boundingRect)) {return boundingRect;}
  const clientRects = Array.from(range.getClientRects?.() || [])
    .map((rect) => normalizeRect(rect))
    .filter((rect) => isVisibleRect(rect));
  const mergedBounds = clientRects.reduce((bounds, rect) => mergeRectBounds(bounds, rect), null);
  return buildRectFromBounds(mergedBounds);
}

function clampToolbarOffset(value, minValue, maxValue) {
  if (!isFiniteNumber(value)) {return minValue;}
  if (maxValue < minValue) {return minValue;}
  return Math.min(Math.max(value, minValue), maxValue);
}

export function resolveTaskNotesInlineToolbarPosition(bounds, selection, toolbar) {
  const minLeft = bounds.left + TASK_NOTES_TOOLBAR_PADDING;
  const maxLeft = bounds.right - toolbar.width - TASK_NOTES_TOOLBAR_PADDING;
  const minTop = bounds.top + TASK_NOTES_TOOLBAR_PADDING;
  const maxTop = bounds.bottom - toolbar.height - TASK_NOTES_TOOLBAR_PADDING;
  const right = selection.right + TASK_NOTES_TOOLBAR_GAP;
  const left = selection.left - toolbar.width - TASK_NOTES_TOOLBAR_GAP;
  const below = selection.bottom + TASK_NOTES_INLINE_TOOLBAR_VERTICAL_GAP;

  let position = { left: right, top: below };
  if (right > maxLeft) {
    position = left >= minLeft
      ? { left, top: below }
      : { left: selection.left, top: below <= maxTop ? below : selection.top - toolbar.height - TASK_NOTES_TOOLBAR_GAP };
  }
  return {
    left: clampToolbarOffset(position.left, minLeft, maxLeft),
    top: clampToolbarOffset(position.top, minTop, maxTop)
  };
}

export function resolveTaskNotesToolbarPosition({
  containerRect,
  selectionRect,
  toolbarRect,
  gap = TASK_NOTES_TOOLBAR_GAP,
  padding = TASK_NOTES_TOOLBAR_PADDING
}) {
  const normalizedContainerRect = normalizeRect(containerRect);
  const normalizedSelectionRect = normalizeRect(selectionRect);
  const normalizedToolbarRect = normalizeRect(toolbarRect);
  if (!isVisibleRect(normalizedContainerRect)) {return null;}
  if (!isVisibleRect(normalizedSelectionRect)) {return null;}
  if (!isVisibleRect(normalizedToolbarRect)) {return null;}

  const toolbarWidth = normalizedToolbarRect.width;
  const toolbarHeight = normalizedToolbarRect.height;
  const containerWidth = normalizedContainerRect.width;
  const containerHeight = normalizedContainerRect.height;
  const selectionCenter = normalizedSelectionRect.left
    - normalizedContainerRect.left
    + (normalizedSelectionRect.width / TASK_NOTES_DIVISOR_TWO);
  const preferredLeft = selectionCenter - (toolbarWidth / TASK_NOTES_DIVISOR_TWO);
  const maxLeft = containerWidth - toolbarWidth - padding;
  const left = clampToolbarOffset(preferredLeft, padding, maxLeft);

  const topAbove = normalizedSelectionRect.top - normalizedContainerRect.top - toolbarHeight - gap;
  const minTop = -(toolbarHeight + gap);
  const maxTop = containerHeight - toolbarHeight - padding;
  const top = topAbove >= padding
    ? clampToolbarOffset(topAbove, minTop, maxTop)
    : minTop;

  return {
    left: Math.round(left),
    top: Math.round(top)
  };
}

export function resetTaskNotesToolbarPosition(toolbar) {
  if (!toolbar?.style) {return;}
  toolbar.style.left = "";
  toolbar.style.top = "";
}

export function applyTaskNotesToolbarPosition(toolbar, containerRect, selectionRect) {
  const toolbarRect = toolbar?.getBoundingClientRect?.() || null;
  const position = resolveTaskNotesToolbarPosition({
    containerRect,
    selectionRect,
    toolbarRect
  });
  if (!position || !toolbar?.style) {
    resetTaskNotesToolbarPosition(toolbar);
    return false;
  }
  toolbar.style.left = `${position.left}px`;
  toolbar.style.top = `${position.top}px`;
  return true;
}
