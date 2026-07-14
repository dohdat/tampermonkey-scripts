import {
  TASK_DRAG_HIDDEN_CLASS,
  TASK_FUTURE_START_SEPARATOR_TEST_ID,
  TASK_REORDER_DROP_AFTER_CLASS,
  TASK_REORDER_DROP_BEFORE_CLASS,
  TASK_REORDER_DROP_EMPTY_CLASS,
  TWO
} from "../constants.js";
import { state } from "../state/page-state.js";
import { getTaskAndDescendants, isStartFromNotToday } from "../utils.js";
import { resolveTaskDropTargetMeta } from "./task-drop-target-meta.js";

const TASK_CARD_SELECTOR = '[data-test-skedpal="task-card"]';
const TASK_DROP_ZONE_SELECTOR = "[data-drop-section]";
const REORDER_DROP_PREVIEW_ATTR = "data-reorder-drop-preview";
const FUTURE_START_SEPARATOR_SELECTOR =
  `[data-test-skedpal="${TASK_FUTURE_START_SEPARATOR_TEST_ID}"]`;

let activePreview = null;

function getTaskCard(node) {
  if (!node) {return null;}
  if (node?.getAttribute?.("data-test-skedpal") === "task-card") {return node;}
  return node.closest?.(TASK_CARD_SELECTOR) || null;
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
  if (originalEvent?.target && !nodes.includes(originalEvent.target)) {
    nodes.push(originalEvent.target);
  }
  return nodes;
}

function getPointerTaskCards(originalEvent) {
  return getPointerNodes(originalEvent)
    .map((node) => getTaskCard(node))
    .filter((card, index, cards) => card && cards.indexOf(card) === index);
}

function hasPointerHitTest(originalEvent) {
  const pointerX = Number(originalEvent?.clientX);
  const pointerY = Number(originalEvent?.clientY);
  return (
    Number.isFinite(pointerX) &&
    Number.isFinite(pointerY) &&
    typeof globalThis.document?.elementsFromPoint === "function"
  );
}

function getDropZone(node) {
  return node?.closest?.(TASK_DROP_ZONE_SELECTOR) || null;
}

function getPointerDropZone(originalEvent, fallbackZone) {
  const nodeZone = getPointerNodes(originalEvent)
    .map((node) => getDropZone(node))
    .find(Boolean);
  if (nodeZone) {return nodeZone;}
  if (hasPointerHitTest(originalEvent)) {return null;}
  return getDropZone(fallbackZone) || fallbackZone || null;
}

