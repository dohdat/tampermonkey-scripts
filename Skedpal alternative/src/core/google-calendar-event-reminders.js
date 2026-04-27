import {
  GOOGLE_CALENDAR_EVENT_REMINDER_DEFAULT_MINUTES,
  GOOGLE_CALENDAR_EVENT_REMINDER_MAX_MINUTES,
  GOOGLE_CALENDAR_EVENT_REMINDER_MIN_MINUTES
} from "./constants.js";

export function normalizeGoogleCalendarEventReminderMinutes(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    return GOOGLE_CALENDAR_EVENT_REMINDER_DEFAULT_MINUTES;
  }
  return Math.min(
    GOOGLE_CALENDAR_EVENT_REMINDER_MAX_MINUTES,
    Math.max(GOOGLE_CALENDAR_EVENT_REMINDER_MIN_MINUTES, Math.round(numericValue))
  );
}

export function resolveGoogleCalendarEventReminderMinutes(settings = {}) {
  return normalizeGoogleCalendarEventReminderMinutes(
    settings?.googleCalendarEventReminderMinutes
  );
}

export function buildGoogleCalendarEventReminderSettings(minutes) {
  return {
    googleCalendarEventReminderMinutes:
      normalizeGoogleCalendarEventReminderMinutes(minutes)
  };
}
