import {
  deleteCalendarCacheEntry,
  getCalendarCacheEntry,
  getSettings,
  saveCalendarCacheEntry
} from "../data/db.js";
import {
  GOOGLE_CALENDAR_SKEDPAL_SOURCE,
  GOOGLE_CALENDAR_SKEDPAL_SOURCE_KEY,
  MS_PER_DAY,
  MS_PER_MINUTE,
  MS_PER_SECOND
} from "../constants.js";
import {
  GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME,
  GOOGLE_CALENDAR_EVENT_REMINDER_CACHE_KEY,
  GOOGLE_CALENDAR_EVENT_REMINDER_LOOKAHEAD_DAYS,
  GOOGLE_CALENDAR_EVENT_REMINDER_NOTIFICATION_ID_KEY_MAX
} from "../core/constants.js";
import {
  resolveGoogleCalendarEventReminderMinutes
} from "../core/google-calendar-event-reminders.js";
import { fetchCalendarEvents } from "./google-calendar.js";

const NOTIFICATION_ID_PREFIX = "skedpal-calendar-event";

function toDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function buildReminderKey(event) {
  if (!event?.calendarId || !event?.id || !event?.start) {return "";}
  const start = event.start instanceof Date ? event.start.toISOString() : String(event.start);
  return `${event.calendarId}:${event.id}:${start}`;
}

function isSkedpalGeneratedEvent(event) {
  const privateProps = event?.extendedProperties?.private || {};
  return privateProps[GOOGLE_CALENDAR_SKEDPAL_SOURCE_KEY] === GOOGLE_CALENDAR_SKEDPAL_SOURCE;
}

function isReminderEligibleEvent(event, now) {
  if (!event || event.allDay || event.isBlocking === false || isSkedpalGeneratedEvent(event)) {
    return false;
  }
  const start = toDate(event.start);
  if (!start || start <= now) {return false;}
  return Boolean(buildReminderKey({ ...event, start }));
}

function serializeReminder(reminder) {
  if (!reminder) {return null;}
  return {
    ...reminder,
    start: reminder.start instanceof Date ? reminder.start.toISOString() : reminder.start,
    notifyAt: reminder.notifyAt instanceof Date
      ? reminder.notifyAt.toISOString()
      : reminder.notifyAt
  };
}

function deserializeReminder(reminder) {
  if (!reminder) {return null;}
  const start = toDate(reminder.start);
  const notifyAt = toDate(reminder.notifyAt);
  if (!start || !notifyAt) {return null;}
  return { ...reminder, start, notifyAt };
}

function buildFetchRange(now) {
  const timeMin = new Date(now.getTime() - MS_PER_MINUTE);
  const timeMax = new Date(
    now.getTime() + (GOOGLE_CALENDAR_EVENT_REMINDER_LOOKAHEAD_DAYS * MS_PER_DAY)
  );
  return { timeMin, timeMax };
}

function getNotificationLeadMessage(minutes) {
  if (minutes <= 0) {return "Starting now";}
  return minutes === 1 ? "Starting in 1 minute" : `Starting in ${minutes} minutes`;
}

