import { HTTP_STATUS_GONE, HTTP_STATUS_NOT_FOUND } from "../constants.js";
import { THREE_THOUSAND_FIVE_HUNDRED } from "./constants.js";
import { state } from "./state/page-state.js";
import { getExternalDeleteKey, getExternalDeletePayload } from "./calendar-interaction-routing.js";
import {
  removeExternalEventEntry,
  restoreExternalEventEntry,
  setDeleteButtonState
} from "./calendar-external-delete-state.js";
import { markExternalEventsCacheDirty, syncExternalEventsCache } from "./calendar-external.js";
import { sendExternalDeleteRequest } from "./calendar-external-events.js";
import {
  clearExternalEventHiddenOverride,
  persistExternalEventOverride
} from "./calendar-external-overrides.js";
import { undoExternalDelete } from "./calendar-external-delete-undo.js";
import { showNotificationBanner, showUndoBanner } from "./notifications.js";

const STALE_EXTERNAL_DELETE_ERROR_PATTERN =
  /\b(404|410)\b|not found|gone|already deleted|resource has been deleted|deleted resource/i;
const pendingExternalDeleteKeys = new Set(), externalDeleteQueue = [];
let externalDeleteQueueRunning = false;

function getFallbackRuntime() { return globalThis.chrome?.runtime || null; }

function getExternalDeletedKeySet() {
  if (state.calendarExternalDeletedKeys instanceof Set) {
    return state.calendarExternalDeletedKeys;
  }
  const normalized = Array.isArray(state.calendarExternalDeletedKeys)
    ? new Set(state.calendarExternalDeletedKeys.filter(Boolean))
    : new Set();
  state.calendarExternalDeletedKeys = normalized;
  return normalized;
}

function enqueueExternalDelete(task) {
  return new Promise((resolve, reject) => {
    externalDeleteQueue.push({ task, resolve, reject });
    runNextExternalDelete();
  });
}

function runNextExternalDelete() {
  if (externalDeleteQueueRunning) {return;}
  const next = externalDeleteQueue.shift();
  if (!next) {return;}
  externalDeleteQueueRunning = true;
  let taskResult;
  try {
    taskResult = next.task();
  } catch (error) {
    externalDeleteQueueRunning = false;
    next.reject(error);
    runNextExternalDelete();
    return;
  }
  Promise.resolve(taskResult)
    .then(next.resolve, next.reject)
    .finally(() => {
      externalDeleteQueueRunning = false;
      runNextExternalDelete();
    });
}

function removeExternalEvent(payload) {
  const result = removeExternalEventEntry(state.calendarExternalEvents, payload);
  state.calendarExternalEvents = result.remainingEvents;
  return result.removed;
}

function restoreExternalEvent(removed) {
  state.calendarExternalEvents = restoreExternalEventEntry(state.calendarExternalEvents, removed);
}

function syncExternalEventsCacheInBackground(events) {
  void syncExternalEventsCache(events).catch((error) => {
    console.warn("Failed to persist external calendar cache after delete.", error);
  });
}

function isAlreadyDeletedExternalDeleteError(value) {
  const status = Number(value?.status || value?.statusCode);
  if (status === HTTP_STATUS_NOT_FOUND || status === HTTP_STATUS_GONE) {return true;}
  const message = String(value?.error || value?.message || value || "");
  return STALE_EXTERNAL_DELETE_ERROR_PATTERN.test(message);
}

function finalizeExternalDelete(payload, deleteKey, removed, options) {
  const reRemoved = removeExternalEvent(payload);
  if (reRemoved) {
    options.renderCalendar?.();
  }
  markExternalEventsCacheDirty();
  const shouldRefreshAfterDelete =
    pendingExternalDeleteKeys.size === 1 && externalDeleteQueue.length === 0;
  if (shouldRefreshAfterDelete) {
    state.calendarExternalAllowFetch = true;
  }
  syncExternalEventsCacheInBackground(state.calendarExternalEvents);
  showUndoBanner("Event deleted.", async () => undoExternalDelete({
    deleteKey,
    deletedKeys: getExternalDeletedKeySet(),
    onRender: options.renderCalendar,
    removed,
    runtime: options.getRuntime?.() || getFallbackRuntime()
  }));
}

async function persistLocallyHiddenEvent(removed) {
  const event = removed?.event;
  if (!event) {return false;}
  return persistExternalEventOverride({
    calendarId: event.calendarId,
    eventId: event.id,
    start: event.start,
    end: event.end,
    hidden: true
  });
}

async function undoLocallyHiddenEvent(deleteKey, removed, wasPersisted, options) {
  const event = removed?.event;
  if (!event) {return;}
  if (wasPersisted) {
    await clearExternalEventHiddenOverride(event.calendarId, event.id);
  }
  getExternalDeletedKeySet().delete(deleteKey);
  restoreExternalEvent(removed);
  markExternalEventsCacheDirty();
  state.calendarExternalAllowFetch = true;
  syncExternalEventsCacheInBackground(state.calendarExternalEvents);
  options.renderCalendar?.();
  showNotificationBanner("Event restored locally.", {
    autoHideMs: THREE_THOUSAND_FIVE_HUNDRED
  });
}

export async function deleteExternalEventFromButton(deleteBtn, options = {}) {
  const payload = getExternalDeletePayload(deleteBtn);
  if (!payload) {return;}
  const deleteKey = getExternalDeleteKey(payload);
  if (!deleteKey || pendingExternalDeleteKeys.has(deleteKey)) {return;}
  pendingExternalDeleteKeys.add(deleteKey);
  getExternalDeletedKeySet().add(deleteKey);
  setDeleteButtonState(deleteBtn, true);
  showNotificationBanner("Deleting event...");
  const removed = removeExternalEvent(payload);
  if (removed) {
    options.renderCalendar?.();
  }
  await enqueueExternalDelete(async () => {
    try {
      const response = await sendExternalDeleteRequest(options.getRuntime?.() || getFallbackRuntime(), payload);
      if (!response?.ok) {
        if (isAlreadyDeletedExternalDeleteError(response)) {
          finalizeExternalDelete(payload, deleteKey, removed, options);
          return;
        }
        throw new Error(response?.error || "Failed to delete calendar event");
      }
      finalizeExternalDelete(payload, deleteKey, removed, options);
    } catch (error) {
      if (isAlreadyDeletedExternalDeleteError(error)) {
        finalizeExternalDelete(payload, deleteKey, removed, options);
        return;
      }
      markExternalEventsCacheDirty();
      state.calendarExternalAllowFetch = true;
      syncExternalEventsCacheInBackground(state.calendarExternalEvents);
      let locallyHiddenPersisted = false;
      try {
        locallyHiddenPersisted = await persistLocallyHiddenEvent(removed);
      } catch (persistError) {
        console.warn("Failed to save locally hidden calendar event.", persistError);
      }
      console.warn("Failed to delete Google Calendar event; hiding it locally.", error);
      showUndoBanner(
        "Delete failed; event hidden locally.",
        () => undoLocallyHiddenEvent(deleteKey, removed, locallyHiddenPersisted, options)
      );
    } finally {
      pendingExternalDeleteKeys.delete(deleteKey);
      setDeleteButtonState(deleteBtn, false);
    }
  });
}
