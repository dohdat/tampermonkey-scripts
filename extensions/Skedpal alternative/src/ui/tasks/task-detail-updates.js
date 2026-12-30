import { saveTask, saveTasks } from "../../data/db.js";
import { TASK_CACHE_UPDATED_EVENT } from "../constants.js";
import { syncCalendarEventChecklistTitle } from "../calendar-event-title.js";
import { getInheritedSubtaskFields, getTaskAndDescendants } from "../utils.js";
import { state } from "../state/page-state.js";
import { renderFavoriteShortcuts } from "../sections-favorites.js";
import { isTrackedRepeatTask } from "../repeat-summary.js";
import { markTasksViewNeedsRender } from "./task-view-signature.js";
import { computeFutureStartPrioritySortUpdates, computeSubsectionPrioritySortUpdates } from "./task-priority-sort.js";
import { isTaskStartingInFuture } from "./task-future-start.js";
import { clampMinBlockToDuration } from "./task-duration-rules.js";
import { buildTaskNotesButton, updateTaskNotesButtonState } from "./task-notes-button.js";
import { syncTaskAttachmentsButton } from "./task-attachments-button.js";
import { preserveOrClearTaskSchedule } from "./task-schedule-preservation.js";
import { setTaskNotesForRepeatOccurrence } from "./task-repeat-checklist.js";
import {
  buildTaskChecklistTitleFields,
  getTaskChecklistCompletionState,
  getTaskChecklistTitleText,
  getTaskNotesTitleDisplayTask,
  hasTaskNonChecklistNotes,
  isTaskChecklistTitleEnabled,
  syncTaskChecklistTitleIndicator
} from "./task-checklist-title.js";

function emitTaskCacheUpdated(detail) {
  if (typeof globalThis.window?.dispatchEvent !== "function") {return;}
  const event = typeof CustomEvent === "function"
    ? new CustomEvent(TASK_CACHE_UPDATED_EVENT, { detail })
    : { type: TASK_CACHE_UPDATED_EVENT, detail };
  globalThis.window.dispatchEvent(event);
}

function didTaskPriorityChange(task, updates, updatedTask) {
  if (!updates || !Object.prototype.hasOwnProperty.call(updates, "priority")) {return false;}
  const previousPriority = Number(task?.priority);
  const nextPriority = Number(updatedTask?.priority);
  if (!Number.isFinite(nextPriority)) {return false;}
  return nextPriority !== previousPriority;
}

function getTaskDetailSortUpdates(task, updates, updatedTask, tasks) {
  const { section = "", subsection = "" } = updatedTask;
  if (didTaskPriorityChange(task, updates, updatedTask)) {
    return computeSubsectionPrioritySortUpdates(tasks, section, subsection).updates;
  }
  const now = new Date();
  if (!isTaskStartingInFuture(task, now) && isTaskStartingInFuture(updatedTask, now)) {
    return computeFutureStartPrioritySortUpdates(tasks, section, subsection, now);
  }
  return [];
}

function getRenderedTaskCards(taskId) {
  if (!taskId || typeof document?.querySelectorAll !== "function") {return [];}
  return [...document.querySelectorAll('[data-test-skedpal="task-card"], [data-task-id]')]
    .filter((card) => card?.dataset?.taskId === taskId);
}

export function syncTaskNotesSummaryButtons(task) {
  const taskId = task.id;
  const hasNotes = hasTaskNonChecklistNotes(getTaskNotesTitleDisplayTask(task).notes);
  getRenderedTaskCards(taskId).forEach((taskCard) => {
    syncTaskAttachmentsButton(taskCard.querySelector?.('[data-test-skedpal="task-title-actions"]'), task);
    const detailsOpen = taskCard.dataset.globalSearchTaskCard
      ? Boolean(taskCard.querySelector?.('[data-test-skedpal="task-details"]'))
      : state.expandedTaskDetails?.has?.(taskId) === true;
    const existingButton = taskCard.querySelector?.('[data-test-skedpal="task-notes-btn"]');
    if (!hasNotes) {
      existingButton?.remove?.();
    } else if (existingButton) {
      updateTaskNotesButtonState(existingButton, detailsOpen);
    } else {
      const titleWrap = taskCard.querySelector?.('[data-test-skedpal="task-title-wrap"]');
      titleWrap?.appendChild(buildTaskNotesButton(taskId, detailsOpen));
    }
  });
}

export function syncTaskChecklistTitle(task) {
  if (!task) {return;}
  const displayTask = getTaskNotesTitleDisplayTask(task);
  getRenderedTaskCards(task?.id || "").forEach((taskCard) => {
    const title = taskCard?.querySelector?.('[data-test-skedpal="task-title"]') || null;
    if (!title) {return;}
    syncTaskChecklistTitleIndicator(title, displayTask);
    title.setAttribute("data-skedpal-tooltip", getTaskChecklistTitleText(displayTask));
  });
}

