import { TASK_CACHE_UPDATED_EVENT, domRefs } from "../constants.js";
import { state } from "../state/page-state.js";
import { renderBreadcrumb } from "../navigation.js";
import { renderCalendar } from "../calendar.js";
import { renderReportIfVisible } from "../report.js";
import { renderTaskReminderBadge } from "./task-reminders.js";
import { renderTasks } from "./tasks-render.js";
import { markTasksViewNeedsRender } from "./task-view-signature.js";
import { refreshTodayView, renderTodayView } from "./today-view.js";

export function emitTaskCacheUpdated() {
  if (typeof globalThis.window?.dispatchEvent !== "function") {return;}
  const event = typeof CustomEvent === "function"
    ? new CustomEvent(TASK_CACHE_UPDATED_EVENT)
    : { type: TASK_CACHE_UPDATED_EVENT };
  globalThis.window.dispatchEvent(event);
}

export function isTasksViewActive() {
  return domRefs.appShell?.dataset?.activeView === "tasks";
}

export function isTodayViewActive() {
  return Boolean(domRefs.todayList && domRefs.appShell?.dataset?.activeView === "today");
}

export function shouldRefreshVisibleCalendar() {
  return (
    domRefs.tasksCalendarSplitWrap?.dataset?.split === "true" ||
    domRefs.appShell?.dataset?.activeView === "calendar"
  );
}

export function renderTimeMapsAndTasks(timeMaps, taskRenderOptions) {
  const isTasksActive = isTasksViewActive();
  if (isTasksActive) {
    renderTasks(state.tasksCache, timeMaps, taskRenderOptions);
    renderBreadcrumb();
  } else {
    const pendingSignature = markTasksViewNeedsRender(timeMaps);
    if (pendingSignature === state.tasksViewRenderSignature) {
      state.tasksViewNeedsRender = false;
    }
  }
  const todayOptions = {
    collapsedTasks: state.collapsedTasks,
    expandedTaskDetails: state.expandedTaskDetails
  };
  const isTodayActive = isTodayViewActive();
  if (isTodayActive) {
    refreshTodayView(state.tasksCache, timeMaps, todayOptions).catch((error) => {
      console.warn("Failed to refresh today view external events.", error);
    });
  } else if (domRefs.todayList && isTasksActive) {
    renderTodayView(state.tasksCache, timeMaps, todayOptions);
  }
  if (shouldRefreshVisibleCalendar()) {
    renderCalendar(state.tasksCache);
  }
  renderReportIfVisible(state.tasksCache);
  renderTaskReminderBadge(state.tasksCache);
}
