import { INDEX_NOT_FOUND } from "../constants.js";
import { hideActiveTooltip } from "../tooltip.js";

function findDescendantByTestId(root, testId) {
  if (!root || !testId) {return null;}
  const selector = `[data-test-skedpal="${testId}"]`;
  if (typeof root.querySelector === "function") {
    const found = root.querySelector(selector);
    if (found) {return found;}
  }
  const rootTestId = root.getAttribute?.("data-test-skedpal") || root.attributes?.["data-test-skedpal"];
  if (rootTestId === testId) {
    return root;
  }
  const children = Array.from(root.children || []);
  for (const child of children) {
    const found = findDescendantByTestId(child, testId);
    if (found) {return found;}
  }
  return null;
}

function syncInlineTitleAuxiliaryVisibility(row, isEditing) {
  if (!row) {return;}
  [
    "task-title-actions",
    "task-duration",
    "task-repeat-streak",
    "task-actions-wrap",
    "task-summary-row"
  ].forEach((testId) => {
    const element = findDescendantByTestId(row, testId);
    if (!element) {return;}
    if (isEditing) {
      element.dataset.inlineEditPrevDisplay = element.style.display || "";
      element.style.display = "none";
      return;
    }
    if (Object.prototype.hasOwnProperty.call(element.dataset || {}, "inlineEditPrevDisplay")) {
      element.style.display = element.dataset.inlineEditPrevDisplay || "";
      delete element.dataset.inlineEditPrevDisplay;
      return;
    }
    element.style.display = "";
  });
}

export function setInlineTitleRowEditing(titleEl, isEditing) {
  if (isEditing) {hideActiveTooltip();}
  const row = titleEl?.closest?.(".task-title-row");
  if (!row) {return;}
  const shouldEdit = Boolean(isEditing);
  row.classList.toggle("task-title-row--editing", shouldEdit);
  row.classList.toggle("task-title-row--edit-enter", shouldEdit);
  if (shouldEdit) {row.classList.remove("task-title-row--saving");}
  syncInlineTitleAuxiliaryVisibility(row, shouldEdit);
}

function getInputClickX(input, clientX) {
  if (!input || !Number.isFinite(clientX)) {return null;}
  const rect = input.getBoundingClientRect();
  const styles = window.getComputedStyle(input);
  const paddingLeft = Number.parseFloat(styles.paddingLeft) || 0;
  const scrollLeft = input.scrollLeft || 0;
  return clientX - rect.left - paddingLeft + scrollLeft;
}

function getTextMeasureContext(input) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {return null;}
  const styles = window.getComputedStyle(input);
  ctx.font =
    styles.font ||
    `${styles.fontStyle} ${styles.fontVariant} ${styles.fontWeight} ${styles.fontSize} ${styles.fontFamily}`;
  return ctx;
}

function resolveCaretIndexFromPoint(input, clientX) {
  const clickX = getInputClickX(input, clientX);
  if (clickX === null) {return INDEX_NOT_FOUND;}
  if (clickX <= 0) {return 0;}
  const ctx = getTextMeasureContext(input);
  if (!ctx) {return INDEX_NOT_FOUND;}
  const text = input.value || "";
  let width = 0;
  for (let i = 0; i < text.length; i += 1) {
    width += ctx.measureText(text[i]).width;
    if (width >= clickX) {
      return i;
    }
  }
  return text.length;
}

export function applyInlineTitleCaret(input, clientX) {
  if (!input) {return;}
  const fallbackIndex = input.value.length;
  const caretIndex = resolveCaretIndexFromPoint(input, clientX);
  const safeIndex = caretIndex === INDEX_NOT_FOUND ? fallbackIndex : caretIndex;
  input.setSelectionRange(safeIndex, safeIndex);
}
