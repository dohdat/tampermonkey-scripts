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

export function buildCreateEventPayload(title, start, end, options = {}) {
  const extendedProperties = options.extendedProperties || null;
  const description = options.description || "";
  const colorId = options.colorId || "", attendees = normalizeGuestEmails(options.attendees);
  const transparency = Object.prototype.hasOwnProperty.call(options, "transparency")
    ? normalizeTransparency(options.transparency)
    : "";
  return {
    id: options.eventId,
    summary: title || "",
    start: { dateTime: start },
    end: { dateTime: end },
    description,
    ...(extendedProperties ? { extendedProperties } : {}),
    ...(colorId ? { colorId } : {}),
    ...(transparency ? { transparency } : {}),
    ...(attendees.length ? { attendees: attendees.map((email) => ({ email })) } : {})
  };
}

export function isDuplicateCreateEventResponse(response, options = {}) {
  return response?.status === HTTP_STATUS_CONFLICT && Boolean(options.eventId);
}
