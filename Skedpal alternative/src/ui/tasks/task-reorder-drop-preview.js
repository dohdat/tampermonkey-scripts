import {
  ADD_TASK_ROW_TEST_ID,
  TASK_DRAG_HIDDEN_CLASS,
  TASK_FUTURE_START_SEPARATOR_TEST_ID,
  TASK_REORDER_DROP_ADD_ROW_SLOP_PX,
  TASK_REORDER_DROP_AFTER_CLASS,
  TASK_REORDER_DROP_BEFORE_CLASS,
  TASK_REORDER_DROP_BOTTOM_CLASS,
  TASK_REORDER_DROP_EMPTY_CLASS,
  TWO
} from "../constants.js";
import { state } from "../state/page-state.js";
import { getTaskAndDescendants, isStartFromNotToday } from "../utils.js";
import { isPointerOnTaskReorderControl } from "./task-drag-handle-hit-test.js";
import { resolveTaskDropTargetMeta } from "./task-drop-target-meta.js";
import { isPointerInTaskCardBody } from "./task-subtask-drop-preview.js";

const TASK_CARD_SELECTOR = '[data-test-skedpal="task-card"]';
const TASK_DROP_ZONE_SELECTOR = "[data-drop-section]";
const REORDER_DROP_PREVIEW_ATTR = "data-reorder-drop-preview";
const ADD_TASK_ROW_SELECTOR = `[data-test-skedpal="${ADD_TASK_ROW_TEST_ID}"]`;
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

function getFallbackDropZone(fallbackZone) {
  return (
    getDropZone(fallbackZone) ||
    fallbackZone?.querySelector?.(TASK_DROP_ZONE_SELECTOR) ||
    fallbackZone ||
    null
  );
}

function getPointerDropZone(originalEvent, fallbackZone) {
  const nodeZone = getPointerNodes(originalEvent)
    .map((node) => getDropZone(node))
    .find(Boolean);
  if (nodeZone) {return nodeZone;}
  if (hasPointerHitTest(originalEvent)) {return null;}
  return getFallbackDropZone(fallbackZone);
}

