export function buildCardPreviewTarget({
  evt,
  card,
  zone,
  pointerY,
  movedSubtreeIds,
  targetOrderIds,
  targetSection,
  targetSubsection,
  targetParent,
  isHiddenTaskDropNode,
  isPointerBeforeCard,
  isNoopReorderPreview
}) {
  const position = isPointerBeforeCard(card, pointerY) ? "before" : "after";
  const dropBeforeId = position === "before"
    ? card.dataset.taskId
    : getNextTaskIdAfterCard(card, movedSubtreeIds, isHiddenTaskDropNode);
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

function getNextTaskIdAfterCard(card, movedSubtreeIds, isHiddenTaskDropNode) {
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

function isFirstPreviewCardInZone(card, zone, movedSubtreeIds, getTaskCardsFromZoneDom) {
  return getTaskCardsFromZoneDom(zone, movedSubtreeIds)[0] === card;
}

function getRelatedPreviewCard(evt, movedSubtreeIds, getTaskCard) {
  const card = getTaskCard(evt?.related);
  const taskId = card?.dataset?.taskId || "";
  return taskId && !movedSubtreeIds.has(taskId) ? card : null;
}

export function buildDraggedOverlayTopPreviewTarget({
  evt,
  originalEvent,
  zone,
  movedSubtreeIds,
  targetOrderIds,
  targetSection,
  targetSubsection,
  targetParent,
  getTaskCard,
  getTaskCardsFromZoneDom,
  isPointerBeforeCard,
  shouldSkipTaskReorderCardPreview,
  isNoopReorderPreview
}) {
  const card = getRelatedPreviewCard(evt, movedSubtreeIds, getTaskCard);
  const pointerY = Number(originalEvent?.clientY);
  if (
    !card ||
    !isFirstPreviewCardInZone(card, zone, movedSubtreeIds, getTaskCardsFromZoneDom) ||
    !isPointerBeforeCard(card, pointerY) ||
    shouldSkipTaskReorderCardPreview(card, originalEvent)
  ) {
    return null;
  }
  const dropBeforeId = card.dataset.taskId;
  if (isNoopReorderPreview({ evt, zone, movedSubtreeIds, targetOrderIds, dropBeforeId })) {
    return null;
  }
  return {
    addRow: null,
    card,
    zone,
    position: "before",
    dropBeforeId,
    targetOrderIds,
    targetSection,
    targetSubsection,
    targetParent
  };
}
