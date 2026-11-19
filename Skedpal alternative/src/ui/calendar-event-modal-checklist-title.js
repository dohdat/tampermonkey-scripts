import { domRefs } from "./constants.js";
import { updateTaskDetailField } from "./tasks/task-detail-updates.js";
import { renderTaskChecklistTitle } from "./tasks/task-checklist-title.js";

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
