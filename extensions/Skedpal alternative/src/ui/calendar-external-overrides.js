import { saveSettings } from "../data/db.js";
import { GOOGLE_CALENDAR_TRANSPARENCY_FREE } from "../constants.js";
import { state } from "./state/page-state.js";

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object || {}, key);
}

export function buildExternalEventOverrideKey(calendarId, eventId) {
  const safeCalendarId = String(calendarId || "").trim();
  const safeEventId = String(eventId || "").trim();
  if (!safeCalendarId || !safeEventId) {return "";}
  return `${safeCalendarId}::${safeEventId}`;
}

function toValidDate(value) {
  const date = value instanceof Date ? value : new Date(value || "");
  return Number.isNaN(date.getTime()) ? null : date;
}

function hasValidOverrideRange(start, end) {
  return Boolean(start && end && end > start);
}

function applyOptionalTextFields(override, value) {
  if (hasOwn(value, "hidden")) {
    override.hidden = Boolean(value.hidden);
  }
  if (hasOwn(value, "collapsed")) {
    override.collapsed = Boolean(value.collapsed);
  }
  if (hasOwn(value, "title")) {
    override.title = value.title || "";
  }
  if (hasOwn(value, "description")) {
    override.description = value.description || "";
  }
  if (hasOwn(value, "isBlocking")) {
    override.isBlocking = value.isBlocking !== false;
  } else if (hasOwn(value, "transparency")) {
    override.isBlocking = value.transparency !== GOOGLE_CALENDAR_TRANSPARENCY_FREE;
  }
  return override;
}

function normalizeOverride(value) {
  const calendarId = String(value?.calendarId || "").trim();
  const eventId = String(value?.eventId || "").trim();
  const start = toValidDate(value?.start);
  const end = toValidDate(value?.end);
  if (!calendarId || !eventId || !hasValidOverrideRange(start, end)) {return null;}
  return applyOptionalTextFields({
    calendarId,
    eventId,
    start,
    end
  }, value);
}

function serializeOverride(value) {
  const override = normalizeOverride(value);
  if (!override) {return null;}
  return {
    ...override,
    start: override.start.toISOString(),
    end: override.end.toISOString(),
    updatedAt: new Date().toISOString()
  };
}

export function normalizeExternalEventOverrides(overrides = {}) {
  if (!overrides || typeof overrides !== "object") {return {};}
  return Object.entries(overrides).reduce((acc, [key, value]) => {
    const normalized = normalizeOverride(value);
    if (key && normalized) {
      acc[key] = normalized;
    }
    return acc;
  }, {});
}

export function applyExternalEventOverrides(events = [], settings = state.settingsCache) {
  const overrides = normalizeExternalEventOverrides(settings?.googleCalendarEventOverrides);
  if (!Object.keys(overrides).length) {return events || [];}
  return (events || []).reduce((result, event) => {
    const key = buildExternalEventOverrideKey(event?.calendarId, event?.id);
    const override = key ? overrides[key] : null;
    if (override?.hidden) {return result;}
    if (!override) {
      result.push(event);
      return result;
    }
    const next = {
      ...event,
      start: new Date(override.start),
      end: new Date(override.end),
      localOverride: true
    };
    if (hasOwn(override, "title")) {
      next.title = override.title || "";
    }
    if (hasOwn(override, "description")) {
      next.description = override.description || "";
    }
    if (hasOwn(override, "isBlocking")) {
      next.isBlocking = override.isBlocking !== false;
    }
    if (hasOwn(override, "collapsed")) {
      next.collapsed = Boolean(override.collapsed);
    }
    result.push(next);
    return result;
  }, []);
}

export async function persistExternalEventOverride(payload, options = {}) {
  const serialized = serializeOverride(payload);
  if (!serialized) {return false;}
  const key = buildExternalEventOverrideKey(serialized.calendarId, serialized.eventId);
  if (!key) {return false;}
  const existing = state.settingsCache?.googleCalendarEventOverrides || {};
  const nextSettings = {
    ...state.settingsCache,
    googleCalendarEventOverrides: {
      ...existing,
      [key]: {
        ...(existing[key] || {}),
        ...serialized
      }
    }
  };
  state.settingsCache = nextSettings;
  const saveSettingsFn = options.saveSettingsFn || saveSettings;
  await saveSettingsFn(nextSettings);
  return true;
}

export async function clearExternalEventHiddenOverride(calendarId, eventId, options = {}) {
  const key = buildExternalEventOverrideKey(calendarId, eventId);
  const existing = state.settingsCache?.googleCalendarEventOverrides || {};
  const override = existing[key];
  if (!key || !override?.hidden) {return false;}
  const visibleOverride = { ...override };
  delete visibleOverride.hidden;
  const nextSettings = {
    ...state.settingsCache,
    googleCalendarEventOverrides: {
      ...existing,
      [key]: visibleOverride
    }
  };
  const saveSettingsFn = options.saveSettingsFn || saveSettings;
  await saveSettingsFn(nextSettings);
  state.settingsCache = nextSettings;
  return true;
}

export async function setExternalEventCollapsedOverride(event, collapsed, options = {}) {
  if (!event?.calendarId || !event?.id) {return false;}
  return persistExternalEventOverride({
    calendarId: event.calendarId,
    eventId: event.id,
    start: event.start,
    end: event.end,
    collapsed: Boolean(collapsed)
  }, options);
}
