import { CALENDAR_COLOR_OVERRIDES, DEFAULT_CALENDAR_IDS, GOOGLE_API_BASE, GOOGLE_CALENDAR_SKEDPAL_SYNC_NAME, GOOGLE_CALENDAR_SKEDPAL_TASKS_NAME, GOOGLE_CALENDAR_TRANSPARENCY_BUSY, GOOGLE_CALENDAR_TRANSPARENCY_FREE, HTTP_STATUS_GONE, HTTP_STATUS_FORBIDDEN, HTTP_STATUS_NOT_FOUND, HTTP_STATUS_UNAUTHORIZED, THREE, TWO_THOUSAND_FIVE_HUNDRED } from "../constants.js";
import {
  clearCachedAuthTokens,
  connectGoogleCalendarAuth,
  getAuthStatus,
  getAuthToken,
  removeCachedToken
} from "./google-calendar-auth.js";
import { buildCreateEventPayload } from "./google-calendar-create.js";
import { resolveDuplicateCreateEvent } from "./google-calendar-duplicate-create.js";

function parseIsoDate(value) {
  if (!value) {return null;}
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return null;}
  return date;
}

export function parseAllDayDate(value) {
  if (!value) {return null;}
  const parts = String(value).split("-").map((part) => Number(part));
  if (parts.length !== THREE || parts.some((part) => !Number.isFinite(part))) {return null;}
  const [year, month, day] = parts;
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

export function parseGoogleEventTime(time) {
  if (!time) {return null;}
  if (time.dateTime) {return parseIsoDate(time.dateTime);}
  if (time.date) {return parseAllDayDate(time.date);}
  return null;
}

function resolveEventColor(event, calendarId) {
  const colorId = event?.colorId || "";
  const colorHex = CALENDAR_COLOR_OVERRIDES[calendarId] || "";
  return { colorId, colorHex };
}

function resolveEventCreatedAt(event) {
  return event.created ?? "";
}

function normalizeGoogleTransparency(value) {
  return value === GOOGLE_CALENDAR_TRANSPARENCY_FREE
    ? GOOGLE_CALENDAR_TRANSPARENCY_FREE
    : GOOGLE_CALENDAR_TRANSPARENCY_BUSY;
}

function normalizeCancelledEvent(event, calendarId, includeCancelled) {
  if (event.status !== "cancelled") {return null;}
  if (!includeCancelled || !event.id) {return null;}
  return { id: event.id, calendarId, cancelled: true };
}

function normalizeTimedEvent(event, calendarId) {
  const start = parseGoogleEventTime(event.start);
  const end = parseGoogleEventTime(event.end);
  if (!start || !end || end <= start) {return null;}
  const { colorId, colorHex } = resolveEventColor(event, calendarId);
  const allDay = Boolean(event?.start?.date || event?.end?.date);
  return {
    id: event.id || "",
    calendarId,
    colorId,
    colorHex,
    title: event.summary || "Busy",
    link: event.htmlLink || "",
    description: event.description || "",
    createdAt: resolveEventCreatedAt(event),
    attendees: normalizeGoogleEventAttendees(event.attendees),
    extendedProperties: event.extendedProperties || null,
    allDay,
    isBlocking: event?.transparency !== GOOGLE_CALENDAR_TRANSPARENCY_FREE,
    start,
    end,
    source: "external"
  };
}

function normalizeGoogleEventAttendees(attendees = []) {
  return (Array.isArray(attendees) ? attendees : [])
    .map((attendee) => ({
      email: String(attendee?.email || "").trim(),
      displayName: attendee?.displayName || "",
      responseStatus: attendee?.responseStatus || "",
      self: Boolean(attendee?.self),
      organizer: Boolean(attendee?.organizer)
    }))
    .filter((attendee) => attendee.email);
}

export function normalizeGoogleEvent(event, calendarId, options = {}) {
  if (!event) {return null;}
  const cancelled = normalizeCancelledEvent(event, calendarId, options.includeCancelled);
  if (cancelled) {return cancelled;}
  if (event.status === "cancelled") {return null;}
  const normalized = normalizeTimedEvent(event, calendarId);
  if (!normalized) {return null;}
  const organizer = event.organizer;
  return { ...normalized, ...(event.recurringEventId ? { recurringEventId: event.recurringEventId, originalStartTime: event.originalStartTime } : {}), location: event.location || "", organizer: organizer ? { email: organizer.email || "", displayName: organizer.displayName || "" } : null };
}

export function normalizeBusyBlocks(calendarId, busyRanges = []) {
  return busyRanges
    .map((range) => {
      const start = parseIsoDate(range?.start);
      const end = parseIsoDate(range?.end);
      if (!start || !end || end <= start) {return null;}
      return { calendarId, start, end };
    })
    .filter(Boolean);
}

function getCalendarIds(overrides) {
  if (overrides !== null && overrides !== undefined) {
    return Array.isArray(overrides) ? overrides.filter(Boolean) : [];
  }
  return DEFAULT_CALENDAR_IDS;
}

export async function fetchWithAuth(url, options = {}, authOptions = {}) {
  const interactive = authOptions.interactive === true;
  const token = await getAuthToken(interactive);
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`
    }
  });
  if (response.status === HTTP_STATUS_UNAUTHORIZED || response.status === HTTP_STATUS_FORBIDDEN) {
    removeCachedToken(token);
    const retryToken = await getAuthToken(interactive);
    return fetch(url, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${retryToken}`
      }
    });
  }
  return response;
}

