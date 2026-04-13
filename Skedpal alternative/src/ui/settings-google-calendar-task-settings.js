import { GOOGLE_CALENDAR_SYNC_MIN_DAYS } from "./constants.js";
import { normalizeHorizonDays } from "./utils.js";

export function getCalendarTaskSettingsById(settings) {
  const source = settings?.googleCalendarTaskSettings;
  return source && typeof source === "object" ? source : {};
}

export function getHiddenGoogleCalendarIds(settings) {
  const source = settings?.hiddenGoogleCalendarIds;
  return Array.isArray(source) ? source.filter(Boolean) : [];
}

export function isGoogleCalendarHidden(settings, calendarId) {
  if (!calendarId) {return false;}
  return getHiddenGoogleCalendarIds(settings).includes(calendarId);
}

export function filterVisibleGoogleCalendars(settings, calendars = []) {
  const hiddenIds = new Set(getHiddenGoogleCalendarIds(settings));
  const list = Array.isArray(calendars) ? calendars : [];
  if (!hiddenIds.size) {return list.filter((entry) => entry?.id);}
  return list.filter((entry) => entry?.id && !hiddenIds.has(entry.id));
}

export function formatLoadedCalendarStatus(calendars, selectedIds) {
  const loadedCount = Array.isArray(calendars) ? calendars.length : 0;
  const selectedCount = Array.isArray(selectedIds) ? selectedIds.length : 0;
  if (!loadedCount) {return "No calendars available.";}
  if (!selectedCount) {return `Loaded ${loadedCount} calendar(s).`;}
  return `Loaded ${loadedCount} calendar(s). Selected ${selectedCount}.`;
}

export function buildHiddenGoogleCalendarSettingsPatch(settings, calendarId) {
  const hiddenIds = new Set(getHiddenGoogleCalendarIds(settings));
  if (!calendarId) {
    return { hiddenGoogleCalendarIds: Array.from(hiddenIds) };
  }
  hiddenIds.add(calendarId);
  const selectedIds = Array.isArray(settings?.googleCalendarIds)
    ? settings.googleCalendarIds.filter((id) => id && id !== calendarId)
    : [];
  const preferredDefault = settings?.defaultGoogleCalendarId || "";
  const defaultGoogleCalendarId =
    preferredDefault && preferredDefault !== calendarId && selectedIds.includes(preferredDefault)
      ? preferredDefault
      : (selectedIds[0] || "");
  const nextTaskSettings = { ...getCalendarTaskSettingsById(settings) };
  delete nextTaskSettings[calendarId];
  return {
    googleCalendarIds: selectedIds,
    defaultGoogleCalendarId,
    googleCalendarTaskSettings: nextTaskSettings,
    hiddenGoogleCalendarIds: Array.from(hiddenIds)
  };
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
