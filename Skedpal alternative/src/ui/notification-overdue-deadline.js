import { formatDueSoonDeadlineDate } from "./tasks/task-reminder-notification-summary.js";

function getOverdueDeadlineSummaryText(deadline) {
  const deadlineLabel = formatDueSoonDeadlineDate(deadline);
  return deadlineLabel ? `Overdue: ${deadlineLabel}` : "Overdue deadline";
}

export function buildOverdueDeadlineSummary(task, nowTime) {
  if (!task || task.completed) {return null;}
  const deadline = task.deadline || "";
  const deadlineTime = Date.parse(deadline);
  if (!Number.isFinite(deadlineTime) || deadlineTime > nowTime) {return null;}
  return {
    deadline,
    deadlineTime,
    summaryText: getOverdueDeadlineSummaryText(deadline)
  };
}
