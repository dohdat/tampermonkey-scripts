import {
  MINUTES_PER_HOUR,
  MS_PER_DAY,
  MS_PER_SECOND,
  REMINDER_CADENCE_ONCE,
  REMINDER_CADENCE_REPEAT,
  REMINDER_REPEAT_MODE_LAST_REMINDER,
  SECONDS_PER_MINUTE
} from "../constants.js";
import {
  buildReminderEntry,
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

function buildReminderKey({ cadence, days, repeatMode }) {
  return `${cadence}:${days}:${repeatMode || ""}`;
}

function buildPendingOnceEntries(activeKeys, pendingDays) {
  return pendingDays
    .filter((day) => Number.isFinite(day) && day > 0)
    .sort((a, b) => a - b)
    .filter((day) => !activeKeys.has(buildReminderKey({
      cadence: REMINDER_CADENCE_ONCE,
      days: day,
      repeatMode: ""
    })))
    .map((day) => ({
      ...buildReminderEntry(day),
      isPending: true
    }));
}

function buildPendingRepeatEntries(activeKeys, pendingRepeatDays) {
  return pendingRepeatDays
    .filter((day) => Number.isFinite(day) && day > 0)
    .sort((a, b) => a - b)
    .filter((day) => !activeKeys.has(buildReminderKey({
      cadence: REMINDER_CADENCE_REPEAT,
      days: day,
      repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
    })))
    .map((day) => ({
      ...buildReminderEntry(day, new Date(), {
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
  return `${formatReminderOffsetLabel(entry.days)} at ${dateLabel} ${timeLabel}`;
}

export function buildPendingReminderEntries(task, pendingDays = [], pendingRepeatDays = []) {
  const reminders = normalizeReminders(task?.reminders || []);
  const activeKeys = new Set(
    reminders
      .filter((entry) => !entry.dismissedAt)
      .map((entry) => buildReminderKey(entry))
  );
  return {
    reminders,
    pendingEntries: [
      ...buildPendingOnceEntries(activeKeys, Array.from(pendingDays || [])),
      ...buildPendingRepeatEntries(activeKeys, Array.from(pendingRepeatDays || []))
    ]
  };
}
