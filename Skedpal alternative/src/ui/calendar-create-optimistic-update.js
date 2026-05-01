import { THREE_THOUSAND_FIVE_HUNDRED } from "./constants.js";
import { markExternalEventsCacheDirty, syncExternalEventsCache } from "./calendar-external.js";
import {
  applyUpdatedEventAttendees,
  rememberGuestEmails,
  submitAddGuestsPayload
} from "./calendar-create-guests.js";
import { updateCalendarExternalEvent } from "./calendar-create-state.js";
import { showNotificationBanner } from "./notifications.js";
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
  } catch (error) {
    console.warn("Update failed.", error);
    showNotificationBanner(error?.userMessage || "Update failed.", {
      autoHideMs: THREE_THOUSAND_FIVE_HUNDRED
    });
  }
}

export function applyOptimisticUpdatePayload(payload, options) {
  applyUpdatedEvent(payload);
  applyUpdatedEventAttendees(payload, buildOptimisticAttendees(payload.guestEmails));
  void rememberGuestEmails(payload.guestEmails);
  markExternalEventsCacheDirty();
  syncExternalEventsCacheInBackground();
  options.renderCalendar?.();
  options.closeModal?.();
  void finishOptimisticUpdatePayload(payload, options);
}
