import { getAllTasks, getAllTimeMaps, saveTask, saveTaskTemplate } from "../../data/db.js";
import {
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_REPEAT,
  TASK_DURATION_STEP_MIN,
  domRefs
} from "../constants.js";
import {
  getNextOrder,
  getNextSubtaskOrder,
  getContainerKey,
  getTaskAndDescendants,
  getInheritedSubtaskFields,
  isStartAfterDeadline,
  normalizeTimeMap,
  uuid,
  parseLocalDateInput,
  resolveRepeatAnchor
} from "../utils.js";
import { parseMinutesInputValue } from "../duration-utils.js";
import { buildScheduleSummaryMarkup, getScheduleSummaryCounts } from "./schedule-summary.js";
import { setupScheduleSummaryInteractions } from "./schedule-summary-interactions.js";
import {
  clearScheduleIssueNotifications,
  enableScheduleIssueNotifications,
  maybeNotifyNeedsSchedulingTasks
} from "./schedule-summary-notification.js";
import {
  formatLocalDateInputValue,
  parseTitleDates,
  parseTitleLiteralList,
  pruneTitleLiteralList
} from "../title-date-utils.js";
import { state } from "../state/page-state.js";
import {
  ensureDefaultSectionsPresent,
  getSubsectionTemplate,
  renderSections,
  renderTaskSectionOptions
} from "../sections.js";
import { renderFavoriteShortcuts } from "../sections-favorites.js";
import { buildTimeMapsWithUsageCounts, renderTaskTimeMapOptions, renderTimeMaps, collectSelectedValues } from "../time-maps.js";
import { ensureTaskIds, migrateSectionsAndTasks } from "./tasks.js";
import { maybeAutoSortSubsectionOnAdd } from "./task-auto-sort.js";
import { showUndoBanner, syncNotificationToggleState } from "../notifications.js";
import { saveDuplicatedTaskTree } from "./task-duplicate.js";
import { repeatStore, setRepeatFromSelection, syncRepeatSelectLabel } from "../repeat.js";
import {
  hasValidTimeMapSelection,
  resolveSavedSubtaskScheduleMode,
  validateAvailabilityRules,
  validateTaskForm
} from "./task-form-helpers.js";
import { collectTaskAvailabilityRules } from "./task-availability.js";
import { collectTaskTimeMapOverrides } from "./task-timemap-overrides.js";
import { getTaskNotesEditorValue } from "./task-notes.js";
import { readTaskDeadlineNotificationState } from "./task-deadline-notifications.js";
import { syncTaskDeadlineRemindersFromBackground } from "./task-deadline-reminder-sync.js";
import { mergeReminderEntries } from "./task-reminders-helpers.js";
import { requestCreateTaskOverlayClose } from "../overlay-messaging.js";
import { buildTasksFromAiList } from "./task-ai-helpers.js";
import { getNextTemplateOrder } from "../task-templates-utils.js";
import {
  buildTemplatePayload,
  buildTemplateSubtaskPayload,
  cloneTemplateSubtasks
} from "./task-template-payload.js";
import {
  buildTasksFromTemplate
} from "./task-templates-helpers.js";
import { copyTemplateImagesToTasks } from "./task-template-images.js";
import { applySelectedTemplateSubtasks } from "./task-template-apply.js";
import { maybeShowRescheduleFallbackNotification } from "./reschedule-fallback-notice.js";
import { getTaskScheduleGroupFormValues } from "./task-schedule-group-form.js";
import {
  resetTaskForm,
  resetTaskFormMode,
  syncTaskDurationHelper,
  syncTaskMinBlockHelper,
  startTaskInSection,
  openNewTaskWithDefaults,
  startSubtaskFromTask,
  openTaskEdit,
  openTaskEditById,
  openTemplateEditor,
  openTemplateSubtaskEditor
} from "./task-form-ui.js";
import { closeRepeatCompleteModal } from "./repeat-complete.js";
import { setRescheduleButtonsLoading } from "./reschedule-ui.js";
import { requestReschedule } from "./reschedule-request.js";
import { applyRescheduleTaskUpdates, refreshTasksAfterReschedule } from "./reschedule-refresh.js";
import { cancelQueuedTasksUpdatedRefresh, queueTasksUpdatedRefresh } from "./tasks-updated-refresh.js";
import { handleRepeatOccurrenceCompleteAction, handleRepeatOccurrenceRemoveAction } from "./repeat-occurrence-actions.js";
import { renderTimeMapsAndTasks } from "./task-view-refresh.js";
import { normalizeTaskLinksInputValue } from "./task-links.js";
import {
  buildDescendantTaskUpdates,
  buildParsedTaskFormValues,
  buildRescheduleStatusMessage,
  buildTaskActionPayload,
  resolveParsedTaskReminders
} from "./task-action-state.js";
import {
  getTaskFormContext,
  renderTaskSectionOptionsAfterLoad,
  resolveParsedTaskSubmitValues,
  resolveSubsectionTemplateReminderDays as resolveSubsectionTemplateReminderDaysState,
  resolveTaskOrder,
  resolveTaskRepeatSelection,
  resolveTaskSubtaskScheduleMode,
  validateTemplateForm
} from "./task-action-submit-state.js";
import {
  resolveLoadTasksDependencies,
  resolveRepeatOccurrenceDependencies,
  resolveRescheduleDependencies,
  resolveTaskSubmitDependencies
} from "./task-action-dependencies.js";