export function syncCalendarChecklistTitles(task) {
  if (!task?.id || typeof document?.querySelectorAll !== "function") {return;}
  document.querySelectorAll('[data-test-skedpal="calendar-event"]').forEach((eventBlock) => {
    syncCalendarEventChecklistTitle(eventBlock, task);
  });
}

export function syncTaskChecklistCompletionControl(task) {
  const { disabled, tooltip } = getTaskChecklistCompletionState(task);
  getRenderedTaskCards(task?.id || "").forEach((taskCard) => {
    const completeButton = taskCard?.querySelector?.('[data-test-skedpal="task-complete-btn"]') || null;
    if (!completeButton) {return;}
    completeButton.disabled = disabled;
    completeButton.setAttribute("aria-disabled", disabled ? "true" : "false");
    completeButton.setAttribute("aria-label", tooltip);
    completeButton.setAttribute("data-skedpal-tooltip", tooltip);
  });
}

function buildTaskNotesDraft(task, notes, occurrence, titleEnabled = isTaskChecklistTitleEnabled(task)) {
  return {
    ...setTaskNotesForRepeatOccurrence(task, notes, occurrence),
    ...buildTaskChecklistTitleFields(titleEnabled)
  };
}

export function previewTaskNotesDraft(task, notes, { deferTitleUpdates = false, occurrence } = {}) {
  if (!task) {return;}
  const cachedTask = state.tasksCache?.find?.((entry) => entry?.id === task.id);
  const titleEnabled = isTaskChecklistTitleEnabled(cachedTask || task);
  Object.assign(task, buildTaskNotesDraft(task, notes, occurrence, titleEnabled));
  if (cachedTask && cachedTask !== task) {
    Object.assign(cachedTask, buildTaskNotesDraft(cachedTask, notes, occurrence, titleEnabled));
  }
  syncTaskChecklistCompletionControl(task);
  if (deferTitleUpdates) {return;}
  syncTaskChecklistTitle(task);
  syncCalendarChecklistTitles(task);
}

export async function updateTaskDetailField(task, updates) {
  if (!task) {return;}
  const updatedTask = preserveOrClearTaskSchedule(
    task,
    clampMinBlockToDuration({ ...task, ...updates })
  );
  const cachedUpdates = [updatedTask];
  const hasChildren = Array.isArray(state.tasksCache) &&
    state.tasksCache.some((entry) => entry?.subtaskParentId === task.id);
  if (hasChildren) {
    const descendants = getTaskAndDescendants(task.id, state.tasksCache).slice(1);
    if (descendants.length) {
      const inherited = getInheritedSubtaskFields(updatedTask);
      const updatedDescendants = descendants.map((child) =>
        preserveOrClearTaskSchedule(child, { ...child, ...inherited })
      );
      cachedUpdates.push(...updatedDescendants);
    }
  }
  const nextCache = mergeTasksIntoCache(state.tasksCache, cachedUpdates);
  const sortUpdates = getTaskDetailSortUpdates(task, updates, updatedTask, nextCache);
  await saveTaskDetailChanges(mergeTasksIntoCache(cachedUpdates, sortUpdates));
}

export async function updateTaskChecklistTitleSetting(task, enabled, onChange) {
  const cachedTask = state.tasksCache?.find?.((entry) => entry?.id === task.id);
  const previous = {
    checklistTitleEnabled: task.checklistTitleEnabled,
    checklistTitleOptOut: task.checklistTitleOptOut
  };
  const updates = buildTaskChecklistTitleFields(enabled);
  Object.assign(task, updates);
  onChange?.();
  try {
    await updateTaskDetailField(cachedTask || task, updates);
  } catch (error) {
    Object.assign(task, previous);
    onChange?.();
    throw error;
  }
}

export async function updateTaskTitles(updates, onPersist) {
  await saveTaskDetailChanges(updates.map(({ task, title }) => ({ ...task, title })), onPersist);
}

export async function updateTaskTimeMapTitleOverrides(task, timeMapOverrides) {
  await saveTaskDetailChanges([{ ...task, timeMapOverrides }]);
}

export async function setTaskStreakPinned(taskId, pinned) {
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!isTrackedRepeatTask(task) || Boolean(task.streakPinned) === pinned) {return;}
  await saveTaskDetailChanges([{ ...task, streakPinned: pinned }]);
}

