import { GOOGLE_CALENDAR_TRANSPARENCY_FREE } from "../constants.js";
import {
  THREE_THOUSAND_FIVE_HUNDRED,
  TWO_THOUSAND_FIVE_HUNDRED
} from "./constants.js";
import { removeExternalEventEntry, restoreExternalEventEntry } from "./calendar-external-delete-state.js";
import { sendExternalCreateRequest } from "./calendar-external-events.js";
import { buildExternalEventOverrideKey, persistExternalEventOverride } from "./calendar-external-overrides.js";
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
  const { calendarId, id: eventId } = createdEvent;
  const { remainingEvents } = removeExternalEventEntry(state.calendarExternalEvents, { calendarId, eventId });
  state.calendarExternalEvents = restoreExternalEventEntry(remainingEvents, {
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

function buildRestorePayload(event, start, end, localView) {
  return {
    calendarId: event.calendarId,
    title: event.title || "",
    start,
    end,
    allDay: event.allDay,
    colorId: event.colorId,
    description: Object.hasOwn(localView, "description") ? "" : event.description,
    transparency: event.isBlocking === false ? GOOGLE_CALENDAR_TRANSPARENCY_FREE : ""
  };
}

function getRestoredLocalView(event) {
  const key = buildExternalEventOverrideKey(event.calendarId, event.id);
  const override = state.settingsCache?.googleCalendarEventOverrides?.[key];
  const localView = {};
  if (event.collapsed) {localView.collapsed = true;}
  if (override && Object.hasOwn(override, "description")) {
    localView.description = override.description;
  }
  return localView;
}

async function persistRestoredLocalView(event, localView) {
  if (!Object.keys(localView).length) {return;}
  const { calendarId, id: eventId, start, end } = event;
  try {
    await persistExternalEventOverride({ calendarId, eventId, start, end, ...localView });
  } catch (error) {
    console.warn("Failed to save the restored calendar event's local display settings.", error);
  }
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
  if (!event?.calendarId || !start || !end || end <= start) {
    showRestoreFailed();
    return false;
  }
  try {
    const localView = getRestoredLocalView(event);
    const response = await sendExternalCreateRequest(runtime, buildRestorePayload(event, start, end, localView));
    if (!response?.ok) {
      throw new Error(response?.error || "Failed to restore calendar event");
    }
    const createdEvent = buildRestoredExternalEvent(response.event, event);
    if (!createdEvent) {
      throw new Error("Calendar event restore returned invalid data");
    }
    await persistRestoredLocalView(createdEvent, localView);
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
