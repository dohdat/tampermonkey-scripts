import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { refreshCalendarViewFromCache, syncTaskChecklistTitle, updateTaskChecklistTitleSetting } from "./tasks/task-detail-updates.js";
import { renderTaskChecklistTitle } from "./tasks/task-checklist-title.js";

export function refreshCalendarEventChecklistTitles(taskId) {
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (task) {syncTaskChecklistTitle(task);}
  void refreshCalendarViewFromCache().catch((error) => console.warn("Failed to refresh calendar checklist titles.", error));
}

export function updateCalendarEventModalChecklistTitle(task, checked, displayTask = task) {
  return updateTaskChecklistTitleSetting(task, checked, () => {
    displayTask.checklistTitleEnabled = task.checklistTitleEnabled;
    displayTask.checklistTitleOptOut = task.checklistTitleOptOut;
    renderTaskChecklistTitle(domRefs.calendarEventModalTitle, displayTask);
  });
}
