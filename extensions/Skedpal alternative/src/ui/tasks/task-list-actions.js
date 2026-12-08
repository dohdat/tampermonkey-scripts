import { saveTask, saveSettings } from "../../data/db.js";
import {
  TASK_NOTES_INTERACTION_SELECTOR,
  TASK_REPEAT_NONE,
  TASK_STATUS_COMPLETED,
  TASK_STATUS_UNSCHEDULED
} from "../constants.js";
import { state } from "../state/page-state.js";
import { getTaskAndDescendants } from "../utils.js";
import { showUndoBanner } from "../notifications.js";
import { getNextFavoriteOrder } from "../favorites.js";
import { renderFavoriteShortcuts } from "../sections-favorites.js";
import { computeSubsectionTreePrioritySortUpdates } from "./tasks.js";
import { handleAddSubsection, openSubsectionModal } from "../sections.js";
import { navigateToZoomFilter, setZoomFilter } from "../navigation.js";
import {
  openRepeatCompleteModal,
  loadTasks,
  renderTimeMapsAndTasks,
  startTaskInSection,
  startSubtaskFromTask,
  openTaskEditById,
  duplicateTaskWithChildren,
  viewTaskOnCalendar
} from "./tasks-actions.js";
import { openTaskCompletionModal } from "./task-completion-modal-action.js";
import { hasReminderAction, handleReminderAction, parseTaskReminderAction } from "./task-list-reminder-actions.js";
import { addQuickTaskReminder, editQuickTaskReminder } from "./task-quick-reminder.js";
import { handleAddTaskRowClick } from "./task-add-row.js";
import { computeSingleExpandedCollapsedSet } from "./task-collapse-utils.js";
import { applyCollapsedTaskDomState } from "./task-collapse-dom.js";
import { applyTaskDetailsDomState } from "./task-details-dom.js";
import { runTaskDetailCleanup } from "./task-card-details-panel.js";
import { applyFutureStartCollapseDomState } from "./task-future-start-collapse-dom.js";
import {
  closeTaskActionMenus,
  handleTaskMenuPanelToggle,
  handleTaskMenuToggle
} from "./task-list-menu.js";
import {
  applyTaskMenuDurationUpdate,
  applyTaskMenuDeadlineUpdate,
  applyTaskMenuGrammarFix,
  applyTaskMenuMinBlockUpdate,
  applyTaskMenuMoveUpdate,
  applyTaskMenuPriorityUpdate,
  applyTaskMenuStartFromUpdate
} from "./task-menu-action-updates.js";
import { handleTaskMenuMoveSearchInput } from "./task-menu-move-search.js";
import { handleTaskMenuDatePickerAction } from "./task-menu-date-picker.js";
import { handleTaskHoldMenuAction } from "./subsection-hold-date-picker.js";
import { reviewTaskOrganizationScope } from "../settings-task-organization.js";
import { playTaskCompletionSound } from "../task-completion-sound.js";
import { persistGoogleCalendarTaskStateSettings } from "../google-calendar-task-completion-settings.js";
import { openTaskImageViewer } from "./task-image-viewer.js";
import { deleteTaskWithUndo } from "./task-delete-actions.js";
import {
  triggerTaskCompletionFeedback,
  waitForTaskCompletionFeedback
} from "./task-completion-feedback.js";
import { buildTaskActivityMessage } from "./task-activity-message.js";
import { createTaskCompletionUndo } from "./task-completion-undo.js";
import { handleSubsectionCollapseAction } from "./task-subsection-disclosure.js";
import { handleSectionSubsectionActions } from "./task-list-section-actions.js";
export { handleTaskTitleClick, handleTaskTitleDoubleClick } from "./task-inline-edit.js";

function formatTaskCountLabel(count, action) {
  const taskCount = Math.max(1, Number(count) || 1);
  return `${taskCount} task${taskCount === 1 ? "" : "s"} ${action}`;
}

function toggleSetEntry(set, value) {
  if (set.has(value)) {
    set.delete(value);
  } else {
    set.add(value);
  }
}

function persistCollapsedState(key, set) {
  state.settingsCache = {
    ...state.settingsCache,
    [key]: Array.from(set)
  };
  const promise = saveSettings(state.settingsCache);
  state.pendingSettingsSave = promise;
  promise.finally(() => {
    if (state.pendingSettingsSave === promise) {
      state.pendingSettingsSave = null;
    }
  });
}

