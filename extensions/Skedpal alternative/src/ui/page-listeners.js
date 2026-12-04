import { initTaskTitleActions } from "./tasks/task-title-actions.js";
import { clearViewRetention } from "./navigation-view-retention.js";
import { DEFAULT_TASK_REPEAT, ZERO, domRefs } from "./constants.js";
import { CALENDAR_SPLIT_VIEW_MODE } from "../core/constants.js";
import { resetTimeMapForm, initTimeMapFormInteractions, handleTimeMapSubmit, handleTimeMapListClick, openTimeMapForm, closeTimeMapForm } from "./time-maps.js";
import { setRepeatFromSelection } from "./repeat.js";
import { registerRepeatEventHandlers } from "./repeat-events.js";
import { handleRepeatOccurrenceComplete, closeRepeatCompleteModal, openTaskEditById, cleanupTasksUpdatedListener, loadTasks } from "./tasks/tasks-actions.js";
import {
  handleRepeatCompleteConfirm,
  handleRepeatCompleteDatePickerChange,
  handleRepeatCompleteListClick
} from "./tasks/repeat-complete-list-click.js";
import { handleTaskListInputKeydown, handleTaskListInputPaste } from "./tasks/task-list-inputs.js";
import { destroySubsectionActionViewport } from "./tasks/task-subsection-action-viewport.js";
import { registerFavoritesHandlers } from "./favorite-sidebar-listeners.js";
import { setupReportPrewarm } from "./report-prewarm.js";
import { prewarmReportView } from "./report.js";
import { initTaskReminderModal, cleanupTaskReminderModal, renderTaskReminderBadge } from "./tasks/task-reminders.js";
import { registerTaskRemindersDueListener } from "./tasks/task-deadline-reminder-sync.js";
import { registerTaskFormHandlers } from "./page-task-listeners.js";
import { setupTaskLinkOpening } from "./tasks/task-link-opening.js";
import { renderTaskSubsectionOptions, openSectionForm, closeSectionForm, handleAddSection, closeSubsectionModal, handleSubsectionFormSubmit, handleSubsectionDeadlineModeChange, syncSubsectionDateClearButtons } from "./sections.js";
import { syncTaskFormWithSelectedSubsection } from "./tasks/task-form-ui.js";
import { handleSectionNameInput, handleSectionListClick } from "./section-inputs.js";
import { applyNavigationFromUrl, handleNavigationShortcuts, handleNavigationMouseButtons, navigateToZoomFilter, switchView, goHome } from "./navigation.js";
import { applyPrioritySelectColor } from "./utils.js";
import { closeTaskForm } from "./ui.js";
import { indentTaskUnderPrevious, outdentTask } from "./tasks/tasks-sortable.js";
import { indentSelectedTasks, outdentSelectedTasks } from "./tasks/task-multi-select.js";
import { state } from "./state/page-state.js";
import { initSidebarToggle } from "./sidebar-toggle.js";
import { initDatePicker } from "./date-picker.js"; import { initGlobalSearch } from "./global-search.js";
import { initTaskModalSections } from "./task-modal-sections.js";
import { initTaskPriorityDropdown } from "./tasks/task-priority-dropdown.js";
import { initTaskNotesEditor } from "./tasks/task-notes.js";
import { setupTaskSubsectionSearch } from "./tasks/task-subsection-search.js";
import { cleanupCalendarView } from "./calendar.js";
import { cleanupTaskImageViewer } from "./tasks/task-image-viewer.js";
import { registerTaskShortcutHandlers } from "./task-shortcuts.js";
import { handleNotificationCenterEscape } from "./notification-center-listeners.js";
import { registerNotificationCenterHandlers } from "./notification-center-events.js";
import { closeTaskOrganizationModal, handleTaskOrganizationModalClick } from "./settings-task-organization.js";
import { registerTaskCompletionSoundPriming } from "./task-completion-sound.js";
import { initTooltipController } from "./tooltip.js";
import { clearSubsectionTimeMapValidation } from "./subsection-timemap-validation.js";
import { initTaskFloatingPanelPositioning } from "./tasks/task-floating-panel.js";
import { prepareViewStateForNavigation } from "./navigation-helpers.js";
import { initModalKeyboardShortcuts } from "./modal-keyboard.js";
import { initModalStack } from "./modal-stack.js";
import { initModalBackdropClose } from "./modal-backdrop.js";
import { buildPageModalKeyboardConfigs } from "./page-modal-keyboard.js";
import { cleanupCodexChatbotFeature, syncCodexChatbotFeature } from "./codex-chat-feature.js";
const handleTaskListKeydownEvent = (event) => handleTaskListInputKeydown(event, { refreshTasksFn: loadTasks });
const handleTaskListPasteEvent = (event) => handleTaskListInputPaste(event, { refreshTasksFn: loadTasks });
const {
  timeMapFormWrap,
  timeMapToggle,
  timeMapModalCloseButtons,
  taskFormWrap,
  taskModalCloseButtons,
  sectionForm,
  sectionModal,
  sectionFormToggle,
  sectionInput,
  sectionList,
  taskSectionSelect,
  taskSubsectionSelect,
  navButtons,
  settingsToggleBtn,
  sidebarFavorites,
  subsectionForm,
  subsectionModalCloseBtns,
  taskList,
  timeMapList,
  repeatCompleteList,
  repeatCompleteModal,
  repeatCompleteConfirmBtn,
  repeatCompleteDatePickerInput,
  repeatCompleteCloseBtns,
  subsectionTaskPriorityInput,
  subsectionTaskDeadlineModeInput,
  subsectionTaskDeadlineInput,
  subsectionTaskDeadlineClearBtn,
  subsectionTaskDeadlineDaysInput,
  subsectionTaskDeadlineDaysClearBtn,
  subsectionTaskStartFromInput,
  subsectionTaskStartFromClearBtn,
  subsectionTimeMapOptions,
  subsectionFormWrap,
  taskOrganizationModal,
  taskOrganizationModalCloseBtns,
  taskOrganizationModalOutput
} = domRefs;

