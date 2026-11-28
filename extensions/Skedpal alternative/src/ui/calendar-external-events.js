import {
  GOOGLE_CALENDAR_TRANSPARENCY_FREE
} from "../constants.js";
import { getDayKey } from "./calendar-utils.js";

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object || {}, key);
}

function getPayloadTextValue(payload, event, key) {
  return hasOwn(payload, key) ? payload[key] || "" : event[key];
}

function getPayloadIsBlocking(payload, event) {
  return hasOwn(payload, "transparency")
    ? payload.transparency !== GOOGLE_CALENDAR_TRANSPARENCY_FREE
    : event.isBlocking;
}

export function buildExternalEventMeta(dataset) {
  if (!dataset) {return null;}
  const start = new Date(dataset.eventStart || "");
  const end = new Date(dataset.eventEnd || "");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {return null;}
  const eventId = dataset.eventExternalId || "";
  const calendarId = dataset.eventCalendarId || "";
  if (!eventId || !calendarId) {return null;}
  return {
    source: "external",
    eventId,
    calendarId,
    start,
    end
  };
}

export function getUpdatedExternalEvents(events, payload) {
  return (events || []).map((event) => {
    if (event.id === payload.eventId && event.calendarId === payload.calendarId) {
      return {
        ...event,
        title: getPayloadTextValue(payload, event, "title"),
        description: getPayloadTextValue(payload, event, "description"),
        isBlocking: getPayloadIsBlocking(payload, event),
        start: new Date(payload.start),
        end: new Date(payload.end)
      };
    }
    return event;
  });
}

function hasValidResponseEventTime(responseEvent, start, end) {
  return Boolean(
    responseEvent?.id &&
    responseEvent?.calendarId &&
    !Number.isNaN(start.getTime()) &&
    !Number.isNaN(end.getTime())
  );
}

function applyResponseBlocking(update, responseEvent, fallbackPayload) {
  if (hasOwn(responseEvent, "isBlocking")) {
    update.isBlocking = responseEvent.isBlocking !== false;
  } else if (hasOwn(fallbackPayload, "isBlocking")) {
    update.isBlocking = fallbackPayload.isBlocking !== false;
  }
  return update;
}

function applyFallbackTransparency(update, fallbackPayload) {
  if (hasOwn(fallbackPayload, "transparency")) {
    update.transparency = fallbackPayload.transparency || "";
  }
  return update;
}

export function buildExternalUpdatePayloadFromResponse(responseEvent, fallbackPayload) {
  const start = new Date(responseEvent?.start || "");
  const end = new Date(responseEvent?.end || "");
  if (!hasValidResponseEventTime(responseEvent, start, end)) {
    return fallbackPayload;
  }
  const update = {
    ...fallbackPayload,
    eventId: responseEvent.id,
    calendarId: responseEvent.calendarId,
    title: responseEvent.title || fallbackPayload?.title || "",
    description: responseEvent.description || fallbackPayload?.description || "",
    start,
    end
  };
  return applyFallbackTransparency(
    applyResponseBlocking(update, responseEvent, fallbackPayload),
    fallbackPayload
  );
}

function applyOptionalUpdateMessageFields(message, payload) {
  if (hasOwn(payload, "title")) {
    message.title = payload.title || "";
  }
  if (hasOwn(payload, "description")) {
    message.description = payload.description || "";
  }
  if (hasOwn(payload, "transparency")) {
    message.transparency = payload.transparency || "";
  }
  return message;
}

export async function sendExternalUpdateRequest(runtime, payload) {
  if (!runtime?.sendMessage) {
    throw new Error("Chrome runtime unavailable for calendar update.");
  }
  const message = {
    type: "calendar-update-event",
    calendarId: payload.calendarId,
    eventId: payload.eventId,
    start: payload.start.toISOString(),
    end: payload.end.toISOString()
  };
  applyOptionalUpdateMessageFields(message, payload);
  return new Promise((resolve, reject) => {
    runtime.sendMessage(message, (resp) => {
      if (runtime.lastError) {
        reject(new Error(runtime.lastError.message));
      } else {
        resolve(resp);
      }
    });
  });
}

export async function sendExternalAddGuestsRequest(runtime, payload) {
  if (!runtime?.sendMessage) {
    throw new Error("Chrome runtime unavailable for calendar guest updates.");
  }
  return new Promise((resolve, reject) => {
    runtime.sendMessage(
      {
        type: "calendar-add-guests",
        calendarId: payload.calendarId,
        eventId: payload.eventId,
        emails: payload.emails || []
      },
      (resp) => {
        if (runtime.lastError) {
          reject(new Error(runtime.lastError.message));
        } else {
          resolve(resp);
        }
      }
    );
  });
}

export async function sendExternalSetGuestsRequest(runtime, payload) {
  if (!runtime?.sendMessage) {
    throw new Error("Chrome runtime unavailable for calendar guest updates.");
  }
  return new Promise((resolve, reject) => {
    runtime.sendMessage(
      {
        type: "calendar-set-guests",
        calendarId: payload.calendarId,
        eventId: payload.eventId,
        emails: payload.emails || []
      },
      (resp) => {
        if (runtime.lastError) {
          reject(new Error(runtime.lastError.message));
        } else {
          resolve(resp);
        }
      }
    );
  });
}

export async function sendExternalDeleteRequest(runtime, payload) {
  if (!runtime?.sendMessage) {
    throw new Error("Chrome runtime unavailable for calendar deletion.");
  }
  return new Promise((resolve, reject) => {
    runtime.sendMessage(
      {
        type: "calendar-delete-event",
        calendarId: payload.calendarId,
        eventId: payload.eventId
      },
      (resp) => {
        if (runtime.lastError) {
          reject(new Error(runtime.lastError.message));
        } else {
          resolve(resp);
        }
      }
    );
  });
}

export async function sendExternalCreateRequest(runtime, payload) {
  if (!runtime?.sendMessage) {
    throw new Error("Chrome runtime unavailable for calendar creation.");
  }
  const formatDate = payload.allDay ? getDayKey : (date) => date.toISOString();
  return new Promise((resolve, reject) => {
    runtime.sendMessage(
      {
        type: "calendar-create-event",
        calendarId: payload.calendarId,
        title: payload.title || "",
        start: formatDate(payload.start),
        end: formatDate(payload.end),
        allDay: Boolean(payload.allDay),
        colorId: payload.colorId || "",
        description: payload.description || "",
        transparency: payload.transparency || "",
        guestEmails: payload.guestEmails || []
      },
      (resp) => {
        if (runtime.lastError) {
          reject(new Error(runtime.lastError.message));
        } else {
          resolve(resp);
        }
      }
    );
  });
}