const {
  taskTimeMapOptions,
  taskDeadlineInput,
  taskStartFromInput,
  taskLinkInput,
  taskMinBlockInput,
  taskParentIdInput,
  taskSectionSelect,
  taskSubsectionSelect,
  taskSubtaskScheduleSelect,
  taskSubtaskScheduleWrap,
  taskRepeatSelect,
  taskStreakEnabledInput,
  taskTemplateSelect,
  scheduleStatus,
  rescheduleButtons,
  scheduleSummary
} = domRefs;

export {
  resetTaskForm,
  syncTaskDurationHelper,
  syncTaskMinBlockHelper,
  startTaskInSection,
  openNewTaskWithDefaults,
  startSubtaskFromTask,
  openTaskEdit,
  openTaskEditById,
  openTemplateEditor,
  openTemplateSubtaskEditor
};
export { viewTaskOnCalendar } from "./task-calendar-actions.js";
export { openRepeatCompleteModal, closeRepeatCompleteModal } from "./repeat-complete.js";
export { renderTimeMapsAndTasks } from "./task-view-refresh.js";
import { refreshOpenRepeatCompleteModal } from "./repeat-complete.js";

export async function handleRepeatOccurrenceComplete(taskId, occurrenceIso, options = {}) {
  const deps = resolveRepeatOccurrenceDependencies(options, {
    handleCompleteActionFn: handleRepeatOccurrenceCompleteAction,
    handleRemoveActionFn: handleRepeatOccurrenceRemoveAction,
    tasksCache: state.tasksCache,
    saveTaskFn: saveTask,
    loadTasksFn: loadTasks,
    closeRepeatCompleteModalFn: closeRepeatCompleteModal,
    showUndoBannerFn: showUndoBanner
  });
  await deps.handleCompleteActionFn({
    taskId,
    occurrenceIso,
    tasksCache: deps.tasksCache,
    saveTask: deps.saveTaskFn,
    loadTasks: deps.loadTasksFn,
    closeRepeatCompleteModal: deps.closeRepeatCompleteModalFn,
    showUndoBanner: deps.showUndoBannerFn,
    completionDateMode: options.completionDateMode,
    now: options.now
  });
}

