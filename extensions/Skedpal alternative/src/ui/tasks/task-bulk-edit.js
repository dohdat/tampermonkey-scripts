import { normalizeTaskCalendarPattern } from "../../core/task-calendar-pattern.js";
import { saveTasks } from "../../data/db.js";
import { BULK_EDIT_CALENDAR_PATTERN_NONE_VALUE, PRIORITY_MAX, PRIORITY_MIN, TIME_MAP_MODE_KEEP, TIME_MAP_MODE_REPLACE, TASK_BULK_DUPLICATE_DIALOG_ID, TASK_DURATION_STEP_MIN, TASK_MIN_BLOCK_LABEL, TASK_SELECTED_CLASS, domRefs } from "../constants.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { parseLocalDateInput } from "../utils.js";
import { parseMinutesInputValue } from "../duration-utils.js";
import { collectSelectedValues, renderTimeMapOptions } from "../time-maps.js";
import { buildBulkEditTimeMapOverrideAction } from "../time-map-task-option-action.js";
import { BULK_EDIT_DATE_MODE_CLEAR, BULK_EDIT_DATE_MODE_KEEP, BULK_EDIT_DATE_MODE_SET, getBulkEditDateMode, getBulkEditNodes, setBulkEditDateMode, syncBulkEditDateField, syncBulkEditDurationHelper, syncBulkEditMinBlockHelper, updateTimeMapMode } from "./task-bulk-edit-form.js";
export { getBulkEditDateMode, setBulkEditDateMode, syncBulkEditDateField } from "./task-bulk-edit-form.js";
import { decodeBulkEditMoveTarget, validateBulkEditMoveTarget } from "./task-bulk-edit-move.js";
import { focusBulkEditMoveUi, resetBulkEditMoveUi, setupBulkEditMoveUi } from "./task-bulk-edit-move-ui.js";
import { setupBulkEditClickAway } from "./task-bulk-edit-click-away.js";
import { syncBulkEditTriggerButtons } from "./task-bulk-edit-triggers.js";
import { collectBulkEditTimeMapOverrides, resetBulkEditTimeMapOverrides } from "./task-timemap-overrides.js";
import { parseBulkEditZoneValue, renderBulkEditZoneOptions } from "./task-bulk-edit-zone.js";
import { parseBulkEditTaskBatchValue, renderBulkEditTaskBatchOptions } from "./task-bulk-edit-task-batch.js";
import { buildBulkEditUpdates } from "./task-bulk-edit-updates.js";
import { setCalendarPatternSelectValue } from "./task-calendar-pattern.js";
import { runBulkEditReminderAction } from "./task-bulk-edit-actions.js";
import { applyTaskTitleGrammarFix } from "./task-title-grammar-actions.js";
import { openBulkEditHoldPicker } from "./task-bulk-edit-hold.js";
import { getBulkEditDurationSyncIntent, syncBulkEditInitialDurationSyncState } from "./task-bulk-edit-duration.js";
import { closeBulkEditFieldPopovers, closeBulkEditNestedFieldPopovers, ensureBulkEditPopoverUi, focusBulkEditFieldPill, resetBulkEditFieldPills, setBulkEditMoreOpen, setupBulkEditFieldControlListeners, setupBulkEditPopoverListeners } from "./task-bulk-edit-popovers.js";
import { clearTaskSelection, getSelectedTaskCards, refreshTaskSelectionUi } from "./task-selection-utils.js";
import { getMinBlockDurationError } from "./task-duration-rules.js";
import { setTaskDurationSyncButtonState } from "./task-duration-listeners.js";
import { hideTaskFloatingPanel, setTaskFloatingPanelAnchorRect, showTaskFloatingPanel, syncTaskFloatingPanelContainer } from "./task-floating-panel.js";

export { buildBulkEditUpdates } from "./task-bulk-edit-updates.js";

let bulkEditFallbackId = "", bulkEditReturnFocusTarget = null;
const BULK_EDIT_KEEP_OPEN_MODAL_IDS = Object.freeze(["date-picker-modal", "task-reminder-modal", "task-timemap-override-modal", "timemap-modal", TASK_BULK_DUPLICATE_DIALOG_ID]);
function isFocusableElement(node) {
  return Boolean(node && typeof node.focus === "function");
}