function appendExtendedPropertyFilters(params, filters) {
  if (!filters) {return;}
  const list = Array.isArray(filters) ? filters : [filters];
  list.filter(Boolean).forEach((filter) => {
    params.append("privateExtendedProperty", filter);
  });
}

const DEFAULT_EVENTS_FIELDS =
  "items(id,recurringEventId,summary,description,htmlLink,start,end,updated,colorId,status,location,organizer(email,displayName),attendees(email,displayName,responseStatus,self,organizer),extendedProperties,transparency),nextPageToken,nextSyncToken";
const BUSY_EVENTS_FIELDS =
  "items(start,end,status,transparency),nextPageToken";

function buildEventsParams(timeMin, timeMax, options, pageToken) {
  const params = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: String(TWO_THOUSAND_FIVE_HUNDRED),
    fields: options.fields || DEFAULT_EVENTS_FIELDS
  });
  appendExtendedPropertyFilters(params, options.privateExtendedProperty);
  if (options.syncToken) {
    params.set("syncToken", options.syncToken);
  }
  if (options.includeCancelled || options.syncToken) {
    params.set("showDeleted", "true");
  }
  if (pageToken) {
    params.set("pageToken", pageToken);
  }
  return params;
}

async function fetchEventsPage(calendarId, params, hasSyncToken) {
  const url = `${GOOGLE_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events?${params}`;
  const response = await fetchWithAuth(url, { method: "GET" });
  if (response.status === HTTP_STATUS_GONE && hasSyncToken) {
    await response.text().catch(() => "");
    return { reset: true, data: null };
  }
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar events error (${response.status}): ${text}`);
  }
  const data = await response.json();
  return { reset: false, data };
}

async function fetchPagedEvents(calendarId, timeMin, timeMax, options = {}) {
  const events = [];
  let pageToken = "";
  let nextSyncToken = "";
  do {
    const params = buildEventsParams(timeMin, timeMax, options, pageToken);
    const { reset, data } = await fetchEventsPage(
      calendarId,
      params,
      Boolean(options.syncToken)
    );
    if (reset) {
      return { events: [], nextSyncToken: "", reset: true };
    }
    (data.items || []).forEach((event) => {
      const normalized = normalizeGoogleEvent(event, calendarId, {
        includeCancelled: options.includeCancelled || Boolean(options.syncToken)
      });
      if (normalized) {events.push(normalized);}
    });
    pageToken = data.nextPageToken || "";
    if (data.nextSyncToken) {nextSyncToken = data.nextSyncToken;}
  } while (pageToken);
  return { events, nextSyncToken, reset: false };
}

async function fetchCalendarEventsForId({
  calendarId,
  timeMin,
  timeMax,
  privateExtendedProperty,
  syncToken,
  includeCancelled,
  fields
}) {
  const options = {
    privateExtendedProperty,
    syncToken,
    includeCancelled: includeCancelled || Boolean(syncToken),
    fields
  };
  let pageResult = await fetchPagedEvents(calendarId, timeMin, timeMax, options);
  if (pageResult.reset && syncToken) {
    pageResult = await fetchPagedEvents(calendarId, timeMin, timeMax, {
      ...options,
      syncToken: ""
    });
  }
  return pageResult;
}

export async function fetchCalendarEvents({
  timeMin,
  timeMax,
  calendarIds = null,
  privateExtendedProperty = null,
  syncTokensByCalendar = null,
  includeCancelled = false,
  includeSyncTokens = false,
  fields = ""
}) {
  const ids = getCalendarIds(calendarIds);
  const events = [];
  const deletedEvents = [];
  const nextTokens = {};
  const requestedTokens =
    syncTokensByCalendar && typeof syncTokensByCalendar === "object"
      ? syncTokensByCalendar
      : null;
  const isIncremental = Boolean(requestedTokens);
  const pageResults = await Promise.all(ids.map(async (calendarId) => {
    const syncToken = requestedTokens?.[calendarId] || "";
    const pageResult = await fetchCalendarEventsForId({
      calendarId,
      timeMin,
      timeMax,
      privateExtendedProperty,
      syncToken,
      includeCancelled,
      fields
    });
    return { calendarId, pageResult };
  }));
  pageResults.forEach(({ calendarId, pageResult }) => {
    if (pageResult.nextSyncToken) {
      nextTokens[calendarId] = pageResult.nextSyncToken;
    }
    (pageResult.events || []).forEach((event) => {
      if (event.cancelled) {
        deletedEvents.push({ id: event.id, calendarId });
        return;
      }
      events.push(event);
    });
  });
  if (!includeSyncTokens) {
    return events;
  }
  return {
    events,
    deletedEvents,
    syncTokensByCalendar: nextTokens,
    isIncremental
  };
}

export function normalizeBusyBlocksFromEvents(events = []) {
  return (events || [])
    .map((event) => {
      if (!event || event.allDay || event.isBlocking === false) {return null;}
      const start = parseIsoDate(event.start);
      const end = parseIsoDate(event.end);
      if (!start || !end || end <= start) {return null;}
      return {
        calendarId: event.calendarId || "",
        start,
        end
      };
    })
    .filter(Boolean);
}

export async function fetchTimedBusy({
  timeMin,
  timeMax,
  calendarIds = null
}) {
  const events = await fetchCalendarEvents({
    timeMin,
    timeMax,
    calendarIds,
    fields: BUSY_EVENTS_FIELDS
  });
  return normalizeBusyBlocksFromEvents(events);
}

export async function deleteCalendarEvent(calendarId, eventId) {
  if (!calendarId || !eventId) {
    throw new Error("Missing calendarId or eventId");
  }
  const url = `${GOOGLE_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
  const response = await fetchWithAuth(url, { method: "DELETE" });
  if (response.status === HTTP_STATUS_GONE || response.status === HTTP_STATUS_NOT_FOUND) {
    return true;
  }
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar delete error (${response.status}): ${text}`);
  }
  return true;
}

function buildUpdateEventPayload(start, end, options = {}) {
  const payload = {
    start: { dateTime: start },
    end: { dateTime: end }
  };
  if (Object.prototype.hasOwnProperty.call(options, "title")) {
    payload.summary = options.title || "";
  }
  if (Object.prototype.hasOwnProperty.call(options, "description")) {
    payload.description = options.description || "";
  }
  if (options?.colorId) {
    payload.colorId = options.colorId;
  }
  if (Object.prototype.hasOwnProperty.call(options, "transparency")) {
    payload.transparency = normalizeGoogleTransparency(options.transparency);
  }
  if (Object.prototype.hasOwnProperty.call(options, "attendees")) { payload.attendees = normalizeGuestEmails(options.attendees).map((email) => ({ email })); }
  return payload;
}

export async function updateCalendarEvent(calendarId, eventId, start, end, options = {}) {
  if (!calendarId || !eventId || !start || !end) {
    throw new Error("Missing calendar update data");
  }
  const payload = buildUpdateEventPayload(start, end, options);
  const params = new URLSearchParams({ sendUpdates: options.sendUpdates || "none" });
  const url = `${GOOGLE_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?${params}`;
  const response = await fetchWithAuth(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...payload
    })
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar update error (${response.status}): ${text}`);
  }
  const data = typeof response.json === "function"
    ? await response.json().catch(() => null)
    : null;
  return normalizeGoogleEvent(data, calendarId) || true;
}

