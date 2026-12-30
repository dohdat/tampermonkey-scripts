import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { refreshCalendarViewFromCache, syncTaskChecklistTitle, updateTaskChecklistTitleSetting } from "./tasks/task-detail-updates.js";
import { renderTaskChecklistTitle } from "./tasks/task-checklist-title.js";
import { getTaskNotesForRepeatOccurrence } from "./tasks/task-repeat-checklist.js";
import { getActiveCalendarEventModalState, getDeferredCalendarEventChecklistTitle } from "./calendar-event-modal-state.js";
import { resolveCalendarModalRef } from "./calendar-event-modal-ui.js";

export function refreshCalendarEventChecklistTitles(taskId) {
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (task) {syncTaskChecklistTitle(task);}
  void refreshCalendarViewFromCache().catch((error) => console.warn("Failed to refresh calendar checklist titles.", error));
}

export function renderCalendarEventModalTaskTitle(task, occurrence) {
  const titleNode = resolveCalendarModalRef(domRefs.calendarEventModalTitle, "calendar-event-modal-title");
  const notesTask = getDeferredCalendarEventChecklistTitle(task.id) || task;
  renderTaskChecklistTitle(titleNode, { ...task, notes: getTaskNotesForRepeatOccurrence(notesTask, occurrence) });
}

export function syncCalendarEventModalTaskTitle(taskId, title) {
  const { activeTask, activeEventMeta } = getActiveCalendarEventModalState();
  if (activeTask?.id !== taskId) {return;}
  activeTask.title = title;
  renderCalendarEventModalTaskTitle(activeTask, activeEventMeta);
}

export function updateCalendarEventModalChecklistTitle(task, checked, displayTask = task) {
  return updateTaskChecklistTitleSetting(task, checked, () => {
    displayTask.checklistTitleEnabled = task.checklistTitleEnabled;
    displayTask.checklistTitleOptOut = task.checklistTitleOptOut;
    renderTaskChecklistTitle(domRefs.calendarEventModalTitle, displayTask);
  });
}
