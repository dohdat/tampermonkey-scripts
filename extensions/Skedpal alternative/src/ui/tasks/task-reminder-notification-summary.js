import { TASK_DEADLINE_NOTIFICATION_SOURCE } from "../constants.js";

export function isDeadlineNotificationReminder(entry) {
  return entry?.source === TASK_DEADLINE_NOTIFICATION_SOURCE;
}

export function getDueReminderTime(entry, nowTime) {
  if (!entry || entry.dismissedAt) {return Number.NaN;}
  const time = Date.parse(entry.remindAt);
  return time <= nowTime ? time : Number.NaN;
}

function resolveDeadlineTime(value) {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
}

export function formatDueSoonDeadlineDate(value) {
  const time = resolveDeadlineTime(value);
  if (!Number.isFinite(time)) {return "";}
  return new Date(time).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

export function getOverdueReminderCounts(tasks = [], getOverdueRemindersFn = () => []) {
  return (tasks || []).reduce((counts, task) => {
    getOverdueRemindersFn(task).forEach((entry) => {
      if (isDeadlineNotificationReminder(entry)) {
        counts.dueSoonNotifications += 1;
        const deadlineTime = resolveDeadlineTime(entry.deadline || task?.deadline);
        if (deadlineTime < counts.earliestDueSoonDeadlineTime) {
          counts.earliestDueSoonDeadlineTime = deadlineTime;
          counts.earliestDueSoonDeadline = entry.deadline || task?.deadline || "";
        }
      } else {
        counts.overdueReminders += 1;
      }
    });
    return counts;
  }, {
    overdueReminders: 0,
    dueSoonNotifications: 0,
    earliestDueSoonDeadline: "",
    earliestDueSoonDeadlineTime: Number.POSITIVE_INFINITY
  });
}

export function getReminderCountTotal(counts) {
  return (Number(counts?.overdueReminders) || 0) +
    (Number(counts?.dueSoonNotifications) || 0);
}

export function formatReminderBannerMessage(counts) {
  const overdueReminders = Number(counts?.overdueReminders) || 0;
  const dueSoonNotifications = Number(counts?.dueSoonNotifications) || 0;
  const parts = [];
  if (overdueReminders > 0) {
    parts.push(`${overdueReminders} overdue reminder${overdueReminders === 1 ? "" : "s"}`);
  }
  if (dueSoonNotifications > 0) {
    const dueLabel = formatDueSoonDeadlineDate(counts?.earliestDueSoonDeadline);
    parts.push(dueLabel
      ? `Due soon: ${dueLabel}`
      : `${dueSoonNotifications} due soon notification${dueSoonNotifications === 1 ? "" : "s"}`
    );
  }
  return parts.join(", ");
}