function isInteractiveTarget(target) {
  if (!(target instanceof HTMLElement)) {return false;}
  if (target.isContentEditable) {return true;}
  return Boolean(target.closest(`${TASK_NOTES_INTERACTION_SELECTOR},button, a, input, textarea, select`));
}
function getZoomFilterForTaskCard(card) {
  const taskId = card?.dataset?.taskId || "";
  if (!taskId) {return null;}
  return {
    type: "task",
    taskId,
    sectionId: card.dataset.sectionId || "",
    subsectionId: card.dataset.subsectionId || ""
  };
}
function shouldIgnoreContainerZoom(target) {
  if (!(target instanceof HTMLElement)) {return true;}
  if (target.closest?.('[data-test-skedpal="task-title"]')) {return true;}
  return isInteractiveTarget(target);
}
function tryZoomTaskContainer(target) {
  const taskCard = target.closest?.('[data-test-skedpal="task-card"]');
  if (!taskCard) {return false;}
  const filter = getZoomFilterForTaskCard(taskCard);
  if (filter) {setZoomFilter(filter);}
  return true;
}
function tryZoomSubsectionContainer(target) {
  const subsectionCard = target.closest?.("[data-subsection-card]");
  if (!subsectionCard) {return false;}
  const subsectionId = subsectionCard.dataset.subsectionCard || "";
  if (!subsectionId) {return true;}
  const sectionId =
    subsectionCard.closest?.("[data-section-card]")?.dataset?.sectionCard || "";
  setZoomFilter({ type: "subsection", sectionId, subsectionId });
  return true;
}
function tryZoomSectionContainer(target) {
  const sectionCard = target.closest?.("[data-section-card]");
  if (!sectionCard) {return false;}
  const sectionId = sectionCard.dataset.sectionCard ?? "";
  setZoomFilter({ type: "section", sectionId });
  return true;
}

export function handleTaskContainerDoubleClick(event) {
  const target = event.target;
  if (shouldIgnoreContainerZoom(target)) {return;}
  if (tryZoomTaskContainer(target)) {return;}
  if (tryZoomSubsectionContainer(target)) {return;}
  tryZoomSectionContainer(target);
}
function collapseTaskDetails(taskId) {
  if (!taskId) {return;}
  if (!state.expandedTaskDetails.has(taskId)) {return;}
  runTaskDetailCleanup(taskId);
  state.expandedTaskDetails.delete(taskId);
}

