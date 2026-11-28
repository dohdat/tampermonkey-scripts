import {
  GOOGLE_CALENDAR_TRANSPARENCY_BUSY,
  GOOGLE_CALENDAR_TRANSPARENCY_FREE,
  HTTP_STATUS_CONFLICT
} from "../constants.js";

function normalizeGuestEmails(value = []) {
  return [...new Set(
    (Array.isArray(value) ? value : String(value || "").split(/[\s,;]+/))
      .map((email) => String(email || "").trim().toLowerCase())
      .filter(Boolean)
  )];
}

function normalizeTransparency(value) {
  return value === GOOGLE_CALENDAR_TRANSPARENCY_FREE
    ? GOOGLE_CALENDAR_TRANSPARENCY_FREE
    : GOOGLE_CALENDAR_TRANSPARENCY_BUSY;
}

function addOptionalPayloadFields(payload, {
  eventId,
  extendedProperties,
  colorId,
  transparency,
  attendees
}) {
  if (eventId) {payload.id = eventId;}
  if (extendedProperties) {payload.extendedProperties = extendedProperties;}
  if (colorId) {payload.colorId = colorId;}
  if (transparency) {payload.transparency = transparency;}
  if (attendees.length) {payload.attendees = attendees.map((email) => ({ email }));}
  return payload;
}

export function buildCreateEventPayload(title, start, end, options = {}) {
  const extendedProperties = options.extendedProperties || null;
  const description = options.description || "";
  const colorId = options.colorId || "", attendees = normalizeGuestEmails(options.attendees);
  const transparency = Object.prototype.hasOwnProperty.call(options, "transparency")
    ? normalizeTransparency(options.transparency)
    : "";
  const dateKey = options.allDay ? "date" : "dateTime";
  const payload = {
    summary: title || "",
    start: { [dateKey]: start },
    end: { [dateKey]: end },
    description
  };
  return addOptionalPayloadFields(payload, {
    eventId: options.eventId,
    extendedProperties,
    colorId,
    transparency,
    attendees
  });
}

export function isDuplicateCreateEventResponse(response, options = {}) {
  return response?.status === HTTP_STATUS_CONFLICT && Boolean(options.eventId);
}
