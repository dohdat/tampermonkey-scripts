import { state } from "../state/page-state.js";
import {
  TASK_SUBTASK_DROP_BODY_HORIZONTAL_RATIO,
  TASK_SUBTASK_DROP_EDGE_BAND_DIVISOR,
  TASK_SUBTASK_DROP_MIDDLE_BAND_RATIO,
  TASK_SUBTASK_DROP_REORDER_ZONE_MAX_PX
} from "../constants.js";
import { getTaskAndDescendants } from "../utils.js";

const TASK_CARD_SELECTOR = '[data-test-skedpal="task-card"]';
const TASK_COMPLETE_SELECTOR = '[data-complete-task], [data-test-skedpal="task-complete-btn"]';
const TASK_DRAG_HANDLE_SELECTOR = '[data-task-drag-handle], [data-test-skedpal="task-drag-handle"]';
const SUBTASK_DROP_PREVIEW_CLASS = "task-card-shell--subtask-drop-preview";
const SUBTASK_DROP_PREVIEW_ATTR = "data-subtask-drop-preview";

let activePreviewCard = null;

function getTaskCard(node) {
  if (!node) {return null;}
  if (node?.getAttribute?.("data-test-skedpal") === "task-card") {return node;}
  return node.closest?.(TASK_CARD_SELECTOR) || null;
}

function getPointerTaskCards(originalEvent) {
  const cards = [];
  const eventCard = getTaskCard(originalEvent?.target);
  if (eventCard) {
    cards.push(eventCard);
  }
  const pointerX = Number(originalEvent?.clientX);
  const pointerY = Number(originalEvent?.clientY);
  const ownerDocument = globalThis.document;
  const elementsFromPoint = ownerDocument?.elementsFromPoint;
  if (
    Number.isFinite(pointerX) &&
    Number.isFinite(pointerY) &&
    typeof elementsFromPoint === "function"
  ) {
    elementsFromPoint.call(ownerDocument, pointerX, pointerY).forEach((node) => {
      const card = getTaskCard(node);
      if (card && !cards.includes(card)) {
        cards.push(card);
      }
    });
  }
  return cards;
}

function getPointerNodes(originalEvent) {
  const nodes = [];
  const pointerX = Number(originalEvent?.clientX);
  const pointerY = Number(originalEvent?.clientY);
  const ownerDocument = globalThis.document;
  const elementsFromPoint = ownerDocument?.elementsFromPoint;
  if (
    Number.isFinite(pointerX) &&
    Number.isFinite(pointerY) &&
    typeof elementsFromPoint === "function"
  ) {
    elementsFromPoint.call(ownerDocument, pointerX, pointerY).forEach((node) => {
      if (node && !nodes.includes(node)) {
        nodes.push(node);
      }
    });
  }
  if (!nodes.length && originalEvent?.target) {
    nodes.push(originalEvent.target);
  }
  return nodes;
}

function isNodeInTaskCard(node, card) {
  if (!node || !card) {return false;}
  return node === card || getTaskCard(node) === card || Boolean(card.contains?.(node));
}

function isPointerOnCardAction(card, originalEvent, selector) {
  return getPointerNodes(originalEvent).some((node) => {
    const action = node?.closest?.(selector) || null;
    return action && isNodeInTaskCard(action, card);
  });
}

function getDraggedTaskIds(evt) {
  const draggedId = evt?.dragged?.dataset?.taskId || evt?.item?.dataset?.taskId || "";
  const selectedIds = state.taskSelectionIds instanceof Set
    ? [...state.taskSelectionIds].filter(Boolean)
    : [];
  if (draggedId && selectedIds.includes(draggedId)) {
    return selectedIds;
  }
  return draggedId ? [draggedId] : [];
}

function getMovedSubtreeIds(evt) {
  return new Set(
    getDraggedTaskIds(evt)
      .flatMap((taskId) => getTaskAndDescendants(taskId, state.tasksCache))
      .map((task) => task.id)
      .filter(Boolean)
  );
}