function resolveBulkEditReturnFocusTarget(options = {}) {
  if (isFocusableElement(options.triggerElement)) {
    return options.triggerElement;
  }
  const activeElement = document?.activeElement;
  return isFocusableElement(activeElement) ? activeElement : null;
}

function focusTaskListFallback() {
  if (!isFocusableElement(domRefs.taskList)) {return;}
  domRefs.taskList.focus({ preventScroll: true });
}

function shouldRestoreBulkEditFocus(nodes, restoreFocus) {
  if (restoreFocus) {return true;}
  const activeElement = document?.activeElement;
  if (!activeElement) {return false;}
  return Boolean(nodes?.banner?.contains?.(activeElement));
}

function restoreBulkEditFocusTarget() {
  if (isFocusableElement(bulkEditReturnFocusTarget)) {
    bulkEditReturnFocusTarget.focus({ preventScroll: true });
    return;
  }
  focusTaskListFallback();
}

function resolveBulkEditFocusTarget(nodes, focusField = "") {
  if (!nodes) {return null;}
  const focusMap = { deadline: nodes.deadlineInput, priority: nodes.priorityInput, startFrom: nodes.startFromInput, duration: nodes.durationInput, minBlock: nodes.minBlockInput, taskBatch: nodes.taskBatchInput, moveTo: nodes.moveToSearchInput || nodes.moveToInput };
  return focusMap[focusField] || null;
}

function getSelectedTaskIds() {
  const cards = getSelectedTaskCards();
  return cards.map((card) => card.dataset.taskId).filter(Boolean);
}

export function resolveBulkEditTargetIds() {
  if (Array.isArray(state.bulkEditSelectionIds) && state.bulkEditSelectionIds.length) {
    return state.bulkEditSelectionIds;
  }
  const selectedIds = getSelectedTaskIds();
  if (selectedIds.length) {return selectedIds;}
  return bulkEditFallbackId ? [bulkEditFallbackId] : [];
}

export function applyBulkEditReminderSelection(selection, deps = {}) {
  const runReminderActionFn = deps.runBulkEditReminderAction || runBulkEditReminderAction;
  return runReminderActionFn(resolveBulkEditTargetIds(), selection);
}

export function openBulkEditHoldEditor() {
  const taskIds = resolveBulkEditTargetIds();
  closeBulkEditFieldPopovers(getBulkEditNodes());
  return openBulkEditHoldPicker(taskIds, { closeBulkEditBanner });
}

export function applyBulkEditGrammarFix() {
  const taskIds = resolveBulkEditTargetIds();
  const nodes = getBulkEditNodes();
  closeBulkEditFieldPopovers(nodes);
  nodes.banner?.querySelector?.('[data-test-skedpal="task-bulk-edit-more-trigger"]')?.focus?.();
  return applyTaskTitleGrammarFix(taskIds, { bulk: true });
}

function syncBulkEditDateClearButtons(nodes) {
  syncBulkEditDateField(nodes?.deadlineInput, nodes?.deadlineClearBtn);
  syncBulkEditDateField(nodes?.startFromInput, nodes?.startFromClearBtn);
}

function resetBulkEditScalarInputs(nodes) {
  if (nodes.priorityInput) {nodes.priorityInput.value = "";}
  if (nodes.deadlineInput) {nodes.deadlineInput.value = "";}
  if (nodes.startFromInput) {nodes.startFromInput.value = "";}
  if (nodes.durationInput) {nodes.durationInput.value = "";}
  if (nodes.minBlockInput) {nodes.minBlockInput.value = "";}
  if (nodes.durationSyncBtn?.dataset) {delete nodes.durationSyncBtn.dataset.bulkEditSyncTouched;}
  setTaskDurationSyncButtonState(nodes.durationSyncBtn, false);
  if (nodes.zoneInput) {nodes.zoneInput.value = "";}
  if (nodes.taskBatchInput) {nodes.taskBatchInput.value = "";}
  if (nodes.timeMapMode) {nodes.timeMapMode.value = TIME_MAP_MODE_KEEP;}
  setBulkEditDateMode(nodes.deadlineInput, BULK_EDIT_DATE_MODE_KEEP);
  setBulkEditDateMode(nodes.startFromInput, BULK_EDIT_DATE_MODE_KEEP);
}

