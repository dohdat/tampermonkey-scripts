import { setDropdownOpen, setupAnchoredDropdown } from "../dropdown-menu.js";
import {
  filterBulkEditMovePanel,
  getBulkEditMoveSummaryText,
  renderBulkEditMovePanel,
  setBulkEditMovePanelValue
} from "./task-bulk-edit-move-panel.js";

function setBulkEditMovePopoverOpen(nodes, isOpen) {
  if (!nodes?.moveToPanel || !nodes.moveToTrigger) {return;}
  setDropdownOpen(nodes.moveToPanel, nodes.moveToTrigger, isOpen);
}

function resetBulkEditMoveSearch(nodes) {
  if (nodes?.moveToSearchInput) {
    nodes.moveToSearchInput.value = "";
  }
  filterBulkEditMovePanel(
    {
      valueInput: nodes?.moveToInput,
      optionsWrap: nodes?.moveToOptions,
      emptyState: nodes?.moveToEmptyState
    },
    ""
  );
}

function syncBulkEditMoveSummary(nodes, settings = {}) {
  if (!nodes?.moveToSummary) {return;}
  const value = nodes.moveToInput?.value || "";
  const summary = getBulkEditMoveSummaryText(settings, value);
  nodes.moveToSummary.textContent = value ? `Move to \u00b7 ${summary}` : "Move to";
  nodes.moveToTrigger?.classList?.toggle?.("task-bulk-edit-pill--set", Boolean(value));
}

export function closeBulkEditMovePopover(nodes) {
  resetBulkEditMoveSearch(nodes);
  setBulkEditMovePopoverOpen(nodes, false);
}

export function resetBulkEditMoveUi(nodes, settings = {}) {
  if (nodes?.moveToInput) {
    nodes.moveToInput.value = "";
  }
  renderBulkEditMovePanel(
    {
      valueInput: nodes?.moveToInput,
      searchInput: nodes?.moveToSearchInput,
      optionsWrap: nodes?.moveToOptions,
      emptyState: nodes?.moveToEmptyState
    },
    settings
  );
  syncBulkEditMoveSummary(nodes, settings);
  closeBulkEditMovePopover(nodes);
}

export function focusBulkEditMoveUi(nodes, settings = {}) {
  syncBulkEditMoveSummary(nodes, settings);
  setBulkEditMovePopoverOpen(nodes, true);
  nodes?.moveToSearchInput?.focus?.({ preventScroll: true });
}

export function setupBulkEditMoveUi(nodes, getSettings, options = {}) {
  const cleanupPopover = nodes?.moveToPanel && setupAnchoredDropdown(nodes.moveToPanel);

  const handleMoveTriggerClick = () => {
    const isOpen = nodes?.moveToTrigger?.getAttribute?.("aria-expanded") === "true";
    if (isOpen) {
      closeBulkEditMovePopover(nodes);
      return;
    }
    options.onBeforeOpen?.();
    focusBulkEditMoveUi(nodes, getSettings?.() || {});
  };

  const handleMoveSearchInput = (event) => {
    if (event?.target !== nodes?.moveToSearchInput) {return;}
    filterBulkEditMovePanel(
      {
        valueInput: nodes?.moveToInput,
        optionsWrap: nodes?.moveToOptions,
        emptyState: nodes?.moveToEmptyState
      },
      nodes.moveToSearchInput.value || ""
    );
  };

  const handleMoveOptionClick = (event) => {
    const option = event?.target?.closest?.('[data-bulk-edit-move-option="true"]');
    if (!option || option.disabled) {return;}
    setBulkEditMovePanelValue(
      {
        valueInput: nodes?.moveToInput,
        searchInput: nodes?.moveToSearchInput,
        optionsWrap: nodes?.moveToOptions,
        emptyState: nodes?.moveToEmptyState
      },
      option.dataset?.moveValue || ""
    );
    syncBulkEditMoveSummary(nodes, getSettings?.() || {});
    closeBulkEditMovePopover(nodes);
  };

  const handleDocumentMouseDown = (event) => {
    if (event?.target?.closest?.('[data-test-skedpal="task-bulk-edit-move-to-wrap"]')) {return;}
    closeBulkEditMovePopover(nodes);
  };

  function handleMoveEscape(event) {
    if (event.key !== "Escape" || nodes.moveToTrigger?.getAttribute("aria-expanded") !== "true") {return;}
    event.preventDefault();
    event.stopPropagation();
    closeBulkEditMovePopover(nodes);
    nodes.moveToTrigger.focus({ preventScroll: true });
  }

  nodes?.moveToTrigger?.addEventListener("click", handleMoveTriggerClick);
  nodes?.moveToTrigger?.addEventListener("keydown", handleMoveEscape);
  nodes?.moveToPanel?.addEventListener("keydown", handleMoveEscape);
  nodes?.moveToSearchInput?.addEventListener("input", handleMoveSearchInput);
  nodes?.moveToOptions?.addEventListener("click", handleMoveOptionClick);
  document.addEventListener("mousedown", handleDocumentMouseDown);

  return () => {
    closeBulkEditMovePopover(nodes);
    cleanupPopover?.();
    nodes?.moveToTrigger?.removeEventListener("click", handleMoveTriggerClick);
    nodes?.moveToTrigger?.removeEventListener("keydown", handleMoveEscape);
    nodes?.moveToPanel?.removeEventListener("keydown", handleMoveEscape);
    nodes?.moveToSearchInput?.removeEventListener("input", handleMoveSearchInput);
    nodes?.moveToOptions?.removeEventListener("click", handleMoveOptionClick);
    document.removeEventListener("mousedown", handleDocumentMouseDown);
  };
}
