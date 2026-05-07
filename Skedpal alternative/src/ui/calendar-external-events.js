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
        title: Object.prototype.hasOwnProperty.call(payload || {}, "title")
          ? payload.title || ""
          : event.title,
        description: Object.prototype.hasOwnProperty.call(payload || {}, "description")
          ? payload.description || ""
          : event.description,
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

export function buildExternalUpdatePayloadFromResponse(responseEvent, fallbackPayload) {
  const start = new Date(responseEvent?.start || "");
  const end = new Date(responseEvent?.end || "");
  if (!hasValidResponseEventTime(responseEvent, start, end)) {
    return fallbackPayload;
  }
  return {
    ...fallbackPayload,
    eventId: responseEvent.id,
    calendarId: responseEvent.calendarId,
    title: responseEvent.title || fallbackPayload?.title || "",
    description: responseEvent.description || fallbackPayload?.description || "",
    start,
    end
  };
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
  if (Object.prototype.hasOwnProperty.call(payload || {}, "title")) {
    message.title = payload.title || "";
  }
  if (Object.prototype.hasOwnProperty.call(payload || {}, "description")) {
    message.description = payload.description || "";
  }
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
  return new Promise((resolve, reject) => {
    runtime.sendMessage(
      {
        type: "calendar-create-event",
        calendarId: payload.calendarId,
        title: payload.title || "",
        start: payload.start.toISOString(),
        end: payload.end.toISOString(),
        description: payload.description || ""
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