function formatEventTime(date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function buildNotificationId(reminder) {
  const key = String(reminder?.key || "")
    .replace(/[^a-z0-9_-]+/gi, "-")
    .slice(0, GOOGLE_CALENDAR_EVENT_REMINDER_NOTIFICATION_ID_KEY_MAX);
  return `${NOTIFICATION_ID_PREFIX}-${key || Date.now()}`;
}

function getSelectedCalendarIds(settings = {}) {
  return Array.isArray(settings.googleCalendarIds)
    ? settings.googleCalendarIds.filter(Boolean)
    : [];
}

async function saveNextReminder(reminder) {
  await saveCalendarCacheEntry({
    key: GOOGLE_CALENDAR_EVENT_REMINDER_CACHE_KEY,
    value: serializeReminder(reminder),
    updatedAt: new Date().toISOString()
  });
}

async function loadNextReminder() {
  const entry = await getCalendarCacheEntry(GOOGLE_CALENDAR_EVENT_REMINDER_CACHE_KEY);
  return deserializeReminder(entry?.value);
}

async function clearNextReminder() {
  await deleteCalendarCacheEntry(GOOGLE_CALENDAR_EVENT_REMINDER_CACHE_KEY);
}

export function buildNextGoogleCalendarEventReminder({
  events = [],
  settings = {},
  now = new Date(),
  skipReminderKeys = []
} = {}) {
  const leadMinutes = resolveGoogleCalendarEventReminderMinutes(settings);
  const skippedKeys = new Set(skipReminderKeys.filter(Boolean));
  const candidates = (events || [])
    .filter((event) => isReminderEligibleEvent(event, now))
    .map((event) => {
      const start = toDate(event.start);
      const key = buildReminderKey({ ...event, start });
      if (skippedKeys.has(key)) {return null;}
      const notifyAt = new Date(start.getTime() - (leadMinutes * MS_PER_MINUTE));
      return {
        key,
        calendarId: event.calendarId || "",
        eventId: event.id || "",
        title: event.title || "Calendar event",
        start,
        notifyAt,
        leadMinutes
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.notifyAt.getTime() - b.notifyAt.getTime());
  return candidates[0] || null;
}

export function scheduleGoogleCalendarEventReminderAlarm(reminder, now = Date.now()) {
  if (!reminder || !globalThis.chrome?.alarms?.create) {return false;}
  const notifyAt = toDate(reminder.notifyAt);
  if (!notifyAt) {return false;}
  chrome.alarms.create(GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME, {
    when: Math.max(notifyAt.getTime(), now + MS_PER_SECOND)
  });
  return true;
}

export function clearGoogleCalendarEventReminderAlarm() {
  if (!globalThis.chrome?.alarms?.clear) {return false;}
  chrome.alarms.clear(GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME);
  return true;
}

export function scheduleGoogleCalendarEventReminderRefresh(now = Date.now()) {
  if (!globalThis.chrome?.alarms?.create) {return false;}
  chrome.alarms.create(GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME, {
    when: now + MS_PER_DAY
  });
  return true;
}

export function isGoogleCalendarEventReminderAlarm(alarm) {
  return alarm?.name === GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME;
}

export async function syncGoogleCalendarEventReminder(
  settings = {},
  nowMs = Date.now(),
  options = {}
) {
  const calendarIds = getSelectedCalendarIds(settings);
  if (!calendarIds.length) {
    clearGoogleCalendarEventReminderAlarm();
    await clearNextReminder();
    return { scheduled: false, reason: "no-calendars" };
  }
  const now = new Date(nowMs);
  const range = buildFetchRange(now);
  const fetchEvents = options.fetchCalendarEventsFn || fetchCalendarEvents;
  const events = await fetchEvents({
    timeMin: range.timeMin.toISOString(),
    timeMax: range.timeMax.toISOString(),
    calendarIds
  });
  const reminder = buildNextGoogleCalendarEventReminder({
    events,
    settings,
    now,
    skipReminderKeys: options.skipReminderKeys || []
  });
  if (!reminder) {
    await clearNextReminder();
    return {
      scheduled: false,
      refreshScheduled: scheduleGoogleCalendarEventReminderRefresh(nowMs),
      reason: "no-events"
    };
  }
  await saveNextReminder(reminder);
  const scheduled = scheduleGoogleCalendarEventReminderAlarm(reminder, nowMs);
  return { scheduled, reminder: serializeReminder(reminder) };
}

export async function syncGoogleCalendarEventReminderFromSettings(
  nowMs = Date.now(),
  options = {}
) {
  const settings = await getSettings();
  return syncGoogleCalendarEventReminder(settings, nowMs, options);
}

export function handleCalendarEventReminderSettingsUpdatedMessage(message, sendResponse) {
  const settings = message?.settings && typeof message.settings === "object"
    ? message.settings
    : null;
  const syncPromise = settings
    ? syncGoogleCalendarEventReminder(settings)
    : syncGoogleCalendarEventReminderFromSettings();
  syncPromise
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}

export function showGoogleCalendarEventNotification(reminder) {
  if (!reminder || !globalThis.chrome?.notifications?.create) {return false;}
  const start = toDate(reminder.start);
  const title = getNotificationLeadMessage(Number(reminder.leadMinutes) || 0);
  const message = start
    ? `${reminder.title || "Calendar event"} at ${formatEventTime(start)}`
    : reminder.title || "Calendar event";
  chrome.notifications.create(buildNotificationId(reminder), {
    type: "basic",
    iconUrl: chrome.runtime?.getURL?.("icons/icon128.png") || "icons/icon128.png",
    title,
    message,
    contextMessage: "Google Calendar"
  });
  return true;
}

export function createGoogleCalendarEventReminderAlarmHandler({
  syncFromSettings = syncGoogleCalendarEventReminderFromSettings,
  showNotification = showGoogleCalendarEventNotification
} = {}) {
  return (alarm) => {
    if (!isGoogleCalendarEventReminderAlarm(alarm)) {return;}
    void (async () => {
      const reminder = await loadNextReminder();
      if (reminder) {
        showNotification(reminder);
      }
      await clearNextReminder();
      await syncFromSettings(Date.now(), {
        skipReminderKeys: reminder?.key ? [reminder.key] : []
      });
    })().catch((error) => {
      console.warn("Failed to show Google Calendar event reminder.", error);
    });
  };
}
