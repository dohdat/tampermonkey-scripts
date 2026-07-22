import { saveTask } from "../../data/db.js";
import { TASK_CACHE_UPDATED_EVENT } from "../constants.js";
import { getInheritedSubtaskFields, getTaskAndDescendants } from "../utils.js";
import { state } from "../state/page-state.js";
import { renderFavoriteShortcuts } from "../sections-favorites.js";
import { markTasksViewNeedsRender } from "./task-view-signature.js";
import { computeSubsectionPrioritySortUpdates } from "./tasks.js";
import { clampMinBlockToDuration } from "./task-duration-rules.js";
import { preserveOrClearTaskSchedule } from "./task-schedule-preservation.js";

function emitTaskCacheUpdated() {
  if (typeof globalThis.window?.dispatchEvent !== "function") {return;}
  const event = typeof CustomEvent === "function"
    ? new CustomEvent(TASK_CACHE_UPDATED_EVENT)
    : { type: TASK_CACHE_UPDATED_EVENT };
  globalThis.window.dispatchEvent(event);
}

function didTaskPriorityChange(task, updates, updatedTask) {
  if (!updates || !Object.prototype.hasOwnProperty.call(updates, "priority")) {return false;}
  const previousPriority = Number(task?.priority);
  const nextPriority = Number(updatedTask?.priority);
  if (!Number.isFinite(nextPriority)) {return false;}
  return nextPriority !== previousPriority;
}

export async function updateTaskDetailField(task, updates) {
  if (!task) {return;}
  const updatedTask = preserveOrClearTaskSchedule(
    task,
    clampMinBlockToDuration({ ...task, ...updates })
  );
  await saveTask(updatedTask);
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
      await Promise.all(updatedDescendants.map((child) => saveTask(child)));
      cachedUpdates.push(...updatedDescendants);
    }
  }
  state.tasksCache = mergeTasksIntoCache(state.tasksCache, cachedUpdates);
  if (didTaskPriorityChange(task, updates, updatedTask)) {
    const { updates: prioritySortUpdates, changed } = computeSubsectionPrioritySortUpdates(
      state.tasksCache,
      updatedTask.section || "",
      updatedTask.subsection || ""
    );
    if (changed) {
      await Promise.all(prioritySortUpdates.map((item) => saveTask(item)));
      state.tasksCache = mergeTasksIntoCache(state.tasksCache, prioritySortUpdates);
    }
  }
  renderFavoriteShortcuts();
  await refreshTaskViewsFromCache();
  emitTaskCacheUpdated();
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
