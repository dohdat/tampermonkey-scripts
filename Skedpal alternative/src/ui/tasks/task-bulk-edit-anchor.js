import { getSelectedTaskCards } from "./task-selection-utils.js";

function mergeBulkEditCardRects(cards) {
  const rects = cards
    .map((card) => card?.getBoundingClientRect?.())
    .filter((rect) =>
      rect &&
      [rect.left, rect.top, rect.right, rect.bottom].every(Number.isFinite)
    );
  if (!rects.length) {return null;}
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top
  };
}

function resolveBulkEditSelectionAnchorRect(targetIds = []) {
  const idSet = new Set(targetIds.filter(Boolean));
  if (!idSet.size) {return null;}
  const cards = getSelectedTaskCards()
    .filter((card) => idSet.has(card?.dataset?.taskId || ""));
  return mergeBulkEditCardRects(cards);
}

export function resolveBulkEditAnchorRect(options = {}, targetIds = []) {
  return options.anchorRect ||
    options.anchorElement?.getBoundingClientRect?.() ||
    resolveBulkEditSelectionAnchorRect(targetIds);
}
