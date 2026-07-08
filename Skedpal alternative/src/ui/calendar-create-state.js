import { CALENDAR_OPTIMISTIC_CREATE_ID_PREFIX } from "../core/constants.js";
import {
  CALENDAR_COLOR_OVERRIDES,
  GOOGLE_CALENDAR_TRANSPARENCY_FREE,
  THIRTY_SIX,
  TWO
} from "../constants.js";

export function appendCreatedCalendarEvent(events, created) {
  return [
    ...(events || []),
    {
      ...created,
      source: "external",
      start: new Date(created.start),
      end: new Date(created.end)
    }
  ];
}

export function buildOptimisticCreatedCalendarEvent(payload, id = "") {
  const randomSuffix = Math.random().toString(THIRTY_SIX).slice(TWO);
  const optimisticId =
    id || `${CALENDAR_OPTIMISTIC_CREATE_ID_PREFIX}${Date.now()}:${randomSuffix}`;
  return {
    id: optimisticId,
    calendarId: payload?.calendarId || "",
    title: payload?.title || "Busy",
    description: payload?.description || "",
    colorHex: CALENDAR_COLOR_OVERRIDES[payload?.calendarId] || "",
    isBlocking: payload?.transparency !== GOOGLE_CALENDAR_TRANSPARENCY_FREE,
    start: payload?.start,
    end: payload?.end,
    source: "external",
    pendingCreate: true
  };
}

export function isOptimisticCreateEvent(event) {
  return Boolean(
    event?.pendingCreate ||
    String(event?.id || "").startsWith(CALENDAR_OPTIMISTIC_CREATE_ID_PREFIX)
  );
}

export function replaceOptimisticCreatedCalendarEvent(events, optimisticId, created) {
  let replaced = false;
  const next = (events || []).map((event) => {
    if (event?.id !== optimisticId) {return event;}
    replaced = true;
    return {
      ...created,
      source: "external",
      start: new Date(created.start),
      end: new Date(created.end)
    };
  });
  if (replaced) {return next;}
  return appendCreatedCalendarEvent(next, created);
}

export function removeOptimisticCreatedCalendarEvent(events, optimisticId) {
  return (events || []).filter((event) => event?.id !== optimisticId);
}

export function updateCalendarExternalEvent(events, payload) {
  const eventId = payload?.eventId || "";
  const calendarId = payload?.calendarId || "";
  if (!eventId || !calendarId) {return events || [];}
  return (events || []).map((event) => {
    if (event.id !== eventId || event.calendarId !== calendarId) {
      return event;
    }
    return {
      ...event,
      title: payload.title || "",
      description: payload.description || "",
      isBlocking: Object.prototype.hasOwnProperty.call(payload || {}, "transparency")
        ? payload.transparency !== GOOGLE_CALENDAR_TRANSPARENCY_FREE
        : event.isBlocking,
      start: payload.start,
      end: payload.end
    };
  });
}
