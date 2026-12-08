import { TASK_SELECTION_MIN_COUNT } from "./constants.js";
import { closeBulkEditBanner, openBulkEditBanner } from "./tasks/task-bulk-edit.js";
import {
  clearTaskSelection,
  getSelectedTaskIds,
  handleTaskSelectionClick,
  registerTaskSelectionChangeListener,
  selectAllVisibleTasks,
  selectTaskRange,
  setTaskSelectionRoot,
  syncTaskSelectionToDom,
  toggleTaskSelection
} from "./tasks/task-selection-utils.js";

export const openGlobalSearchBulkEditBanner = openBulkEditBanner;
export const closeGlobalSearchBulkEditBanner = closeBulkEditBanner;

function getGlobalSearchTaskResultIds(controller) {
  return [...new Set((controller.currentEntries || [])
    .filter((entry) => entry?.kind === "task")
    .map((entry) => entry?.payload?.taskId || "")
    .filter(Boolean))];
}

function setGlobalSearchSelectionRoot(controller) {
  setTaskSelectionRoot(controller.nodes.results, {
    suppressBanner: true,
    selectableTaskIds: getGlobalSearchTaskResultIds(controller)
  });
}

export function prepareGlobalSearchSelectionRoot(controller) {
  setGlobalSearchSelectionRoot(controller);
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
  return getGlobalSearchTaskResultIds(controller).length;
}

export function syncGlobalSearchSelectionControls(controller) {
  setGlobalSearchSelectionRoot(controller);
  const selectedIds = getSelectedTaskIds();
  const count = selectedIds.length;
  const taskCount = getGlobalSearchRenderedTaskCount(controller);
  const countNode = controller.nodes.selectedCount;
  const selectAllButton = controller.nodes.selectAll;
  const bulkEditButton = controller.nodes.bulkEdit;
  const allRenderedTasksSelected = taskCount > 0 && count >= taskCount;
  const canBulkEdit = count >= TASK_SELECTION_MIN_COUNT;
  countNode?.classList?.toggle("hidden", count === 0);
  selectAllButton?.classList?.toggle("hidden", taskCount === 0 || allRenderedTasksSelected);
  bulkEditButton?.classList?.toggle("hidden", !canBulkEdit);
  if (countNode) {
    countNode.textContent = `${count} selected`;
  }
  if (bulkEditButton) {
    bulkEditButton.disabled = !canBulkEdit;
    bulkEditButton.setAttribute("aria-disabled", canBulkEdit ? "false" : "true");
  }
  if (selectAllButton) {
    selectAllButton.disabled = taskCount === 0 || allRenderedTasksSelected;
    selectAllButton.setAttribute("aria-disabled", taskCount === 0 || allRenderedTasksSelected ? "true" : "false");
  }
  syncGlobalSearchSelectionButtons(controller, selectedIds);
}

export function registerGlobalSearchSelectionSync(controller) {
  return registerTaskSelectionChangeListener(() => {
    if (!controller.nodes.modal.classList.contains("hidden")) {syncGlobalSearchSelectionControls(controller);}
  });
}

function handleGlobalSearchTaskSelectionButtonClick(controller, event) {
  const selectButton = event.target?.closest?.("[data-global-search-select-task]");
  const taskId = selectButton?.dataset?.globalSearchSelectTask || "";
  if (!taskId) {return false;}
  event?.preventDefault?.();
  event?.stopPropagation?.();
  event?.stopImmediatePropagation?.();
  setGlobalSearchSelectionRoot(controller);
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
  if (!event.target?.closest?.('[data-test-skedpal="task-card"]')) {return false;}
  const button = event.target?.closest?.("[data-global-search-entry-id]");
  const entryId = button?.dataset?.globalSearchEntryId || "";
  const entry = controller.currentEntries.find((item) => item.id === entryId);
  if (entry?.kind !== "task") {return false;}
  setGlobalSearchSelectionRoot(controller);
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
  setGlobalSearchSelectionRoot(controller);
  selectAllVisibleTasks();
  syncGlobalSearchSelectionControls(controller);
  return true;
}

function getRectBounds(rect) {
  const left = Number(rect?.left);
  const top = Number(rect?.top);
  const right = Number(rect?.right);
  const bottom = Number(rect?.bottom);
  if (![left, top, right, bottom].every(Number.isFinite)) {return null;}
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

function resolveGlobalSearchBulkEditAnchorRect(controller, triggerElement) {
  const main = controller.nodes.results?.closest?.('[data-test-skedpal="global-search-main"]') || null;
  const panel = controller.nodes.results?.closest?.('[data-test-skedpal="global-search-panel"]') || main;
  const mainRect = getRectBounds(main?.getBoundingClientRect?.());
  const panelRect = getRectBounds(panel?.getBoundingClientRect?.());
  if (mainRect && panelRect) {
    return { left: mainRect.left, top: panelRect.bottom, right: mainRect.right, bottom: panelRect.bottom, width: mainRect.width, height: 0 };
  }
  return getRectBounds(triggerElement?.getBoundingClientRect?.());
}

export function openGlobalSearchBulkEdit(controller, event, handlers = {}) {
  const selectedIds = getSelectedTaskIds();
  if (selectedIds.length < TASK_SELECTION_MIN_COUNT) {return false;}
  const triggerElement = handlers.triggerElement || event?.currentTarget || null;
  handlers.consumeEvent?.(event);
  controller.openBulkEditBannerFn("", {
    selectionIds: selectedIds,
    triggerElement,
    anchorRect: resolveGlobalSearchBulkEditAnchorRect(controller, triggerElement),
    overGlobalSearch: true
  });
  return true;
}
