import {
  GOOGLE_API_BASE,
  HTTP_STATUS_GONE,
  HTTP_STATUS_NOT_FOUND
} from "../constants.js";
import {
  buildCreateEventPayload,
  isDuplicateCreateEventResponse
} from "./google-calendar-create.js";

function buildEventUrl(calendarId, eventId) {
  return `${GOOGLE_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
}

async function fetchDuplicateEvent({ calendarId, eventId, request }) {
  const response = await request(buildEventUrl(calendarId, eventId), { method: "GET" });
  if (response.ok) {return response.json().catch(() => null);}
  if (response.status === HTTP_STATUS_GONE || response.status === HTTP_STATUS_NOT_FOUND) {return null;}
  const text = await response.text();
  throw new Error(`Google Calendar duplicate event fetch error (${response.status}): ${text}`);
}

async function createReplacementEvent({ url, title, start, end, options, request, calendarId, normalizeEvent }) {
  const payload = buildCreateEventPayload(title, start, end, { ...options, eventId: "" });
  const response = await request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Calendar replacement create error (${response.status}): ${text}`);
  }
  return normalizeEvent(await response.json(), calendarId);
}

export async function resolveDuplicateCreateEvent({
  response,
  calendarId,
  title,
  start,
  end,
  options,
  payload,
  url,
  request,
  normalizeEvent
}) {
  if (!isDuplicateCreateEventResponse(response, options)) {return { handled: false, event: null };}
  const existing = await fetchDuplicateEvent({ calendarId, eventId: options.eventId, request });
  if (existing?.status !== "cancelled") {
    return { handled: true, event: normalizeEvent(existing, calendarId) || normalizeEvent(payload, calendarId) };
  }
  const event = await createReplacementEvent({
    url,
    title,
    start,
    end,
    options,
    request,
    calendarId,
    normalizeEvent
  });
  return { handled: true, event };
}
