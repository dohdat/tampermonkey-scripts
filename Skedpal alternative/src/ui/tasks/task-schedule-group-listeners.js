import { state } from "../state/page-state.js";
import { toggleClearButtonVisibility } from "../utils.js";
import {
  closeTaskScheduleGroupPanel,
  filterTaskScheduleGroupOptions,
  openTaskScheduleGroupPanel,
  positionTaskScheduleGroupPanel,
  syncTaskScheduleGroupClearButton,
  syncTaskScheduleGroupIdFromName
} from "./task-schedule-group-form.js";

function handleTaskScheduleGroupClearClick(domRefs) {
  if (domRefs.taskScheduleGroupIdInput) {
    domRefs.taskScheduleGroupIdInput.value = "";
  }
  if (!domRefs.taskScheduleGroupNameInput) {return;}
  domRefs.taskScheduleGroupNameInput.value = "";
  domRefs.taskScheduleGroupNameInput.dispatchEvent(new Event("input", { bubbles: true }));
  openTaskScheduleGroupPanel(domRefs);
}

function handleTaskScheduleGroupSearchClearClick(domRefs) {
  const searchInput = domRefs.taskScheduleGroupSearchInput || domRefs.taskScheduleGroupNameInput;
  if (!searchInput) {return;}
  searchInput.value = "";
  searchInput.dispatchEvent(new Event("input", { bubbles: true }));
  searchInput.focus?.({ preventScroll: true });
}

function selectTaskScheduleGroupOption(domRefs, option) {
  const input = domRefs.taskScheduleGroupNameInput;
  const idInput = domRefs.taskScheduleGroupIdInput;
  if (!input || !option) {return false;}
  input.value = option.dataset?.scheduleGroupName || option.textContent || "";
  if (idInput) {
    idInput.value = option.dataset?.scheduleGroupId || "";
  }
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  closeTaskScheduleGroupPanel(domRefs);
  return true;
}

function isTaskScheduleGroupPanelOpen(domRefs) {
  const trigger = domRefs.taskScheduleGroupTrigger || domRefs.taskScheduleGroupNameInput;
  return trigger?.getAttribute?.("aria-expanded") === "true" || trigger?.attributes?.["aria-expanded"] === "true";
}

export function setupTaskScheduleGroupListeners(domRefs, cleanupFns, options = {}) {
  const input = domRefs.taskScheduleGroupNameInput;
  const trigger = domRefs.taskScheduleGroupTrigger || input;
  const searchInput = domRefs.taskScheduleGroupSearchInput || input;
  const clearBtn = domRefs.taskScheduleGroupClearBtn;
  const searchClearBtn = domRefs.taskScheduleGroupSearchClearBtn;
  const hasSeparateTrigger = Boolean(domRefs.taskScheduleGroupTrigger);
  if (!input || !clearBtn) {return;}
  const inputWrapTestId = options.inputWrapTestId || "task-schedule-group-input-wrap";
  const syncScheduleGroupClear = () => {
    syncTaskScheduleGroupIdFromName(domRefs, state.tasksCache);
    syncTaskScheduleGroupClearButton(input, clearBtn, toggleClearButtonVisibility, domRefs.taskScheduleGroupIdInput);
  };
  const handleSearchInput = () => {
    filterTaskScheduleGroupOptions(domRefs, searchInput.value || "");
    if (isTaskScheduleGroupPanelOpen(domRefs)) {positionTaskScheduleGroupPanel(domRefs);}
  };
  const handleSearchKeydown = (event) => {
    if (event?.key !== "Enter") {return;}
    event.preventDefault?.();
    event.stopPropagation?.();
  };
  const handleTriggerFocus = () => openTaskScheduleGroupPanel(domRefs);
  const handleTriggerClick = (event) => {
    event?.preventDefault?.();
    if (isTaskScheduleGroupPanelOpen(domRefs)) {
      closeTaskScheduleGroupPanel(domRefs);
      return;
    }
    openTaskScheduleGroupPanel(domRefs);
  };
  const handleClearClick = () => handleTaskScheduleGroupClearClick(domRefs);
  const handleSearchClearClick = () => handleTaskScheduleGroupSearchClearClick(domRefs);
  const repositionOpenPanel = (event) => {
    if (domRefs.taskScheduleGroupPanel?.classList?.contains?.("hidden")) {return;}
    if (domRefs.taskScheduleGroupPanel?.contains?.(event?.target)) {return;}
    positionTaskScheduleGroupPanel(domRefs);
  };
  const handleOptionClick = (event) => {
    const option = event?.target?.closest?.('[data-task-schedule-group-option="true"]');
    if (!option) {return;}
    event.preventDefault();
    selectTaskScheduleGroupOption(domRefs, option);
  };
  const handleDocumentMouseDown = (event) => {
    if (event?.target?.closest?.(`[data-test-skedpal="${inputWrapTestId}"]`)) {return;}
    if (domRefs.taskScheduleGroupPanel?.contains?.(event?.target)) {return;}
    closeTaskScheduleGroupPanel(domRefs);
  };
  input.addEventListener("input", syncScheduleGroupClear);
  input.addEventListener("change", syncScheduleGroupClear);
  if (!hasSeparateTrigger) {
    trigger.addEventListener("focus", handleTriggerFocus);
  }
  trigger.addEventListener("click", handleTriggerClick);
  searchInput.addEventListener("input", handleSearchInput);
  searchInput.addEventListener("keydown", handleSearchKeydown);
  clearBtn.addEventListener("click", handleClearClick);
  searchClearBtn?.addEventListener?.("click", handleSearchClearClick);
  domRefs.taskScheduleGroupOptions?.addEventListener?.("click", handleOptionClick);
  document.addEventListener("mousedown", handleDocumentMouseDown);
  globalThis.window?.addEventListener?.("resize", repositionOpenPanel);
  globalThis.window?.addEventListener?.("scroll", repositionOpenPanel, true);
  syncScheduleGroupClear();
  cleanupFns.push(() => input.removeEventListener("input", syncScheduleGroupClear));
  cleanupFns.push(() => input.removeEventListener("change", syncScheduleGroupClear));
  if (!hasSeparateTrigger) {
    cleanupFns.push(() => trigger.removeEventListener("focus", handleTriggerFocus));
  }
  cleanupFns.push(() => trigger.removeEventListener("click", handleTriggerClick));
  cleanupFns.push(() => searchInput.removeEventListener("input", handleSearchInput));
  cleanupFns.push(() => searchInput.removeEventListener("keydown", handleSearchKeydown));
  cleanupFns.push(() => clearBtn.removeEventListener("click", handleClearClick));
  cleanupFns.push(() => searchClearBtn?.removeEventListener?.("click", handleSearchClearClick));
  cleanupFns.push(() => domRefs.taskScheduleGroupOptions?.removeEventListener?.("click", handleOptionClick));
  cleanupFns.push(() => document.removeEventListener("mousedown", handleDocumentMouseDown));
  cleanupFns.push(() => globalThis.window?.removeEventListener?.("resize", repositionOpenPanel));
  cleanupFns.push(() => globalThis.window?.removeEventListener?.("scroll", repositionOpenPanel, true));
}
