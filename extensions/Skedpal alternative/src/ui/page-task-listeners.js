import {
  GRAMMAR_FIX_SUCCESS_FEEDBACK_MS,
  REPORT_TIMEMAP_SEARCH_DEBOUNCE_MS,
  TASK_BULK_DUPLICATE_DIALOG_ID,
  TASK_TITLE_MAX_LENGTH,
  domRefs,
  grammarSuccessIconSvg,
  sparklesIconSvg
} from "./constants.js";
import {
  handleTaskTitleInputBackspace,
  handleTaskTitleConversionPreviewClick,
  updateTaskTitleConversionPreview,
  updateTaskTitleHelper
} from "./tasks/task-form-ui.js";
import {
  handleTaskContainerDoubleClick,
  handleTaskListClick,
  handleTaskListInput,
  handleTaskTitleClick,
  handleTaskTitleDoubleClick
} from "./tasks/task-list-actions.js";
import { handleTaskContextMenu } from "./tasks/task-list-menu.js";
import {
  handleAddTaskGrammarClick,
  handleAddTaskInputConversion,
  handleAddTaskInputSelection,
  handleAddTaskOutsideClick,
  handleAddTaskLiteralClick
} from "./tasks/task-add-row.js";
import {
  captureTitleInputSnapshot,
  restoreTitleInputSnapshot,
  showTaskTitleGrammarUndoBanner
} from "./tasks/task-title-grammar-undo.js";
import { initTaskTemplateSelect } from "./tasks/task-template-select.js";
import { initTaskCustomSelects } from "./tasks/task-custom-select.js";
import { initTaskTimeMapOverrides } from "./tasks/task-timemap-overrides.js";
import { setupTaskFormAttachments } from "./tasks/task-form-attachments.js";
import { setupTaskDeadlineNotificationListeners } from "./tasks/task-deadline-notifications.js";
import { fixTaskTitleGrammar } from "./tasks/task-ai.js";
import {
  handleTaskSubmit,
  handleReschedule,
  startTaskInSection
} from "./tasks/tasks-actions.js";
import { applyBulkEditGrammarFix, closeBulkEditBanner, openBulkEditBanner, openBulkEditHoldEditor, resolveBulkEditTargetIds } from "./tasks/task-bulk-edit.js";
import { setZoomFilter } from "./navigation.js";
import {
  applyPrioritySelectColor,
  parseLocalDateInput,
  toggleClearButtonVisibility
} from "./utils.js";
import { updateTaskDetailField } from "./tasks/task-detail-updates.js";
import { state } from "./state/page-state.js";
import { renderReport, setActiveReportSection } from "./report.js";
import { handleReportDelayClick } from "./report-delay.js";
import {
  clearTaskSelection,
  setupTaskDetailsSelectionFocus,
  handleTaskSelectionDocumentClick,
  handleTaskSelectionClick,
  handleTaskSelectionPointerDown,
  getSelectedTaskIds,
  registerTaskSelectionChangeListener,
  refreshTaskSelectionUi
} from "./tasks/task-selection-utils.js";
import { handleTaskSelectionKeydown, setupTaskSelectionHoverReset } from "./tasks/task-selection-keyboard.js";
import { setupAutoOpenBulkEditOnTaskSelection } from "./tasks/task-selection-auto-bulk-edit.js";
import { deleteSelectedTasks } from "./tasks/task-delete-selected.js";
import { completeSelectedTasks } from "./tasks/task-complete-selected.js";
import { createSelectedTaskImagePasteController } from "./tasks/task-selection-image-paste.js";
import { runBulkEditDuplicateAction, runBulkEditReminderAction } from "./tasks/task-bulk-edit-actions.js";
import { setupTaskDurationControls } from "./tasks/task-duration-listeners.js";
import { setupTaskLinkEditor } from "./tasks/task-link-editor.js";
import { setupTaskScheduleGroupListeners } from "./tasks/task-schedule-group-listeners.js";
import { isGrammarFixEnabled, syncTaskGrammarFeature } from "./tasks/task-grammar-feature.js";
import { setupSubsectionGuestPicker, setupTaskGuestPicker } from "./calendar-create-guests.js";
import { setupReportTaskBatchListeners } from "./report-task-batches-listeners.js";
import { setupReportTimeMapListeners } from "./report-timemap-listeners.js";
import { setupReportZoneListeners } from "./report-zones-listeners.js";
import {
  clearReportRepeatDragState,
  handleReportReminderMoreToggleClick,
  handleReportReminderTaskClick,
  handleReportRepeatTaskDragEnd,
  handleReportRepeatTaskDragLeave,
  handleReportRepeatTaskDragOver,
  handleReportRepeatTaskDragStart,
  handleReportRepeatTaskDrop,
  handleReportRepeatMoreToggleClick,
  handleReportRepeatTaskClick,
  handleReportTimeMapMoreToggleClick,
  handleReportTimeMapTaskClick
} from "./report-interactions.js";

