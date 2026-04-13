import { GOOGLE_CALENDAR_SYNC_MIN_DAYS } from "./constants.js";
import { normalizeHorizonDays } from "./utils.js";

export function getCalendarTaskSettingsById(settings) {
  const source = settings?.googleCalendarTaskSettings;
  return source && typeof source === "object" ? source : {};
}

export function normalizeCalendarTaskSetting(setting, maxSyncDays) {
  if (!setting || typeof setting !== "object") {
    return {
      treatAsTasks: false,
      showInAllowedTimeMaps: true,
      sectionId: "",
      subsectionId: "",
      syncScheduledEvents: false,
      syncDays: maxSyncDays
    };
  }
  return {
    treatAsTasks: Boolean(setting.treatAsTasks),
    showInAllowedTimeMaps: setting.showInAllowedTimeMaps !== false,
    sectionId: setting.sectionId || "",
    subsectionId: setting.subsectionId || "",
    syncScheduledEvents: Boolean(setting.syncScheduledEvents),
    syncDays: normalizeHorizonDays(
      setting.syncDays,
      GOOGLE_CALENDAR_SYNC_MIN_DAYS,
      maxSyncDays,
      maxSyncDays
    )
  };
}

export function resolveCalendarTaskSetting(settings, calendarId, maxSyncDays) {
  if (!calendarId) {
    return normalizeCalendarTaskSetting(null, maxSyncDays);
  }
  const settingsMap = getCalendarTaskSettingsById(settings);
  return normalizeCalendarTaskSetting(settingsMap[calendarId], maxSyncDays);
}
