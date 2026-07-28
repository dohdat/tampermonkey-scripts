import { saveTask } from "../../data/db.js";
import { PRIORITY_MAX, PRIORITY_MIN, TIME_MAP_MODE_KEEP, TIME_MAP_MODE_REPLACE, TASK_DURATION_STEP_MIN, TASK_SELECTED_CLASS, TASK_STATUS_UNSCHEDULED, domRefs } from "../constants.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { getNextOrder, getTaskAndDescendants, parseLocalDateInput } from "../utils.js";
import { parseMinutesInputValue } from "../duration-utils.js";
import { collectSelectedValues, renderTimeMapOptions } from "../time-maps.js";
import { buildBulkEditTimeMapOverrideAction } from "../time-map-task-option-action.js";
import { BULK_EDIT_DATE_MODE_CLEAR, BULK_EDIT_DATE_MODE_KEEP, BULK_EDIT_DATE_MODE_SET, getBulkEditDateMode, getBulkEditNodes, setBulkEditDateMode, syncBulkEditDateField, syncBulkEditDurationHelper, syncBulkEditMinBlockHelper, updateTimeMapMode } from "./task-bulk-edit-form.js";
export { getBulkEditDateMode, setBulkEditDateMode, syncBulkEditDateField } from "./task-bulk-edit-form.js";
import { applyBulkEditMoveMetadataUpdate, decodeBulkEditMoveTarget, validateBulkEditMoveTarget } from "./task-bulk-edit-move.js";
import { focusBulkEditMoveUi, resetBulkEditMoveUi, setupBulkEditMoveUi } from "./task-bulk-edit-move-ui.js";
import { setupBulkEditClickAway } from "./task-bulk-edit-click-away.js";
import { syncBulkEditTriggerButtons } from "./task-bulk-edit-triggers.js";
import { collectBulkEditTimeMapOverrides, resetBulkEditTimeMapOverrides } from "./task-timemap-overrides.js";
import { filterTaskTimeMapOverrides } from "./task-timemap-overrides-state.js";
import { parseBulkEditZoneValue, renderBulkEditZoneOptions } from "./task-bulk-edit-zone.js";
import { applyBulkEditTaskBatchUpdate, parseBulkEditTaskBatchValue, renderBulkEditTaskBatchOptions } from "./task-bulk-edit-task-batch.js";
import { resolveBulkEditAnchorRect } from "./task-bulk-edit-anchor.js";
import { runBulkEditReminderAction } from "./task-bulk-edit-actions.js";
import { getBulkEditDurationSyncIntent, getBulkEditUnlinkedMinBlock, syncBulkEditInitialDurationSyncState } from "./task-bulk-edit-duration.js";
import { clearTaskSelection, getSelectedTaskCards, refreshTaskSelectionUi } from "./task-selection-utils.js";
import { clampMinBlockToDuration, getMinBlockDurationError } from "./task-duration-rules.js";
import { setTaskDurationSyncButtonState, setupTaskDurationControls } from "./task-duration-listeners.js";
import { hideTaskFloatingPanel, setTaskFloatingPanelAnchorRect, showTaskFloatingPanel, syncTaskFloatingPanelContainer } from "./task-floating-panel.js";

let bulkEditFallbackId = "", bulkEditReturnFocusTarget = null;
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

export function openBulkEditReminderEditor(event, deps = {}) {
  const runReminderActionFn = deps.runBulkEditReminderAction || runBulkEditReminderAction;
  return runReminderActionFn(resolveBulkEditTargetIds(), event);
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
  resetBulkEditScalarInputs(nodes);
  renderBulkEditZoneOptions(nodes.zoneInput, state.settingsCache);
  renderBulkEditTaskBatchOptions(nodes.taskBatchInput, state.tasksCache, state.settingsCache);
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
}

function updateBulkEditCount(nodes, targetIds) {
  if (!nodes?.count) {return 0;}
  const count = targetIds.length; nodes.count.textContent = `${count} selected`; return count;
}

function arraysHaveSameValues(a = [], b = []) {
  if (a.length !== b.length) {return false;}
  return a.every((value) => b.includes(value));
}

function applyScalarUpdate(next, task, key, value) {
  if (value === undefined) {return false;}
  if (value === task[key]) {return false;}
  next[key] = value; return true;
}