export function isPointerInTaskCardMiddleBand(card, pointerY) {
  const rect = card?.getBoundingClientRect?.();
  const top = Number(rect?.top);
  const height = Number(rect?.height);
  if (!Number.isFinite(pointerY) || !Number.isFinite(top) || !Number.isFinite(height) || height <= 0) {
    return false;
  }
  const inset = height * ((1 - TASK_SUBTASK_DROP_MIDDLE_BAND_RATIO) / TASK_SUBTASK_DROP_EDGE_BAND_DIVISOR);
  return pointerY >= top + inset && pointerY <= top + height - inset;
}

function isPointerInsideTaskCardVerticalBounds(card, pointerY) {
  const rect = card?.getBoundingClientRect?.();
  const top = Number(rect?.top);
  const height = Number(rect?.height);
  if (!Number.isFinite(pointerY) || !Number.isFinite(top) || !Number.isFinite(height) || height <= 0) {
    return false;
  }
  return pointerY >= top && pointerY <= top + height;
}

export function isPointerInTaskCardBody(card, pointerX, originalEvent = null) {
  if (isPointerOnCardAction(card, originalEvent, TASK_COMPLETE_SELECTOR)) {
    return true;
  }
  if (isPointerOnCardAction(card, originalEvent, TASK_DRAG_HANDLE_SELECTOR)) {
    return false;
  }
  const rect = card?.getBoundingClientRect?.();
  const left = Number(rect?.left);
  const width = Number(rect?.width);
  if (!Number.isFinite(pointerX) || !Number.isFinite(left) || !Number.isFinite(width) || width <= 0) {
    return false;
  }
  const reorderZoneWidth = Math.min(
    width * TASK_SUBTASK_DROP_BODY_HORIZONTAL_RATIO,
    TASK_SUBTASK_DROP_REORDER_ZONE_MAX_PX
  );
  return pointerX >= left + reorderZoneWidth;
}

export function clearTaskSubtaskDropPreview(card = activePreviewCard) {
  if (!card) {return;}
  card.classList?.remove?.(SUBTASK_DROP_PREVIEW_CLASS);
  card.removeAttribute?.(SUBTASK_DROP_PREVIEW_ATTR);
  if (card.dataset) {
    delete card.dataset.subtaskDropPreview;
  }
  if (activePreviewCard === card) {
    activePreviewCard = null;
  }
}

export function getActiveTaskSubtaskDropPreviewTargetId() {
  return activePreviewCard?.dataset?.taskId || "";
}

function setTaskSubtaskDropPreview(card) {
  if (activePreviewCard && activePreviewCard !== card) {
    clearTaskSubtaskDropPreview(activePreviewCard);
  }
  activePreviewCard = card;
  card.classList?.add?.(SUBTASK_DROP_PREVIEW_CLASS);
  card.setAttribute?.(SUBTASK_DROP_PREVIEW_ATTR, "true");
  if (card.dataset) {
    card.dataset.subtaskDropPreview = "true";
  }
}

export function getTaskSubtaskDropPreviewCard(evt, originalEvent) {
  const pointerX = Number(originalEvent?.clientX);
  const pointerY = Number(originalEvent?.clientY);
  const movedSubtreeIds = getMovedSubtreeIds(evt);
  const cards = [
    ...getPointerTaskCards(originalEvent),
    getTaskCard(evt?.related)
  ].filter(Boolean);
  for (const card of cards) {
    const targetTaskId = card?.dataset?.taskId || "";
    if (!targetTaskId || movedSubtreeIds.has(targetTaskId)) {
      continue;
    }
    if (
      isPointerInsideTaskCardVerticalBounds(card, pointerY) &&
      isPointerInTaskCardBody(card, pointerX, originalEvent)
    ) {
      return card;
    }
  }
  return null;
}

export function updateTaskSubtaskDropPreview(evt, originalEvent) {
  const card = getTaskSubtaskDropPreviewCard(evt, originalEvent);
  if (!card) {
    clearTaskSubtaskDropPreview();
    return false;
  }
  setTaskSubtaskDropPreview(card);
  return true;
}

export function handleTaskSubtaskDropPreviewDragOver(event) {
  if (!activePreviewCard) {return;}
  if (
    !isPointerInsideTaskCardVerticalBounds(activePreviewCard, Number(event?.clientY)) ||
    !isPointerInTaskCardBody(activePreviewCard, Number(event?.clientX), event)
  ) {
    clearTaskSubtaskDropPreview();
  }
}