const {
  taskToggle,
  taskPriorityInput,
  taskList,
  todayList,
  reportList,
  reportDelayInput,
  taskTitleGrammarBtn,
  rescheduleButtons
} = domRefs;
let reportTimeMapSearchDebounceTimer = null;
const taskTitleGrammarSuccessTimers = new WeakMap();
const TASK_TITLE_GRAMMAR_DEFAULT_LABEL = "Fix grammar";
const TASK_TITLE_GRAMMAR_SUCCESS_LABEL = "Grammar fixed";
const taskSelectionImagePasteController = createSelectedTaskImagePasteController();
function clearReportTimeMapSearchDebounceTimer() {
  if (!reportTimeMapSearchDebounceTimer) {return;}
  clearTimeout(reportTimeMapSearchDebounceTimer);
  reportTimeMapSearchDebounceTimer = null;
}

function resolveReportTimeMapSearchInput() {
  if (!reportList?.querySelector) {return null;}
  const input = reportList.querySelector("[data-report-timemap-search='true']");
  if (!input || input.tagName !== "INPUT") {return null;}
  return input;
}

function restoreReportTimeMapSearchInputFocus(selectionStart, selectionEnd) {
  const searchInput = resolveReportTimeMapSearchInput();
  if (!searchInput) {return;}
  if (typeof searchInput.focus === "function") {
    searchInput.focus({ preventScroll: true });
  }
  if (
    Number.isInteger(selectionStart) &&
    Number.isInteger(selectionEnd) &&
    typeof searchInput.setSelectionRange === "function"
  ) {
    searchInput.setSelectionRange(selectionStart, selectionEnd);
  }
}

function handleTaskStartFromClearClick() {
  const input = domRefs.taskStartFromInput;
  if (!input) {return;}
  input.value = "";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.focus();
}

function handleTaskDeadlineClearClick() {
  const input = domRefs.taskDeadlineInput;
  if (!input) {return;}
  input.value = "";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.focus();
}

function handleTaskToggleClick() {
  startTaskInSection();
}

function handleTaskSelectionDateClick(event) { openBulkEditBanner("", { focusField: "deadline", triggerElement: event?.currentTarget || null }); }
function handleTaskSelectionPriorityClick(event) { openBulkEditBanner("", { focusField: "priority", triggerElement: event?.currentTarget || null }); }
function handleTaskSelectionMoveToClick(event) { openBulkEditBanner("", { focusField: "moveTo", triggerElement: event?.currentTarget || null }); }
function handleTaskSelectionEditClick(event) {
  openBulkEditBanner("", {
    triggerElement: event?.currentTarget || null
  });
}

function openBulkEditDuplicateEditor(event) {
  return runBulkEditDuplicateAction(resolveBulkEditTargetIds(), { triggerElement: event?.currentTarget });
}

function handleTaskSelectionReminderClick(event) {
  runBulkEditReminderAction(getSelectedTaskIds(), event);
}