function resetBulkEditForm(nodes) {
  if (!nodes) {return;}
  ensureBulkEditPopoverUi(nodes);
  resetBulkEditScalarInputs(nodes);
  renderBulkEditZoneOptions(nodes.zoneInput, state.settingsCache);
  renderBulkEditTaskBatchOptions(nodes.taskBatchInput, state.tasksCache, state.settingsCache);
  setCalendarPatternSelectValue(nodes.calendarPatternInput, "");
  resetBulkEditMoveUi(nodes, state.settingsCache);
  if (nodes.timeMapOptions) {
    renderTimeMapOptions(nodes.timeMapOptions, [], state.tasksTimeMapsCache || [], {
      buildActionNode: buildBulkEditTimeMapOverrideAction
    });
  }
  resetBulkEditTimeMapOverrides();
  syncBulkEditDurationHelper(nodes);
  syncBulkEditMinBlockHelper(nodes);
  syncBulkEditDateClearButtons(nodes);
  updateTimeMapMode(nodes);
  resetBulkEditFieldPills(nodes);
}

function updateBulkEditCount(nodes, targetIds) {
  if (!nodes?.count) {return 0;}
  const count = targetIds.length; nodes.count.textContent = `${count} selected`; return count;
}

function parseOptionalNumber(value) {
  if (value === "") {return undefined;}
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {return null;}
  return parsed;
}

function parseOptionalMinutes(value) { return parseMinutesInputValue(value, { allowBlank: true }); }

function parseOptionalDate(value) { return value ? parseLocalDateInput(value) : undefined; }

export function parseBulkEditDateInput(input) {
  const mode = getBulkEditDateMode(input);
  if (mode === BULK_EDIT_DATE_MODE_CLEAR) {return null;}
  if (mode === BULK_EDIT_DATE_MODE_KEEP) {return undefined;}
  return parseOptionalDate(input?.value || "");
}

function validatePriority(values) {
  if (values.priority === undefined) {return "";}
  if (!Number.isFinite(values.priority)) {
    return "Priority must be a number between 1 and 5.";
  }
  if (values.priority < PRIORITY_MIN || values.priority > PRIORITY_MAX) {
    return "Priority must be a number between 1 and 5.";
  }
  return "";
}

function validateDuration(values) {
  if (values.durationMin === undefined) {return "";}
  if (!Number.isFinite(values.durationMin)) {
    return "Duration must be a number.";
  }
  if (
    values.durationMin < TASK_DURATION_STEP_MIN ||
    values.durationMin % TASK_DURATION_STEP_MIN !== 0
  ) {
    return `Duration must be at least ${TASK_DURATION_STEP_MIN} minutes and in ${TASK_DURATION_STEP_MIN} minute steps.`;
  }
  return "";
}

function validateMinBlock(values) {
  if (values.minBlockMin === undefined) {return "";}
  if (!Number.isFinite(values.minBlockMin)) {
    return `${TASK_MIN_BLOCK_LABEL} must be a number.`;
  }
  return getMinBlockDurationError(values);
}

function validateDates(values) {
  if (
    (values.deadlineMode === BULK_EDIT_DATE_MODE_SET && values.deadline === null) ||
    (values.startFromMode === BULK_EDIT_DATE_MODE_SET && values.startFrom === null)
  ) {
    return "Enter a valid date or leave the field blank.";
  }
  if (
    values.deadline &&
    values.startFrom &&
    new Date(values.startFrom) > new Date(values.deadline)
  ) {
    return "Start from cannot be after deadline.";
  }
  return "";
}