function normalizeGuestEmails(emails = []) {
  return [...new Set(
    (Array.isArray(emails) ? emails : [])
      .map((email) => String(email || "").trim().toLowerCase())
      .filter(Boolean)
  )];
}

function mergeEventAttendees(existing = [], emails = []) {
  const byEmail = new Map();
  normalizeGoogleEventAttendees(existing).forEach((attendee) => {
    byEmail.set(attendee.email.toLowerCase(), {
      email: attendee.email,
      ...(attendee.displayName ? { displayName: attendee.displayName } : {}),
      ...(attendee.responseStatus ? { responseStatus: attendee.responseStatus } : {})
    });
  });
  normalizeGuestEmails(emails).forEach((email) => {
    if (!byEmail.has(email)) {
      byEmail.set(email, { email });
    }
  });
  return [...byEmail.values()];
}

function pickEventAttendees(existing = [], emails = []) {
  const byEmail = new Map();
  normalizeGoogleEventAttendees(existing).forEach((attendee) => {
    byEmail.set(attendee.email.toLowerCase(), attendee);
  });
  return normalizeGuestEmails(emails).map((email) => {
    const attendee = byEmail.get(email);
    return attendee
      ? {
        email: attendee.email,
        ...(attendee.displayName ? { displayName: attendee.displayName } : {}),
        ...(attendee.responseStatus ? { responseStatus: attendee.responseStatus } : {})
      }
      : { email };
  });
}