function handleTaskSelectionScheduleGroupClick(event) {
  openBulkEditBanner("", {
    focusField: "taskBatch",
    triggerElement: event?.currentTarget || null
  });
}

async function handleTaskSelectionCompleteClick() { await completeSelectedTasks(); }
async function handleTaskSelectionDeleteClick() { await deleteSelectedTasks(); }
function handleTaskSelectionClearClick() { clearTaskSelection(); }
function handleDocumentTaskSelectionClick(event) {
  handleTaskSelectionDocumentClick(event);
  handleAddTaskOutsideClick(event);
}
function handleDocumentTaskSelectionPaste(event) { void taskSelectionImagePasteController.handlePaste(event); }

function handleDocumentTaskSelectionKeydown(event) {
  if (document.getElementById(TASK_BULK_DUPLICATE_DIALOG_ID)?.open) {return;}
  handleTaskSelectionKeydown(event, { closeBulkEditBanner });
}

function stopTaskCardButtonClickPropagation(event) {
  const target = event?.target;
  if (!target?.closest?.('[data-test-skedpal="task-card"]') || !target.closest("button, [data-view-task-attachments]")) {return;}
  event.stopPropagation?.();
}

function handleTaskNotesButtonCaptureClick(event) {
  if (!event?.target?.closest?.('[data-test-skedpal="task-notes-btn"]')) {return;}
  event.preventDefault?.(); event.stopPropagation?.(); void handleTaskListClick(event);
}

async function handleTaskListActionClick(event, options = {}) {
  stopTaskCardButtonClickPropagation(event);
  if (await handleTaskListClick(event, options)) {event.stopPropagation?.();}
}

async function handleTaskListClickEvent(event) {
  if (handleTaskSelectionClick(event, { selectActionTask: true, closeBulkEditBanner })) {return;}
  if (handleTaskTitleClick(event)) {return;}
  if (await handleAddTaskGrammarClick(event)) {return;}
  if (handleAddTaskLiteralClick(event)) {return;}
  await handleTaskListActionClick(event);
}

function handleTaskListInputEvent(event) {
  if (handleTaskListInput(event)) {return;} handleAddTaskInputConversion(event);
}

function handleTaskListDoubleClickEvent(event) {
  handleTaskTitleDoubleClick(event);
  handleTaskContainerDoubleClick(event);
}

async function handleTodayListClickEvent(event) {
  if (handleTaskTitleClick(event)) {return;}
  await handleTaskListActionClick(event);
}

function handleTodayListInputEvent(event) { handleTaskListInput(event); }

function handleTodayListDoubleClickEvent(event) {
  handleTaskTitleDoubleClick(event);
  handleTaskContainerDoubleClick(event);
}

async function handleReportListClickEvent(event) {
  if (handleReportSectionClick(event)) {return;}
  if (handleReportDelayClick(event)) {return;}
  if (handleReportTimeMapMoreToggleClick(event)) {return;}
  if (handleReportTimeMapTaskClick(event)) {return;}
  if (handleReportReminderMoreToggleClick(event)) {return;}
  if (handleReportReminderTaskClick(event)) {return;}
  if (handleReportRepeatMoreToggleClick(event)) {return;}
  if (handleReportRepeatTaskClick(event)) {return;}
  if (handleTaskTitleClick(event)) {return;}
  await handleTaskListActionClick(event, { switchView: false });
}

function handleReportListInputEvent(event) {
  if (handleTaskListInput(event)) {return;} handleReportTimeMapSearchInputEvent(event);
}

function handleReportListDoubleClickEvent(event) {
  const card = event.target.closest?.('[data-test-skedpal="task-card"]');
  if (!card) {return;}
  const taskId = card.dataset.taskId || "";
  if (!taskId) {return;}
  setZoomFilter({
    type: "task",
    taskId,
    sectionId: card.dataset.sectionId || "",
    subsectionId: card.dataset.subsectionId || ""
  });
}

