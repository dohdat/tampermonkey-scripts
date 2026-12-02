import {
  DAYS_PER_YEAR,
  MS_PER_DAY,
  REMINDER_CADENCE_ONCE,
  REMINDER_CADENCE_REPEAT,
  REMINDER_REPEAT_MODE_LAST_REMINDER,
  TASK_DATED_REMINDER_SOURCE,
  TASK_DEADLINE_NOTIFICATION_SOURCE,
  THIRTY_SIX,
  TIME_MAP_RULE_MODE_FALLBACK,
  TWO
} from "../../constants.js";
import { addDays, endOfDay } from "../../core/scheduler/date-utils.js";
import {
  buildTaskTimeMapOverrideWindows,
  buildWindows,
  getAvailableSlotsForTask
} from "../../core/scheduler/slots-utils.js";

function uuid() {
  return globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : Math.random().toString(THIRTY_SIX).slice(TWO);
}

function normalizeReminderCadence(value) {
  return value === REMINDER_CADENCE_REPEAT ? REMINDER_CADENCE_REPEAT : REMINDER_CADENCE_ONCE;
}

function normalizeReminderRepeatMode(_value, cadence) {
  if (cadence !== REMINDER_CADENCE_REPEAT) {return "";}
  return REMINDER_REPEAT_MODE_LAST_REMINDER;
}

export function buildReminderCollisionKey(entry) {
  const message = normalizeReminderMessage(entry.message);
  if (entry.source === TASK_DATED_REMINDER_SOURCE && !isRecurringReminder(entry)) {
    return `${entry.source}:${entry.remindAt}:${message}`;
  }
  return `${entry.cadence}:${entry.days}:${entry.repeatMode || ""}:${message}`;
}

