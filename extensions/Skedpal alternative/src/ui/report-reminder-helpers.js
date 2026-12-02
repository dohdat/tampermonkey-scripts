import { HOURS_PER_DAY, MINUTES_PER_HOUR, REMINDER_CADENCE_REPEAT, TASK_DATED_REMINDER_SOURCE } from "../constants.js";
import { normalizeReminders } from "./tasks/task-reminders-helpers.js";

function getTaskTitle(task) {
  return task?.title || "Untitled task";
}

function getReminderTypeLabel(reminder) {
  if (reminder?.cadence === REMINDER_CADENCE_REPEAT) {
    return "Repeating reminders";
  }
  return "One-time reminders";
}

export function formatReminderDaysLabel(days, prefix) {
  const numericDays = Number(days);
  if (!Number.isFinite(numericDays) || numericDays <= 0) {
    return prefix === "Every" ? "Repeats soon" : "Soon";
  }
  if (numericDays < 1) {
    const totalMinutes = Math.max(1, Math.round(numericDays * HOURS_PER_DAY * MINUTES_PER_HOUR));
    if (totalMinutes < MINUTES_PER_HOUR) {
      return `${prefix} ${totalMinutes} minute${totalMinutes === 1 ? "" : "s"}`;
    }
    const totalHours = Math.max(1, Math.round(totalMinutes / MINUTES_PER_HOUR));
    return `${prefix} ${totalHours} hour${totalHours === 1 ? "" : "s"}`;
  }
  return `${prefix} ${numericDays} day${numericDays === 1 ? "" : "s"}`;
}

function getReminderSummaryLabel(reminder) {
  if (reminder?.cadence === REMINDER_CADENCE_REPEAT) {
    return `${formatReminderDaysLabel(reminder.days, "Every")}, from last reminded day`;
  }
  if (reminder?.source === TASK_DATED_REMINDER_SOURCE) {return "Scheduled date";}
  return formatReminderDaysLabel(reminder?.days, "In");
}

function getReminderSortTime(reminder) {
  const remindTime = Date.parse(reminder?.remindAt || "");
  return Number.isFinite(remindTime) ? remindTime : Number.POSITIVE_INFINITY;
}

function compareReminderScheduleTasks(a, b) {
  const leftTime = getReminderSortTime(a?.reminder);
  const rightTime = getReminderSortTime(b?.reminder);
  if (leftTime !== rightTime) {return leftTime - rightTime;}
  const leftDays = Number(a?.reminderDays) || 0;
  const rightDays = Number(b?.reminderDays) || 0;
  if (leftDays !== rightDays) {return leftDays - rightDays;}
  const priorityDiff = (Number(b?.priority) || 0) - (Number(a?.priority) || 0);
  if (priorityDiff) {return priorityDiff;}
  return getTaskTitle(a).localeCompare(getTaskTitle(b));
}

function compareReminderScheduleRows(a, b) {
  if (b.taskCount !== a.taskCount) {return b.taskCount - a.taskCount;}
  return a.scheduleLabel.localeCompare(b.scheduleLabel);
}

function shouldIncludeReminderScheduleTask(task) {
  if (!task) {return false;}
  if (task.completed) {return false;}
  if (task.subtaskParentId) {return false;}
  return normalizeReminders(task.reminders || []).some((entry) => !entry.dismissedAt);
}

export function getReminderScheduleRows(tasks = []) {
  const rowsBySchedule = new Map();
  (tasks || []).forEach((task) => {
    if (!shouldIncludeReminderScheduleTask(task)) {return;}
    normalizeReminders(task.reminders || [])
      .filter((entry) => !entry.dismissedAt)
      .forEach((entry) => {
        const scheduleLabel = getReminderTypeLabel(entry);
        if (!rowsBySchedule.has(scheduleLabel)) {
          rowsBySchedule.set(scheduleLabel, {
            scheduleLabel,
            taskCount: 0,
            tasks: []
          });
        }
        const row = rowsBySchedule.get(scheduleLabel);
        row.tasks.push({
          id: task.id || "",
          title: getTaskTitle(task),
          priority: Number(task.priority) || 0,
          reminder: entry,
          reminderDays: Number(entry.days) || 0,
          reminderSummary: getReminderSummaryLabel(entry)
        });
        row.taskCount += 1;
      });
  });
  return Array.from(rowsBySchedule.values())
    .map((row) => ({
      ...row,
      tasks: row.tasks.sort(compareReminderScheduleTasks)
    }))
    .sort(compareReminderScheduleRows);
}
