import { openBulkEditBanner } from "./tasks/task-bulk-edit.js";
import {
  clearTaskSelection,
  getSelectedTaskIds,
  handleTaskSelectionClick,
  setTaskSelectionRoot,
  syncTaskSelectionToDom
} from "./tasks/task-selection-utils.js";

export const openGlobalSearchBulkEditBanner = openBulkEditBanner;

export function prepareGlobalSearchSelectionRoot(controller) {
  setTaskSelectionRoot(controller.nodes.results);
  clearTaskSelection({ keepRoot: true });
}

export function clearGlobalSearchSelection() {
  clearTaskSelection();
}

export function syncGlobalSearchRenderedSelection(controller) {
  syncTaskSelectionToDom();
  syncGlobalSearchSelectionControls(controller);
}

export function syncGlobalSearchSelectionControls(controller) {
  const selectedIds = getSelectedTaskIds();
  const count = selectedIds.length;
  const countNode = controller.nodes.selectedCount;
  const bulkEditButton = controller.nodes.bulkEdit;
  countNode?.classList?.toggle("hidden", count === 0);
  bulkEditButton?.classList?.toggle("hidden", count === 0);
  if (countNode) {
    countNode.textContent = `${count} selected`;
  }
  if (bulkEditButton) {
    bulkEditButton.disabled = count === 0;
    bulkEditButton.setAttribute("aria-disabled", count === 0 ? "true" : "false");
  }
}

function isGlobalSearchTaskSelectionGesture(event) {
  return Boolean(event?.ctrlKey || event?.metaKey || event?.shiftKey);
}

export function handleGlobalSearchTaskSelectionClick(controller, event) {
  if (!isGlobalSearchTaskSelectionGesture(event)) {return false;}
  if (!event.target?.closest?.('[data-test-skedpal="task-card"]')) {return false;}
  const button = event.target?.closest?.("[data-global-search-entry-id]");
  const entryId = button?.dataset?.globalSearchEntryId || "";
  const entry = controller.currentEntries.find((item) => item.id === entryId);
  if (entry?.kind !== "task") {return false;}
  setTaskSelectionRoot(controller.nodes.results);
  const handled = handleTaskSelectionClick(event);
  if (handled) {
    syncGlobalSearchSelectionControls(controller);
  }
  return handled;
}

export function openGlobalSearchBulkEdit(controller, event, handlers = {}) {
  const selectedIds = getSelectedTaskIds();
  if (!selectedIds.length) {return false;}
  handlers.consumeEvent?.(event);
  handlers.closeSearch?.();
  controller.openBulkEditBannerFn("", {
    selectionIds: selectedIds,
    triggerElement: event?.currentTarget || null
  });
  return true;
}