export async function handleRepeatOccurrenceRemove(taskId, occurrenceIso, options = {}) {
  const deps = resolveRepeatOccurrenceDependencies(options, {
    handleCompleteActionFn: handleRepeatOccurrenceCompleteAction,
    handleRemoveActionFn: handleRepeatOccurrenceRemoveAction,
    tasksCache: state.tasksCache,
    saveTaskFn: saveTask,
    loadTasksFn: loadTasks,
    closeRepeatCompleteModalFn: closeRepeatCompleteModal,
    showUndoBannerFn: showUndoBanner
  });
  await deps.handleRemoveActionFn({
    taskId,
    occurrenceIso,
    tasksCache: deps.tasksCache,
    saveTask: deps.saveTaskFn,
    loadTasks: deps.loadTasksFn,
    showUndoBanner: deps.showUndoBannerFn
  });
}

export async function loadTasks(options = {}) {
  const deps = resolveLoadTasksDependencies(options, {
    getAllTasksFn: getAllTasks,
    getAllTimeMapsFn: getAllTimeMaps,
    ensureTaskIdsFn: ensureTaskIds,
    migrateSectionsAndTasksFn: migrateSectionsAndTasks,
    ensureDefaultSectionsPresentFn: ensureDefaultSectionsPresent,
    renderSectionsFn: renderSections,
    renderFavoriteShortcutsFn: renderFavoriteShortcuts,
    renderTaskSectionOptionsFn: renderTaskSectionOptions,
    renderTaskTimeMapOptionsFn: renderTaskTimeMapOptions,
    renderTimeMapsFn: renderTimeMaps,
    buildTimeMapsWithUsageCountsFn: buildTimeMapsWithUsageCounts,
    renderTimeMapsAndTasksFn: renderTimeMapsAndTasks,
    refreshOpenRepeatCompleteModalFn: refreshOpenRepeatCompleteModal,
    syncNotificationToggleStateFn: syncNotificationToggleState
  });
  const shouldReloadTimeMaps =
    Boolean(options.reloadTimeMaps) || !(state.tasksTimeMapsCache || []).length;
  const [tasksRaw, timeMapsRaw] = await Promise.all([
    deps.getAllTasksFn(),
    shouldReloadTimeMaps
      ? deps.getAllTimeMapsFn()
      : Promise.resolve(state.tasksTimeMapsCache)
  ]);
  const tasksWithIds = await deps.ensureTaskIdsFn(tasksRaw);
  const { tasks, settings: normalizedSettings } = await deps.migrateSectionsAndTasksFn(
    tasksWithIds,
    state.settingsCache
  );
  state.settingsCache = { ...state.settingsCache, ...normalizedSettings };
  await deps.ensureDefaultSectionsPresentFn();
  deps.renderSectionsFn();
  const timeMaps = timeMapsRaw.map(normalizeTimeMap);
  state.tasksTimeMapsCache = timeMaps;
  state.tasksCache = tasks;
  deps.renderFavoriteShortcutsFn();
  renderTaskSectionOptionsAfterLoad(deps.renderTaskSectionOptionsFn, domRefs);
  deps.renderTaskTimeMapOptionsFn(timeMaps);
  if (options.renderTimeMapList) {
    deps.renderTimeMapsFn(deps.buildTimeMapsWithUsageCountsFn(tasks, timeMaps));
  }
  deps.renderTimeMapsAndTasksFn(timeMaps);
  deps.refreshOpenRepeatCompleteModalFn();
  deps.syncNotificationToggleStateFn();
  return tasks;
}

export async function duplicateTaskWithChildren(taskId, options = {}) {
  await (options.saveDuplicatedTaskTreeFn || saveDuplicatedTaskTree)(taskId, state.tasksCache, {
    saveTask: options.saveTaskFn || saveTask,
    loadTasks: options.loadTasksFn || loadTasks,
    maybeAutoSortSubsectionOnAdd:
      options.maybeAutoSortSubsectionOnAddFn || maybeAutoSortSubsectionOnAdd
  });
}

