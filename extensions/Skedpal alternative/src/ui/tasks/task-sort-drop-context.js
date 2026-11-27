import { resolveTaskDropTargetMeta } from "./task-drop-target-meta.js";

export function buildSortContext(evt, reorderDropTarget = null) {
  const movedTaskId = evt.item?.dataset?.taskId;
  if (!movedTaskId) {return null;}
  if (reorderDropTarget) {
    return {
      movedTaskId,
      targetSection: reorderDropTarget.targetSection,
      targetSubsection: reorderDropTarget.targetSubsection,
      targetParent: reorderDropTarget.targetParent
    };
  }
  const targetZone = evt.to?.closest?.("[data-drop-section]");
  if (!targetZone) {return null;}
  if (evt.from === evt.to && evt.oldIndex === evt.newIndex) {return null;}
  const { targetSection, targetSubsection, targetParent } = resolveTaskDropTargetMeta(targetZone);
  return { movedTaskId, targetSection, targetSubsection, targetParent };
}

function findPreviousTaskIdFromOrderIds(targetOrderIds = [], dropBeforeId = null) {
  if (!targetOrderIds.length) {return "";}
  if (!dropBeforeId) {return targetOrderIds[targetOrderIds.length - 1] || "";}
  const index = targetOrderIds.indexOf(dropBeforeId);
  return index > 0 ? targetOrderIds[index - 1] : "";
}

export function getSortDropOrderContext({
  evt,
  reorderDropTarget = null,
  excludedDropScanIds,
  getDropBeforeId,
  getTargetOrderIds,
  findPreviousTaskId
}) {
  if (reorderDropTarget) {
    const targetOrderIds = reorderDropTarget.targetOrderIds;
    const dropBeforeId = reorderDropTarget.dropBeforeId;
    return {
      targetOrderIds,
      dropBeforeId,
      prevTaskId: findPreviousTaskIdFromOrderIds(targetOrderIds, dropBeforeId)
    };
  }
  return {
    targetOrderIds: getTargetOrderIds(evt, excludedDropScanIds),
    dropBeforeId: getDropBeforeId(evt.item, excludedDropScanIds),
    prevTaskId: findPreviousTaskId(evt.item, excludedDropScanIds)
  };
}