export function normalizeReminderMessage(value) {
  return typeof value === "string" ? value.trim() : "";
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

function getSafeDate(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : new Date();
}

function copyCandidateTimeToSlotDate(slotDate, candidate) {
  const next = new Date(slotDate);
  next.setHours(
    candidate.getHours(),
    candidate.getMinutes(),
    candidate.getSeconds(),
    candidate.getMilliseconds()
  );
  return next;
}

function resolveSlotReminderDate(candidate, slot) {
  if (candidate >= slot.start && candidate < slot.end) {return candidate;}
  const sameClockTime = copyCandidateTimeToSlotDate(slot.start, candidate);
  if (sameClockTime >= slot.start && sameClockTime < slot.end && sameClockTime >= candidate) {
    return sameClockTime;
  }
  return slot.start >= candidate ? new Date(slot.start) : null;
}

function buildReminderTimeMapSlots(task, timeMaps, candidate, settings) {
  const horizonEnd = endOfDay(addDays(candidate, DAYS_PER_YEAR));
  const windowOptions = { holidayDates: settings?.holidayDates };
  const windows = [
    ...buildWindows(timeMaps, candidate, horizonEnd, windowOptions),
    ...buildTaskTimeMapOverrideWindows([task], timeMaps, candidate, horizonEnd, windowOptions)
  ];
  return getAvailableSlotsForTask(windows, [], task).sort((a, b) => a.start - b.start);
}

function resolveReminderTask(options = {}) {
  return options.task || options.taskContext || null;
}

function resolveReminderTimeMaps(options = {}) {
  return Array.isArray(options.timeMaps) ? options.timeMaps : [];
}

function getAllowedTimeMapIds(task) {
  return new Set((Array.isArray(task?.timeMapIds) ? task.timeMapIds : []).map(String));
}

function hasReminderTimeMapContext(task, allowedTimeMapIds, timeMaps) {
  return Boolean(task && allowedTimeMapIds.size && timeMaps.length);
}

function findReminderDateInSlots(candidate, slots, allowedTimeMapIds) {
  for (const slot of slots) {
    if (!allowedTimeMapIds.has(String(slot?.timeMapId || ""))) {continue;}
    if (slot?.timeMapMode === TIME_MAP_RULE_MODE_FALLBACK) {continue;}
    if (!slot?.start || !slot?.end || slot.end <= candidate) {continue;}
    const reminderDate = resolveSlotReminderDate(candidate, slot);
    if (reminderDate) {return reminderDate;}
  }
  return null;
}

export function resolveReminderTimeMapDate(candidate, options = {}) {
  const safeCandidate = getSafeDate(candidate);
  const task = resolveReminderTask(options);
  const timeMaps = resolveReminderTimeMaps(options);
  const allowedTimeMapIds = getAllowedTimeMapIds(task);
  if (!hasReminderTimeMapContext(task, allowedTimeMapIds, timeMaps)) {return safeCandidate;}
  const slots = buildReminderTimeMapSlots(task, timeMaps, safeCandidate, options.settings || {});
  return findReminderDateInSlots(safeCandidate, slots, allowedTimeMapIds) || safeCandidate;
}

function normalizeReminderEntry(entry) {
  const cadence = normalizeReminderCadence(entry.cadence);
  const message = normalizeReminderMessage(entry.message);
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
    offsetUnit: readReminderText(entry.offsetUnit),
    ...(message && { message })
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
  const safeNow = getSafeDate(now);
  const cadence = normalizeReminderCadence(options.cadence);
  const message = normalizeReminderMessage(options.message);
  const rawRemindAt = new Date(safeNow.getTime() + days * MS_PER_DAY);
  const remindAt = resolveReminderTimeMapDate(rawRemindAt, options).toISOString();
  return {
    id: uuid(),
    days,
    remindAt,
    createdAt: safeNow.toISOString(),
    dismissedAt: "",
    cadence,
    repeatMode: normalizeReminderRepeatMode(options.repeatMode, cadence),
    lastRemindedAt: options.lastRemindedAt || "",
    ...(message && { message })
  };
}

export function mergeDatedReminderEntry(existingReminders, remindAt, now, message) {
  const reminders = normalizeReminders(existingReminders);
  const normalizedMessage = normalizeReminderMessage(message);
  if (reminders.some((entry) =>
    !entry.dismissedAt && entry.remindAt === remindAt &&
    !isRecurringReminder(entry) && (entry.message || "") === normalizedMessage
  )) {
    return { reminders, added: false };
  }
  const days = (Date.parse(remindAt) - now.getTime()) / MS_PER_DAY;
  const entry = buildReminderEntry(days, now, { message: normalizedMessage });
  return {
    reminders: [...reminders, { ...entry, remindAt, source: TASK_DATED_REMINDER_SOURCE }],
    added: true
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
    .filter((days) => !existingDays.has(buildReminderCollisionKey({ cadence, days, repeatMode, message: options.message })))
    .map((day) => buildReminderEntry(day, now, { ...options, cadence, repeatMode }));
  if (!additions.length) {
    return { reminders: existing, added: false };
  }
  return { reminders: [...existing, ...additions], added: true };
}

export function resolveReminderOnDismiss(entry, now = new Date(), options = {}) {
  const [normalized] = normalizeReminders([entry]);
  if (!normalized) {return null;}
  const safeNow = getSafeDate(now);
  const nowIso = safeNow.toISOString();
  if (!isRecurringReminder(normalized)) {
    return {
      ...normalized,
      dismissedAt: nowIso
    };
  }
  return {
    ...normalized,
    remindAt: resolveReminderTimeMapDate(
      new Date(safeNow.getTime() + normalized.days * MS_PER_DAY),
      options
    ).toISOString(),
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

export function getRemindersAfterClear(task, preserveDeadlineReminders) {
  const reminders = Array.isArray(task?.reminders) ? task.reminders : [];
  const remaining = preserveDeadlineReminders
    ? reminders.filter((entry) => entry?.source === TASK_DEADLINE_NOTIFICATION_SOURCE)
    : [];
  return remaining.length < reminders.length ? remaining : null;
}

function isActiveTaskReminder(entry) {
  return Boolean(entry && !entry.dismissedAt &&
    entry.source !== TASK_DEADLINE_NOTIFICATION_SOURCE && Number.isFinite(Date.parse(entry.remindAt)));
}

export function hasActiveTaskReminder(task) {
  return !task?.completed && Array.isArray(task?.reminders) && task.reminders.some(isActiveTaskReminder);
}

export function getEditableTaskReminders(task) {
  const reminders = Array.isArray(task?.reminders) ? task.reminders : [];
  return reminders
    .filter((entry) => entry?.id && isActiveTaskReminder(entry))
    .sort((a, b) => Date.parse(a.remindAt) - Date.parse(b.remindAt));
}

export function getActiveReminderTypeSummary(task) {
  const reminders = Array.isArray(task?.reminders) ? task.reminders : [];
  const activeReminders = reminders.filter((entry) => entry?.remindAt && !entry.dismissedAt &&
    entry.source !== TASK_DEADLINE_NOTIFICATION_SOURCE);
  const repeatingCount = activeReminders.filter(isRecurringReminder).length;
  if (!repeatingCount) {return activeReminders.length ? "One-time" : "None";}
  return repeatingCount === activeReminders.length ? "Repeating" : "Both types";
}

export function acceptReminderEntry(reminders = [], reminderId = "", now = new Date(), options = {}) {
  const normalized = normalizeReminders(reminders);
  if (!reminderId) {return { reminders: normalized, accepted: false };}
  const safeNow = getSafeDate(now);
  let accepted = false;
  const updated = normalized.map((entry) => {
    if (entry.id !== reminderId) {return entry;}
    const nextEntry = resolveReminderOnAccept(entry, safeNow, options);
    if (!nextEntry) {return entry;}
    accepted = true;
    return nextEntry;
  });
  return { reminders: updated, accepted };
}

function resolveReminderOnAccept(entry, now, options = {}) {
  if (!isRecurringReminder(entry)) {
    return resolveReminderOnDismiss(entry, now, options);
  }
  const remindAt = getSafeDate(entry.remindAt);
  const base = remindAt > now ? remindAt : now;
  const baseIso = base.toISOString();
  return {
    ...entry,
    remindAt: resolveReminderTimeMapDate(
      new Date(base.getTime() + entry.days * MS_PER_DAY),
      options
    ).toISOString(),
    dismissedAt: "",
    lastRemindedAt: baseIso
  };
}

export function buildReminderTaskUpdate(
  task,
  reminderDays = [],
  repeatReminderDays = [],
  now = new Date(),
  options = {}
) {
  if (!task) {return { task: null, changed: false };}
  const reminderOptions = { ...options, task };
  const onceResult = mergeReminderEntries(task.reminders || [], reminderDays, now, reminderOptions);
  const repeatResult = mergeReminderEntries(
    onceResult.reminders,
    repeatReminderDays,
    now,
    {
      ...reminderOptions,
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
  now = new Date(),
  options = {}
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
      now,
      options
    ))
    .filter(({ task, changed }) => Boolean(task) && changed)
    .map(({ task }) => task);
  return {
    updates,
    changed: updates.length > 0
  };
}