export async function applyTaskTemplateToSubsection(
  templateId,
  sectionId = "",
  subsectionId = "",
  options = {}
) {
  if (!templateId) {return false;}
  const template = state.taskTemplatesCache.find((entry) => entry.id === templateId);
  if (!template) {return false;}
  const buildTasksFromTemplateFn = options.buildTasksFromTemplateFn || buildTasksFromTemplate;
  const copyTemplateImagesToTasksFn = options.copyTemplateImagesToTasksFn || copyTemplateImagesToTasks;
  const saveTaskFn = options.saveTaskFn || saveTask;
  const loadTasksFn = options.loadTasksFn || loadTasks;
  const templateTaskMappings = [];
  const newTasks = buildTasksFromTemplateFn(
    template,
    sectionId,
    subsectionId,
    state.tasksCache,
    uuid,
    { includeParent: false, templateTaskMappings }
  );
  if (!newTasks.length) {return false;}
  await copyTemplateImagesToTasksFn(template, newTasks, templateTaskMappings);
  await Promise.all(newTasks.map((task) => saveTaskFn(task)));
  await loadTasksFn();
  return true;
}

function getTaskFormValues() {
  const timeMapIds = collectSelectedValues(taskTimeMapOptions);
  return {
    id: document.getElementById("task-id").value || uuid(),
    title: document.getElementById("task-title").value.trim(),
    durationMin: parseMinutesInputValue(document.getElementById("task-duration").value),
    minBlockMin:
      parseMinutesInputValue(taskMinBlockInput.value) || DEFAULT_TASK_MIN_BLOCK_MIN,
    priority: Number(document.getElementById("task-priority").value),
    deadline: taskDeadlineInput.value,
    deadlineNotification: readTaskDeadlineNotificationState(),
    startFrom: taskStartFromInput.value,
    link: normalizeTaskLinksInputValue(taskLinkInput.value || ""),
    notes: getTaskNotesEditorValue(),
    timeMapIds,
    availabilityRules: collectTaskAvailabilityRules(),
    timeMapOverrides: collectTaskTimeMapOverrides(timeMapIds),
    section: taskSectionSelect.value || (state.settingsCache.sections || [])[0]?.id || "", subsection: taskSubsectionSelect.value || "",
    parentId: (taskParentIdInput.value || "").trim(),
    ...getTaskScheduleGroupFormValues(domRefs),
    templateId: taskTemplateSelect?.value || "",
    streakEnabled: Boolean(taskStreakEnabledInput?.checked)
  };
}

export { validateTaskForm };

async function updateParentTaskDescendants(taskId, updatedTask) {
  const updates = buildDescendantTaskUpdates(taskId, updatedTask, state.tasksCache, {
    getTaskAndDescendants,
    getInheritedSubtaskFields
  });
  if (!updates.length) {return;}
  await Promise.all(updates.map((task) => saveTask(task)));
}

export { updateParentTaskDescendants };

async function handleTemplateParentSubmit(values) {
  const existing = state.taskTemplatesCache.find((entry) => entry.id === values.id) || null;
  const template = buildTemplatePayload(values, existing, {
    subtaskScheduleMode: taskSubtaskScheduleSelect?.value,
    nextOrder: getNextTemplateOrder(state.taskTemplatesCache)
  });
  await saveTaskTemplate(template);
  window.dispatchEvent(new CustomEvent("skedpal:templates-updated"));
  resetTaskForm(true);
  resetTaskFormMode();
}

async function handleTemplateSubtaskSubmit(
  values,
  templateId,
  subtaskId = "",
  subtaskParentId = null
) {
  const template = state.taskTemplatesCache.find((entry) => entry.id === templateId);
  if (!template) {return;}
  const existingSubtask =
    cloneTemplateSubtasks(template.subtasks).find((entry) => entry.id === subtaskId) || null;
  const subtaskPayload = buildTemplateSubtaskPayload(
    values,
    subtaskId,
    subtaskParentId,
    existingSubtask,
    taskSubtaskScheduleSelect?.value
  );
  const subtasks = cloneTemplateSubtasks(template.subtasks);
  const idx = subtasks.findIndex((entry) => entry.id === subtaskPayload.id);
  if (idx >= 0) {
    subtasks[idx] = { ...subtasks[idx], ...subtaskPayload };
  } else {
    subtasks.push(subtaskPayload);
  }
  await saveTaskTemplate({ ...template, subtasks });
  window.dispatchEvent(new CustomEvent("skedpal:templates-updated"));
  resetTaskForm(true);
  resetTaskFormMode();
}

