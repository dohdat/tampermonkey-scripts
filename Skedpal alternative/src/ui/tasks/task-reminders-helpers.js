import {
  MS_PER_DAY,
  REMINDER_CADENCE_ONCE,
  REMINDER_CADENCE_REPEAT,
  REMINDER_REPEAT_MODE_LAST_REMINDER
} from "../constants.js";
import { uuid } from "../utils.js";

function normalizeReminderCadence(value) {
  return value === REMINDER_CADENCE_REPEAT ? REMINDER_CADENCE_REPEAT : REMINDER_CADENCE_ONCE;
}

function normalizeReminderRepeatMode(_value, cadence) {
  if (cadence !== REMINDER_CADENCE_REPEAT) {return "";}
  return REMINDER_REPEAT_MODE_LAST_REMINDER;
}

function buildReminderCollisionKey(entry) {
  return `${entry.cadence}:${entry.days}:${entry.repeatMode || ""}`;
}

export function normalizeReminders(reminders = []) {
  if (!Array.isArray(reminders)) {return [];}
  return reminders
    .filter((entry) => entry && typeof entry === "object")
    .map((entry) => {
      const cadence = normalizeReminderCadence(entry.cadence);
      return {
        id: entry.id || uuid(),
        days: Number(entry.days) || 0,
        remindAt: entry.remindAt || "",
        createdAt: entry.createdAt || entry.remindAt || "",
        dismissedAt: entry.dismissedAt || "",
        cadence,
        repeatMode: normalizeReminderRepeatMode(entry.repeatMode, cadence),
        lastRemindedAt: entry.lastRemindedAt || ""
      };
    })
    .filter((entry) => entry.days > 0 && Boolean(entry.remindAt));
}

export function isRecurringReminder(entry) {
  return normalizeReminderCadence(entry?.cadence) === REMINDER_CADENCE_REPEAT;
}

export function buildReminderEntry(days, now = new Date(), options = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const baseTime = nowDate.getTime();
  const safeNow = Number.isFinite(baseTime) ? nowDate : new Date();
  const cadence = normalizeReminderCadence(options.cadence);
  const remindAt = new Date(safeNow.getTime() + days * MS_PER_DAY).toISOString();
  return {
    id: uuid(),
    days,
    remindAt,
    createdAt: safeNow.toISOString(),
    dismissedAt: "",
    cadence,
    repeatMode: normalizeReminderRepeatMode(options.repeatMode, cadence),
    lastRemindedAt: options.lastRemindedAt || ""
  };
}

export function mergeReminderEntries(existingReminders = [], reminderDays = [], now = new Date(), options = {}) {
  const existing = normalizeReminders(existingReminders);
  const normalizedDays = Array.isArray(reminderDays) ? reminderDays : [];
  const cadence = normalizeReminderCadence(options.cadence);
  const repeatMode = normalizeReminderRepeatMode(options.repeatMode, cadence);
  const uniqueDays = [
    ...new Set(
      normalizedDays
        .map((day) => Number(day))
        .filter((day) => Number.isFinite(day) && day > 0)
    )
  ];
  if (!uniqueDays.length) {
    return { reminders: existing, added: false };
  }
  const existingDays = new Set(
    existing
      .filter((entry) => !entry.dismissedAt)
      .map((entry) => buildReminderCollisionKey(entry))
  );
  const additions = uniqueDays
    .filter((day) => !existingDays.has(`${cadence}:${day}:${repeatMode || ""}`))
    .map((day) => buildReminderEntry(day, now, { cadence, repeatMode }));
  if (!additions.length) {
    return { reminders: existing, added: false };
  }
  return { reminders: [...existing, ...additions], added: true };
}

export function resolveReminderOnDismiss(entry, now = new Date()) {
  const [normalized] = normalizeReminders([entry]);
  if (!normalized) {return null;}
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowTime = nowDate.getTime();
  const safeNow = Number.isFinite(nowTime) ? nowDate : new Date();
  const nowIso = safeNow.toISOString();
  if (!isRecurringReminder(normalized)) {
    return {
      ...normalized,
      dismissedAt: nowIso
    };
  }
  return {
    ...normalized,
    remindAt: new Date(safeNow.getTime() + normalized.days * MS_PER_DAY).toISOString(),
    dismissedAt: "",
    lastRemindedAt: nowIso
  };
}

export function removeReminderEntry(reminders = [], reminderId = "") {
  if (!Array.isArray(reminders)) {return { reminders: [], removed: false };}
  if (!reminderId) {return { reminders: [...reminders], removed: false };}
  const filtered = reminders.filter((entry) => entry?.id !== reminderId);
  return { reminders: filtered, removed: filtered.length !== reminders.length };
}