function handleTimeMapCancelClick() {
  resetTimeMapForm();
  closeTimeMapForm();
}

function handleTimeMapToggleClick() {
  if (timeMapFormWrap.classList.contains("hidden")) {
    openTimeMapForm();
  } else {
    closeTimeMapForm();
  }
}

async function handleTimeMapListClickEvent(event) {
  await handleTimeMapListClick(event, state.tasksTimeMapsCache);
}

function handleTaskSectionSelectChange() {
  renderTaskSubsectionOptions();
  syncTaskFormWithSelectedSubsection();
}

function handleTaskSubsectionSelectChange() {
  syncTaskFormWithSelectedSubsection();
}

function handleNavButtonClick(event) {
  const btn = event.currentTarget;
  const view = btn?.dataset?.view;
  const action = btn?.dataset?.action;
  if (action === "toggle-calendar-split") {
    state.tasksCalendarSplit = !state.tasksCalendarSplit;
    if (state.tasksCalendarSplit) {
      state.calendarViewMode = CALENDAR_SPLIT_VIEW_MODE;
      state.calendarAnchorDate = new Date();
    }
    switchView("tasks", {
      focusCalendar: state.tasksCalendarSplit,
      updateUrl: false,
      historyMode: "replace"
    });
    return;
  }
  if (view === "tasks") {
    goHome();
    return;
  }
  if (view) {
    if (view === "report") {
      prewarmReportView();
    }
    prepareViewStateForNavigation(view);
    switchView(view, { resetCalendarToNow: view === "calendar" });
  }
}

function handleSettingsToggleClick() { switchView("settings"); }

async function handleSubsectionFormSubmitEvent(event) {
  event.preventDefault();
  await handleSubsectionFormSubmit();
}

function handleSubsectionTimeMapChange() {
  clearSubsectionTimeMapValidation(subsectionTimeMapOptions);
}

function handleSubsectionStartFromClearClick() {
  if (!subsectionTaskStartFromInput) {return;}
  subsectionTaskStartFromInput.value = "";
  subsectionTaskStartFromInput.dispatchEvent(new Event("input", { bubbles: true }));
  subsectionTaskStartFromInput.dispatchEvent(new Event("change", { bubbles: true }));
  subsectionTaskStartFromInput.focus();
}

function handleSubsectionDeadlineClearClick() {
  if (!subsectionTaskDeadlineInput) {return;}
  subsectionTaskDeadlineInput.value = "";
  subsectionTaskDeadlineInput.dispatchEvent(new Event("input", { bubbles: true }));
  subsectionTaskDeadlineInput.dispatchEvent(new Event("change", { bubbles: true }));
  subsectionTaskDeadlineInput.focus();
}
function syncSubsectionStartFromClear() {
  syncSubsectionDateClearButtons();
}

