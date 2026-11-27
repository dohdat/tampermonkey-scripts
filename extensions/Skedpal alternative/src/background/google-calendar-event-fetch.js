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