function handleReportSectionClick(event) {
  const button = event.target.closest?.("[data-report-section]");
  if (!button) {return false;}
  const sectionId = button.dataset.reportSection || "";
  if (!setActiveReportSection(sectionId)) {return true;}
  renderReport(state.tasksCache);
  return true;
}

function handleReportTimeMapSearchInputEvent(event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) {return false;}
  if (input.dataset.reportTimemapSearch !== "true") {return false;}
  state.reportTimeMapTaskSearch = input.value || "";
  const selectionStart = Number.isInteger(input.selectionStart) ? input.selectionStart : null;
  const selectionEnd = Number.isInteger(input.selectionEnd) ? input.selectionEnd : null;
  clearReportTimeMapSearchDebounceTimer();
  reportTimeMapSearchDebounceTimer = setTimeout(() => {
    reportTimeMapSearchDebounceTimer = null;
    renderReport(state.tasksCache);
    restoreReportTimeMapSearchInputFocus(selectionStart, selectionEnd);
  }, REPORT_TIMEMAP_SEARCH_DEBOUNCE_MS);
  return true;
}

async function handleReportDelayInputChange(event) {
  const input = event.currentTarget;
  const taskId = input?.dataset?.reportDelayTask || "";
  if (!taskId) {return;}
  const selectedIso = parseLocalDateInput(input.value);
  input.dataset.reportDelayTask = "";
  input.value = "";
  if (!selectedIso) {return;}
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return;}
  await updateTaskDetailField(task, { repeatAnchor: selectedIso });
}

function setupTaskFormSubmit(cleanupFns) {
  const taskForm = document.getElementById("task-form");
  if (!taskForm) {return;}
  taskForm.addEventListener("submit", handleTaskSubmit);
  cleanupFns.push(() => taskForm.removeEventListener("submit", handleTaskSubmit));
}

function setupTaskStartFromClear(cleanupFns) {
  const taskStartFromClearBtn = domRefs.taskStartFromClearBtn;
  if (!domRefs.taskStartFromInput || !taskStartFromClearBtn) {return;}
  const syncStartFromClear = () =>
    toggleClearButtonVisibility(domRefs.taskStartFromInput, taskStartFromClearBtn);
  domRefs.taskStartFromInput.addEventListener("input", syncStartFromClear);
  taskStartFromClearBtn.addEventListener("click", handleTaskStartFromClearClick);
  syncStartFromClear();
  cleanupFns.push(() =>
    domRefs.taskStartFromInput?.removeEventListener("input", syncStartFromClear)
  );
  cleanupFns.push(() =>
    taskStartFromClearBtn?.removeEventListener("click", handleTaskStartFromClearClick)
  );
}

function setupTaskDeadlineClear(cleanupFns) {
  const taskDeadlineClearBtn = domRefs.taskDeadlineClearBtn;
  if (!domRefs.taskDeadlineInput || !taskDeadlineClearBtn) {return;}
  const syncDeadlineClear = () =>
    toggleClearButtonVisibility(domRefs.taskDeadlineInput, taskDeadlineClearBtn);
  domRefs.taskDeadlineInput.addEventListener("input", syncDeadlineClear);
  taskDeadlineClearBtn.addEventListener("click", handleTaskDeadlineClearClick);
  syncDeadlineClear();
  cleanupFns.push(() =>
    domRefs.taskDeadlineInput?.removeEventListener("input", syncDeadlineClear)
  );
  cleanupFns.push(() =>
    taskDeadlineClearBtn?.removeEventListener("click", handleTaskDeadlineClearClick)
  );
}

function setupTaskDuration(cleanupFns) {
  cleanupFns.push(
    setupTaskDurationControls({
      durationInput: domRefs.taskDurationInput,
      durationIncreaseBtn: domRefs.taskDurationIncreaseBtn,
      durationDecreaseBtn: domRefs.taskDurationDecreaseBtn,
      minBlockInput: domRefs.taskMinBlockInput,
      minBlockIncreaseBtn: domRefs.taskMinBlockIncreaseBtn,
      minBlockDecreaseBtn: domRefs.taskMinBlockDecreaseBtn,
      syncButton: domRefs.taskDurationSyncBtn
    })
  );
}