async function fetchCalendarEventGuestData(calendarId, eventId) {
  const params = new URLSearchParams({
    fields: "attendees(email,displayName,responseStatus,self,organizer)"
  });
  const url =
    `${GOOGLE_API_BASE}/calendars/${encodeURIComponent(calendarId)}` +
    `/events/${encodeURIComponent(eventId)}?${params}`;
  const response = await fetchWithAuth(url, { method: "GET" });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar event guests error (${response.status}): ${text}`);
  }
  return response.json();
}

export async function addCalendarEventGuests(calendarId, eventId, emails = []) {
  if (!calendarId || !eventId) {
    throw new Error("Missing calendar guest update data");
  }
  const normalizedEmails = normalizeGuestEmails(emails);
  if (!normalizedEmails.length) {
    throw new Error("Missing guest email");
  }
  const existingEvent = await fetchCalendarEventGuestData(calendarId, eventId);
  const attendees = mergeEventAttendees(existingEvent.attendees || [], normalizedEmails);
  const params = new URLSearchParams({ sendUpdates: "all" });
  const url =
    `${GOOGLE_API_BASE}/calendars/${encodeURIComponent(calendarId)}` +
    `/events/${encodeURIComponent(eventId)}?${params}`;
  const response = await fetchWithAuth(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ attendees })
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar add guests error (${response.status}): ${text}`);
  }
  const data = await response.json().catch(() => ({ attendees }));
  return normalizeGoogleEventAttendees(data.attendees || attendees);
}

export async function setCalendarEventGuests(calendarId, eventId, emails = []) {
  if (!calendarId || !eventId) {
    throw new Error("Missing calendar guest update data");
  }
  const existingEvent = await fetchCalendarEventGuestData(calendarId, eventId);
  const attendees = pickEventAttendees(existingEvent.attendees || [], emails);
  const params = new URLSearchParams({ sendUpdates: "all" });
  const url =
    `${GOOGLE_API_BASE}/calendars/${encodeURIComponent(calendarId)}` +
    `/events/${encodeURIComponent(eventId)}?${params}`;
  const response = await fetchWithAuth(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ attendees })
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar set guests error (${response.status}): ${text}`);
  }
  const data = await response.json().catch(() => ({ attendees }));
  return normalizeGoogleEventAttendees(data.attendees || attendees);
}

export async function createCalendarEvent(calendarId, title, start, end, options = {}) {
  if (!calendarId || !start || !end) {
    throw new Error("Missing calendar create data");
  }
  const attendees = normalizeGuestEmails(options.attendees), params = attendees.length ? `?${new URLSearchParams({ sendUpdates: options.sendUpdates || "all" })}` : "";
  const url = `${GOOGLE_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events${params}`;
  const payload = buildCreateEventPayload(title, start, end, options);
  const response = await fetchWithAuth(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const duplicate = await resolveDuplicateCreateEvent({
    response,
    calendarId,
    title,
    start,
    end,
    options,
    payload,
    url,
    request: fetchWithAuth,
    normalizeEvent: normalizeGoogleEvent
  });
  if (duplicate.handled) {return duplicate.event;}
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar create error (${response.status}): ${text}`);
  }
  const data = await response.json();
  return normalizeGoogleEvent(data, calendarId);
}

