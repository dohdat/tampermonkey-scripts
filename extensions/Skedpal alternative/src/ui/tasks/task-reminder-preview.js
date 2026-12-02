import {
  MINUTES_PER_HOUR,
  MS_PER_DAY,
  MS_PER_SECOND,
  REMINDER_CADENCE_ONCE,
  REMINDER_CADENCE_REPEAT,
  REMINDER_REPEAT_MODE_LAST_REMINDER,
  SECONDS_PER_MINUTE,
  TASK_DATED_REMINDER_SOURCE,
  TASK_DEADLINE_NOTIFICATION_SOURCE
} from "../constants.js";
import {
  buildReminderEntry,
  buildReminderCollisionKey,
  isRecurringReminder,
  normalizeReminders
} from "./task-reminders-helpers.js";

const SECONDS_PER_DAY = MS_PER_DAY / MS_PER_SECOND;

function formatReminderOffsetLabel(days) {
  if (!Number.isFinite(days) || days <= 0) {return "Soon";}
  if (days < 1) {
    const totalSeconds = Math.max(1, Math.round(days * SECONDS_PER_DAY));
    if (totalSeconds < SECONDS_PER_MINUTE) {
      return `In ${totalSeconds} second${totalSeconds === 1 ? "" : "s"}`;
    }
    const totalMinutes = Math.max(1, Math.round(totalSeconds / SECONDS_PER_MINUTE));
    if (totalMinutes < MINUTES_PER_HOUR) {
      return `In ${totalMinutes} minute${totalMinutes === 1 ? "" : "s"}`;
    }
    const totalHours = Math.max(1, Math.round(totalMinutes / MINUTES_PER_HOUR));
    return `In ${totalHours} hour${totalHours === 1 ? "" : "s"}`;
  }
  return `In ${days} day${days === 1 ? "" : "s"}`;
}

function formatReminderRepeatLabel(days) {
  if (!Number.isFinite(days) || days <= 0) {return "Repeats";}
  return `Every ${days} day${days === 1 ? "" : "s"}`;
}

function formatDeadlineNotificationUnit(value, unit) {
  const normalizedUnit = unit || "minutes";
  if (value === 1 && normalizedUnit.endsWith("s")) {
    return normalizedUnit.slice(0, normalizedUnit.length - 1);
  }
  return normalizedUnit;
}

function buildPendingOnceEntries(activeKeys, pendingDays, options = {}) {
  return pendingDays
    .filter((day) => Number.isFinite(day) && day > 0)
    .sort((a, b) => a - b)
    .filter((day) => !activeKeys.has(buildReminderCollisionKey({
      cadence: REMINDER_CADENCE_ONCE,
      days: day,
      repeatMode: ""
    })))
    .map((day) => ({
      ...buildReminderEntry(day, options.now || new Date(), options),
      isPending: true
    }));
}

function buildPendingRepeatEntries(activeKeys, pendingRepeatDays, options = {}) {
  return pendingRepeatDays
    .filter((day) => Number.isFinite(day) && day > 0)
    .sort((a, b) => a - b)
    .filter((day) => !activeKeys.has(buildReminderCollisionKey({
      cadence: REMINDER_CADENCE_REPEAT,
      days: day,
      repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
    })))
    .map((day) => ({
      ...buildReminderEntry(day, options.now || new Date(), {
        ...options,
        cadence: REMINDER_CADENCE_REPEAT,
        repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
      }),
      isPending: true
    }));
}

export function buildReminderLabel(entry) {
  const date = new Date(entry.remindAt);
  const isValid = !Number.isNaN(date.getTime());
  const dateLabel = isValid ? date.toLocaleDateString() : "Unknown date";
  const timeLabel = isValid
    ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : "Unknown time";
  if (isRecurringReminder(entry)) {
    const basisLabel =
      entry.repeatMode === REMINDER_REPEAT_MODE_LAST_REMINDER
        ? "from last reminded day"
        : "recurring";
    return `${formatReminderRepeatLabel(entry.days)} ${basisLabel} - next ${dateLabel} ${timeLabel}`;
  }
  if (entry.source === TASK_DEADLINE_NOTIFICATION_SOURCE) {
    const value = Number(entry.offsetValue) || Math.max(1, Math.round(entry.days * SECONDS_PER_DAY / SECONDS_PER_MINUTE));
    return `${value} ${formatDeadlineNotificationUnit(value, entry.offsetUnit)} before deadline - ${dateLabel} ${timeLabel}`;
  }
  if (entry.source === TASK_DATED_REMINDER_SOURCE) {return `On ${dateLabel} at ${timeLabel}`;}
  return `${formatReminderOffsetLabel(entry.days)} at ${dateLabel} ${timeLabel}`;
}

export function buildPendingReminderEntries(task, pendingDays = [], pendingRepeatDays = [], options = {}) {
  const reminders = normalizeReminders(task?.reminders || []);
  const activeKeys = new Set(
    reminders
      .filter((entry) => !entry.dismissedAt)
      .map((entry) => buildReminderCollisionKey(entry))
  );
  return {
    reminders,
    pendingEntries: [
      ...buildPendingOnceEntries(activeKeys, Array.from(pendingDays || []), { ...options, task }),
      ...buildPendingRepeatEntries(activeKeys, Array.from(pendingRepeatDays || []), { ...options, task })
    ]
  };
}
