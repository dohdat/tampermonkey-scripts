import { TASK_SELECTION_MIN_COUNT, domRefs } from "../constants.js";
import { state } from "../state/page-state.js";

function getUniqueSelectionCount(selectedIds = []) {
  return new Set(
    (Array.isArray(selectedIds) ? selectedIds : [])
      .map((taskId) => String(taskId || "").trim())
      .filter(Boolean)
  ).size;
}

function isGlobalSearchModalOpen(modal = domRefs.globalSearchModal) {
  if (!modal) {return false;}
  const hiddenByClass = modal.classList?.contains?.("hidden") === true;
  const hiddenByAria = modal.getAttribute?.("aria-hidden") === "true";
  return !hiddenByClass && !hiddenByAria;
}

export function shouldAutoOpenBulkEditForSelection(selectedIds = [], options = {}) {
  const selectedCount = getUniqueSelectionCount(selectedIds);
  if (selectedCount < TASK_SELECTION_MIN_COUNT) {return false;}
  if (options.bulkEditActive ?? state.bulkEditActive) {return false;}
  if (options.draggingTaskId ?? state.draggingTaskId) {return false;}
  return !isGlobalSearchModalOpen(options.globalSearchModal ?? domRefs.globalSearchModal);
}

export function setupAutoOpenBulkEditOnTaskSelection({
  registerTaskSelectionChangeListener,
  openBulkEditBanner
} = {}) {
  if (typeof registerTaskSelectionChangeListener !== "function" || typeof openBulkEditBanner !== "function") {
    return () => {};
  }

  function handleTaskSelectionAutoBulkEdit(selectedIds) {
    if (!shouldAutoOpenBulkEditForSelection(selectedIds)) {return;}
    openBulkEditBanner("", { selectionIds: selectedIds });
  }

  return registerTaskSelectionChangeListener(handleTaskSelectionAutoBulkEdit);
}