function getZoneBoundaryPosition(zone, originalEvent) {
  const pointerY = Number(originalEvent?.clientY);
  const rect = zone?.getBoundingClientRect?.();
  const top = Number(rect?.top);
  const bottom = Number.isFinite(Number(rect?.bottom))
    ? Number(rect.bottom)
    : top + Number(rect?.height);
  if (!Number.isFinite(pointerY) || !Number.isFinite(top) || !Number.isFinite(bottom)) {
    return "";
  }
  if (pointerY < top) {return "top";}
  if (pointerY > bottom) {return "bottom";}
  return "";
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

function getTaskCardsFromZoneDom(zone, excludedIds = new Set()) {
  return Array.from(zone?.children || [])
    .filter((child) => !isHiddenTaskDropNode(child))
    .map((child) => getTaskCard(child))
    .filter((card, index, cards) => {
      const taskId = card?.dataset?.taskId || "";
      return taskId && !excludedIds.has(taskId) && cards.indexOf(card) === index;
    });
}

function isAddTaskRow(node) {
  return Boolean(
    node?.dataset?.addTaskRow === "true" ||
    node?.getAttribute?.("data-test-skedpal") === ADD_TASK_ROW_TEST_ID ||
    node?.classList?.contains?.("task-add-row")
  );
}

function getAddTaskRowFromZone(zone) {
  return Array.from(zone?.children || [])
    .find((child) => !isHiddenTaskDropNode(child) && isAddTaskRow(child)) ||
    zone?.querySelector?.(ADD_TASK_ROW_SELECTOR) ||
    null;
}

function getPointerAddTaskRow(originalEvent, zone) {
  const pointerAddRow = getPointerNodes(originalEvent)
    .map((node) => {
      if (isAddTaskRow(node)) {return node;}
      return node?.closest?.(ADD_TASK_ROW_SELECTOR) || null;
    })
    .find(Boolean);
  if (pointerAddRow) {return pointerAddRow;}
  const addRow = getAddTaskRowFromZone(zone);
  const pointerY = Number(originalEvent?.clientY);
  const rect = addRow?.getBoundingClientRect?.();
  const top = Number(rect?.top);
  const bottom = Number.isFinite(Number(rect?.bottom))
    ? Number(rect.bottom)
    : top + Number(rect?.height);
  if (!Number.isFinite(pointerY) || !Number.isFinite(top) || !Number.isFinite(bottom)) {
    return null;
  }
  return pointerY >= top - TASK_REORDER_DROP_ADD_ROW_SLOP_PX &&
    pointerY <= bottom + TASK_REORDER_DROP_ADD_ROW_SLOP_PX
    ? addRow
    : null;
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

function buildZoneBoundaryPreviewTarget({
  evt,
  zone,
  boundary,
  movedSubtreeIds,
  targetOrderIds,
  targetSection,
  targetSubsection,
  targetParent
}) {
  const cards = getTaskCardsFromZoneDom(zone, movedSubtreeIds);
  const isTop = boundary === "top";
  if (!isTop) {
    const addRow = getAddTaskRowFromZone(zone);
    if (addRow) {
      return {
        addRow,
        card: null,
        zone,
        position: "bottom",
        dropBeforeId: null,
        targetOrderIds,
        targetSection,
        targetSubsection,
        targetParent
      };
    }
  }
  if (!cards.length) {
    return buildEmptyPreviewTarget({
      zone,
      targetOrderIds,
      targetSection,
      targetSubsection,
      targetParent
    });
  }
  if (!isTop) {
    const lastCard = cards[cards.length - 1];
    if (isNoopReorderPreview({ evt, zone, movedSubtreeIds, targetOrderIds, dropBeforeId: null })) {
      return null;
    }
    return {
      addRow: null,
      card: lastCard,
      zone,
      position: "after",
      dropBeforeId: null,
      targetOrderIds,
      targetSection,
      targetSubsection,
      targetParent
    };
  }
  const card = isTop ? cards[0] : cards[cards.length - 1];
  const dropBeforeId = card.dataset.taskId;
  if (isNoopReorderPreview({ evt, zone, movedSubtreeIds, targetOrderIds, dropBeforeId })) {
    return null;
  }
  return {
    addRow: null,
    card,
    zone,
    position: isTop ? "before" : "after",
    dropBeforeId,
    targetOrderIds,
    targetSection,
    targetSubsection,
    targetParent
  };
}

function getPreviewPointerZone(card, originalEvent, fallbackZone) {
  if (card) {
    return getDropZone(card) || fallbackZone;
  }
  return getPointerDropZone(originalEvent, fallbackZone);
}

function getPreviewBoundary(card, pointerZone, fallbackZone, originalEvent) {
  if (card) {return "";}
  const zone = pointerZone || fallbackZone;
  if (zone && getPointerAddTaskRow(originalEvent, zone)) {
    return "bottom";
  }
  if (!pointerZone) {
    return getZoneBoundaryPosition(fallbackZone, originalEvent);
  }
  return "";
}

function getPreviewZoneContext(evt, originalEvent, card) {
  const fallbackZone = getFallbackDropZone(evt?.to);
  const pointerZone = getPreviewPointerZone(card, originalEvent, fallbackZone);
  const boundary = getPreviewBoundary(card, pointerZone, fallbackZone, originalEvent);
  const zone = pointerZone || (boundary ? fallbackZone : null);
  return {
    zone,
    boundary
  };
}

function buildZoneOnlyPreviewTarget({
  evt,
  zone,
  boundary,
  movedSubtreeIds,
  targetOrderIds,
  targetSection,
  targetSubsection,
  targetParent
}) {
  if (boundary) {
    return buildZoneBoundaryPreviewTarget({
      evt,
      zone,
      boundary,
      movedSubtreeIds,
      targetOrderIds,
      targetSection,
      targetSubsection,
      targetParent
    });
  }
  return buildEmptyPreviewTarget({
    zone,
    targetOrderIds,
    targetSection,
    targetSubsection,
    targetParent
  });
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

function isPointerInTaskCardBodyForReorder(card, originalEvent) {
  if (!card) {return false;}
  return isPointerInTaskCardBody(card, Number(originalEvent?.clientX), originalEvent);
}

function shouldSkipTaskReorderCardPreview(card, originalEvent) {
  if (!card) {return false;}
  if (isPointerInTaskCardBodyForReorder(card, originalEvent)) {return true;}
  return !isPointerOnTaskReorderControl(card, originalEvent);
}

function shouldBlockFutureStartReorder(evt, zone, card, originalEvent, isBottomAddTaskBoundary) {
  if (isBottomAddTaskBoundary || areDraggedTasksAllFutureStart(evt)) {
    return false;
  }
  return isFutureStartDropRegion(zone, card, originalEvent);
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
  const pointerOnMovedTask = isPointerOnMovedTask(evt, originalEvent, movedSubtreeIds);
  const card = getPreviewCard(evt, originalEvent, movedSubtreeIds);
  const pointerY = Number(originalEvent?.clientY);
  if (shouldSkipTaskReorderCardPreview(card, originalEvent)) {
    return null;
  }
  const { zone, boundary } = getPreviewZoneContext(evt, originalEvent, card);
  if (pointerOnMovedTask && !boundary) {return null;}
  if (!zone) {return null;}
  const isBottomAddTaskBoundary = !card && boundary === "bottom" && getAddTaskRowFromZone(zone);
  if (shouldBlockFutureStartReorder(evt, zone, card, originalEvent, isBottomAddTaskBoundary)) {
    return null;
  }
  const { targetSection, targetSubsection, targetParent } = resolveTaskDropTargetMeta(zone);
  const targetOrderIds = getTaskIdsFromZoneDom(zone, movedSubtreeIds);
  if (!card) {
    return buildZoneOnlyPreviewTarget({
      evt,
      zone,
      boundary,
      movedSubtreeIds,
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
  if (preview.addRow) {
    preview.addRow.classList?.add?.(TASK_REORDER_DROP_BOTTOM_CLASS);
    preview.addRow.setAttribute?.(REORDER_DROP_PREVIEW_ATTR, "bottom");
    if (preview.addRow.dataset) {
      preview.addRow.dataset.reorderDropPreview = "bottom";
    }
    return;
  }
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
  const className = preview.position === "bottom"
    ? TASK_REORDER_DROP_BOTTOM_CLASS
    : TASK_REORDER_DROP_EMPTY_CLASS;
  preview.zone.classList?.add?.(className);
  preview.zone.setAttribute?.(REORDER_DROP_PREVIEW_ATTR, preview.position);
  if (preview.zone.dataset) {
    preview.zone.dataset.reorderDropPreview = preview.position;
  }
}

function clearTaskReorderDropPreviewNode(node) {
  node?.classList?.remove?.(TASK_REORDER_DROP_BEFORE_CLASS);
  node?.classList?.remove?.(TASK_REORDER_DROP_AFTER_CLASS);
  node?.classList?.remove?.(TASK_REORDER_DROP_BOTTOM_CLASS);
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
    `.${TASK_REORDER_DROP_BOTTOM_CLASS}`,
    `.${TASK_REORDER_DROP_EMPTY_CLASS}`
  ].join(",");
  Array.from(querySelectorAll.call(globalThis.document, selector))
    .forEach(clearTaskReorderDropPreviewNode);
}

export function clearTaskReorderDropPreview(preview = activePreview) {
  if (preview) {
    clearTaskReorderDropPreviewNode(preview.addRow);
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
