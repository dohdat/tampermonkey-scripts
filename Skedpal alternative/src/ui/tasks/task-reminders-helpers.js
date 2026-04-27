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

function readReminderText(value) {
  return value ? value : "";
}

function readReminderNumber(value) {
  return Number(value) || 0;
}

function resolveReminderId(id) {
  return id ? id : uuid();
}

function resolveReminderCreatedAt(entry) {
  return readReminderText(entry.createdAt) || readReminderText(entry.remindAt);
}

function normalizeReminderEntry(entry) {
  const cadence = normalizeReminderCadence(entry.cadence);
  return {
    id: resolveReminderId(entry.id),
    days: readReminderNumber(entry.days),
    remindAt: readReminderText(entry.remindAt),
    createdAt: resolveReminderCreatedAt(entry),
    dismissedAt: readReminderText(entry.dismissedAt),
    cadence,
    repeatMode: normalizeReminderRepeatMode(entry.repeatMode, cadence),
    lastRemindedAt: readReminderText(entry.lastRemindedAt),
    source: readReminderText(entry.source),
    deadline: readReminderText(entry.deadline),
    offsetValue: readReminderNumber(entry.offsetValue),
    offsetUnit: readReminderText(entry.offsetUnit)
  };
}

export function normalizeReminders(reminders = []) {
  if (!Array.isArray(reminders)) {return [];}
  return reminders
    .filter((entry) => entry && typeof entry === "object")
    .map((entry) => normalizeReminderEntry(entry))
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

export function buildReminderTaskUpdate(
  task,
  reminderDays = [],
  repeatReminderDays = [],
  now = new Date()
) {
  if (!task) {return { task: null, changed: false };}
  const onceResult = mergeReminderEntries(task.reminders || [], reminderDays, now);
  const repeatResult = mergeReminderEntries(
    onceResult.reminders,
    repeatReminderDays,
    now,
    {
      cadence: REMINDER_CADENCE_REPEAT,
      repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
    }
  );
  if (!onceResult.added && !repeatResult.added) {
    return { task, changed: false };
  }
  return {
    task: {
      ...task,
      reminders: repeatResult.reminders
    },
    changed: true
  };
}

export function buildReminderTaskUpdates(
  tasks = [],
  taskIds = [],
  reminderDays = [],
  repeatReminderDays = [],
  now = new Date()
) {
  const uniqueIds = [...new Set((taskIds || []).filter(Boolean))];
  if (!uniqueIds.length) {
    return { updates: [], changed: false };
  }
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
  const updates = uniqueIds
    .map((taskId) => buildReminderTaskUpdate(
      byId.get(taskId),
      reminderDays,
      repeatReminderDays,
      now
    ))
    .filter(({ task, changed }) => Boolean(task) && changed)
    .map(({ task }) => task);
  return {
    updates,
    changed: updates.length > 0
  };
}