function syncSubsectionDeadlineClear() {
  syncSubsectionDateClearButtons();
}

function setupSubsectionDeadlineClearListeners(cleanupFns) {
  if (subsectionTaskDeadlineInput && subsectionTaskDeadlineClearBtn) {
    subsectionTaskDeadlineInput.addEventListener("input", syncSubsectionDeadlineClear);
    subsectionTaskDeadlineClearBtn.addEventListener("click", handleSubsectionDeadlineClearClick);
    syncSubsectionDeadlineClear();
    cleanupFns.push(() =>
      subsectionTaskDeadlineInput.removeEventListener("input", syncSubsectionDeadlineClear)
    );
    cleanupFns.push(() =>
      subsectionTaskDeadlineClearBtn.removeEventListener("click", handleSubsectionDeadlineClearClick)
    );
  }
  if (subsectionTaskDeadlineDaysInput && subsectionTaskDeadlineDaysClearBtn) {
    subsectionTaskDeadlineDaysInput.addEventListener("input", syncSubsectionDeadlineClear);
    subsectionTaskDeadlineDaysClearBtn.addEventListener("click", handleSubsectionDeadlineDaysClearClick);
    syncSubsectionDeadlineClear();
    cleanupFns.push(() =>
      subsectionTaskDeadlineDaysInput.removeEventListener("input", syncSubsectionDeadlineClear)
    );
    cleanupFns.push(() =>
      subsectionTaskDeadlineDaysClearBtn.removeEventListener("click", handleSubsectionDeadlineDaysClearClick)
    );
  }
}

async function handleTaskListTabIndent(event) {
  if (event.key !== "Tab") {return;}
  const target = event.target;
  if (!(target instanceof HTMLElement)) {return;}
  const card = target.closest("[data-task-id]");
  if (!card || card !== document.activeElement) {return;}
  event.preventDefault();
  event.stopPropagation();
  if (event.shiftKey) {
    const handled = await outdentSelectedTasks();
    if (!handled) {
      await outdentTask(card);
    }
  } else {
    const handled = await indentSelectedTasks();
    if (!handled) {
      await indentTaskUnderPrevious(card);
    }
  }
}

function handleDocumentKeydown(event) {
  if (handleNotificationCenterEscape(event)) {
    return;
  }
}

async function handleRepeatOccurrenceCompleteEvent(event) {
  const detail = event?.detail || {};
  if (!detail.taskId || !detail.occurrenceIso) {return;}
  await handleRepeatOccurrenceComplete(detail.taskId, detail.occurrenceIso, {
    occurrenceId: detail.occurrenceId,
    completedDurationMin: detail.completedDurationMin
  });
}

function handleTaskEditEvent(event) {
  const detail = event?.detail || {};
  if (!detail.taskId) {return;}
  const shouldSwitch = detail.switchView !== false;
  openTaskEditById(detail.taskId, {
    switchView: shouldSwitch,
    skipOpenAnimation: detail.skipOpenAnimation === true,
    skipBodyScrollLock: detail.skipBodyScrollLock === true,
    focusImmediately: detail.focusImmediately === true,
    focusTarget: detail.focusTarget || undefined
  });
}

function handleSubsectionDeadlineDaysClearClick() {
  if (!subsectionTaskDeadlineDaysInput) {return;}
  subsectionTaskDeadlineDaysInput.value = "";
  subsectionTaskDeadlineDaysInput.dispatchEvent(new Event("input", { bubbles: true }));
  subsectionTaskDeadlineDaysInput.dispatchEvent(new Event("change", { bubbles: true }));
  subsectionTaskDeadlineDaysInput.focus();
}

function handleNotificationCenterOpenEvent() {
  switchView("notifications");
}