function normalizeCalendarListEntry(entry = {}) {
  return {
    id: entry.id || "",
    summary: entry.summary || "",
    primary: Boolean(entry.primary),
    accessRole: entry.accessRole || "",
    backgroundColor: entry.backgroundColor || "",
    foregroundColor: entry.foregroundColor || ""
  };
}

function normalizeCalendarSummary(value = "") { return String(value || "").trim().toLowerCase(); }

function findCalendarBySummary(calendars = [], summary = "") {
  const target = normalizeCalendarSummary(summary);
  return (Array.isArray(calendars) ? calendars : []).find(
    (entry) => entry?.id && normalizeCalendarSummary(entry.summary) === target
  ) || null;
}

export async function createSecondaryCalendar(summary) {
  const name = String(summary || "").trim();
  if (!name) {throw new Error("Missing calendar summary");}
  const response = await fetchWithAuth(`${GOOGLE_API_BASE}/calendars`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ summary: name })
  }, { interactive: true });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar create calendar error (${response.status}): ${text}`);
  }
  return normalizeCalendarListEntry(await response.json());
}

async function ensureCalendarBySummary(calendars, summary) {
  const existing = findCalendarBySummary(calendars, summary);
  if (existing) {return { calendar: existing, created: false };}
  const calendar = await createSecondaryCalendar(summary);
  calendars.push(calendar);
  return { calendar, created: true };
}

export async function ensureSkedpalSetupCalendars(calendars = [], options = {}) {
  const list = Array.isArray(calendars) ? [...calendars] : [];
  const created = [];
  if (options.sync) {
    const result = await ensureCalendarBySummary(list, GOOGLE_CALENDAR_SKEDPAL_SYNC_NAME);
    if (result.created) {created.push(result.calendar);}
  }
  if (options.tasks) {
    const result = await ensureCalendarBySummary(list, GOOGLE_CALENDAR_SKEDPAL_TASKS_NAME);
    if (result.created) {created.push(result.calendar);}
  }
  return { calendars: list, created };
}

export async function fetchCalendarList(options = {}) {
  const params = new URLSearchParams({
    minAccessRole: "reader",
    showHidden: "false"
  });
  const response = await fetchWithAuth(
    `${GOOGLE_API_BASE}/users/me/calendarList?${params}`,
    { method: "GET" },
    { interactive: options.interactive === true }
  );
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar list error (${response.status}): ${text}`);
  }
  const data = await response.json();
  return (data.items || []).map((entry) => normalizeCalendarListEntry(entry));
}

export async function fetchFreeBusy({
  timeMin,
  timeMax,
  calendarIds = null
}) {
  const ids = getCalendarIds(calendarIds);
  const response = await fetchWithAuth(`${GOOGLE_API_BASE}/freeBusy`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      timeMin,
      timeMax,
      items: ids.map((id) => ({ id }))
    })
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar freeBusy error (${response.status}): ${text}`);
  }
  const data = await response.json();
  const calendars = data.calendars || {};
  const busy = [];
  Object.entries(calendars).forEach(([calendarId, details]) => {
    busy.push(...normalizeBusyBlocks(calendarId, details?.busy || []));
  });
  return busy;
}

export {
  DEFAULT_CALENDAR_IDS,
  clearCachedAuthTokens,
  connectGoogleCalendarAuth,
  getAuthStatus
};
