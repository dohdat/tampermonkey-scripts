import { saveTask } from "../../data/db.js";
import {
  PRIORITY_MAX,
  PRIORITY_MIN,
  TIME_MAP_MODE_KEEP,
  TIME_MAP_MODE_REPLACE,
  TASK_DURATION_STEP_MIN,
  TASK_STATUS_UNSCHEDULED,
  domRefs
} from "../constants.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { getTaskAndDescendants, parseLocalDateInput } from "../utils.js";
import {
  formatMinutesInputValue,
  parseMinutesInputValue
} from "../duration-utils.js";
import { setupMinutesFieldControls } from "../duration-stepper.js";
import { collectSelectedValues, renderTimeMapOptions } from "../time-maps.js";
import {
  applyBulkEditMoveUpdate,
  decodeBulkEditMoveTarget,
  renderBulkEditMoveOptions,
  validateBulkEditMoveTarget
} from "./task-bulk-edit-move.js";
import {
  getSelectedTaskCards,
  refreshTaskSelectionUi
} from "./task-selection-utils.js";
import { hideTaskFloatingPanel, showTaskFloatingPanel } from "./task-floating-panel.js";

let bulkEditFallbackId = "";
let bulkEditReturnFocusTarget = null;
const BULK_EDIT_DATE_MODE_KEEP = "keep";
const BULK_EDIT_DATE_MODE_CLEAR = "clear";
const BULK_EDIT_DATE_MODE_SET = "set";

function getBulkEditTriggerButtons() {
  return [
    domRefs.taskSelectionDateBtn,
    domRefs.taskSelectionPriorityBtn,
    domRefs.taskSelectionEditBtn
  ].filter(Boolean);
}

function syncBulkEditTriggerButtons(isOpen) {
  getBulkEditTriggerButtons().forEach((button) => {
    button.setAttribute("aria-expanded", isOpen ? "true" : "false");
  });
}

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
  const focusMap = {
    deadline: nodes.deadlineInput,
    priority: nodes.priorityInput,
    startFrom: nodes.startFromInput,
    duration: nodes.durationInput,
    minBlock: nodes.minBlockInput,
    moveTo: nodes.moveToInput
  };
  return focusMap[focusField] || null;
}

function getBulkEditNodes() {
  return {
    banner: domRefs.taskBulkEditBanner,
    count: domRefs.taskBulkEditCount,
    applyBtn: domRefs.taskBulkEditApplyBtn,
    cancelBtn: domRefs.taskBulkEditCancelBtn,
    priorityInput: domRefs.taskBulkEditPriorityInput,
    deadlineInput: domRefs.taskBulkEditDeadlineInput,
    deadlineClearBtn: domRefs.taskBulkEditDeadlineClearBtn,
    startFromInput: domRefs.taskBulkEditStartFromInput,
    startFromClearBtn: domRefs.taskBulkEditStartFromClearBtn,
    durationInput: domRefs.taskBulkEditDurationInput,
    durationIncreaseBtn: domRefs.taskBulkEditDurationIncreaseBtn,
    durationDecreaseBtn: domRefs.taskBulkEditDurationDecreaseBtn,
    minBlockInput: domRefs.taskBulkEditMinBlockInput,
    minBlockIncreaseBtn: domRefs.taskBulkEditMinBlockIncreaseBtn,
    minBlockDecreaseBtn: domRefs.taskBulkEditMinBlockDecreaseBtn,
    timeMapMode: domRefs.taskBulkEditTimeMapMode,
    moveToInput: domRefs.taskBulkEditMoveToInput,
    timeMapOptions: domRefs.taskBulkEditTimeMapOptions
  };
}

function getSelectedTaskIds() {
  const cards = getSelectedTaskCards();
  return cards.map((card) => card.dataset.taskId).filter(Boolean);
}

function resolveBulkEditTargetIds() {
  if (Array.isArray(state.bulkEditSelectionIds) && state.bulkEditSelectionIds.length) {
    return state.bulkEditSelectionIds;
  }
  const selectedIds = getSelectedTaskIds();
  if (selectedIds.length) {return selectedIds;}
  return bulkEditFallbackId ? [bulkEditFallbackId] : [];
}