async function maybeHandleTemplateSubmit(values) {
  const modeType = state.taskFormMode?.type;
  if (modeType === "template-parent") {
    const error = validateTemplateForm(values, {
      taskDurationStepMin: TASK_DURATION_STEP_MIN,
      hasValidTimeMapSelection,
      isStartAfterDeadline,
      validateAvailabilityRules
    });
    if (error) {
      alert(error);
      return true;
    }
    await handleTemplateParentSubmit(values);
    return true;
  }
  if (modeType === "template-subtask") {
    const error = validateTemplateForm(values, {
      taskDurationStepMin: TASK_DURATION_STEP_MIN,
      hasValidTimeMapSelection,
      isStartAfterDeadline,
      validateAvailabilityRules
    });
    if (error) {
      alert(error);
      return true;
    }
    const mode = state.taskFormMode || {};
    await handleTemplateSubtaskSubmit(
      values,
      mode.templateId || "",
      mode.subtaskId || "",
      mode.subtaskParentId ?? null
    );
    return true;
  }
  return false;
}

async function applyTaskAiSuggestions(updatedTask) {
  const list = Array.isArray(state.taskAiList) ? state.taskAiList : [];
  if (!list.length) {return;}
  const tasks = buildTasksFromAiList(list, updatedTask, state.tasksCache);
  if (!tasks.length) {return;}
  await Promise.all(tasks.map((task) => saveTask(task)));
}

function resolveSubsectionTemplateReminderDays(sectionId, subsectionId) {
  return resolveSubsectionTemplateReminderDaysState(
    sectionId,
    subsectionId,
    getSubsectionTemplate
  );
}

function getDefaultTaskSubmitDependencies(options = {}) {
  return {
    getTaskFormValuesFn: getTaskFormValues,
    parseTitleLiteralListFn: parseTitleLiteralList,
    pruneTitleLiteralListFn: pruneTitleLiteralList,
    parseTitleDatesFn: parseTitleDates,
    setRepeatFromSelectionFn: setRepeatFromSelection,
    syncRepeatSelectLabelFn: syncRepeatSelectLabel,
    getTaskFormContextFn: (values) => getTaskFormContext(values, state.tasksCache),
    resolveParsedRemindersFn: (existingTask, parsed, values) =>
      resolveParsedTaskReminders(existingTask, parsed, values, {
        now: options.now || new Date(), mergeReminderEntries,
        getSubsectionTemplateReminderDays: resolveSubsectionTemplateReminderDays,
        timeMaps: state.tasksTimeMapsCache || [], settings: state.settingsCache || {}
      }),
    validateTaskFormFn: validateTaskForm,
    resolveTaskOrderFn: (existingTask, parentTask, section, subsection) =>
      resolveTaskOrder(existingTask, parentTask, section, subsection, {
        getContainerKey,
        getNextSubtaskOrder,
        getNextOrder,
        tasksCache: state.tasksCache
      }),
    buildTaskPayloadFn: (values, existingTask, parentTask, isParentTask, order, reminders) =>
      buildTaskActionPayload({
        values,
        existingTask,
        parentTask,
        order,
        reminders,
        repeatSelection: resolveTaskRepeatSelection(
          taskRepeatSelect.value,
          repeatStore.lastRepeatSelection,
          DEFAULT_TASK_REPEAT
        ),
        subtaskScheduleMode: resolveTaskSubtaskScheduleMode(existingTask, isParentTask, {
          taskSubtaskScheduleWrap,
          taskSubtaskScheduleValue: taskSubtaskScheduleSelect?.value,
          resolveSavedSubtaskScheduleMode
        }),
        parseLocalDateInput,
        resolveRepeatAnchor,
        now: options.now || new Date()
      }),
    saveTaskFn: saveTask,
    syncTaskDeadlineRemindersFromBackgroundFn: syncTaskDeadlineRemindersFromBackground,
    applySelectedTemplateSubtasksFn: applySelectedTemplateSubtasks,
    applyTaskAiSuggestionsFn: applyTaskAiSuggestions,
    updateParentTaskDescendantsFn: updateParentTaskDescendants,
    clearScheduleIssueNotificationsFn: clearScheduleIssueNotifications,
    resetTaskFormFn: resetTaskForm,
    maybeAutoSortSubsectionOnAddFn: maybeAutoSortSubsectionOnAdd,
    loadTasksFn: loadTasks,
    requestCreateTaskOverlayCloseFn: requestCreateTaskOverlayClose,
    alertFn: alert
  };
}