function collapseOtherTaskDetails(taskId) {
  Array.from(state.expandedTaskDetails).forEach((id) => {
    if (id !== taskId) {
      collapseTaskDetails(id);
    }
  });
}
function parseTaskListClick(btn) {
  return {
    taskMenuToggleId: btn.dataset.taskMenuToggle,
    completeTaskId: btn.dataset.completeTask,
    addSection: btn.dataset.addSection,
    addSubsectionFor: btn.dataset.addSubsection,
    toggleSubsectionFor: btn.dataset.toggleSubsection,
    addSubsectionTaskTarget: btn.dataset.addSubsectionTarget,
    zoomSectionId: btn.dataset.zoomSection,
    zoomSubsectionId: btn.dataset.zoomSubsection,
    zoomTaskId: btn.dataset.zoomTask,
    hasZoomSubAttr: btn.getAttribute("data-zoom-subsection") !== null,
    viewCalendarTaskId: btn.dataset.viewCalendarTask,
    addChildSubsectionId: btn.dataset.addChildSubsection,
    addChildSectionId: btn.dataset.sectionId,
    submitChildSubsectionId: btn.dataset.submitChildSubsection,
    editSectionId: btn.dataset.editSection,
    favoriteSectionId: btn.dataset.favoriteSection,
    removeSectionId: btn.dataset.removeSection,
    editSubsectionId: btn.dataset.editSubsection,
    favoriteSubsectionId: btn.dataset.favoriteSubsection,
    holdSubsectionId: btn.dataset.holdSubsection,
    holdActive: btn.dataset.holdActive,
    holdInherited: btn.dataset.holdInherited,
    holdSourceSubsectionId: btn.dataset.holdSourceSubsection,
    holdUntil: btn.dataset.holdUntil,
    removeSubsectionId: btn.dataset.removeSubsection,
    parentSectionId: btn.dataset.parentSection,
    sortSubsectionPriorityId: btn.dataset.sortSubsectionPriority,
    reviewSectionOrganizationId: btn.dataset.reviewSectionOrganization,
    editId: btn.dataset.edit,
    taskMenuPanelToggleId: btn.dataset.taskMenuPanelToggle,
    viewCalendarStart: btn.dataset.viewCalendarStart,
    viewCalendarOccurrenceId: btn.dataset.viewCalendarOccurrenceId,
    setTaskPriorityId: btn.dataset.setTaskPriority,
    priorityValue: btn.dataset.priorityValue,
    setTaskDurationId: btn.dataset.setTaskDuration,
    durationValue: btn.dataset.durationValue,
    setTaskMinBlockId: btn.dataset.setTaskMinBlock,
    minBlockValue: btn.dataset.minBlockValue,
    openTaskDurationEditorId: btn.dataset.openTaskDurationEditor,
    openTaskMinBlockEditorId: btn.dataset.openTaskMinBlockEditor,
    setTaskStartFromId: btn.dataset.setTaskStartFrom,
    startFromValue: btn.dataset.startFromValue,
    setTaskDeadlineId: btn.dataset.setTaskDeadline,
    deadlineValue: btn.dataset.deadlineValue,
    openTaskStartFromPickerId: btn.dataset.openTaskStartFromPicker,
    openTaskDeadlinePickerId: btn.dataset.openTaskDeadlinePicker,
    setTaskHoldId: btn.dataset.setTaskHold,
    taskHoldActive: btn.dataset.taskHoldActive,
    taskHoldUntil: btn.dataset.taskHoldUntil,
    setTaskMoveId: btn.dataset.setTaskMove,
    moveValue: btn.dataset.moveValue,
    deleteId: btn.dataset.delete,
    duplicateTaskId: btn.dataset.duplicateTask,
    favoriteTaskId: btn.dataset.favoriteTask,
    openCompletionModalTaskId: btn.dataset.openCompletionModal,
    ...parseTaskReminderAction(btn.dataset),
    addSubtaskId: btn.dataset.addSubtask,
    viewTaskAttachmentsId: btn.dataset.viewTaskAttachments,
    toggleTaskDetailsId: btn.dataset.toggleTaskDetails,
    toggleTaskCollapseId: btn.dataset.toggleTaskCollapse,
    toggleFutureStartCollapseId: btn.dataset.toggleFutureStartCollapse,
    addTaskRow: btn.dataset.addTaskRow
  };
}

async function handleTaskComplete(completeTaskId, completeBtn = null) {
  const affected = getTaskAndDescendants(completeTaskId, state.tasksCache);
  const target = affected[0];
  if (!target) {return;}
  if (target.repeat && target.repeat.type !== TASK_REPEAT_NONE && !target.completed) {
    openRepeatCompleteModal(target);
    return;
  }
  const snapshots = affected.map((t) => JSON.parse(JSON.stringify(t)));
  const completed = !target.completed;
  const timestamp = completed ? new Date().toISOString() : null;
  const updates = snapshots.map((t) => {
    let updatedStatus = t.scheduleStatus || TASK_STATUS_UNSCHEDULED;
    if (completed && t.scheduleStatus !== TASK_STATUS_COMPLETED) {
      updatedStatus = TASK_STATUS_COMPLETED;
    } else if (!completed && t.scheduleStatus === TASK_STATUS_COMPLETED) {
      updatedStatus = TASK_STATUS_UNSCHEDULED;
    }
    return {
      ...t,
      completed,
      completedAt: timestamp,
      scheduleStatus: updatedStatus
    };
  });
  if (completed) {
    const shouldHoldForFeedback = triggerTaskCompletionFeedback(completeBtn);
    void playTaskCompletionSound();
    await waitForTaskCompletionFeedback(shouldHoldForFeedback);
  }
  await Promise.all(updates.map((t) => saveTask(t)));
  await persistGoogleCalendarTaskStateSettings(updates);
  const refreshTasks = () => loadTasks({ preserveNotes: true });
  await refreshTasks();
  const { undo, activityUndoAction } = createTaskCompletionUndo(snapshots, updates, {
    refreshTasks,
    syncCalendarState: true
  });
  showUndoBanner(
    formatTaskCountLabel(1, completed ? "completed" : "reopened"),
    undo,
    {
      activityMessage: buildTaskActivityMessage(target, completed ? "Completed" : "Reopened"),
      activityUndoAction
    }
  );
}