function setTaskTitleGrammarButtonLoading(button, isLoading) {
  if (!button) {return;}
  if (isLoading) {
    clearTaskTitleGrammarSuccessFeedback(button);
  }
  button.disabled = isLoading;
  button.dataset.loading = isLoading ? "true" : "false";
  button.setAttribute("aria-busy", isLoading ? "true" : "false");
}

function clearTaskTitleGrammarSuccessFeedback(button) {
  if (!button) {return;}
  const timerId = taskTitleGrammarSuccessTimers.get(button);
  if (timerId) {
    clearTimeout(timerId);
    taskTitleGrammarSuccessTimers.delete(button);
  }
  button.dataset.success = "false";
  button.classList.remove("text-lime-300", "border-lime-400");
  button.innerHTML = sparklesIconSvg;
  button.setAttribute("data-skedpal-tooltip", TASK_TITLE_GRAMMAR_DEFAULT_LABEL);
  button.setAttribute("aria-label", TASK_TITLE_GRAMMAR_DEFAULT_LABEL);
}

function showTaskTitleGrammarSuccessFeedback(button) {
  if (!button) {return;}
  clearTaskTitleGrammarSuccessFeedback(button);
  button.dataset.success = "true";
  button.classList.add("text-lime-300", "border-lime-400");
  button.innerHTML = grammarSuccessIconSvg;
  button.setAttribute("data-skedpal-tooltip", TASK_TITLE_GRAMMAR_SUCCESS_LABEL);
  button.setAttribute("aria-label", TASK_TITLE_GRAMMAR_SUCCESS_LABEL);
  const timerId = setTimeout(() => {
    taskTitleGrammarSuccessTimers.delete(button);
    clearTaskTitleGrammarSuccessFeedback(button);
  }, GRAMMAR_FIX_SUCCESS_FEEDBACK_MS);
  taskTitleGrammarSuccessTimers.set(button, timerId);
}

async function handleTaskTitleGrammarButtonClick(event) {
  const button = event.currentTarget;
  if (!button || button.tagName !== "BUTTON" || !domRefs.taskTitleInput) {return;}
  event.preventDefault();
  if (!isGrammarFixEnabled()) {
    domRefs.taskTitleInput.focus();
    return;
  }
  const sourceTitle = domRefs.taskTitleInput.value || "";
  if (!sourceTitle.trim()) {
    domRefs.taskTitleInput.focus();
    return;
  }
  setTaskTitleGrammarButtonLoading(button, true);
  try {
    const previousSnapshot = captureTitleInputSnapshot(domRefs.taskTitleInput);
    const fixedTitle = await fixTaskTitleGrammar(sourceTitle);
    const nextTitle = String(fixedTitle || "").trim();
    if (!nextTitle) {return;}
    domRefs.taskTitleInput.value = nextTitle.slice(0, TASK_TITLE_MAX_LENGTH);
    updateTaskTitleHelper();
    updateTaskTitleConversionPreview();
    showTaskTitleGrammarSuccessFeedback(button);
    showTaskTitleGrammarUndoBanner(() => {
      restoreTitleInputSnapshot({
        input: domRefs.taskTitleInput,
        snapshot: previousSnapshot,
        updatePreview: () => {
          updateTaskTitleHelper();
          updateTaskTitleConversionPreview();
        }
      });
    });
  } catch (error) {
    console.error("Failed to fix task title grammar.", error);
  } finally {
    setTaskTitleGrammarButtonLoading(button, false);
    domRefs.taskTitleInput?.focus();
  }
}

