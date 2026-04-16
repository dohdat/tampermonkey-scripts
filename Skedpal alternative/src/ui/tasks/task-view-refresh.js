import { domRefs } from "../constants.js";
import { state } from "../state/page-state.js";
import { renderBreadcrumb } from "../navigation.js";
import { renderCalendar } from "../calendar.js";
import { renderReportIfVisible } from "../report.js";
import { renderTaskReminderBadge } from "./task-reminders.js";
import { renderTasks } from "./tasks-render.js";
import { refreshTodayView, renderTodayView } from "./today-view.js";

export function shouldRefreshVisibleCalendar() {
  return (
    domRefs.tasksCalendarSplitWrap?.dataset?.split === "true" ||
    domRefs.appShell?.dataset?.activeView === "calendar"
  );
}

export function renderTimeMapsAndTasks(timeMaps) {
  renderTasks(state.tasksCache, timeMaps);
  renderBreadcrumb();
  const todayOptions = {
    collapsedTasks: state.collapsedTasks,
    expandedTaskDetails: state.expandedTaskDetails
  };
  const isTodayActive = domRefs.appShell?.dataset?.activeView === "today";
  if (isTodayActive) {
    refreshTodayView(state.tasksCache, timeMaps, todayOptions).catch((error) => {
      console.warn("Failed to refresh today view external events.", error);
    });
  } else {
    renderTodayView(state.tasksCache, timeMaps, todayOptions);
  }
  if (shouldRefreshVisibleCalendar()) {
    renderCalendar(state.tasksCache);
  }
  renderReportIfVisible(state.tasksCache);
  renderTaskReminderBadge(state.tasksCache);
}