function applyTimeMapUpdate(next, task, values) {
  if (values.timeMapMode !== TIME_MAP_MODE_REPLACE || !Array.isArray(values.timeMapIds)) {
    return false;
  }
  const current = Array.isArray(task.timeMapIds) ? task.timeMapIds : [];
  const nextOverrides = filterTaskTimeMapOverrides(values.timeMapOverrides || {}, values.timeMapIds);
  const currentOverrides = filterTaskTimeMapOverrides(task.timeMapOverrides || {}, values.timeMapIds);
  const nextOverrideJson = JSON.stringify(nextOverrides);
  let changed = false;
  if (!arraysHaveSameValues(current, values.timeMapIds)) {
    next.timeMapIds = [...values.timeMapIds];
    changed = true;
  }
  if (JSON.stringify(currentOverrides) !== nextOverrideJson) {
    next.timeMapOverrides = nextOverrides;
    changed = true;
  }
  return changed;
}

function applyZoneUpdate(next, task, zoneId) {
  if (zoneId === undefined) {return false;}
  if ((task.zoneId || "") === zoneId) {return false;}
  next.zoneId = zoneId; return true;
}

function applyBulkEditMinBlockUpdate(next, task, values) {
  if (values.syncMinBlockToDuration) {
    if (!Number.isFinite(next.durationMin)) {return false;}
    return applyScalarUpdate(next, task, "minBlockMin", next.durationMin);
  }
  if (values.unlinkMinBlockFromDuration) {
    return applyScalarUpdate(next, task, "minBlockMin", getBulkEditUnlinkedMinBlock(next.durationMin));
  }
  return applyScalarUpdate(next, task, "minBlockMin", values.minBlockMin);
}

function applyMinBlockDurationBound(next, task) {
  const boundedNext = clampMinBlockToDuration(next);
  return applyScalarUpdate(next, task, "minBlockMin", boundedNext.minBlockMin);
}

function applyBulkEditScalarUpdates(next, task, values) {
  let changed = false;
  changed = applyScalarUpdate(next, task, "priority", values.priority) || changed;
  changed = applyScalarUpdate(next, task, "deadline", values.deadline) || changed;
  changed = applyScalarUpdate(next, task, "startFrom", values.startFrom) || changed;
  changed = applyScalarUpdate(next, task, "durationMin", values.durationMin) || changed;
  changed = applyBulkEditMinBlockUpdate(next, task, values) || changed;
  changed = applyZoneUpdate(next, task, values.zoneId) || changed;
  changed = applyBulkEditTaskBatchUpdate(next, task, values.taskBatch) || changed;
  return applyMinBlockDurationBound(next, task) || changed;
}

function buildBulkEditUpdateForTask(task, values, moveContext) {
  if (!task) {return null;}
  const next = { ...task };
  let changed = applyBulkEditScalarUpdates(next, task, values);
  changed = applyTimeMapUpdate(next, task, values) || changed;
  changed = applyBulkEditMoveMetadataUpdate(next, task, values, moveContext) || changed;
  if (!changed) {return null;}
  return {
    ...next,
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: []
  };
}

function getBulkEditRootTaskIds(taskIds = [], tasks = []) {
  const uniqueIds = [...new Set((taskIds || []).filter(Boolean))];
  if (!uniqueIds.length) {return [];}
  const selectedIds = new Set(uniqueIds);
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
  return uniqueIds.filter((taskId) => {
    let parentId = byId.get(taskId)?.subtaskParentId || "";
    while (parentId) {
      if (selectedIds.has(parentId)) {return false;}
      parentId = byId.get(parentId)?.subtaskParentId || "";
    }
    return true;
  });
}

function expandBulkEditTaskIds(tasks = [], taskIds = []) {
  const rootIds = getBulkEditRootTaskIds(taskIds, tasks);
  if (!rootIds.length) {return [];}
  const expandedIds = [];
  const seenIds = new Set();
  rootIds.forEach((taskId) => {
    getTaskAndDescendants(taskId, tasks).forEach((task) => {
      if (!task?.id || seenIds.has(task.id)) {return;}
      seenIds.add(task.id);
      expandedIds.push(task.id);
    });
  });
  return expandedIds;
}

