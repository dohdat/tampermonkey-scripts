import { openBulkEditBanner } from "./tasks/task-bulk-edit.js";
import {
  clearTaskSelection,
  getSelectedTaskIds,
  handleTaskSelectionClick,
  selectAllVisibleTasks,
  selectTaskRange,
  setTaskSelectionRoot,
  syncTaskSelectionToDom,
  toggleTaskSelection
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

function syncGlobalSearchSelectionButtons(controller, selectedIds) {
  const selected = new Set(selectedIds);
  controller.nodes.results?.querySelectorAll?.("[data-global-search-select-task]")
    ?.forEach?.((button) => {
      const taskId = button.dataset?.globalSearchSelectTask || "";
      const isSelected = selected.has(taskId);
      button.classList?.toggle?.("global-search-task-select-btn--selected", isSelected);
      button.setAttribute?.("aria-pressed", isSelected ? "true" : "false");
    });
}

function getGlobalSearchRenderedTaskCount(controller) {
  return [...(controller.nodes.results?.querySelectorAll?.('[data-test-skedpal="task-card"]') || [])]
    .filter((card) => Boolean(card?.dataset?.taskId))
    .length;
}

export function syncGlobalSearchSelectionControls(controller) {
  const selectedIds = getSelectedTaskIds();
  const count = selectedIds.length;
  const taskCount = getGlobalSearchRenderedTaskCount(controller);
  const countNode = controller.nodes.selectedCount;
  const selectAllButton = controller.nodes.selectAll;
  const bulkEditButton = controller.nodes.bulkEdit;
  countNode?.classList?.toggle("hidden", count === 0);
  selectAllButton?.classList?.toggle("hidden", taskCount === 0);
  bulkEditButton?.classList?.toggle("hidden", count === 0);
  if (countNode) {
    countNode.textContent = `${count} selected`;
  }
  if (bulkEditButton) {
    bulkEditButton.disabled = count === 0;
    bulkEditButton.setAttribute("aria-disabled", count === 0 ? "true" : "false");
  }
  if (selectAllButton) {
    selectAllButton.disabled = taskCount === 0;
    selectAllButton.setAttribute("aria-disabled", taskCount === 0 ? "true" : "false");
  }
  syncGlobalSearchSelectionButtons(controller, selectedIds);
}

function isGlobalSearchTaskSelectionGesture(event) {
  return Boolean(event?.ctrlKey || event?.metaKey || event?.shiftKey);
}

function handleGlobalSearchTaskSelectionButtonClick(controller, event) {
  const selectButton = event.target?.closest?.("[data-global-search-select-task]");
  const taskId = selectButton?.dataset?.globalSearchSelectTask || "";
  if (!taskId) {return false;}
  event?.preventDefault?.();
  event?.stopPropagation?.();
  event?.stopImmediatePropagation?.();
  setTaskSelectionRoot(controller.nodes.results);
  if (event?.shiftKey) {
    selectTaskRange(taskId, { append: Boolean(event?.ctrlKey || event?.metaKey) });
  } else {
    toggleTaskSelection(taskId);
  }
  syncGlobalSearchSelectionControls(controller);
  return true;
}

export function handleGlobalSearchTaskSelectionClick(controller, event) {
  if (handleGlobalSearchTaskSelectionButtonClick(controller, event)) {return true;}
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

export function selectAllGlobalSearchTaskResults(controller, event, handlers = {}) {
  const taskCount = getGlobalSearchRenderedTaskCount(controller);
  if (!taskCount) {return false;}
  handlers.consumeEvent?.(event);
  setTaskSelectionRoot(controller.nodes.results);
  selectAllVisibleTasks();
  syncGlobalSearchSelectionControls(controller);
  return true;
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
