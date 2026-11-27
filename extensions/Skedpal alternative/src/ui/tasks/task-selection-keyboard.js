import { TASK_NOTES_INTERACTION_SELECTOR, domRefs } from "../constants.js";
import { state } from "../state/page-state.js";
import { isBulkEditHoldPickerOpen } from "./task-bulk-edit-hold.js";
import {
  clearTaskSelection,
  hasTaskSelection,
  selectAllVisibleTasks,
  syncTaskSelectionToDom
} from "./task-selection-utils.js";

function isEditableTaskSelectionShortcutTarget(target) {
  if (!target) {return false;}
  if (target.isContentEditable) {return true;}
  if (target.closest?.(TASK_NOTES_INTERACTION_SELECTOR)) {return true;}
  const tagName = typeof target.tagName === "string" ? target.tagName.toUpperCase() : "";
  return tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT";
}

function isSelectAllTaskSelectionShortcut(event) {
  if (!event) {return false;}
  if (event.altKey || event.shiftKey) {return false;}
  if (!(event.ctrlKey || event.metaKey)) {return false;}
  return event.key === "a" || event.key === "A";
}

function isGlobalSearchModalOpen() {
  if (domRefs.appShell?.dataset?.globalSearchOpen === "true") {return true;}
  const modal = domRefs.globalSearchModal;
  if (!modal) {return false;}
  const hiddenByClass = modal.classList?.contains?.("hidden") === true;
  const hiddenByAria = modal.getAttribute?.("aria-hidden") === "true";
  return !hiddenByClass && !hiddenByAria;
}

function consumeTaskSelectionShortcutEvent(event) {
  event.preventDefault?.();
  event.stopPropagation?.();
  event.stopImmediatePropagation?.();
}

function syncTaskSelectionAfterShortcut(options = {}) {
  if (!hasTaskSelection()) {return;}
  if (options.defer === false) {
    syncTaskSelectionToDom({ prune: false });
    return;
  }
  if (typeof globalThis.requestAnimationFrame === "function") {
    globalThis.requestAnimationFrame(() => syncTaskSelectionToDom({ prune: false }));
    return;
  }
  if (typeof globalThis.setTimeout === "function") {
    globalThis.setTimeout(() => syncTaskSelectionToDom({ prune: false }), 0);
    return;
  }
  syncTaskSelectionToDom({ prune: false });
}

export function handleTaskSelectionKeydown(event, options = {}) {
  if (isSelectAllTaskSelectionShortcut(event)) {
    if (isEditableTaskSelectionShortcutTarget(event.target)) {
      if (state.bulkEditActive) {
        syncTaskSelectionAfterShortcut();
      }
      return;
    }
    if (isGlobalSearchModalOpen()) {
      consumeTaskSelectionShortcutEvent(event);
      return;
    }
    consumeTaskSelectionShortcutEvent(event);
    selectAllVisibleTasks();
    syncTaskSelectionAfterShortcut();
    return;
  }
  if (event?.key !== "Escape" || event.defaultPrevented || isBulkEditHoldPickerOpen()) {return;}
  if (state.bulkEditActive) {
    event.preventDefault?.();
    options.closeBulkEditBanner?.({ restoreFocus: true, clearSelection: true });
    return;
  }
  if (!hasTaskSelection()) {return;}
  event.preventDefault?.();
  clearTaskSelection({ restoreFocus: true });
}
