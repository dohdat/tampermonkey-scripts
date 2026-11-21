import {
  THREE_THOUSAND_FIVE_HUNDRED,
  TWO_THOUSAND_FIVE_HUNDRED
} from "./constants.js";
import { restoreExternalEventEntry } from "./calendar-external-delete-state.js";
import { sendExternalCreateRequest } from "./calendar-external-events.js";
import { markExternalEventsCacheDirty, syncExternalEventsCache } from "./calendar-external.js";
import { showNotificationBanner } from "./notifications.js";
import { parseExternalEventTitle } from "./calendar-external-title.js";
import { state } from "./state/page-state.js";

function parseEventDate(value) {
  const date = new Date(value || "");
  return Number.isNaN(date.getTime()) ? null : date;
}

function resolveEventDate(event, fallback, key) {
  return parseEventDate(event?.[key]) || parseEventDate(fallback?.[key]);
}

function firstTruthy(values = []) {
  return values.find((value) => Boolean(value)) || "";
}

function hasRequiredRestoredEventFields({ calendarId, end, id, start }) {
  return Boolean(id && calendarId && start && end);
}

export function buildRestoredExternalEvent(event = {}, fallback = {}) {
  const start = resolveEventDate(event, fallback, "start");
  const end = resolveEventDate(event, fallback, "end");
  const id = event.id || "";
  const calendarId = firstTruthy([event.calendarId, fallback.calendarId]);
  if (!hasRequiredRestoredEventFields({ calendarId, end, id, start })) {return null;}
  return {
    ...fallback,
    ...event,
    id,
    calendarId,
    title: firstTruthy([event.title, fallback.title]),
    start,
    end,
    source: "external"
  };
}

function syncExternalEventsCacheInBackground(events) {
  void syncExternalEventsCache(events).catch((error) => {
    console.warn("Failed to persist external calendar cache after undo.", error);
  });
}

function restoreCreatedExternalEvent(createdEvent, removed, onRender) {
  state.calendarExternalEvents = restoreExternalEventEntry(state.calendarExternalEvents, {
    event: createdEvent,
    index: removed?.index
  });
  onRender?.();
}

function showRestoreFailed() {
  showNotificationBanner("Restore failed.", { autoHideMs: THREE_THOUSAND_FIVE_HUNDRED });
}

function getRestoredActivityDetails(event) {
  const { displayTitle, embeddedUrl } = parseExternalEventTitle(event?.title || "");
  return {
    title: displayTitle || "this event",
    link: embeddedUrl || String(event?.link || "").trim()
  };
}

export async function undoExternalDelete({
  deleteKey,
  deletedKeys,
  onRender,
  removed,
  runtime
} = {}) {
  const event = removed?.event;
  const start = parseEventDate(event?.start);
  const end = parseEventDate(event?.end);
  if (!event?.calendarId || !start || !end) {
    showRestoreFailed();
    return false;
  }
  try {
    const response = await sendExternalCreateRequest(runtime, {
      calendarId: event.calendarId,
      title: event.title || "",
      start,
      end
    });
    if (!response?.ok) {
      throw new Error(response?.error || "Failed to restore calendar event");
    }
    const createdEvent = buildRestoredExternalEvent(response.event, event);
    if (!createdEvent) {
      throw new Error("Calendar event restore returned invalid data");
    }
    deletedKeys?.delete?.(deleteKey);
    state.calendarExternalAllowFetch = true;
    markExternalEventsCacheDirty();
    restoreCreatedExternalEvent(createdEvent, removed, onRender);
    syncExternalEventsCacheInBackground(state.calendarExternalEvents);
    const activity = getRestoredActivityDetails(event);
    showNotificationBanner("Event restored.", {
      autoHideMs: TWO_THOUSAND_FIVE_HUNDRED,
      activityTitle: activity.title,
      activityLink: activity.link
    });
    return true;
  } catch (error) {
    console.warn("Failed to restore Google Calendar event.", error);
    showRestoreFailed();
    return false;
  }
}
