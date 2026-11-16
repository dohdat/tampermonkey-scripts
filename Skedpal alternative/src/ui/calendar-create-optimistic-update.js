import {
  GOOGLE_CALENDAR_TRANSPARENCY_BUSY,
  GOOGLE_CALENDAR_TRANSPARENCY_FREE,
  THREE_THOUSAND_FIVE_HUNDRED,
  TWO_THOUSAND_FIVE_HUNDRED
} from "../constants.js";
import { markExternalEventsCacheDirty, syncExternalEventsCache } from "./calendar-external.js";
import {
  applyUpdatedEventAttendees,
  rememberGuestEmails,
  normalizeGuestEmails,
  submitAddGuestsPayload
} from "./calendar-create-guests.js";
import { persistExternalEventOverride } from "./calendar-external-overrides.js";
import { updateCalendarExternalEvent } from "./calendar-create-state.js";
import { showNotificationBanner, showUndoBanner } from "./notifications.js";
import { state } from "./state/page-state.js";

function buildOptimisticAttendees(guestEmails = []) {
  return (guestEmails || []).map((email) => ({
    email,
    responseStatus: "needsAction"
  }));
}

function syncExternalEventsCacheInBackground() {
  syncExternalEventsCache(state.calendarExternalEvents).catch((error) => {
    console.warn("Failed to sync external events cache.", error);
  });
}

function applyUpdatedEvent(payload) {
  state.calendarExternalEvents = updateCalendarExternalEvent(state.calendarExternalEvents, payload);
}

function cloneDate(value) {
  const date = new Date(value || "");
  return Number.isNaN(date.getTime()) ? null : new Date(date.getTime());
}

function cloneAttendees(attendees = []) {
  return (Array.isArray(attendees) ? attendees : []).map((attendee) => ({ ...attendee }));
}

function findPreviousEventSnapshot(payload) {
  const event = (state.calendarExternalEvents || []).find((candidate) =>
    candidate?.id === payload?.eventId && candidate?.calendarId === payload?.calendarId
  );
  const start = cloneDate(event?.start);
  const end = cloneDate(event?.end);
  if (!event || !start || !end) {return null;}
  return {
    eventId: event.id,
    calendarId: event.calendarId,
    title: event.title || "",
    description: event.description || "",
    start,
    end,
    isBlocking: event.isBlocking !== false,
    attendees: cloneAttendees(event.attendees)
  };
}

function buildUndoPayload(previousEvent) {
  return {
    eventId: previousEvent.eventId,
    calendarId: previousEvent.calendarId,
    title: previousEvent.title,
    description: previousEvent.description,
    start: cloneDate(previousEvent.start),
    end: cloneDate(previousEvent.end),
    transparency: previousEvent.isBlocking === false
      ? GOOGLE_CALENDAR_TRANSPARENCY_FREE
      : GOOGLE_CALENDAR_TRANSPARENCY_BUSY,
    guestEmails: normalizeGuestEmails(
      previousEvent.attendees.map((attendee) => attendee?.email || "")
    )
  };
}

async function undoOptimisticUpdatePayload(previousEvent, options) {
  const undoPayload = buildUndoPayload(previousEvent);
  showNotificationBanner("Undoing...", { trackActivity: false });
  try {
    await options.submitUpdatePayload(undoPayload);
    const attendees = await submitAddGuestsPayload(options.runtime, {
      ...undoPayload,
      syncGuestList: true
    });
    applyUpdatedEvent(undoPayload);
    applyUpdatedEventAttendees(undoPayload, attendees);
    await persistExternalEventOverride(undoPayload);
    markExternalEventsCacheDirty();
    await syncExternalEventsCache(state.calendarExternalEvents);
    options.renderCalendar?.();
    showNotificationBanner("Changes reverted.", {
      autoHideMs: TWO_THOUSAND_FIVE_HUNDRED,
      trackActivity: false
    });
  } catch (error) {
    console.warn("Failed to undo external calendar update.", error);
    showNotificationBanner("Undo failed.", {
      autoHideMs: THREE_THOUSAND_FIVE_HUNDRED,
      trackActivity: false
    });
  }
}

async function finishOptimisticUpdatePayload(payload, options) {
  try {
    await options.submitUpdatePayload(payload);
    const attendees = await submitAddGuestsPayload(options.runtime, {
      ...payload,
      syncGuestList: true
    });
    applyUpdatedEventAttendees(payload, attendees);
    markExternalEventsCacheDirty();
    await syncExternalEventsCache(state.calendarExternalEvents);
    options.renderCalendar?.();
    if (options.previousEvent) {
      showUndoBanner(
        "Event updated.",
        () => undoOptimisticUpdatePayload(options.previousEvent, options),
        { trackActivity: false }
      );
    }
  } catch (error) {
    console.warn("Update failed.", error);
    showNotificationBanner(error?.userMessage || "Update failed.", {
      autoHideMs: THREE_THOUSAND_FIVE_HUNDRED,
      trackActivity: false
    });
  }
}

export function applyOptimisticUpdatePayload(payload, options) {
  const previousEvent = findPreviousEventSnapshot(payload);
  applyUpdatedEvent(payload);
  applyUpdatedEventAttendees(payload, buildOptimisticAttendees(payload.guestEmails));
  void rememberGuestEmails(payload.guestEmails);
  void persistExternalEventOverride(payload).catch((error) => {
    console.warn("Failed to save local calendar event override.", error);
  });
  markExternalEventsCacheDirty();
  syncExternalEventsCacheInBackground();
  options.renderCalendar?.();
  options.closeModal?.();
  void finishOptimisticUpdatePayload(payload, {
    ...options,
    previousEvent
  });
}