function buildBulkEditMoveRootOrderById(tasks = [], rootIds = [], values = {}) {
  const nextSection = values.section;
  const nextSubsection = values.subsection;
  const orderById = new Map();
  if (!rootIds.length || nextSection === undefined || nextSubsection === undefined) {return orderById;}
  if (nextSection === null || nextSubsection === null) {return orderById;}
  const normalizedSection = nextSection || "";
  const normalizedSubsection = normalizedSection ? nextSubsection || "" : "";
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const rootIdSet = new Set(rootIds);
  const workingTasks = tasks.filter((task) => !rootIdSet.has(task.id));
  rootIds.forEach((taskId) => {
    const task = byId.get(taskId);
    if (!task) {return;}
    if ((task.section || "") === normalizedSection && (task.subsection || "") === normalizedSubsection) {return;}
    const nextOrder = getNextOrder(normalizedSection, normalizedSubsection, workingTasks);
    orderById.set(taskId, nextOrder);
    workingTasks.push({ ...task, section: normalizedSection, subsection: normalizedSubsection, subtaskParentId: null, order: nextOrder });
  });
  return orderById;
}

export function buildBulkEditUpdates(tasks, taskIds, values) {
  if (!Array.isArray(taskIds) || taskIds.length === 0) {
    return { updates: [], changed: false };
  }
  const taskList = Array.isArray(tasks) ? tasks : [];
  const rootIds = getBulkEditRootTaskIds(taskIds, taskList);
  const expandedIds = expandBulkEditTaskIds(taskList, taskIds);
  if (!expandedIds.length) {
    return { updates: [], changed: false };
  }
  const byId = new Map(taskList.map((task) => [task.id, task]));
  const moveContext = {
    rootMoveIds: new Set(rootIds),
    movedTaskIds: new Set(expandedIds),
    rootOrderByTaskId: buildBulkEditMoveRootOrderById(taskList, rootIds, values)
  };
  const updates = expandedIds
    .map((taskId) => buildBulkEditUpdateForTask(byId.get(taskId), values, moveContext))
    .filter(Boolean);
  return { updates, changed: updates.length > 0 };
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
    return "Min block length must be a number.";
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
  const match = [["Priority", "Fix priority."], ["Duration", "Fix duration."], ["Min block", "Fix min block."]].find(([label]) => error.startsWith(label));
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

function getBulkEditValues(nodes) {
  const priority = nodes?.priorityInput?.value || "";
  const duration = nodes?.durationInput?.value || "";
  const minBlock = nodes?.minBlockInput?.value || "";
  const { syncMinBlockToDuration, unlinkMinBlockFromDuration } = getBulkEditDurationSyncIntent(nodes);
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
    durationMin: parseOptionalMinutes(duration),
    minBlockMin: syncMinBlockToDuration || unlinkMinBlockFromDuration
      ? undefined
      : parseOptionalMinutes(minBlock),
    syncMinBlockToDuration,
    unlinkMinBlockFromDuration,
    zoneId: parseBulkEditZoneValue(zone),
    taskBatch: parseBulkEditTaskBatchValue(taskBatchValue, nodes?.taskBatchInput),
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
  await Promise.all(updates.map((task) => saveTask(task)));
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

function handleBulkEditTimeMapModeChange() { updateTimeMapMode(getBulkEditNodes()); }
function handleBulkEditDeadlineInputChange() {
  const nodes = getBulkEditNodes();
  if (!nodes?.deadlineInput) {return;}
  const hasValue = Boolean((nodes.deadlineInput.value || "").trim());
  setBulkEditDateMode(nodes.deadlineInput, hasValue ? BULK_EDIT_DATE_MODE_SET : BULK_EDIT_DATE_MODE_KEEP);
  syncBulkEditDateField(nodes.deadlineInput, nodes?.deadlineClearBtn);
}

function handleBulkEditStartFromInputChange() {
  const nodes = getBulkEditNodes();
  if (!nodes?.startFromInput) {return;}
  const hasValue = Boolean((nodes.startFromInput.value || "").trim());
  setBulkEditDateMode(nodes.startFromInput, hasValue ? BULK_EDIT_DATE_MODE_SET : BULK_EDIT_DATE_MODE_KEEP);
  syncBulkEditDateField(nodes.startFromInput, nodes?.startFromClearBtn);
}

function handleBulkEditDeadlineClearClick() {
  const nodes = getBulkEditNodes();
  if (!nodes?.deadlineInput) {return;}
  nodes.deadlineInput.value = "";
  setBulkEditDateMode(nodes.deadlineInput, BULK_EDIT_DATE_MODE_CLEAR);
  syncBulkEditDateField(nodes.deadlineInput, nodes.deadlineClearBtn);
  nodes.deadlineInput.focus({ preventScroll: true });
}

function handleBulkEditStartFromClearClick() {
  const nodes = getBulkEditNodes();
  if (!nodes?.startFromInput) {return;}
  nodes.startFromInput.value = "";
  setBulkEditDateMode(nodes.startFromInput, BULK_EDIT_DATE_MODE_CLEAR);
  syncBulkEditDateField(nodes.startFromInput, nodes.startFromClearBtn);
  nodes.startFromInput.focus({ preventScroll: true });
}

function handleBulkEditReminderClick(event) {
  openBulkEditReminderEditor(event);
}

function handleBulkEditPageHide() { closeBulkEditBanner(); }
function isBulkEditSelectedTaskTarget(target) {
  const datePickerModal = document?.getElementById?.("date-picker-modal");
  if (datePickerModal && !datePickerModal.classList?.contains?.("hidden") && datePickerModal.contains?.(target)) {return true;}
  const taskCard = target?.closest?.('[data-test-skedpal="task-card"]');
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
  if (focusField === "moveTo") {focusBulkEditMoveUi(nodes, state.settingsCache); return;}
  const focusTarget = resolveBulkEditFocusTarget(nodes, focusField);
  if (focusTarget && typeof focusTarget.focus === "function") {focusTarget.focus({ preventScroll: true }); return;}
  if (nodes.banner && typeof nodes.banner.focus === "function") {nodes.banner.focus({ preventScroll: true });}
}

function addBulkEditListener(cleanupFns, element, type, handler) {
  if (!element) {return;}
  element.addEventListener(type, handler);
  cleanupFns.push(() => element.removeEventListener(type, handler));
}
function setupBulkEditDateListeners(cleanupFns, input, inputHandler, clearBtn, clearHandler) {
  addBulkEditListener(cleanupFns, input, "input", inputHandler);
  addBulkEditListener(cleanupFns, input, "change", inputHandler);
  addBulkEditListener(cleanupFns, clearBtn, "click", clearHandler);
}

function setupBulkEditListeners(nodes) {
  const cleanupFns = [];
  addBulkEditListener(cleanupFns, nodes.closeBtn, "click", handleBulkEditCancelClick);
  addBulkEditListener(cleanupFns, nodes.cancelBtn, "click", handleBulkEditCancelClick);
  addBulkEditListener(cleanupFns, nodes.applyBtn, "click", handleBulkEditApplyClick);
  addBulkEditListener(cleanupFns, nodes.reminderBtn, "click", handleBulkEditReminderClick);
  addBulkEditListener(cleanupFns, nodes.timeMapMode, "change", handleBulkEditTimeMapModeChange);
  cleanupFns.push(setupBulkEditMoveUi(nodes, () => state.settingsCache));
  setupBulkEditDateListeners(
    cleanupFns,
    nodes.deadlineInput,
    handleBulkEditDeadlineInputChange,
    nodes.deadlineClearBtn,
    handleBulkEditDeadlineClearClick
  );
  setupBulkEditDateListeners(
    cleanupFns,
    nodes.startFromInput,
    handleBulkEditStartFromInputChange,
    nodes.startFromClearBtn,
    handleBulkEditStartFromClearClick
  );
  cleanupFns.push(
    setupTaskDurationControls({
      durationInput: nodes.durationInput,
      durationIncreaseBtn: nodes.durationIncreaseBtn,
      durationDecreaseBtn: nodes.durationDecreaseBtn,
      minBlockInput: nodes.minBlockInput,
      minBlockIncreaseBtn: nodes.minBlockIncreaseBtn,
      minBlockDecreaseBtn: nodes.minBlockDecreaseBtn,
      syncButton: nodes.durationSyncBtn,
      enforceMinBlockBound: false,
      allowBlank: true,
      onSyncToggle: () => {
        if (nodes.durationSyncBtn?.dataset) {
          nodes.durationSyncBtn.dataset.bulkEditSyncTouched = "true";
        }
      }
    })
  );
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
  const anchorRect = resolveBulkEditAnchorRect(options, state.bulkEditSelectionIds);
  nodes.banner.classList?.toggle("task-bulk-edit-panel--over-search", Boolean(options.overGlobalSearch));
  syncBulkEditTriggerButtons(true);
  state.bulkEditActive = true;
  refreshTaskSelectionUi();
  if (anchorRect) {
    setTaskFloatingPanelAnchorRect(anchorRect);
    syncTaskFloatingPanelContainer();
  }
  showTaskFloatingPanel(nodes.banner, {
    instant: true,
    premeasure: Boolean(anchorRect)
  });
  if (typeof state.bulkEditCleanup === "function") {
    state.bulkEditCleanup();
  }
  state.bulkEditCleanup = setupBulkEditListeners(nodes);
  focusOpenedBulkEditBanner(nodes, options.focusField || "");
}