export async function handleTaskSubmit(event, options = {}) {
  event.preventDefault();
  const deps = resolveTaskSubmitDependencies(options, getDefaultTaskSubmitDependencies(options));
  let values = deps.getTaskFormValuesFn();
  const selectedTemplateId = values.templateId;
  if (await maybeHandleTemplateSubmit(values)) {return undefined;}
  const parsedTaskValues = resolveParsedTaskSubmitValues(values, {
    taskTitleDatasetLiterals: domRefs.taskTitleInput?.dataset?.titleLiterals,
    parseTitleLiteralListFn: deps.parseTitleLiteralListFn,
    pruneTitleLiteralListFn: deps.pruneTitleLiteralListFn,
    parseTitleDatesFn: deps.parseTitleDatesFn,
    buildParsedTaskFormValuesFn: buildParsedTaskFormValues,
    formatLocalDateInputValue,
    setRepeatFromSelectionFn: deps.setRepeatFromSelectionFn,
    syncRepeatSelectLabelFn: deps.syncRepeatSelectLabelFn
  });
  values = parsedTaskValues.values;
  const parsed = parsedTaskValues.parsed;
  const { parentTask, existingTask, isParentTask } = deps.getTaskFormContextFn(values);
  const reminders = deps.resolveParsedRemindersFn(existingTask, parsed, values);
  const isNewTask = !existingTask;
  const error = deps.validateTaskFormFn(values);
  if (error) {
    deps.alertFn(error);
    return undefined;
  }
  const order = deps.resolveTaskOrderFn(existingTask, parentTask, values.section, values.subsection);
  const updatedTask = deps.buildTaskPayloadFn(
    values,
    existingTask,
    parentTask,
    isParentTask,
    order,
    reminders
  );
  await deps.saveTaskFn(updatedTask);
  deps.syncTaskDeadlineRemindersFromBackgroundFn?.();
  await deps.applySelectedTemplateSubtasksFn(selectedTemplateId, updatedTask);
  await deps.applyTaskAiSuggestionsFn(updatedTask);
  if (isParentTask && existingTask) {
    await deps.updateParentTaskDescendantsFn(values.id, updatedTask);
  }
  deps.clearScheduleIssueNotificationsFn();
  deps.resetTaskFormFn(true);
  if (isNewTask && !updatedTask.subtaskParentId) {
    await deps.maybeAutoSortSubsectionOnAddFn(updatedTask.section, updatedTask.subsection);
  }
  await deps.loadTasksFn();
  deps.requestCreateTaskOverlayCloseFn();
  return updatedTask;
}

