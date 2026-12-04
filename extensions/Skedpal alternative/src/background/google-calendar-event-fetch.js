import { GOOGLE_API_BASE, HTTP_STATUS_GONE, HTTP_STATUS_NOT_FOUND } from "../constants.js";
import { fetchWithAuth, normalizeGoogleEvent } from "./google-calendar.js";

const SINGLE_EVENT_FIELDS =
  "id,status,summary,description,htmlLink,start,end,colorId,created,location,organizer(email,displayName),attendees(email,displayName,responseStatus,self,organizer),extendedProperties,transparency";

export async function fetchCalendarEvent(calendarId, eventId) {
  if (!calendarId || !eventId) {
    throw new Error("Missing calendarId or eventId");
  }
  const params = new URLSearchParams({ fields: SINGLE_EVENT_FIELDS });
  const url =
    `${GOOGLE_API_BASE}/calendars/${encodeURIComponent(calendarId)}` +
    `/events/${encodeURIComponent(eventId)}?${params}`;
  const response = await fetchWithAuth(url, { method: "GET" });
  if (response.status === HTTP_STATUS_GONE || response.status === HTTP_STATUS_NOT_FOUND) {
    return null;
  }
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar event fetch error (${response.status}): ${text}`);
  }
  const data = typeof response.json === "function"
    ? await response.json().catch(() => null)
    : null;
  return normalizeGoogleEvent(data, calendarId);
}

export function getCalendarRepeatInstanceId(event, seriesId = event.recurringEventId) {
  const originalStart = Date.parse(event.originalStartTime?.dateTime);
  return seriesId && Number.isFinite(originalStart) ? `${seriesId}:${new Date(originalStart).toISOString()}` : event.id;
}

function normalizeSeriesInstance(event, seriesId) {
  if (event.status === "cancelled" || !event.start?.dateTime || !event.id) {return null;}
  return { id: getCalendarRepeatInstanceId(event, seriesId), start: event.start.dateTime };
}

export async function fetchCalendarSeriesInstances({ calendarId, seriesId, timeMin, timeMax }) {
  const path = `${GOOGLE_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(seriesId)}/instances`;
  const params = new URLSearchParams({ timeMin, timeMax, fields: "items(id,status,start,originalStartTime),nextPageToken" });
  const instances = [];
  let pageToken;
  do {
    if (pageToken) {params.set("pageToken", pageToken);}
    const response = await fetchWithAuth(`${path}?${params}`, { method: "GET" });
    if (response.status === HTTP_STATUS_GONE || response.status === HTTP_STATUS_NOT_FOUND) {return [];}
    if (!response.ok) {throw new Error(`Calendar series request failed (${response.status})`);}
    const { items = [], nextPageToken } = await response.json();
    instances.push(...items.map((event) => normalizeSeriesInstance(event, seriesId)).filter(Boolean));
    pageToken = nextPageToken;
  } while (pageToken);
  return instances;
}
