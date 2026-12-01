import { OPEN_TASK_REORDER_DIALOG_SELECTOR, TASK_NOTES_INTERACTION_SELECTOR, domRefs } from "../constants.js";
import { state } from "../state/page-state.js";
import { hideActiveTooltip } from "../tooltip.js";
import { isBulkEditHoldPickerOpen } from "./task-bulk-edit-hold.js";
import { queueSelectedTaskReorder } from "./task-selection-reorder.js";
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

function isTaskReorderShortcut(event) {
  return event?.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey &&
    (event.key === "ArrowUp" || event.key === "ArrowDown");
}

function canReorderSelectedTask(event) {
  if (event.defaultPrevented || isEditableTaskSelectionShortcutTarget(event.target)) {return false;}
  if (state.bulkEditActive || state.taskMenuOpenId || isGlobalSearchModalOpen()) {return false;}
  return !document.querySelector?.(OPEN_TASK_REORDER_DIALOG_SELECTOR);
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

function handleTaskReorderShortcut(event, reorder) {
  if (canReorderSelectedTask(event) && reorder(event.key === "ArrowUp")) {
    if (domRefs.taskList?.dataset) {domRefs.taskList.dataset.taskHoverSuppressed = "true";}
    hideActiveTooltip();
    consumeTaskSelectionShortcutEvent(event);
  }
}

export function setupTaskSelectionHoverReset(taskList, target = window) {
  function restoreHover() {
    if (taskList.dataset.taskHoverSuppressed) {delete taskList.dataset.taskHoverSuppressed;}
  }

  function handlePointerMove(event) {
    if (event.movementX || event.movementY) {restoreHover();}
  }

  target.addEventListener("pointermove", handlePointerMove, true);
  target.addEventListener("pointerdown", restoreHover, true);
  return () => {
    target.removeEventListener("pointermove", handlePointerMove, true);
    target.removeEventListener("pointerdown", restoreHover, true);
    restoreHover();
  };
}

export function handleTaskSelectionKeydown(event, options = {}) {
  if (isTaskReorderShortcut(event)) {
    handleTaskReorderShortcut(event, options.queueSelectedTaskReorder ?? queueSelectedTaskReorder);
    return;
  }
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
  if (event?.key === "Escape") {handleTaskSelectionEscape(event, options);}
}

function handleTaskSelectionEscape(event, options) {
  if (event.defaultPrevented || isBulkEditHoldPickerOpen()) {return;}
  if (state.bulkEditActive) {
    event.preventDefault?.();
    options.closeBulkEditBanner?.({ restoreFocus: true, clearSelection: true });
    return;
  }
  if (!hasTaskSelection()) {return;}
  event.preventDefault?.();
  clearTaskSelection({ restoreFocus: true });
}
