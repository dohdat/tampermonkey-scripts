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
  domRefs.taskScheduleGroupNameInput.focus();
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

export function setupTaskScheduleGroupListeners(domRefs, cleanupFns, options = {}) {
  const input = domRefs.taskScheduleGroupNameInput;
  const clearBtn = domRefs.taskScheduleGroupClearBtn;
  if (!input || !clearBtn) {return;}
  const inputWrapTestId = options.inputWrapTestId || "task-schedule-group-input-wrap";
  const syncScheduleGroupClear = () => {
    syncTaskScheduleGroupIdFromName(domRefs, state.tasksCache);
    syncTaskScheduleGroupClearButton(input, clearBtn, toggleClearButtonVisibility, domRefs.taskScheduleGroupIdInput);
    filterTaskScheduleGroupOptions(domRefs, input.value || "");
  };
  const handleInputFocus = () => openTaskScheduleGroupPanel(domRefs);
  const handleInputClick = () => openTaskScheduleGroupPanel(domRefs);
  const handleClearClick = () => handleTaskScheduleGroupClearClick(domRefs);
  const repositionOpenPanel = () => {
    if (domRefs.taskScheduleGroupPanel?.classList?.contains?.("hidden")) {return;}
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
  input.addEventListener("focus", handleInputFocus);
  input.addEventListener("click", handleInputClick);
  clearBtn.addEventListener("click", handleClearClick);
  domRefs.taskScheduleGroupOptions?.addEventListener?.("click", handleOptionClick);
  document.addEventListener("mousedown", handleDocumentMouseDown);
  globalThis.window?.addEventListener?.("resize", repositionOpenPanel);
  globalThis.window?.addEventListener?.("scroll", repositionOpenPanel, true);
  syncScheduleGroupClear();
  cleanupFns.push(() => input.removeEventListener("input", syncScheduleGroupClear));
  cleanupFns.push(() => input.removeEventListener("change", syncScheduleGroupClear));
  cleanupFns.push(() => input.removeEventListener("focus", handleInputFocus));
  cleanupFns.push(() => input.removeEventListener("click", handleInputClick));
  cleanupFns.push(() => clearBtn.removeEventListener("click", handleClearClick));
  cleanupFns.push(() => domRefs.taskScheduleGroupOptions?.removeEventListener?.("click", handleOptionClick));
  cleanupFns.push(() => document.removeEventListener("mousedown", handleDocumentMouseDown));
  cleanupFns.push(() => globalThis.window?.removeEventListener?.("resize", repositionOpenPanel));
  cleanupFns.push(() => globalThis.window?.removeEventListener?.("scroll", repositionOpenPanel, true));
}