export function validateBulkEditValues(values) {
  const priorityError = validatePriority(values);
  if (priorityError) {return priorityError;}
  const durationError = validateDuration(values);
  if (durationError) {return durationError;}
  const minBlockError = validateMinBlock(values);
  if (minBlockError) {return minBlockError;}
  const moveError = validateBulkEditMoveTarget(values);
  if (moveError) {return moveError;}
  return validateDates(values);
}
export function buildBulkEditBannerMessage(error) {
  if (typeof error !== "string" || !error) {return "Fix inputs.";}
  const match = [["Priority", "Fix priority."], ["Duration", "Fix duration."], [TASK_MIN_BLOCK_LABEL, "Fix min block."]].find(([label]) => error.startsWith(label));
  return match?.[1] || (error.includes("date") || error.includes("deadline") ? "Fix dates." : "Fix inputs.");
}

function getBulkEditTimeMapSelection(nodes, timeMapMode) {
  if (timeMapMode !== TIME_MAP_MODE_REPLACE || !nodes?.timeMapOptions) {
    return { timeMapIds: [], timeMapOverrides: {} };
  }
  const timeMapIds = collectSelectedValues(nodes.timeMapOptions);
  return {
    timeMapIds,
    timeMapOverrides: collectBulkEditTimeMapOverrides(timeMapIds)
  };
}

function parseBulkEditCalendarPattern(value) {
  return value === BULK_EDIT_CALENDAR_PATTERN_NONE_VALUE
    ? ""
    : normalizeTaskCalendarPattern(value) || undefined;
}

function getBulkEditDurationValues(nodes, calendarPattern) {
  const duration = nodes?.durationInput?.value || "";
  const minBlock = nodes?.minBlockInput?.value || "";
  const { syncMinBlockToDuration, unlinkMinBlockFromDuration } = getBulkEditDurationSyncIntent(nodes);
  const shouldSyncMinBlock = syncMinBlockToDuration && (
    calendarPattern === undefined || Boolean(duration) || nodes?.durationSyncBtn?.dataset?.bulkEditSyncTouched === "true"
  );
  return {
    durationMin: parseOptionalMinutes(duration),
    minBlockMin: shouldSyncMinBlock || unlinkMinBlockFromDuration ? undefined : parseOptionalMinutes(minBlock),
    syncMinBlockToDuration: shouldSyncMinBlock,
    unlinkMinBlockFromDuration
  };
}

function getBulkEditValues(nodes) {
  const priority = nodes?.priorityInput?.value || "";
  const calendarPattern = parseBulkEditCalendarPattern(nodes?.calendarPatternInput?.value);
  const zone = nodes?.zoneInput?.value || "";
  const taskBatchValue = nodes?.taskBatchInput?.value || "";
  const moveTarget = decodeBulkEditMoveTarget(nodes?.moveToInput?.value || "");
  const timeMapMode = nodes?.timeMapMode?.value || TIME_MAP_MODE_KEEP;
  const { timeMapIds, timeMapOverrides } = getBulkEditTimeMapSelection(nodes, timeMapMode);
  const values = {
    priority: parseOptionalNumber(priority),
    deadline: parseBulkEditDateInput(nodes?.deadlineInput),
    deadlineMode: getBulkEditDateMode(nodes?.deadlineInput),
    startFrom: parseBulkEditDateInput(nodes?.startFromInput),
    startFromMode: getBulkEditDateMode(nodes?.startFromInput),
    ...getBulkEditDurationValues(nodes, calendarPattern),
    zoneId: parseBulkEditZoneValue(zone),
    taskBatch: parseBulkEditTaskBatchValue(taskBatchValue, nodes?.taskBatchInput),
    calendarPattern,
    section: moveTarget.section,
    subsection: moveTarget.subsection,
    timeMapMode,
    timeMapIds,
    timeMapOverrides
  };
  return values;
}

