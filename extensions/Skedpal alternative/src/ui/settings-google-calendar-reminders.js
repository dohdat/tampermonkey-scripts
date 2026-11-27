import {
  GOOGLE_CALENDAR_EVENT_REMINDER_MAX_MINUTES,
  GOOGLE_CALENDAR_EVENT_REMINDER_MIN_MINUTES,
  GOOGLE_CALENDAR_EVENT_REMINDER_OPTION_MINUTES
} from "../core/constants.js";
import { MINUTES_PER_HOUR } from "../constants.js";
import {
  buildGoogleCalendarEventReminderSettings,
  resolveGoogleCalendarEventReminderMinutes
} from "../core/google-calendar-event-reminders.js";
import { state } from "./state/page-state.js";

function getReminderMinutesInput() {
  return globalThis.document?.getElementById?.("google-calendar-event-reminder-minutes") || null;
}

function getRuntime() {
  return globalThis.chrome?.runtime || null;
}

export function syncBackgroundCalendarEventReminders(settings = state.settingsCache) {
  const runtime = getRuntime();
  if (!runtime?.sendMessage) {return;}
  runtime.sendMessage(
    { type: "calendar-event-reminder-settings-updated", settings },
    () => {
      void runtime.lastError;
    }
  );
}

function formatCalendarEventReminderOption(minutes) {
  if (minutes === 0) {return "At time of event";}
  if (minutes === 1) {return "1 minute before";}
  if (minutes < MINUTES_PER_HOUR) {return `${minutes} minutes before`;}
  if (minutes === MINUTES_PER_HOUR) {return "1 hour before";}
  if (minutes < GOOGLE_CALENDAR_EVENT_REMINDER_MAX_MINUTES && minutes % MINUTES_PER_HOUR === 0) {
    return `${minutes / MINUTES_PER_HOUR} hours before`;
  }
  if (minutes === GOOGLE_CALENDAR_EVENT_REMINDER_MAX_MINUTES) {return "1 day before";}
  return `${minutes} minutes before`;
}

function getCalendarEventReminderOptionMinutes(selectedMinutes) {
  if (GOOGLE_CALENDAR_EVENT_REMINDER_OPTION_MINUTES.includes(selectedMinutes)) {
    return GOOGLE_CALENDAR_EVENT_REMINDER_OPTION_MINUTES;
  }
  return [...GOOGLE_CALENDAR_EVENT_REMINDER_OPTION_MINUTES, selectedMinutes]
    .sort((left, right) => left - right);
}

function updateCalendarEventReminderInputValue(input) {
  const selectedMinutes = resolveGoogleCalendarEventReminderMinutes(state.settingsCache);
  if (input.tagName === "SELECT") {
    input.innerHTML = "";
    getCalendarEventReminderOptionMinutes(selectedMinutes).forEach((minutes) => {
      const option = globalThis.document.createElement("option");
      option.value = String(minutes);
      option.textContent = formatCalendarEventReminderOption(minutes);
      input.appendChild(option);
    });
  } else {
    input.min = String(GOOGLE_CALENDAR_EVENT_REMINDER_MIN_MINUTES);
    input.max = String(GOOGLE_CALENDAR_EVENT_REMINDER_MAX_MINUTES);
  }
  input.value = String(selectedMinutes);
}

export function initCalendarEventReminderSetting(persistSettingsSafely) {
  const input = getReminderMinutesInput();
  if (!input) {return () => {};}
  updateCalendarEventReminderInputValue(input);
  syncBackgroundCalendarEventReminders(state.settingsCache);
  function handleCalendarEventReminderMinutesChange() {
    const nextPartial = buildGoogleCalendarEventReminderSettings(input.value);
    input.value = String(nextPartial.googleCalendarEventReminderMinutes);
    persistSettingsSafely(
      nextPartial,
      "Failed to save Google Calendar event reminder setting."
    );
    syncBackgroundCalendarEventReminders({ ...state.settingsCache, ...nextPartial });
  }
  input.addEventListener("change", handleCalendarEventReminderMinutesChange);
  return () => {
    input.removeEventListener("change", handleCalendarEventReminderMinutesChange);
  };
}