function setupTaskTitle(cleanupFns) {
  if (!domRefs.taskTitleInput) {return;}
  const handleTitleInput = () => {
    updateTaskTitleHelper();
    updateTaskTitleConversionPreview();
  };
  const handleTitleKeydown = (event) => handleTaskTitleInputBackspace(event);
  domRefs.taskTitleInput.addEventListener("input", handleTitleInput);
  domRefs.taskTitleInput.addEventListener("keydown", handleTitleKeydown);
  updateTaskTitleHelper();
  updateTaskTitleConversionPreview();
  cleanupFns.push(() => domRefs.taskTitleInput?.removeEventListener("input", handleTitleInput));
  cleanupFns.push(() => domRefs.taskTitleInput?.removeEventListener("keydown", handleTitleKeydown));
  if (domRefs.taskTitleConversionPreview) {
    domRefs.taskTitleConversionPreview.addEventListener("click", handleTaskTitleConversionPreviewClick);
    cleanupFns.push(() => domRefs.taskTitleConversionPreview?.removeEventListener("click", handleTaskTitleConversionPreviewClick));
  }
  if (taskTitleGrammarBtn) {
    clearTaskTitleGrammarSuccessFeedback(taskTitleGrammarBtn);
    syncTaskGrammarFeature(state.settingsCache);
    taskTitleGrammarBtn.addEventListener("click", handleTaskTitleGrammarButtonClick);
    cleanupFns.push(() =>
      taskTitleGrammarBtn.removeEventListener("click", handleTaskTitleGrammarButtonClick)
    );
    cleanupFns.push(() => clearTaskTitleGrammarSuccessFeedback(taskTitleGrammarBtn));
  }
}

function setupTaskPriority(cleanupFns) {
  if (!taskPriorityInput) {return;}
  const applyPriority = () => applyPrioritySelectColor(taskPriorityInput);
  taskPriorityInput.addEventListener("change", applyPriority);
  applyPriority();
  cleanupFns.push(() => taskPriorityInput.removeEventListener("change", applyPriority));
}

function setupTaskToggle(cleanupFns) {
  if (!taskToggle) {return;}
  taskToggle.addEventListener("click", handleTaskToggleClick);
  cleanupFns.push(() => taskToggle.removeEventListener("click", handleTaskToggleClick));
}

function setupTaskSelectionBar(cleanupFns) {
  const selectionControls = [
    [domRefs.taskSelectionDateBtn, handleTaskSelectionDateClick], [domRefs.taskSelectionPriorityBtn, handleTaskSelectionPriorityClick],
    [domRefs.taskSelectionMoveToBtn, handleTaskSelectionMoveToClick],
    [domRefs.taskSelectionDuplicateBtn, openBulkEditDuplicateEditor], [domRefs.taskSelectionReminderBtn, handleTaskSelectionReminderClick],
    [domRefs.taskSelectionScheduleGroupBtn, handleTaskSelectionScheduleGroupClick],
    [domRefs.taskSelectionEditBtn, handleTaskSelectionEditClick], [domRefs.taskSelectionCompleteBtn, handleTaskSelectionCompleteClick],
    [domRefs.taskSelectionDeleteBtn, handleTaskSelectionDeleteClick], [domRefs.taskSelectionClearBtn, handleTaskSelectionClearClick]
  ];
  const bulkEditControls = [
    [domRefs.taskBulkEditDuplicateBtn, openBulkEditDuplicateEditor], [domRefs.taskBulkEditHoldBtn, openBulkEditHoldEditor], [domRefs.taskBulkEditReminderBtn, handleTaskSelectionReminderClick],
    [domRefs.taskBulkEditCompleteBtn, handleTaskSelectionCompleteClick], [domRefs.taskBulkEditDeleteBtn, handleTaskSelectionDeleteClick],
    [domRefs.taskBulkEditGrammarBtn, applyBulkEditGrammarFix]
  ];
  [...selectionControls, ...bulkEditControls].forEach(([element, handler]) => {
    if (!element) {return;}
    element.addEventListener("click", handler);
    cleanupFns.push(() => element.removeEventListener("click", handler));
  });
  cleanupFns.push(setupAutoOpenBulkEditOnTaskSelection({ registerTaskSelectionChangeListener, openBulkEditBanner }));
}

