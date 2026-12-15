import { navigateToZoomFilter } from "./navigation.js";
import { state } from "./state/page-state.js";
import { setTaskStreakPinned } from "./tasks/task-detail-updates.js";

export function handleReportStreakPinClick(event) {
  const pin = event.target.closest?.("[data-pin-streak-task]");
  if (!pin) {return null;}
  return setTaskStreakPinned(pin.dataset.pinStreakTask, pin.getAttribute("aria-pressed") !== "true");
}

export function handleReportTaskClick(event) {
  const button = event.target.closest?.(
    "[data-report-timemap-task],[data-report-task-batch-task],[data-report-zone-task]," +
    "[data-report-streak-task],[data-report-repeat-task],[data-report-reminder-task]"
  );
  if (!button) {return false;}
  const data = button.dataset;
  const taskId = [
    data.reportTimemapTask, data.taskBatchTaskId, data.reportTaskBatchTask, data.zoneTaskId,
    data.reportZoneTask, data.reportStreakTask, data.repeatTaskId, data.reportRepeatTask,
    data.reminderTaskId, data.reportReminderTask
  ].find(Boolean);
  if (!taskId) {return true;}
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (task) {
    navigateToZoomFilter({
      type: "task",
      taskId,
      sectionId: task.section || "",
      subsectionId: task.subsection || ""
    });
  }
  return true;
}