export function closeBulkEditBanner(options = {}) {
  const nodes = getBulkEditNodes();
  const shouldRestoreFocus = shouldRestoreBulkEditFocus(nodes, Boolean(options.restoreFocus));
  if (nodes.banner) {
    closeBulkEditFieldPopovers(nodes);
    nodes.banner.classList?.remove("task-bulk-edit-panel--over-search"); hideTaskFloatingPanel(nodes.banner, { instant: true });
  }
  syncBulkEditTriggerButtons(false);
  state.bulkEditActive = false;
  bulkEditFallbackId = "";
  state.bulkEditSelectionIds = [];
  if (typeof state.bulkEditCleanup === "function") {
    state.bulkEditCleanup();
  }
  state.bulkEditCleanup = null;
  (options.clearSelection ? clearTaskSelection : refreshTaskSelectionUi)();
  if (shouldRestoreFocus) {
    restoreBulkEditFocusTarget();
  }
  bulkEditReturnFocusTarget = null;
}

export function closeBulkEditBannerAfterApply() {
  closeBulkEditBanner({ clearSelection: true });
}

function handleBulkEditCancelClick() {
  closeBulkEditBanner({ clearSelection: true });
}

async function handleBulkEditApplyClick() {
  const nodes = getBulkEditNodes();
  const targetIds = resolveBulkEditTargetIds();
  if (!targetIds.length) {
    closeBulkEditBanner();
    return;
  }
  const values = getBulkEditValues(nodes);
  const error = validateBulkEditValues(values);
  if (error) {
    showNotificationBanner(buildBulkEditBannerMessage(error), { autoHideMs: 3500 });
    return;
  }
  const { updates, changed } = buildBulkEditUpdates(state.tasksCache, targetIds, values);
  if (!changed) {
    showNotificationBanner("No changes.", { autoHideMs: 2500 });
    return;
  }
  try {
    await saveTasks(updates);
  } catch (error) {
    console.error("Failed to save bulk task changes.", error);
    showNotificationBanner("Could not update the selected tasks.", { autoHideMs: 3500 });
    return;
  }
  const { loadTasks } = await import("./tasks-actions.js");
  await loadTasks();
  closeBulkEditBannerAfterApply();
  showNotificationBanner(`${updates.length} task${updates.length === 1 ? "" : "s"} updated`, {
    autoHideMs: 2500
  });
}

function handleBulkEditSelectionUpdate() {
  const nodes = getBulkEditNodes();
  const selectedIds = getSelectedTaskIds();
  let targetIds = [];
  if (selectedIds.length) {targetIds = selectedIds;} else if (bulkEditFallbackId) {targetIds = [bulkEditFallbackId];}
  state.bulkEditSelectionIds = targetIds;
  const count = updateBulkEditCount(nodes, targetIds);
  if (count === 0) {closeBulkEditBanner();}
}

function handleBulkEditPageHide() { closeBulkEditBanner(); }
function isVisibleBulkEditModalTarget(modalId, target) {
  const modal = document?.getElementById?.(modalId);
  return Boolean(modal && !modal.classList?.contains?.("hidden") && modal.contains?.(target));
}

function isBulkEditTaskSelectionModifierEvent(event) {
  return Boolean(event?.shiftKey || event?.metaKey || event?.ctrlKey);
}

function isBulkEditSelectedTaskTarget(target, event) {
  if (BULK_EDIT_KEEP_OPEN_MODAL_IDS.some((modalId) => isVisibleBulkEditModalTarget(modalId, target))) {return true;}
  const taskCard = target?.closest?.('[data-test-skedpal="task-card"]');
  if (taskCard && isBulkEditTaskSelectionModifierEvent(event)) {return true;}
  return Boolean(taskCard?.classList?.contains?.(TASK_SELECTED_CLASS));
}
function normalizeBulkEditSelectionIds(selectionIds = []) {
  return [...new Set((Array.isArray(selectionIds) ? selectionIds : [])
    .map((taskId) => String(taskId || "").trim())
    .filter(Boolean))];
}

function initializeBulkEditSelectionIds(selectionIds = []) {
  const explicitIds = normalizeBulkEditSelectionIds(selectionIds);
  if (explicitIds.length) {
    state.bulkEditSelectionIds = explicitIds;
    return;
  }
  const initialIds = getSelectedTaskIds();
  if (initialIds.length) {state.bulkEditSelectionIds = initialIds; return;}
  state.bulkEditSelectionIds = bulkEditFallbackId ? [bulkEditFallbackId] : [];
}

