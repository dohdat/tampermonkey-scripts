import {
  DEFAULT_SCHEDULING_HORIZON_DAYS,
  GOOGLE_CALENDAR_SYNC_MIN_DAYS,
  GOOGLE_CALENDAR_SKEDPAL_SYNC_NAME,
  GOOGLE_CALENDAR_SKEDPAL_TASKS_NAME
} from "../constants.js";
import { DEFAULT_SETTINGS } from "../data/db.js";

function normalizeHorizonDays(value, min, max, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {return fallback;}
  return Math.min(max, Math.max(min, parsed));
}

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

function formatCalendarCount(count) {
  return `${count} calendar${count === 1 ? "" : "s"}`;
}

export function formatSelectedCalendarStatus(count) {
  return count ? `${formatCalendarCount(count)} selected.` : "No calendars selected.";
}

export function formatLoadedCalendarStatus(calendars, selectedIds) {
  const loadedCount = Array.isArray(calendars) ? calendars.length : 0;
  const selectedCount = Array.isArray(selectedIds) ? selectedIds.length : 0;
  if (!loadedCount) {return "No calendars available.";}
  return `${formatCalendarCount(loadedCount)} available. ${formatSelectedCalendarStatus(selectedCount)}`;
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

export function resolveCalendarTaskDestination(settings, { sectionId, subsectionId }) {
  const sections = settings?.sections;
  if (sectionId && (!Array.isArray(sections) || sections.some((section) => section?.id === sectionId))) {
    return { sectionId, subsectionId: subsectionId || "" };
  }
  return {
    sectionId: sections?.find?.((section) => section?.id)?.id || DEFAULT_SETTINGS.sections[0].id,
    subsectionId: ""
  };
}

export function resolveCalendarTaskSetting(settings, calendarId, maxSyncDays) {
  if (!calendarId) {
    return normalizeCalendarTaskSetting(null, maxSyncDays);
  }
  const settingsMap = getCalendarTaskSettingsById(settings);
  return normalizeCalendarTaskSetting(settingsMap[calendarId], maxSyncDays);
}

function hasCalendarRole(settings, key) {
  return Object.values(getCalendarTaskSettingsById(settings)).some((entry) => Boolean(entry?.[key]));
}

function findCalendarByName(calendars = [], name = "") {
  const target = String(name || "").trim().toLowerCase();
  return (Array.isArray(calendars) ? calendars : []).find(
    (entry) => entry?.id && String(entry.summary || "").trim().toLowerCase() === target
  ) || null;
}

function addSelectedId(ids, id) { if (id && !ids.includes(id)) {ids.push(id);} }

function buildRoleSetting(settings, calendarId, maxSyncDays, updates) {
  return {
    ...resolveCalendarTaskSetting(settings, calendarId, maxSyncDays),
    ...updates
  };
}

function applySetupRole({ enabled, calendars, calendarName, selectedIds, setupIds, taskSettings, settings, maxSyncDays, updates }) {
  if (!enabled) {return null;}
  const calendar = findCalendarByName(calendars, calendarName);
  if (!calendar?.id) {return null;}
  addSelectedId(selectedIds, calendar.id); setupIds.push(calendar.id);
  taskSettings[calendar.id] = buildRoleSetting(settings, calendar.id, maxSyncDays, updates);
  return calendar.id;
}

function resolveSetupDefaultId(settings, selectedIds, syncCalendarId, tasksCalendarId) {
  const preferredDefault = settings.defaultGoogleCalendarId || "";
  if (selectedIds.includes(preferredDefault)) {return preferredDefault;}
  return syncCalendarId || tasksCalendarId || selectedIds[0] || "";
}

export function resolveSkedpalSetupCalendarNeeds(settings = {}) {
  return {
    sync: !hasCalendarRole(settings, "syncScheduledEvents"),
    tasks: !hasCalendarRole(settings, "treatAsTasks")
  };
}

export function buildSkedpalSetupCalendarSettingsPatch(settings = {}, calendars = [], maxSyncDays = DEFAULT_SCHEDULING_HORIZON_DAYS) {
  const needs = resolveSkedpalSetupCalendarNeeds(settings);
  const selectedIds = Array.isArray(settings.googleCalendarIds) ? [...settings.googleCalendarIds] : [];
  const taskSettings = { ...getCalendarTaskSettingsById(settings) };
  const setupIds = [];
  const roleOptions = { calendars, selectedIds, setupIds, taskSettings, settings, maxSyncDays };
  const syncCalendarId = applySetupRole({ ...roleOptions, enabled: needs.sync, calendarName: GOOGLE_CALENDAR_SKEDPAL_SYNC_NAME, updates: { syncScheduledEvents: true, syncDays: maxSyncDays, showInAllowedTimeMaps: false } });
  const tasksCalendarId = applySetupRole({ ...roleOptions, enabled: needs.tasks, calendarName: GOOGLE_CALENDAR_SKEDPAL_TASKS_NAME, updates: { treatAsTasks: true } });
  if (!setupIds.length) {return null;}
  const hiddenGoogleCalendarIds = getHiddenGoogleCalendarIds(settings).filter((id) => !setupIds.includes(id));
  return {
    googleCalendarIds: selectedIds,
    defaultGoogleCalendarId: resolveSetupDefaultId(settings, selectedIds, syncCalendarId, tasksCalendarId),
    googleCalendarTaskSettings: taskSettings,
    hiddenGoogleCalendarIds
  };
}
