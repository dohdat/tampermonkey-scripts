import { HTTP_STATUS_GONE, HTTP_STATUS_NOT_FOUND } from "../constants.js";
import { THREE_THOUSAND_FIVE_HUNDRED, domRefs } from "./constants.js";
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
import { parseExternalEventTitle } from "./calendar-external-title.js";
import { clearStoredNotificationActivityUndo, registerNotificationActivityUndoAction } from "./notification-activity.js";
import { showNotificationBanner, showUndoBanner } from "./notifications.js";
import { getCalendarViewSettings } from "./calendar-view-menu.js";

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

function getDeletedEventActivityDetails(removed, payload) {
  const event = removed?.event;
  const rawTitle = String(event?.title || payload?.title || "").trim();
  const { displayTitle, embeddedUrl } = parseExternalEventTitle(rawTitle);
  return {
    title: displayTitle || "this event",
    link: embeddedUrl || String(event?.link || "").trim()
  };
}

function serializeRemovedExternalEvent(removed) {
  const event = removed?.event;
  if (!event) {return null;}
  return {
    index: Number.isInteger(removed.index) ? removed.index : undefined,
    event: {
      ...event,
      start: event.start instanceof Date ? event.start.toISOString() : event.start || "",
      end: event.end instanceof Date ? event.end.toISOString() : event.end || ""
    }
  };
}

function deserializeRemovedExternalEvent(value) {
  if (!value?.event) {return null;}
  return {
    index: Number.isInteger(value.index) ? value.index : undefined,
    event: {
      ...value.event,
      start: new Date(value.event.start || ""),
      end: new Date(value.event.end || "")
    }
  };
}

function renderCalendarAfterActivityUndo() {
  if (!domRefs.calendarGrid) {return;}
  void import("./calendar.js")
    .then(({ renderCalendar }) => renderCalendar())
    .catch((error) => console.warn("Failed to refresh calendar after activity undo.", error));
}

function buildExternalDeleteUndoAction(deleteKey, removed, locallyHidden = false) {
  const serializedRemoved = serializeRemovedExternalEvent(removed);
  if (!deleteKey || !serializedRemoved) {return null;}
  return {
    type: "external-calendar-delete",
    deleteKey,
    locallyHidden,
    removed: serializedRemoved
  };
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
  const activity = getDeletedEventActivityDetails(removed, payload);
  const activityId = showUndoBanner("Event deleted.", () => undoExternalDelete({
    deleteKey,
    deletedKeys: getExternalDeletedKeySet(),
    onRender: () => renderAfterExternalDeleteUndo(activityId, options.renderCalendar),
    removed,
    runtime: options.getRuntime?.() || getFallbackRuntime()
  }), {
    activityMessage: "Event deleted:",
    activityTitle: activity.title,
    activityLink: activity.link,
    activityUndoAction: buildExternalDeleteUndoAction(deleteKey, removed)
  });
  if (activityId && getCalendarViewSettings().showDeletedEvents) {options.renderCalendar?.();}
}

function renderAfterExternalDeleteUndo(activityId, renderCalendar) {
  if (getCalendarViewSettings().showDeletedEvents) {
    clearStoredNotificationActivityUndo(activityId);
  }
  renderCalendar?.();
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
  const activity = getDeletedEventActivityDetails(removed, null);
  showNotificationBanner("Event restored locally.", {
    autoHideMs: THREE_THOUSAND_FIVE_HUNDRED,
    activityTitle: activity.title,
    activityLink: activity.link
  });
}

export async function deleteExternalEventFromButton(deleteBtn, options = {}) {
  const payload = getExternalDeletePayload(deleteBtn);
  if (!payload) {return;}
  const deleteKey = getExternalDeleteKey(payload);
  if (!deleteKey || pendingExternalDeleteKeys.has(deleteKey)) {return;}
  pendingExternalDeleteKeys.add(deleteKey);
  options.onDeleteStarted?.(payload);
  getExternalDeletedKeySet().add(deleteKey);
  setDeleteButtonState(deleteBtn, true);
  showNotificationBanner("Deleting event...", { trackActivity: false });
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
      const activity = getDeletedEventActivityDetails(removed, payload);
      showUndoBanner(
        "Delete failed; event hidden locally.",
        () => undoLocallyHiddenEvent(deleteKey, removed, locallyHiddenPersisted, options),
        {
          activityMessage: "Delete failed; event hidden locally:",
          activityTitle: activity.title,
          activityLink: activity.link,
          activityUndoAction: buildExternalDeleteUndoAction(deleteKey, removed, true)
        }
      );
    } finally {
      pendingExternalDeleteKeys.delete(deleteKey);
      setDeleteButtonState(deleteBtn, false);
    }
  });
}

registerNotificationActivityUndoAction("external-calendar-delete", async (action, activity) => {
  const removed = deserializeRemovedExternalEvent(action?.removed);
  if (!removed || !action?.deleteKey) {return false;}
  const options = { renderCalendar: renderCalendarAfterActivityUndo };
  if (action.locallyHidden) {
    await undoLocallyHiddenEvent(action.deleteKey, removed, true, options);
    return true;
  }
  return undoExternalDelete({
    deleteKey: action.deleteKey,
    deletedKeys: getExternalDeletedKeySet(),
    onRender: () => renderAfterExternalDeleteUndo(activity.id, renderCalendarAfterActivityUndo),
    removed,
    runtime: getFallbackRuntime()
  });
});