function isHiddenTaskDropNode(node) {
  return Boolean(
    node?.hidden ||
    node?.getAttribute?.("aria-hidden") === "true" ||
    node?.classList?.contains?.("hidden") ||
    node?.classList?.contains?.(TASK_DRAG_HIDDEN_CLASS)
  );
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

function isTaskFutureStart(task, now = new Date()) {
  return Boolean(task && !task.completed && isStartFromNotToday(task.startFrom, now));
}

function areDraggedTasksAllFutureStart(evt) {
  const draggedTaskIds = getDraggedTaskIds(evt);
  if (!draggedTaskIds.length) {return false;}
  return draggedTaskIds.every((taskId) => {
    const task = state.tasksCache.find((candidate) => candidate?.id === taskId);
    return isTaskFutureStart(task);
  });
}

function getMovedSubtreeIds(evt) {
  return new Set(
    getDraggedTaskIds(evt)
      .flatMap((taskId) => getTaskAndDescendants(taskId, state.tasksCache))
      .map((task) => task.id)
      .filter(Boolean)
  );
}

function getTaskIdsFromZoneDom(zone, excludedIds = new Set()) {
  return Array.from(zone?.children || [])
    .filter((child) => !isHiddenTaskDropNode(child))
    .map((child) => child?.dataset?.taskId || "")
    .filter((taskId) => taskId && !excludedIds.has(taskId));
}

function buildEmptyPreviewTarget({
  zone,
  targetOrderIds,
  targetSection,
  targetSubsection,
  targetParent
}) {
  if (targetOrderIds.length > 0) {return null;}
  return {
    card: null,
    zone,
    position: "empty",
    dropBeforeId: null,
    targetOrderIds,
    targetSection,
    targetSubsection,
    targetParent
  };
}

function isNoopReorderPreview({ evt, zone, movedSubtreeIds, targetOrderIds, dropBeforeId }) {
  const originalOrderIds = getTaskIdsFromZoneDom(zone);
  const primaryDraggedTaskId = getPrimaryDraggedTaskId(evt);
  if (!primaryDraggedTaskId || !originalOrderIds.includes(primaryDraggedTaskId)) {
    return false;
  }
  const movedOrderIds = originalOrderIds.filter((taskId) => movedSubtreeIds.has(taskId));
  if (!movedOrderIds.length) {return false;}
  const insertIndex = dropBeforeId ? targetOrderIds.indexOf(dropBeforeId) : targetOrderIds.length;
  if (insertIndex < 0) {return false;}
  const previewOrderIds = [...targetOrderIds];
  previewOrderIds.splice(insertIndex, 0, ...movedOrderIds);
  return previewOrderIds.join("\0") === originalOrderIds.join("\0");
}

function buildCardPreviewTarget({
  evt,
  card,
  zone,
  pointerY,
  movedSubtreeIds,
  targetOrderIds,
  targetSection,
  targetSubsection,
  targetParent
}) {
  const position = isPointerBeforeCard(card, pointerY) ? "before" : "after";
  const dropBeforeId = position === "before"
    ? card.dataset.taskId
    : getNextTaskIdAfterCard(card, movedSubtreeIds);
  if (isNoopReorderPreview({ evt, zone, movedSubtreeIds, targetOrderIds, dropBeforeId })) {
    return null;
  }
  return {
    card,
    zone,
    position,
    dropBeforeId,
    targetOrderIds,
    targetSection,
    targetSubsection,
    targetParent
  };
}

function getNextTaskIdAfterCard(card, movedSubtreeIds) {
  let node = card?.nextElementSibling || null;
  while (node) {
    const taskId = node.dataset?.taskId || "";
    if (taskId && !movedSubtreeIds.has(taskId) && !isHiddenTaskDropNode(node)) {
      return taskId;
    }
    node = node.nextElementSibling || null;
  }
  return null;
}

function isFutureStartSeparator(node) {
  return node?.getAttribute?.("data-test-skedpal") === TASK_FUTURE_START_SEPARATOR_TEST_ID;
}

function hasFutureStartSeparatorBeforeNode(node) {
  let previous = node?.previousElementSibling || null;
  while (previous) {
    if (isFutureStartSeparator(previous)) {return true;}
    previous = previous.previousElementSibling || null;
  }
  return false;
}

function getFutureStartSeparator(zone) {
  return Array.from(zone?.children || []).find(isFutureStartSeparator) || null;
}

function isPointerOnFutureStartSeparator(originalEvent) {
  return getPointerNodes(originalEvent).some((node) =>
    isFutureStartSeparator(node) ||
    Boolean(node?.closest?.(FUTURE_START_SEPARATOR_SELECTOR))
  );
}

function isPointerBelowFutureStartSeparator(zone, originalEvent) {
  const separator = getFutureStartSeparator(zone);
  const pointerY = Number(originalEvent?.clientY);
  const separatorTop = Number(separator?.getBoundingClientRect?.()?.top);
  return Number.isFinite(pointerY) && Number.isFinite(separatorTop) && pointerY >= separatorTop;
}

function isFutureStartDropRegion(zone, card, originalEvent) {
  if (card) {
    return hasFutureStartSeparatorBeforeNode(card);
  }
  return (
    isPointerOnFutureStartSeparator(originalEvent) ||
    isPointerBelowFutureStartSeparator(zone, originalEvent)
  );
}

function isPointerBeforeCard(card, pointerY) {
  const rect = card?.getBoundingClientRect?.();
  const top = Number(rect?.top);
  const height = Number(rect?.height);
  if (!Number.isFinite(pointerY) || !Number.isFinite(top) || !Number.isFinite(height) || height <= 0) {
    return false;
  }
  return pointerY < top + height / TWO;
}

function getPreviewCard(evt, originalEvent, movedSubtreeIds) {
  const isValidPreviewCard = (card) => {
    const taskId = card?.dataset?.taskId || "";
    return taskId && !movedSubtreeIds.has(taskId);
  };
  const pointerCard = getPointerTaskCards(originalEvent).find(isValidPreviewCard);
  if (pointerCard) {return pointerCard;}
  if (hasPointerHitTest(originalEvent)) {return null;}
  return isValidPreviewCard(getTaskCard(evt?.related)) ? getTaskCard(evt?.related) : null;
}

function getPrimaryDraggedTaskId(evt) {
  return evt?.dragged?.dataset?.taskId || evt?.item?.dataset?.taskId || "";
}

function isPointerOnMovedTask(evt, originalEvent, movedSubtreeIds) {
  const primaryDraggedTaskId = getPrimaryDraggedTaskId(evt);
  const isMovedCard = (card) => {
    const taskId = card?.dataset?.taskId || "";
    return taskId && movedSubtreeIds.has(taskId);
  };
  const isPrimaryDraggedCard = (card) => {
    const taskId = card?.dataset?.taskId || "";
    return Boolean(primaryDraggedTaskId && taskId === primaryDraggedTaskId);
  };
  const eventCard = getTaskCard(originalEvent?.target);
  if (isMovedCard(eventCard)) {return true;}
  const pointerCards = getPointerTaskCards(originalEvent);
  if (pointerCards.some(isPrimaryDraggedCard)) {return true;}
  return pointerCards.length > 0 && pointerCards.every(isMovedCard);
}

export function isTaskReorderPointerOnDraggedTask(evt, originalEvent) {
  return isPointerOnMovedTask(evt, originalEvent, getMovedSubtreeIds(evt));
}

function buildPreviewTarget(evt, originalEvent) {
  const movedSubtreeIds = getMovedSubtreeIds(evt);
  if (isPointerOnMovedTask(evt, originalEvent, movedSubtreeIds)) {return null;}
  const card = getPreviewCard(evt, originalEvent, movedSubtreeIds);
  const pointerY = Number(originalEvent?.clientY);
  const zone = card ? getDropZone(card) || evt?.to : getPointerDropZone(originalEvent, evt?.to);
  if (!zone) {return null;}
  if (!areDraggedTasksAllFutureStart(evt) && isFutureStartDropRegion(zone, card, originalEvent)) {
    return null;
  }
  const { targetSection, targetSubsection, targetParent } = resolveTaskDropTargetMeta(zone);
  const targetOrderIds = getTaskIdsFromZoneDom(zone, movedSubtreeIds);
  if (!card) {
    return buildEmptyPreviewTarget({
      zone,
      targetOrderIds,
      targetSection,
      targetSubsection,
      targetParent
    });
  }
  return buildCardPreviewTarget({
    evt,
    card,
    zone,
    pointerY,
    movedSubtreeIds,
    targetOrderIds,
    targetSection,
    targetSubsection,
    targetParent
  });
}

function applyTaskReorderDropPreview(preview) {
  if (preview.card) {
    const className = preview.position === "before"
      ? TASK_REORDER_DROP_BEFORE_CLASS
      : TASK_REORDER_DROP_AFTER_CLASS;
    preview.card.classList?.add?.(className);
    preview.card.setAttribute?.(REORDER_DROP_PREVIEW_ATTR, preview.position);
    if (preview.card.dataset) {
      preview.card.dataset.reorderDropPreview = preview.position;
    }
    return;
  }
  preview.zone.classList?.add?.(TASK_REORDER_DROP_EMPTY_CLASS);
  preview.zone.setAttribute?.(REORDER_DROP_PREVIEW_ATTR, "empty");
  if (preview.zone.dataset) {
    preview.zone.dataset.reorderDropPreview = "empty";
  }
}

function clearTaskReorderDropPreviewNode(node) {
  node?.classList?.remove?.(TASK_REORDER_DROP_BEFORE_CLASS);
  node?.classList?.remove?.(TASK_REORDER_DROP_AFTER_CLASS);
  node?.classList?.remove?.(TASK_REORDER_DROP_EMPTY_CLASS);
  node?.removeAttribute?.(REORDER_DROP_PREVIEW_ATTR);
  if (node?.dataset) {
    delete node.dataset.reorderDropPreview;
  }
}

function clearDocumentTaskReorderDropPreviews() {
  const querySelectorAll = globalThis.document?.querySelectorAll;
  if (typeof querySelectorAll !== "function") {return;}
  const selector = [
    `[${REORDER_DROP_PREVIEW_ATTR}]`,
    `.${TASK_REORDER_DROP_BEFORE_CLASS}`,
    `.${TASK_REORDER_DROP_AFTER_CLASS}`,
    `.${TASK_REORDER_DROP_EMPTY_CLASS}`
  ].join(",");
  Array.from(querySelectorAll.call(globalThis.document, selector))
    .forEach(clearTaskReorderDropPreviewNode);
}

export function clearTaskReorderDropPreview(preview = activePreview) {
  if (preview) {
    clearTaskReorderDropPreviewNode(preview.card);
    clearTaskReorderDropPreviewNode(preview.zone);
    if (activePreview === preview) {
      activePreview = null;
    }
  }
  clearDocumentTaskReorderDropPreviews();
}

export function getActiveTaskReorderDropTarget() {
  if (!activePreview) {return null;}
  return {
    dropBeforeId: activePreview.dropBeforeId,
    targetOrderIds: [...activePreview.targetOrderIds],
    targetSection: activePreview.targetSection,
    targetSubsection: activePreview.targetSubsection,
    targetParent: activePreview.targetParent
  };
}

export function updateTaskReorderDropPreview(evt, originalEvent) {
  const preview = buildPreviewTarget(evt, originalEvent);
  clearTaskReorderDropPreview();
  if (!preview) {return null;}
  activePreview = preview;
  applyTaskReorderDropPreview(preview);
  return getActiveTaskReorderDropTarget();
}