function handleZoomAction(action, deferRender) {
  const handlers = [
    {
      when: action.zoomTaskId !== undefined,
      run: () =>
        navigateToZoomFilter({
          type: "task",
          taskId: action.zoomTaskId,
          sectionId: action.zoomSectionId || "",
          subsectionId: action.zoomSubsectionId || ""
        }, { deferRender })
    },
    {
      when: action.hasZoomSubAttr && action.zoomSubsectionId !== "",
      run: () =>
        navigateToZoomFilter({
          type: "subsection",
          sectionId: action.zoomSectionId || "",
          subsectionId: action.zoomSubsectionId || ""
        })
    },
    {
      when: action.zoomSectionId !== undefined && action.hasZoomSubAttr,
      run: () => navigateToZoomFilter({ type: "section", sectionId: action.zoomSectionId || "" })
    }
  ];
  const match = handlers.find((handler) => handler.when);
  if (!match) {return false;}
  match.run();
  return true;
}
async function handleChildSubsectionSubmit(btn, submitChildSubsectionId) {
  const card = btn.closest(`[data-subsection-card="${submitChildSubsectionId}"]`);
  const form = card?.querySelector(`[data-child-subsection-form="${submitChildSubsectionId}"]`);
  const input = card?.querySelector(`[data-child-subsection-input="${submitChildSubsectionId}"]`);
  const value = input?.value?.trim();
  if (!value) {return;}
  const parentSection = btn.dataset.parentSection || "";
  await handleAddSubsection(parentSection, value, submitChildSubsectionId);
  input.value = "";
  form?.classList.add("hidden");
}

async function sortSubsectionTasksByPriority(sectionId, subsectionId) {
  if (!sectionId || !subsectionId) {return false;}
  const { updates, changed } = computeSubsectionTreePrioritySortUpdates(
    state.tasksCache,
    sectionId,
    subsectionId,
    state.settingsCache?.subsections?.[sectionId] || []
  );
  if (!changed) {return false;}
  await Promise.all(updates.map((task) => saveTask(task)));
  await loadTasks();
  return true;
}

export async function toggleTaskFavorite(taskId) {
  const task = (state.tasksCache || []).find((candidate) => candidate.id === taskId);
  if (!task) {return false;}
  const favorite = !task.favorite;
  const updatedTask = {
    ...task,
    favorite,
    favoriteOrder: favorite
      ? task.favoriteOrder || getNextFavoriteOrder(state.settingsCache, state.tasksCache || [])
      : null
  };
  state.tasksCache = (state.tasksCache || []).map((candidate) =>
    candidate.id === taskId ? updatedTask : candidate
  );
  await saveTask(updatedTask);
  renderFavoriteShortcuts();
  await loadTasks();
  return true;
}

async function handleSubsectionSortAction(action) {
  if (action.sortSubsectionPriorityId === undefined) {return false;}
  return sortSubsectionTasksByPriority(
    action.parentSectionId || "",
    action.sortSubsectionPriorityId || ""
  );
}

async function handleTaskOrganizationReviewAction(action, btn) {
  if (action.reviewSectionOrganizationId !== undefined) {
    await reviewTaskOrganizationScope({
      sectionId: action.reviewSectionOrganizationId || "",
      button: btn
    });
    return true;
  }
  return false;
}