function setupTaskSelectionDocumentClick(cleanupFns) {
  document.addEventListener("click", handleDocumentTaskSelectionClick);
  cleanupFns.push(() =>
    document.removeEventListener("click", handleDocumentTaskSelectionClick)
  );
  window.addEventListener("keydown", handleDocumentTaskSelectionKeydown, true);
  cleanupFns.push(() =>
    window.removeEventListener("keydown", handleDocumentTaskSelectionKeydown, true)
  );
  document.addEventListener("keydown", handleDocumentTaskSelectionKeydown, true);
  cleanupFns.push(() =>
    document.removeEventListener("keydown", handleDocumentTaskSelectionKeydown, true)
  );
  document.addEventListener("paste", handleDocumentTaskSelectionPaste);
  cleanupFns.push(() =>
    document.removeEventListener("paste", handleDocumentTaskSelectionPaste)
  );
}

function setupTaskLists(cleanupFns) {
  refreshTaskSelectionUi();
  setupTaskSelectionBar(cleanupFns);
  setupTaskSelectionDocumentClick(cleanupFns);
  if (taskList) {
    cleanupFns.push(setupTaskDetailsSelectionFocus(taskList), setupTaskSelectionHoverReset(taskList));
    taskList.addEventListener("mousedown", handleTaskSelectionPointerDown, true);
    taskList.addEventListener("click", handleTaskNotesButtonCaptureClick, true);
    taskList.addEventListener("click", handleTaskListClickEvent);
    taskList.addEventListener("dblclick", handleTaskListDoubleClickEvent);
    taskList.addEventListener("contextmenu", handleTaskContextMenu);
    taskList.addEventListener("input", handleTaskListInputEvent);
    taskList.addEventListener("select", handleAddTaskInputSelection);
    taskList.addEventListener("keyup", handleAddTaskInputSelection);
    taskList.addEventListener("mouseup", handleAddTaskInputSelection);
    taskList.addEventListener("focusout", handleAddTaskInputSelection);
    cleanupFns.push(() => taskList.removeEventListener("mousedown", handleTaskSelectionPointerDown, true));
    cleanupFns.push(() => taskList.removeEventListener("click", handleTaskNotesButtonCaptureClick, true));
    cleanupFns.push(() => taskList.removeEventListener("click", handleTaskListClickEvent));
    cleanupFns.push(() => taskList.removeEventListener("dblclick", handleTaskListDoubleClickEvent));
    cleanupFns.push(() => taskList.removeEventListener("contextmenu", handleTaskContextMenu));
    cleanupFns.push(() => taskList.removeEventListener("input", handleTaskListInputEvent));
    cleanupFns.push(() => taskList.removeEventListener("select", handleAddTaskInputSelection));
    cleanupFns.push(() => taskList.removeEventListener("keyup", handleAddTaskInputSelection));
    cleanupFns.push(() => taskList.removeEventListener("mouseup", handleAddTaskInputSelection));
    cleanupFns.push(() => taskList.removeEventListener("focusout", handleAddTaskInputSelection));
  }
  if (todayList) {
    todayList.addEventListener("click", handleTaskNotesButtonCaptureClick, true);
    todayList.addEventListener("click", handleTodayListClickEvent);
    todayList.addEventListener("dblclick", handleTodayListDoubleClickEvent);
    todayList.addEventListener("input", handleTodayListInputEvent);
    cleanupFns.push(() => todayList.removeEventListener("click", handleTaskNotesButtonCaptureClick, true));
    cleanupFns.push(() => todayList.removeEventListener("click", handleTodayListClickEvent));
    cleanupFns.push(() =>
      todayList.removeEventListener("dblclick", handleTodayListDoubleClickEvent)
    );
    cleanupFns.push(() => todayList.removeEventListener("input", handleTodayListInputEvent));
  }
  if (reportList) {
    reportList.addEventListener("click", handleTaskNotesButtonCaptureClick, true);
    reportList.addEventListener("click", handleReportListClickEvent);
    reportList.addEventListener("dblclick", handleReportListDoubleClickEvent);
    reportList.addEventListener("input", handleReportListInputEvent);
    reportList.addEventListener("dragstart", handleReportRepeatTaskDragStart);
    reportList.addEventListener("dragover", handleReportRepeatTaskDragOver);
    reportList.addEventListener("dragleave", handleReportRepeatTaskDragLeave);
    reportList.addEventListener("drop", handleReportRepeatTaskDrop);
    reportList.addEventListener("dragend", handleReportRepeatTaskDragEnd);
    cleanupFns.push(() => reportList.removeEventListener("click", handleTaskNotesButtonCaptureClick, true));
    cleanupFns.push(() => reportList.removeEventListener("click", handleReportListClickEvent));
    cleanupFns.push(() =>
      reportList.removeEventListener("dblclick", handleReportListDoubleClickEvent)
    );
    cleanupFns.push(() => reportList.removeEventListener("input", handleReportListInputEvent));
    cleanupFns.push(setupReportTaskBatchListeners(reportList));
    cleanupFns.push(setupReportTimeMapListeners(reportList));
    cleanupFns.push(setupReportZoneListeners(reportList));
    cleanupFns.push(() =>
      reportList.removeEventListener("dragstart", handleReportRepeatTaskDragStart)
    );
    cleanupFns.push(() =>
      reportList.removeEventListener("dragover", handleReportRepeatTaskDragOver)
    );
    cleanupFns.push(() =>
      reportList.removeEventListener("dragleave", handleReportRepeatTaskDragLeave)
    );
    cleanupFns.push(() =>
      reportList.removeEventListener("drop", handleReportRepeatTaskDrop)
    );
    cleanupFns.push(() =>
      reportList.removeEventListener("dragend", handleReportRepeatTaskDragEnd)
    );
    cleanupFns.push(() => clearReportRepeatDragState());
    cleanupFns.push(() => clearReportTimeMapSearchDebounceTimer());
  }
}