function setTimeMapOptionsEnabled(container, enabled) {
  if (!container) {return;}
  const wrap = container.closest?.('[data-test-skedpal="task-bulk-edit-timemap-wrap"]');
  if (wrap) {
    wrap.classList.toggle("hidden", !enabled);
  }
  const inputs = container.querySelectorAll("input[type='checkbox']");
  inputs.forEach((input) => {
    input.disabled = !enabled;
  });
}

function setTaskSortablesEnabled(enabled) {
  state.sortableInstances.forEach((instance) => {
    if (!instance) {return;}
    if (typeof instance.option === "function") {
      instance.option("disabled", !enabled);
      return;
    }
    instance.disabled = !enabled;
  });
}

function updateTimeMapMode(nodes) {
  if (!nodes?.timeMapMode || !nodes.timeMapOptions) {return;}
  const mode = nodes.timeMapMode.value || TIME_MAP_MODE_KEEP;
  setTimeMapOptionsEnabled(nodes.timeMapOptions, mode === TIME_MAP_MODE_REPLACE);
}

function syncBulkEditDurationHelper(nodes) {
  formatMinutesInputValue(nodes?.durationInput, { allowBlank: true });
}

function syncBulkEditMinBlockHelper(nodes) {
  formatMinutesInputValue(nodes?.minBlockInput, { allowBlank: true });
}

export function getBulkEditDateMode(input) {
  return input?.dataset?.bulkEditDateMode || BULK_EDIT_DATE_MODE_KEEP;
}

export function setBulkEditDateMode(input, mode) {
  if (!input?.dataset) {return;}
  input.dataset.bulkEditDateMode = mode;
  input.placeholder = mode === BULK_EDIT_DATE_MODE_CLEAR ? "Clear" : "Keep";
}

export function syncBulkEditDateField(input, clearButton) {
  if (!input || !clearButton) {return;}
  const hasValue = Boolean((input.value || "").trim());
  clearButton.classList.remove("hidden");
  if (hasValue && getBulkEditDateMode(input) !== BULK_EDIT_DATE_MODE_SET) {
    setBulkEditDateMode(input, BULK_EDIT_DATE_MODE_SET);
    return;
  }
  if (!hasValue && getBulkEditDateMode(input) === BULK_EDIT_DATE_MODE_SET) {
    setBulkEditDateMode(input, BULK_EDIT_DATE_MODE_KEEP);
  }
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
  if (nodes.timeMapMode) {nodes.timeMapMode.value = TIME_MAP_MODE_KEEP;}
  setBulkEditDateMode(nodes.deadlineInput, BULK_EDIT_DATE_MODE_KEEP);
  setBulkEditDateMode(nodes.startFromInput, BULK_EDIT_DATE_MODE_KEEP);
}

function resetBulkEditForm(nodes) {
  if (!nodes) {return;}
  resetBulkEditScalarInputs(nodes);
  if (nodes.moveToInput) {renderBulkEditMoveOptions(nodes.moveToInput, state.settingsCache);}
  if (nodes.timeMapOptions) {
    renderTimeMapOptions(nodes.timeMapOptions, [], state.tasksTimeMapsCache || []);
  }
  syncBulkEditDurationHelper(nodes);
  syncBulkEditMinBlockHelper(nodes);
  syncBulkEditDateClearButtons(nodes);
  updateTimeMapMode(nodes);
}

function updateBulkEditCount(nodes, targetIds) {
  if (!nodes?.count) {return 0;}
  const count = targetIds.length;
  nodes.count.textContent = `${count} selected`;
  return count;
}

function arraysHaveSameValues(a = [], b = []) {
  if (a.length !== b.length) {return false;}
  return a.every((value) => b.includes(value));
}

function applyScalarUpdate(next, task, key, value) {
  if (value === undefined) {return false;}
  if (value === task[key]) {return false;}
  next[key] = value;
  return true;
}