function handleCollapseActions(btn, action) {
  if (btn.dataset.toggleSubsectionCollapse !== undefined) {
    return handleSubsectionCollapseAction({
      btn,
      state,
      toggleSetEntry,
      persistCollapsedState,
      renderTimeMapsAndTasks
    });
  }
  const handlers = [
    {
      when: btn.dataset.toggleSectionCollapse !== undefined,
      run: () => {
        toggleSetEntry(state.collapsedSections, btn.dataset.toggleSectionCollapse || "");
        persistCollapsedState("collapsedSections", state.collapsedSections);
      }
    },
    {
      when: action.toggleTaskDetailsId !== undefined,
      run: () => {
        const taskId = action.toggleTaskDetailsId;
        if (!taskId) {return;}
        if (state.expandedTaskDetails.has(taskId)) {
          collapseTaskDetails(taskId);
          return;
        }
        collapseOtherTaskDetails(taskId);
        state.expandedTaskDetails.add(taskId);
      }
    },
    {
      when: action.toggleTaskCollapseId !== undefined,
      run: () => {
        state.collapsedTasks = computeSingleExpandedCollapsedSet(
          state.collapsedTasks,
          action.toggleTaskCollapseId,
          state.tasksCache
        );
        persistCollapsedState("collapsedTasks", state.collapsedTasks);
        applyCollapsedTaskDomState(state);
      }
    },
    {
      when: action.toggleFutureStartCollapseId !== undefined,
      run: () => {
        toggleSetEntry(
          state.collapsedFutureTaskZones,
          action.toggleFutureStartCollapseId || ""
        );
        persistCollapsedState(
          "collapsedFutureTaskZones",
          state.collapsedFutureTaskZones
        );
        applyFutureStartCollapseDomState(state, action.toggleFutureStartCollapseId || "");
      }
    }
  ];
  const match = handlers.find((handler) => handler.when);
  if (!match) {return false;}
  match.run();
  if (
    action.toggleTaskDetailsId !== undefined ||
    action.toggleTaskCollapseId !== undefined ||
    action.toggleFutureStartCollapseId !== undefined
  ) {
    if (action.toggleTaskDetailsId !== undefined) {
      applyTaskDetailsDomState(state);
    }
    return true;
  }
  renderTimeMapsAndTasks(state.tasksTimeMapsCache);
  return true;
}

function handleTaskEditAction(action, options = {}) {
  const editTargets = [
    { taskId: action.editId, focusTarget: "" },
    { taskId: action.openTaskDurationEditorId, focusTarget: "duration" },
    { taskId: action.openTaskMinBlockEditorId, focusTarget: "minBlock" }
  ];
  const target = editTargets.find((item) => Boolean(item.taskId));
  if (!target) {return false;}
  // Menu items are removed on close. Let the modal stack remember the stable task row.
  const menu = options.triggerElement?.closest?.("#task-list [data-task-menu]");
  openTaskEditById(target.taskId, {
    switchView: options.switchView !== false,
    returnFocus: menu?.closest?.('[data-test-skedpal="task-card"]'),
    ...(target.focusTarget ? { focusTarget: target.focusTarget } : {})
  });
  return true;
}

async function handleTaskActions(action, options = {}) {
  const handlers = [
    {
      when: action.addSection !== undefined,
      run: () => startTaskInSection(action.addSection, action.addSubsectionTaskTarget || "")
    },
    {
      when: action.toggleSubsectionFor !== undefined || action.addSubsectionFor !== undefined,
      run: () => openSubsectionModal(action.toggleSubsectionFor || action.addSubsectionFor, "")
    },
    { when: Boolean(action.editId || action.openTaskDurationEditorId || action.openTaskMinBlockEditorId), run: () => handleTaskEditAction(action, options) },
    { when: Boolean(action.setTaskPriorityId), run: () => applyTaskMenuPriorityUpdate(action.setTaskPriorityId, action.priorityValue) },
    { when: Boolean(action.setTaskDurationId), run: () => applyTaskMenuDurationUpdate(action.setTaskDurationId, action.durationValue) },
    {
      when: Boolean(action.setTaskMinBlockId),
      run: () =>
        applyTaskMenuMinBlockUpdate(action.setTaskMinBlockId, action.minBlockValue)
    },
    { when: Boolean(action.setTaskStartFromId), run: () => applyTaskMenuStartFromUpdate(action.setTaskStartFromId, action.startFromValue) },
    { when: Boolean(action.setTaskDeadlineId), run: () => applyTaskMenuDeadlineUpdate(action.setTaskDeadlineId, action.deadlineValue) },
    {
      when: Boolean(action.openTaskStartFromPickerId || action.openTaskDeadlinePickerId || action.openTaskReminderPickerId),
      run: () => handleTaskMenuDatePickerAction(action, {
        tasks: state.tasksCache,
        closeTaskActionMenusFn: closeTaskActionMenus,
        applyStartFromUpdateFn: applyTaskMenuStartFromUpdate,
        applyDeadlineUpdateFn: applyTaskMenuDeadlineUpdate,
        applyReminderDateFn: addQuickTaskReminder,
        applyReminderEditFn: editQuickTaskReminder
      })
    },
    { when: Boolean(action.setTaskHoldId), run: () => handleTaskHoldMenuAction(action) },
    {
      when: Boolean(action.setTaskMoveId),
      run: () =>
        applyTaskMenuMoveUpdate(action.setTaskMoveId, action.moveValue, {
          showUndoBannerFn: showUndoBanner
        })
    },
    {
      when: Boolean(action.viewCalendarTaskId),
      run: () => viewTaskOnCalendar(action.viewCalendarTaskId, {
        scheduledStart: action.viewCalendarStart || "",
        occurrenceId: action.viewCalendarOccurrenceId || ""
      })
    },
    {
      when: Boolean(action.duplicateTaskId),
      run: () => duplicateTaskWithChildren(action.duplicateTaskId)
    },
    {
      when: Boolean(action.favoriteTaskId),
      run: () => toggleTaskFavorite(action.favoriteTaskId)
    },
    {
      when: Boolean(action.openCompletionModalTaskId),
      run: () => openTaskCompletionModal(action.openCompletionModalTaskId)
    },
    {
      when: hasReminderAction(action),
      run: () => handleReminderAction(action, { ...options, closeTaskActionMenusFn: closeTaskActionMenus })
    },
    {
      when: Boolean(action.viewTaskAttachmentsId),
      run: () => openTaskImageViewer(action.viewTaskAttachmentsId, options.triggerElement)
    },
    {
      when: action.addSubtaskId !== undefined,
      run: () => handleAddSubtaskAction(action.addSubtaskId, options)
    },
    {
      when: Boolean(action.deleteId),
      run: () => deleteTaskWithUndo(action.deleteId)
    }
  ];
  const match = handlers.find((handler) => handler.when);
  if (!match) {return false;}
  await match.run();
  return true;
}
function handleAddSubtaskAction(taskId, options = {}) {
  const parentTask = state.tasksCache.find((t) => t.id === taskId);
  if (parentTask) {
    startSubtaskFromTask(parentTask, { switchView: options.switchView !== false });
  }
}