function handleNotificationTaskFocusEvent(event) {
  const detail = event?.detail || {};
  if (!detail.taskId) {return;}
  navigateToZoomFilter({ type: "task", taskId: detail.taskId, sectionId: detail.sectionId || "", subsectionId: detail.subsectionId || "" });
}
export function registerEventListeners() {
  if (typeof state.pageCleanup === "function") {
    state.pageCleanup();
  }
  const cleanupFns = [
    registerTimeMapHandlers(),
    registerTaskFormHandlers(),
    setupTaskLinkOpening(),
    initTaskTitleActions(),
    registerSectionHandlers(),
    registerNavigationHandlers(),
    initSidebarToggle(),
    registerFavoritesHandlers(sidebarFavorites),
    registerListHandlers(),
    registerSubsectionHandlers(),
    registerModalHandlers(),
    initModalStack(),
    initTooltipController(),
    initTaskFloatingPanelPositioning(),
    syncCodexChatbotFeature(),
    cleanupCodexChatbotFeature,
    registerKeyboardHandlers(),
    registerCustomEventHandlers(),
    registerTaskRemindersDueListener(handleTaskRemindersDue),
    registerRepeatEventHandlers(),
    registerTaskCompletionSoundPriming(),
    cleanupCalendarView,
    clearViewRetention,
    destroySubsectionActionViewport,
    cleanupTaskImageViewer,
    cleanupTasksUpdatedListener
  ];

  setRepeatFromSelection({ ...DEFAULT_TASK_REPEAT });

  const cleanupAll = () => {
    cleanupFns.forEach((cleanup) => cleanup?.());
    cleanupFns.length = 0;
    if (state.pageCleanup === cleanupAll) {
      state.pageCleanup = null;
    }
  };

  function handlePageHide() {
    cleanupAll();
  }

  window.addEventListener("pagehide", handlePageHide);
  cleanupFns.push(() => window.removeEventListener("pagehide", handlePageHide));

  state.pageCleanup = cleanupAll;
  return cleanupAll;
}

