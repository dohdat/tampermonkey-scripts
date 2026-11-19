import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { refreshCalendarViewFromCache, syncTaskChecklistTitle, updateTaskDetailField } from "./tasks/task-detail-updates.js";
import { renderTaskChecklistTitle } from "./tasks/task-checklist-title.js";

export function refreshCalendarEventChecklistTitles(taskId) {
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (task) {syncTaskChecklistTitle(task);}
  void refreshCalendarViewFromCache().catch((error) => console.warn("Failed to refresh calendar checklist titles.", error));
}

export async function updateCalendarEventModalChecklistTitle(task, checked) {
  const previousValue = Boolean(task.checklistTitleEnabled);
  task.checklistTitleEnabled = checked;
  renderTaskChecklistTitle(domRefs.calendarEventModalTitle, task);
  try {
    await updateTaskDetailField(task, { checklistTitleEnabled: checked });
  } catch (error) {
    task.checklistTitleEnabled = previousValue;
    renderTaskChecklistTitle(domRefs.calendarEventModalTitle, task);
    throw error;
  }
}