function setupReportDelayInput(cleanupFns) {
  if (!reportDelayInput) {return;}
  reportDelayInput.addEventListener("change", handleReportDelayInputChange);
  cleanupFns.push(() =>
    reportDelayInput.removeEventListener("change", handleReportDelayInputChange)
  );
}

function setupRescheduleButtons(cleanupFns) {
  rescheduleButtons.forEach((btn) => {
    btn.addEventListener("click", handleReschedule);
    cleanupFns.push(() => btn.removeEventListener("click", handleReschedule));
  });
}

function setupTaskHelpers(cleanupFns) {
  cleanupFns.push(setupTaskGuestPicker(domRefs), setupSubsectionGuestPicker(domRefs), setupTaskFormAttachments(), initTaskTemplateSelect(), initTaskCustomSelects(), initTaskTimeMapOverrides());
}

export function registerTaskFormHandlers() {
  const cleanupFns = [];
  setupTaskFormSubmit(cleanupFns);
  setupTaskLinkEditor(cleanupFns);
  setupTaskStartFromClear(cleanupFns);
  setupTaskDeadlineClear(cleanupFns);
  setupTaskDeadlineNotificationListeners(cleanupFns);
  setupTaskDuration(cleanupFns);
  setupTaskScheduleGroupListeners(domRefs, cleanupFns);
  setupTaskTitle(cleanupFns);
  setupTaskPriority(cleanupFns);
  setupTaskToggle(cleanupFns);
  setupTaskLists(cleanupFns);
  setupReportDelayInput(cleanupFns);
  setupRescheduleButtons(cleanupFns);
  setupTaskHelpers(cleanupFns);
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