function registerTimeMapHandlers() {
  const cleanupFns = [];
  const timeMapForm = document.getElementById("timemap-form");
  const timeMapReset = document.getElementById("timemap-reset");
  if (timeMapForm) {
    timeMapForm.addEventListener("submit", handleTimeMapSubmit);
    cleanupFns.push(() => timeMapForm.removeEventListener("submit", handleTimeMapSubmit));
  }
  if (timeMapReset) {
    timeMapReset.addEventListener("click", resetTimeMapForm);
    cleanupFns.push(() => timeMapReset.removeEventListener("click", resetTimeMapForm));
  }
  timeMapModalCloseButtons.forEach((btn) => {
    btn.addEventListener("click", handleTimeMapCancelClick);
    cleanupFns.push(() => btn.removeEventListener("click", handleTimeMapCancelClick));
  });
  if (timeMapToggle) {
    timeMapToggle.addEventListener("click", handleTimeMapToggleClick);
    cleanupFns.push(() => timeMapToggle.removeEventListener("click", handleTimeMapToggleClick));
  }
  if (timeMapList) {
    timeMapList.addEventListener("click", handleTimeMapListClickEvent);
    cleanupFns.push(() => timeMapList.removeEventListener("click", handleTimeMapListClickEvent));
  }
  cleanupFns.push(initTimeMapFormInteractions());
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

function registerSectionHandlers() {
  const cleanupFns = [];
  if (sectionForm) {
    sectionForm.addEventListener("submit", handleAddSection);
    cleanupFns.push(() => sectionForm.removeEventListener("submit", handleAddSection));
  }
  if (sectionFormToggle) {
    sectionFormToggle.addEventListener("click", openSectionForm);
    cleanupFns.push(() => sectionFormToggle.removeEventListener("click", openSectionForm));
  }
  sectionModal?.querySelectorAll("[data-section-modal-close]").forEach((button) => {
    button.addEventListener("click", closeSectionForm);
    cleanupFns.push(() => button.removeEventListener("click", closeSectionForm));
  });
  if (sectionInput) {
    sectionInput.addEventListener("input", handleSectionNameInput);
    cleanupFns.push(() => sectionInput.removeEventListener("input", handleSectionNameInput));
  }
  if (sectionList) {
    sectionList.addEventListener("click", handleSectionListClick);
    cleanupFns.push(() => sectionList.removeEventListener("click", handleSectionListClick));
  }
  if (taskSectionSelect) {
    taskSectionSelect.addEventListener("change", handleTaskSectionSelectChange);
    cleanupFns.push(() =>
      taskSectionSelect.removeEventListener("change", handleTaskSectionSelectChange)
    );
  }
  if (taskSubsectionSelect) {
    taskSubsectionSelect.addEventListener("change", handleTaskSubsectionSelectChange);
    cleanupFns.push(() =>
      taskSubsectionSelect.removeEventListener("change", handleTaskSubsectionSelectChange)
    );
  }
  cleanupFns.push(setupTaskSubsectionSearch({ select: taskSubsectionSelect }));
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

function registerNavigationHandlers() {
  const cleanupFns = [];
  navButtons.forEach((btn) => {
    btn.addEventListener("click", handleNavButtonClick);
    cleanupFns.push(() => btn.removeEventListener("click", handleNavButtonClick));
  });
  cleanupFns.push(setupReportPrewarm(navButtons));
  if (settingsToggleBtn) {
    settingsToggleBtn.addEventListener("click", handleSettingsToggleClick);
    cleanupFns.push(() =>
      settingsToggleBtn.removeEventListener("click", handleSettingsToggleClick)
    );
  }
  cleanupFns.push(registerNotificationCenterHandlers());
  window.addEventListener("popstate", applyNavigationFromUrl);
  cleanupFns.push(() => window.removeEventListener("popstate", applyNavigationFromUrl));
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

function registerListHandlers() {
  const cleanupFns = [];
  subsectionModalCloseBtns.forEach((btn) => {
    btn.addEventListener("click", closeSubsectionModal);
    cleanupFns.push(() => btn.removeEventListener("click", closeSubsectionModal));
  });
  if (subsectionTaskPriorityInput) {
    const applyPriority = () => applyPrioritySelectColor(subsectionTaskPriorityInput);
    subsectionTaskPriorityInput.addEventListener("change", applyPriority);
    applyPriority();
    cleanupFns.push(() =>
      subsectionTaskPriorityInput.removeEventListener("change", applyPriority)
    );
  }
  if (subsectionForm) {
    subsectionForm.addEventListener("submit", handleSubsectionFormSubmitEvent);
    cleanupFns.push(() =>
      subsectionForm.removeEventListener("submit", handleSubsectionFormSubmitEvent)
    );
  }
  if (subsectionTimeMapOptions) {
    subsectionTimeMapOptions.addEventListener("change", handleSubsectionTimeMapChange);
    cleanupFns.push(() =>
      subsectionTimeMapOptions.removeEventListener("change", handleSubsectionTimeMapChange)
    );
  }
  if (subsectionTaskStartFromInput && subsectionTaskStartFromClearBtn) {
    subsectionTaskStartFromInput.addEventListener("input", syncSubsectionStartFromClear);
    subsectionTaskStartFromClearBtn.addEventListener("click", handleSubsectionStartFromClearClick);
    syncSubsectionStartFromClear();
    cleanupFns.push(() =>
      subsectionTaskStartFromInput.removeEventListener("input", syncSubsectionStartFromClear)
    );
    cleanupFns.push(() =>
      subsectionTaskStartFromClearBtn.removeEventListener("click", handleSubsectionStartFromClearClick)
    );
  }
  setupSubsectionDeadlineClearListeners(cleanupFns);
  if (subsectionTaskDeadlineModeInput) {
    subsectionTaskDeadlineModeInput.addEventListener("change", handleSubsectionDeadlineModeChange);
    cleanupFns.push(() =>
      subsectionTaskDeadlineModeInput.removeEventListener("change", handleSubsectionDeadlineModeChange)
    );
  }
  if (taskList) {
    taskList.addEventListener("keydown", handleTaskListKeydownEvent);
    cleanupFns.push(() => taskList.removeEventListener("keydown", handleTaskListKeydownEvent));
    taskList.addEventListener("paste", handleTaskListPasteEvent);
    cleanupFns.push(() => taskList.removeEventListener("paste", handleTaskListPasteEvent));
  }
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

function registerSubsectionHandlers() {
  const cleanupFns = [];
  if (taskList) {
    taskList.addEventListener("keydown", handleTaskListTabIndent);
    cleanupFns.push(() => taskList.removeEventListener("keydown", handleTaskListTabIndent));
  }
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

function preserveTaskEditorFocusOnDismissMouseDown(event) {
  if (event.button === ZERO) {event.preventDefault();}
}

function registerModalHandlers() {
  const cleanupFns = [];
  cleanupFns.push(initModalBackdropClose(taskFormWrap, closeTaskForm));
  taskModalCloseButtons.forEach((btn) => {
    btn.addEventListener("mousedown", preserveTaskEditorFocusOnDismissMouseDown);
    btn.addEventListener("click", closeTaskForm);
    cleanupFns.push(() => btn.removeEventListener("mousedown", preserveTaskEditorFocusOnDismissMouseDown));
    cleanupFns.push(() => btn.removeEventListener("click", closeTaskForm));
  });
  cleanupFns.push(initModalBackdropClose(repeatCompleteModal, closeRepeatCompleteModal));
  repeatCompleteCloseBtns.forEach((btn) => {
    btn.addEventListener("click", closeRepeatCompleteModal);
    cleanupFns.push(() => btn.removeEventListener("click", closeRepeatCompleteModal));
  });
  if (repeatCompleteList) {
    repeatCompleteList.addEventListener("click", handleRepeatCompleteListClick);
    cleanupFns.push(() =>
      repeatCompleteList.removeEventListener("click", handleRepeatCompleteListClick)
    );
  }
  if (repeatCompleteConfirmBtn) {
    repeatCompleteConfirmBtn.addEventListener("click", handleRepeatCompleteConfirm);
    cleanupFns.push(() =>
      repeatCompleteConfirmBtn.removeEventListener("click", handleRepeatCompleteConfirm)
    );
  }
  if (repeatCompleteDatePickerInput) {
    repeatCompleteDatePickerInput.addEventListener("change", handleRepeatCompleteDatePickerChange);
    cleanupFns.push(() =>
      repeatCompleteDatePickerInput.removeEventListener("change", handleRepeatCompleteDatePickerChange)
    );
  }
  cleanupFns.push(initModalBackdropClose(taskOrganizationModal, closeTaskOrganizationModal));
  taskOrganizationModalCloseBtns.forEach((btn) => {
    btn.addEventListener("click", closeTaskOrganizationModal);
    cleanupFns.push(() => btn.removeEventListener("click", closeTaskOrganizationModal));
  });
  if (taskOrganizationModalOutput) {
    taskOrganizationModalOutput.addEventListener("click", handleTaskOrganizationModalClick);
    cleanupFns.push(() =>
      taskOrganizationModalOutput.removeEventListener("click", handleTaskOrganizationModalClick)
    );
  }
  cleanupFns.push(initModalBackdropClose(subsectionFormWrap, closeSubsectionModal));
  cleanupFns.push(initModalKeyboardShortcuts(buildPageModalKeyboardConfigs()));
  initTaskReminderModal();
  cleanupFns.push(() => cleanupTaskReminderModal());
  cleanupFns.push(initDatePicker());
  cleanupFns.push(initGlobalSearch());
  cleanupFns.push(initTaskNotesEditor());
  cleanupFns.push(initTaskModalSections());
  cleanupFns.push(initTaskPriorityDropdown());
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

function registerKeyboardHandlers() {
  const cleanupFns = [];
  document.addEventListener("keydown", handleDocumentKeydown);
  cleanupFns.push(() => document.removeEventListener("keydown", handleDocumentKeydown));
  window.addEventListener("keydown", handleNavigationShortcuts);
  cleanupFns.push(() => window.removeEventListener("keydown", handleNavigationShortcuts));
  window.addEventListener("auxclick", handleNavigationMouseButtons);
  cleanupFns.push(() => window.removeEventListener("auxclick", handleNavigationMouseButtons));
  cleanupFns.push(registerTaskShortcutHandlers());
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

function handleTaskRemindersDue() {
  renderTaskReminderBadge();
  window.dispatchEvent(new Event("skedpal:tasks-updated"));
}

function registerCustomEventHandlers() {
  const cleanupFns = [];
  window.addEventListener("skedpal:repeat-occurrence-complete", handleRepeatOccurrenceCompleteEvent);
  cleanupFns.push(() =>
    window.removeEventListener(
      "skedpal:repeat-occurrence-complete",
      handleRepeatOccurrenceCompleteEvent
    )
  );
  window.addEventListener("skedpal:task-edit", handleTaskEditEvent);
  cleanupFns.push(() => window.removeEventListener("skedpal:task-edit", handleTaskEditEvent));
  window.addEventListener("skedpal:notification-center-open", handleNotificationCenterOpenEvent);
  cleanupFns.push(() => window.removeEventListener("skedpal:notification-center-open", handleNotificationCenterOpenEvent));
  window.addEventListener("skedpal:notification-task-focus", handleNotificationTaskFocusEvent);
  cleanupFns.push(() => window.removeEventListener("skedpal:notification-task-focus", handleNotificationTaskFocusEvent));
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