function focusOpenedBulkEditBanner(nodes, focusField = "") {
  if (focusField === "moveTo") {
    setBulkEditMoreOpen(nodes, true);
    focusBulkEditMoveUi(nodes, state.settingsCache);
    return;
  }
  if (focusBulkEditFieldPill(nodes, focusField)) {return;}
  const focusTarget = resolveBulkEditFocusTarget(nodes, focusField);
  if (focusTarget && typeof focusTarget.focus === "function") {focusTarget.focus({ preventScroll: true }); return;}
  if (nodes.banner && typeof nodes.banner.focus === "function") {nodes.banner.focus({ preventScroll: true });}
}

function addBulkEditListener(cleanupFns, element, type, handler) {
  if (!element) {return;}
  element.addEventListener(type, handler);
  cleanupFns.push(() => element.removeEventListener(type, handler));
}
function setupBulkEditListeners(nodes) {
  const cleanupFns = [];
  addBulkEditListener(cleanupFns, nodes.closeBtn, "click", handleBulkEditCancelClick);
  addBulkEditListener(cleanupFns, nodes.cancelBtn, "click", handleBulkEditCancelClick);
  addBulkEditListener(cleanupFns, nodes.applyBtn, "click", handleBulkEditApplyClick);
  cleanupFns.push(setupBulkEditFieldControlListeners(nodes));
  cleanupFns.push(setupBulkEditPopoverListeners(nodes, { onReminderSelect: applyBulkEditReminderSelection }));
  cleanupFns.push(setupBulkEditMoveUi(nodes, () => state.settingsCache, {
    onBeforeOpen: () => closeBulkEditNestedFieldPopovers(nodes)
  }));
  if (domRefs.taskList) {
    domRefs.taskList.addEventListener("click", handleBulkEditSelectionUpdate);
    domRefs.taskList.addEventListener("keyup", handleBulkEditSelectionUpdate);
    cleanupFns.push(() =>
      domRefs.taskList.removeEventListener("click", handleBulkEditSelectionUpdate)
    );
    cleanupFns.push(() =>
      domRefs.taskList.removeEventListener("keyup", handleBulkEditSelectionUpdate)
    );
  }
  cleanupFns.push(setupBulkEditClickAway({
    getNodes: getBulkEditNodes,
    isActive: () => state.bulkEditActive,
    shouldKeepOpen: isBulkEditSelectedTaskTarget,
    close: () => closeBulkEditBanner({ clearSelection: true })
  }));
  window.addEventListener("pagehide", handleBulkEditPageHide);
  cleanupFns.push(() => window.removeEventListener("pagehide", handleBulkEditPageHide));
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

export function openBulkEditBanner(fallbackTaskId = "", options = {}) {
  const nodes = getBulkEditNodes();
  if (!nodes.banner) {return;}
  bulkEditFallbackId = fallbackTaskId || "";
  bulkEditReturnFocusTarget = resolveBulkEditReturnFocusTarget(options);
  resetBulkEditForm(nodes);
  initializeBulkEditSelectionIds(options.selectionIds);
  const count = updateBulkEditCount(nodes, state.bulkEditSelectionIds);
  if (count === 0) {return;}
  syncBulkEditInitialDurationSyncState(nodes, state.bulkEditSelectionIds, state.tasksCache || []);
  nodes.banner.classList?.toggle("task-bulk-edit-panel--over-search", Boolean(options.overGlobalSearch));
  syncBulkEditTriggerButtons(true);
  state.bulkEditActive = true;
  refreshTaskSelectionUi();
  setTaskFloatingPanelAnchorRect(null);
  syncTaskFloatingPanelContainer();
  showTaskFloatingPanel(nodes.banner, {
    instant: true
  });
  if (typeof state.bulkEditCleanup === "function") {
    state.bulkEditCleanup();
  }
  state.bulkEditCleanup = setupBulkEditListeners(nodes);
  focusOpenedBulkEditBanner(nodes, options.focusField || "");
}