function applyTimeMapUpdate(next, task, values) {
  if (values.timeMapMode !== TIME_MAP_MODE_REPLACE || !Array.isArray(values.timeMapIds)) {
    return false;
  }
  const current = Array.isArray(task.timeMapIds) ? task.timeMapIds : [];
  if (arraysHaveSameValues(current, values.timeMapIds)) {return false;}
  next.timeMapIds = [...values.timeMapIds];
  return true;
}

function buildBulkEditUpdateForTask(task, values) {
  if (!task) {return null;}
  let changed = false;
  const next = { ...task };
  changed = applyScalarUpdate(next, task, "priority", values.priority) || changed;
  changed = applyScalarUpdate(next, task, "deadline", values.deadline) || changed;
  changed = applyScalarUpdate(next, task, "startFrom", values.startFrom) || changed;
  changed = applyScalarUpdate(next, task, "durationMin", values.durationMin) || changed;
  changed = applyScalarUpdate(next, task, "minBlockMin", values.minBlockMin) || changed;
  changed = applyTimeMapUpdate(next, task, values) || changed;
  changed = applyBulkEditMoveUpdate(next, task, values) || changed;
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

export function buildBulkEditUpdates(tasks, taskIds, values) {
  if (!Array.isArray(taskIds) || taskIds.length === 0) {
    return { updates: [], changed: false };
  }
  const taskList = Array.isArray(tasks) ? tasks : [];
  const expandedIds = expandBulkEditTaskIds(taskList, taskIds);
  if (!expandedIds.length) {
    return { updates: [], changed: false };
  }
  const byId = new Map(taskList.map((task) => [task.id, task]));
  const updates = expandedIds
    .map((taskId) => buildBulkEditUpdateForTask(byId.get(taskId), values))
    .filter(Boolean);
  return { updates, changed: updates.length > 0 };
}

function parseOptionalNumber(value) {
  if (value === "") {return undefined;}
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {return null;}
  return parsed;
}

function parseOptionalMinutes(value) {
  return parseMinutesInputValue(value, { allowBlank: true });
}

function parseOptionalDate(value) {
  if (!value) {return undefined;}
  return parseLocalDateInput(value);
}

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
  return "";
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
function getBulkEditValues(nodes) {
  const priority = nodes?.priorityInput?.value || "";
  const duration = nodes?.durationInput?.value || "";
  const minBlock = nodes?.minBlockInput?.value || "";
  const moveTarget = decodeBulkEditMoveTarget(nodes?.moveToInput?.value || "");
  const timeMapMode = nodes?.timeMapMode?.value || TIME_MAP_MODE_KEEP;
  const timeMapIds =
    timeMapMode === TIME_MAP_MODE_REPLACE && nodes?.timeMapOptions
      ? collectSelectedValues(nodes.timeMapOptions)
      : [];
  const values = {
    priority: parseOptionalNumber(priority),
    deadline: parseBulkEditDateInput(nodes?.deadlineInput),
    deadlineMode: getBulkEditDateMode(nodes?.deadlineInput),
    startFrom: parseBulkEditDateInput(nodes?.startFromInput),
    startFromMode: getBulkEditDateMode(nodes?.startFromInput),
    durationMin: parseOptionalMinutes(duration),
    minBlockMin: parseOptionalMinutes(minBlock),
    section: moveTarget.section,
    subsection: moveTarget.subsection,
    timeMapMode,
    timeMapIds
  };
  return values;
}

export function closeBulkEditBanner(options = {}) {
  const nodes = getBulkEditNodes();
  const shouldRestoreFocus = shouldRestoreBulkEditFocus(nodes, Boolean(options.restoreFocus));
  if (nodes.banner) {
    hideTaskFloatingPanel(nodes.banner);
  }
  syncBulkEditTriggerButtons(false);
  setTaskSortablesEnabled(true);
  state.bulkEditActive = false;
  bulkEditFallbackId = "";
  state.bulkEditSelectionIds = [];
  if (typeof state.bulkEditCleanup === "function") {
    state.bulkEditCleanup();
  }
  state.bulkEditCleanup = null;
  refreshTaskSelectionUi();
  if (shouldRestoreFocus) {
    restoreBulkEditFocusTarget();
  }
  bulkEditReturnFocusTarget = null;
}

function handleBulkEditCancelClick() {
  closeBulkEditBanner();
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
  closeBulkEditBanner();
  showNotificationBanner(`${updates.length} task${updates.length === 1 ? "" : "s"} updated`, {
    autoHideMs: 2500
  });
}

function handleBulkEditSelectionUpdate() {
  const nodes = getBulkEditNodes();
  const selectedIds = getSelectedTaskIds();
  let targetIds = [];
  if (selectedIds.length) {
    targetIds = selectedIds;
  } else if (bulkEditFallbackId) {
    targetIds = [bulkEditFallbackId];
  }
  state.bulkEditSelectionIds = targetIds;
  const count = updateBulkEditCount(nodes, targetIds);
  if (count === 0) {
    closeBulkEditBanner();
  }
}

function handleBulkEditTimeMapModeChange() {
  const nodes = getBulkEditNodes();
  updateTimeMapMode(nodes);
}

function handleBulkEditDeadlineInputChange() {
  const nodes = getBulkEditNodes();
  if (!nodes?.deadlineInput) {return;}
  const hasValue = Boolean((nodes.deadlineInput.value || "").trim());
  setBulkEditDateMode(
    nodes.deadlineInput,
    hasValue ? BULK_EDIT_DATE_MODE_SET : BULK_EDIT_DATE_MODE_KEEP
  );
  syncBulkEditDateField(nodes.deadlineInput, nodes?.deadlineClearBtn);
}

function handleBulkEditStartFromInputChange() {
  const nodes = getBulkEditNodes();
  if (!nodes?.startFromInput) {return;}
  const hasValue = Boolean((nodes.startFromInput.value || "").trim());
  setBulkEditDateMode(
    nodes.startFromInput,
    hasValue ? BULK_EDIT_DATE_MODE_SET : BULK_EDIT_DATE_MODE_KEEP
  );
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

function handleBulkEditPageHide() {
  closeBulkEditBanner();
}

function initializeBulkEditSelectionIds() {
  const initialIds = getSelectedTaskIds();
  if (initialIds.length) {
    state.bulkEditSelectionIds = initialIds;
    return;
  }
  state.bulkEditSelectionIds = bulkEditFallbackId ? [bulkEditFallbackId] : [];
}

function focusOpenedBulkEditBanner(nodes, focusField = "") {
  const focusTarget = resolveBulkEditFocusTarget(nodes, focusField);
  if (focusTarget && typeof focusTarget.focus === "function") {
    focusTarget.focus({ preventScroll: true });
    return;
  }
  if (nodes.banner && typeof nodes.banner.focus === "function") {
    nodes.banner.focus({ preventScroll: true });
  }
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
  addBulkEditListener(cleanupFns, nodes.cancelBtn, "click", handleBulkEditCancelClick);
  addBulkEditListener(cleanupFns, nodes.applyBtn, "click", handleBulkEditApplyClick);
  addBulkEditListener(cleanupFns, nodes.timeMapMode, "change", handleBulkEditTimeMapModeChange);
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
    setupMinutesFieldControls({
      input: nodes.durationInput,
      increaseBtn: nodes.durationIncreaseBtn,
      decreaseBtn: nodes.durationDecreaseBtn,
      allowBlank: true
    })
  );
  cleanupFns.push(
    setupMinutesFieldControls({
      input: nodes.minBlockInput,
      increaseBtn: nodes.minBlockIncreaseBtn,
      decreaseBtn: nodes.minBlockDecreaseBtn,
      allowBlank: true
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
  initializeBulkEditSelectionIds();
  const count = updateBulkEditCount(nodes, state.bulkEditSelectionIds);
  if (count === 0) {return;}
  showTaskFloatingPanel(nodes.banner);
  syncBulkEditTriggerButtons(true);
  setTaskSortablesEnabled(false);
  state.bulkEditActive = true;
  refreshTaskSelectionUi();
  if (typeof state.bulkEditCleanup === "function") {
    state.bulkEditCleanup();
  }
  state.bulkEditCleanup = setupBulkEditListeners(nodes);
  focusOpenedBulkEditBanner(nodes, options.focusField || "");
}
