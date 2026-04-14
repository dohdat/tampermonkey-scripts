import { saveTask } from "../../data/db.js";
import { TASK_STATUS_UNSCHEDULED } from "../constants.js";
import { getInheritedSubtaskFields, getTaskAndDescendants } from "../utils.js";
import { state } from "../state/page-state.js";
import { computeSubsectionPrioritySortUpdates } from "./tasks.js";

function didTaskPriorityChange(task, updates, updatedTask) {
  if (!updates || !Object.prototype.hasOwnProperty.call(updates, "priority")) {return false;}
  const previousPriority = Number(task?.priority);
  const nextPriority = Number(updatedTask?.priority);
  if (!Number.isFinite(nextPriority)) {return false;}
  return nextPriority !== previousPriority;
}

export async function updateTaskDetailField(task, updates) {
  if (!task) {return;}
  const updatedTask = {
    ...task,
    ...updates,
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: []
  };
  await saveTask(updatedTask);
  const cachedUpdates = [updatedTask];
  const hasChildren = Array.isArray(state.tasksCache) &&
    state.tasksCache.some((entry) => entry?.subtaskParentId === task.id);
  if (hasChildren) {
    const descendants = getTaskAndDescendants(task.id, state.tasksCache).slice(1);
    if (descendants.length) {
      const inherited = getInheritedSubtaskFields(updatedTask);
      const updatedDescendants = descendants.map((child) => ({
        ...child,
        ...inherited,
        scheduleStatus: TASK_STATUS_UNSCHEDULED,
        scheduledStart: null,
        scheduledEnd: null,
        scheduledTimeMapId: null,
        scheduledInstances: []
      }));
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
  await refreshTaskViewsFromCache();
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

async function refreshTaskViewsFromCache() {
  if (!hasMountedTaskViews()) {return;}
  const [
    { domRefs },
    { renderBreadcrumb },
    { renderReportIfVisible },
    { renderCalendar },
    { renderTaskReminderBadge },
    { renderTasks },
    { refreshTodayView, renderTodayView }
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
  if (domRefs.taskList) {
    renderTasks(state.tasksCache, timeMaps);
    renderBreadcrumb();
  }
  if (domRefs.todayList) {
    const todayOptions = {
      collapsedTasks: state.collapsedTasks,
      expandedTaskDetails: state.expandedTaskDetails
    };
    const isTodayActive = domRefs.appShell?.dataset?.activeView === "today";
    if (isTodayActive) {
      await refreshTodayView(state.tasksCache, timeMaps, todayOptions).catch((error) => {
        console.warn("Failed to refresh today view external events.", error);
      });
    } else {
      renderTodayView(state.tasksCache, timeMaps, todayOptions);
    }
  }
  if (domRefs.calendarGrid) {
    await renderCalendar(state.tasksCache);
  }
  renderReportIfVisible(state.tasksCache);
  renderTaskReminderBadge(state.tasksCache);
}