async function saveTaskDetailChanges(tasks, onPersist) {
  await saveTasks(tasks);
  state.tasksCache = mergeTasksIntoCache(state.tasksCache, tasks);
  onPersist?.();
  renderFavoriteShortcuts();
  await refreshTaskViewsFromCache();
  emitTaskCacheUpdated();
}

export async function updateTaskNotesDraft(task, notes, { shouldDeferTitleUpdates, occurrence } = {}) {
  if (!task) {return;}
  const cachedTask = state.tasksCache?.find?.((entry) => entry?.id === task.id);
  const updatedTask = buildTaskNotesDraft(cachedTask || task, notes, occurrence);
  await saveTask(updatedTask);
  state.tasksCache = mergeTasksIntoCache(state.tasksCache, [updatedTask]);
  Object.assign(task, updatedTask);
  syncTaskNotesSummaryButtons(updatedTask);
  syncTaskChecklistCompletionControl(updatedTask);
  if (!shouldDeferTitleUpdates?.()) {
    syncTaskChecklistTitle(updatedTask);
    await refreshCalendarViewFromCache();
  }
  emitTaskCacheUpdated({ notesTaskId: task.id });
}

function mergeTasksIntoCache(cache, updates) {
  const current = Array.isArray(cache) ? cache : [];
  const nextUpdates = Array.isArray(updates) ? updates.filter((item) => item?.id) : [];
  if (!nextUpdates.length) {return current;}
  const updateById = new Map(nextUpdates.map((item) => [item.id, item]));
  const nextCache = current.map((entry) => updateById.get(entry.id) || entry);
  const existingIds = new Set(current.map((entry) => entry.id));
  nextUpdates.forEach((item) => {
    if (!existingIds.has(item.id)) {
      nextCache.push(item);
    }
  });
  return nextCache;
}

function hasMountedTaskViews() {
  if (typeof document === "undefined" || typeof document.getElementById !== "function") {
    return false;
  }
  return Boolean(
    document.getElementById("task-list") ||
      document.getElementById("today-list") ||
      document.getElementById("calendar-grid") ||
      document.getElementById("report-list") ||
      document.getElementById("nav-breadcrumb")
  );
}

function syncTaskListView(domRefs, renderTasks, renderBreadcrumb, timeMaps) {
  const isTasksActive = domRefs.appShell?.dataset?.activeView === "tasks";
  if (domRefs.taskList && isTasksActive) {
    renderTasks(state.tasksCache, timeMaps);
    renderBreadcrumb();
    return;
  }
  if (domRefs.taskList) {
    markTasksViewNeedsRender(timeMaps);
  }
}

async function syncTodayView(domRefs, refreshTodayView, timeMaps) {
  if (!domRefs.todayList || domRefs.appShell?.dataset?.activeView !== "today") {return;}
  const todayOptions = {
    collapsedTasks: state.collapsedTasks,
    expandedTaskDetails: state.expandedTaskDetails
  };
  await refreshTodayView(state.tasksCache, timeMaps, todayOptions).catch((error) => {
    console.warn("Failed to refresh today view external events.", error);
  });
}

async function syncCalendarView(domRefs, renderCalendar) {
  const shouldRefreshCalendar =
    domRefs.tasksCalendarSplitWrap?.dataset?.split === "true" ||
    domRefs.appShell?.dataset?.activeView === "calendar";
  if (!domRefs.calendarGrid || !shouldRefreshCalendar) {return;}
  await renderCalendar(state.tasksCache);
}

export async function refreshCalendarViewFromCache(options = {}) {
  if (!options.domRefs && !hasMountedTaskViews()) {return;}
  const refs = options.domRefs || (await import("../constants.js")).domRefs;
  const renderCalendar = options.renderCalendar || (await import("../calendar.js")).renderCalendar;
  await syncCalendarView(refs, renderCalendar);
}

async function refreshTaskViewsFromCache() {
  if (!hasMountedTaskViews()) {return;}
  const [
    { domRefs },
    { renderBreadcrumb },
    { renderReportIfVisible },
    { renderCalendar },
    { renderTaskReminderBadge },
    { renderTasks },
    { refreshTodayView }
  ] = await Promise.all([
    import("../constants.js"),
    import("../navigation.js"),
    import("../report.js"),
    import("../calendar.js"),
    import("./task-reminders.js"),
    import("./tasks-render.js"),
    import("./today-view.js")
  ]);
  const timeMaps = Array.isArray(state.tasksTimeMapsCache) ? state.tasksTimeMapsCache : [];
  syncTaskListView(domRefs, renderTasks, renderBreadcrumb, timeMaps);
  await syncTodayView(domRefs, refreshTodayView, timeMaps);
  await syncCalendarView(domRefs, renderCalendar);
  renderReportIfVisible(state.tasksCache);
  renderTaskReminderBadge(state.tasksCache);
}