export async function updateScheduleSummary(tasks = state.tasksCache, options = {}) {
  const scheduleSummaryEl = options.scheduleSummary || scheduleSummary;
  const counts = getScheduleSummaryCounts(tasks, {
    now: options.now,
    collapsedTasks: state.collapsedTasks,
    schedulingHorizonDays: options.schedulingHorizonDays ?? state.settingsCache?.schedulingHorizonDays
  });
  if (!scheduleSummaryEl) {return counts;}
  scheduleSummaryEl.innerHTML = buildScheduleSummaryMarkup(counts);
  setupScheduleSummaryInteractions(scheduleSummaryEl, {
    navigateToZoomFilterFn: options.navigateToZoomFilterFn
  });
  return counts;
}

export async function handleReschedule(options = {}) {
  const deps = resolveRescheduleDependencies(options, {
    rescheduleButtons,
    scheduleStatus,
    setRescheduleButtonsLoadingFn: setRescheduleButtonsLoading,
    requestRescheduleFn: requestReschedule,
    buildRescheduleStatusMessageFn: buildRescheduleStatusMessage,
    maybeShowRescheduleFallbackNotificationFn: maybeShowRescheduleFallbackNotification,
    enableScheduleIssueNotificationsFn: enableScheduleIssueNotifications,
    maybeNotifyNeedsSchedulingTasksFn: maybeNotifyNeedsSchedulingTasks,
    loadTasksFn: loadTasks,
    applyRescheduleTaskUpdatesFn: applyRescheduleTaskUpdates,
    renderTimeMapsAndTasksFn: renderTimeMapsAndTasks,
    updateScheduleSummaryFn: updateScheduleSummary,
    pendingSettingsSave: state.pendingSettingsSave,
    warnFn: console.warn
  });
  deps.setRescheduleButtonsLoadingFn(deps.rescheduleButtons, true);
  let didReschedule = false;
  let response = null;
  if (deps.scheduleStatus) {
    deps.scheduleStatus.textContent = "Scheduling...";
  }
  try {
    if (deps.pendingSettingsSave) {
      await deps.pendingSettingsSave.catch((error) => {
        deps.warnFn("Failed to save settings before scheduling.", error);
      });
    }
    response = await deps.requestRescheduleFn();
    if (!response?.ok) {
      throw new Error(response?.error || "Scheduling failed");
    }
    if (deps.scheduleStatus) {
      deps.scheduleStatus.textContent = deps.buildRescheduleStatusMessageFn(response);
    }
    deps.maybeShowRescheduleFallbackNotificationFn(response);
    deps.enableScheduleIssueNotificationsFn();
    didReschedule = true;
  } catch (error) {
    if (deps.scheduleStatus) {
      deps.scheduleStatus.textContent = `Error: ${error.message}`;
    }
  } finally {
    deps.setRescheduleButtonsLoadingFn(deps.rescheduleButtons, false);
    const tasks = await refreshTasksAfterReschedule({ deps, didReschedule, response });
    const counts = await deps.updateScheduleSummaryFn(tasks);
    if (didReschedule) {
      deps.maybeNotifyNeedsSchedulingTasksFn(counts?.unscheduledTasks || [], { allTasks: tasks, settings: state.settingsCache });
    }
  }
}

function handleTasksUpdated() {
  clearScheduleIssueNotifications();
  queueTasksUpdatedRefresh(loadTasks, updateScheduleSummary, {
    shouldDefer: () => Boolean(state.draggingTaskId)
  });
}

let tasksUpdatedCleanup = null;

function initTasksUpdatedListener() {
  if (tasksUpdatedCleanup) {return;}
  window.addEventListener("skedpal:tasks-updated", handleTasksUpdated);
  tasksUpdatedCleanup = () => {
    window.removeEventListener("skedpal:tasks-updated", handleTasksUpdated);
    cancelQueuedTasksUpdatedRefresh();
  };
}

export function initTasksUpdatedListenerForTest() {
  initTasksUpdatedListener();
}

export function cleanupTasksUpdatedListener() {
  if (!tasksUpdatedCleanup) {return;}
  tasksUpdatedCleanup();
  tasksUpdatedCleanup = null;
}

initTasksUpdatedListener();