async function handleCompleteAction(action, btn) {
  if (action.completeTaskId === undefined) {return false;}
  await handleTaskComplete(action.completeTaskId, btn);
  closeTaskActionMenus();
  return true;
}

function handleZoomActionWithClose(action, deferRender) {
  const handled = handleZoomAction(action, deferRender);
  if (handled) {
    closeTaskActionMenus();
  }
  return handled;
}

async function handleChildSubsectionActions(action, btn) {
  if (action.addChildSubsectionId !== undefined) {
    const sectionId = action.addChildSectionId || "";
    openSubsectionModal(sectionId, action.addChildSubsectionId);
    return true;
  }
  if (action.submitChildSubsectionId !== undefined) {
    await handleChildSubsectionSubmit(btn, action.submitChildSubsectionId);
    return true;
  }
  return false;
}

async function handleTaskActionsWithClose(action, options = {}) {
  const handled = await handleTaskActions(action, options);
  if (handled && !action.deleteReminderTaskId) {
    closeTaskActionMenus();
  }
  return handled;
}

export async function handleTaskListClick(event, options = {}) {
  const { target } = event;
  const btn = target.closest?.("[data-view-task-attachments]") || target.closest?.("button");
  if (!btn) {return false;}
  if (btn.dataset.fixTaskGrammar) {
    closeTaskActionMenus();
    return applyTaskMenuGrammarFix(btn.dataset.fixTaskGrammar).then(() => true);
  }
  const action = parseTaskListClick(btn);
  const handlers = [
    () => handleAddTaskRowClick(btn),
    () => handleTaskMenuToggle(action, btn),
    () => handleTaskMenuPanelToggle(action, btn),
    () => handleCompleteAction(action, btn),
    () => handleZoomActionWithClose(action, options.deferZoomRender),
    () => handleChildSubsectionActions(action, btn),
    () => handleTaskOrganizationReviewAction(action, btn),
    () => handleSectionSubsectionActions(action),
    () => handleSubsectionSortAction(action),
    () => handleCollapseActions(btn, action),
    () => handleTaskActionsWithClose(action, { ...options, event, triggerElement: btn })
  ];
  for (const handler of handlers) {
    const handled = await handler();
    if (handled) {return true;}
  }
  return false;
}

export function handleTaskListInput(event) {
  return handleTaskMenuMoveSearchInput(event);
}
