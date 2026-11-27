import { buildWindows, getAvailableSlotsForTask } from "../core/scheduler/slots-utils.js";
import { endOfDay, startOfDay } from "../core/scheduler/date-utils.js";
import { getUpcomingOccurrences } from "../core/scheduler.js";
import {
  buildCompletedOccurrenceStore,
  isOccurrenceCompleted
} from "../core/scheduler/completion-utils.js";
import {
  DAYS_PER_YEAR,
  GOOGLE_CALENDAR_SKEDPAL_INSTANCE_ID_KEY,
  GOOGLE_CALENDAR_SKEDPAL_SOURCE,
  GOOGLE_CALENDAR_SKEDPAL_SOURCE_KEY,
  TASK_REPEAT_NONE
} from "../constants.js";
import { buildUpdatedTaskForDrag, getScheduledEvents } from "./calendar-helpers.js";
import { getLocalDateKey } from "./utils.js";

function parseDateValue(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getEventDurationMs(eventMeta) {
  if (!(eventMeta?.start instanceof Date) || !(eventMeta?.end instanceof Date)) {return 0;}
  return Math.max(0, eventMeta.end.getTime() - eventMeta.start.getTime());
}

function getDesiredStartDate(selectedDate, eventMeta) {
  const desired = new Date(selectedDate);
  desired.setHours(
    eventMeta.start.getHours(),
    eventMeta.start.getMinutes(),
    eventMeta.start.getSeconds(),
    eventMeta.start.getMilliseconds()
  );
  return desired;
}

function isSameTaskEvent(event, eventMeta) {
  if (!eventMeta) {return false;}
  if (event?.taskId !== eventMeta.taskId) {return false;}
  if (eventMeta.occurrenceId && event?.occurrenceId) {
    return event.occurrenceId === eventMeta.occurrenceId;
  }
  if (!(event?.start instanceof Date) || !(event?.end instanceof Date)) {return false;}
  return (
    event.start.getTime() === eventMeta.start?.getTime() &&
    event.end.getTime() === eventMeta.end?.getTime()
  );
}

function buildTaskBusyBlocks(tasks, eventMeta) {
  return getScheduledEvents(tasks)
    .filter((event) => Boolean(event?.pinned))
    .filter((event) => !isSameTaskEvent(event, eventMeta))
    .map((event) => ({
      start: new Date(event.start),
      end: new Date(event.end)
    }));
}

function buildExternalBusyBlocks(externalEvents) {
  return (Array.isArray(externalEvents) ? externalEvents : [])
    .filter((event) => event?.allDay !== true)
    .filter((event) => event?.isBlocking !== false)
    .filter((event) => !isSkedpalManagedExternalEvent(event))
    .map((event) => {
      const start = parseDateValue(event?.start);
      const end = parseDateValue(event?.end);
      if (!start || !end || end <= start) {return null;}
      return {
        start,
        end,
        calendarId: event.calendarId || ""
      };
    })
    .filter(Boolean);
}

function isSkedpalManagedExternalEvent(event) {
  const privateProps = event?.extendedProperties?.private;
  if (!privateProps || typeof privateProps !== "object") {return false;}
  if (privateProps[GOOGLE_CALENDAR_SKEDPAL_INSTANCE_ID_KEY]) {return true;}
  return privateProps[GOOGLE_CALENDAR_SKEDPAL_SOURCE_KEY] === GOOGLE_CALENDAR_SKEDPAL_SOURCE;
}

function buildDayWindows(timeMaps, selectedDate, now) {
  const dayStart = startOfDay(selectedDate);
  const effectiveStart = dayStart > now ? dayStart : now;
  const dayEnd = endOfDay(selectedDate);
  if (effectiveStart > dayEnd) {return [];}
  return buildWindows(timeMaps, effectiveStart, dayEnd);
}

function buildAllowedTimeMaps(task, eventMeta, timeMaps) {
  let preferredIds = [];
  if (Array.isArray(task?.timeMapIds) && task.timeMapIds.length) {
    preferredIds = task.timeMapIds;
  } else if (eventMeta?.timeMapId) {
    preferredIds = [eventMeta.timeMapId];
  }
  if (!preferredIds.length) {return [];}
  const allowed = new Set(preferredIds);
  return (Array.isArray(timeMaps) ? timeMaps : []).filter((timeMap) => allowed.has(timeMap?.id));
}

function buildCandidateStart(slot, desiredStart, durationMs) {
  const slotStartMs = slot.start.getTime();
  const slotEndMs = slot.end.getTime();
  const desiredStartMs = desiredStart.getTime();
  const latestStartMs = slotEndMs - durationMs;
  if (latestStartMs < slotStartMs) {return null;}
  const candidateStartMs = Math.min(Math.max(desiredStartMs, slotStartMs), latestStartMs);
  return new Date(candidateStartMs);
}

function compareSlotCandidates(a, b) {
  if (a.distanceMs !== b.distanceMs) {
    return a.distanceMs - b.distanceMs;
  }
  if (a.start.getTime() !== b.start.getTime()) {
    return a.start.getTime() - b.start.getTime();
  }
  return a.timeMapId.localeCompare(b.timeMapId);
}

function findBestPlacement(availableSlots, desiredStart, durationMs) {
  const candidates = availableSlots
    .map((slot) => {
      const start = buildCandidateStart(slot, desiredStart, durationMs);
      if (!start) {return null;}
      return {
        start,
        end: new Date(start.getTime() + durationMs),
        timeMapId: slot.timeMapId,
        distanceMs: Math.abs(start.getTime() - desiredStart.getTime())
      };
    })
    .filter(Boolean)
    .sort(compareSlotCandidates);
  return candidates[0] || null;
}

function isRepeatingTask(task) {
  return Boolean(task?.repeat?.type && task.repeat.type !== TASK_REPEAT_NONE);
}

function isCompletionBasedDailyRepeat(task) {
  return task?.repeat?.unit === "day" && task?.repeat?.dayMode === "completion";
}

function buildPinnedOccurrenceResult(occurrenceId, occurrenceDate) {
  return {
    occurrenceId: occurrenceId || "",
    occurrenceDate: occurrenceDate instanceof Date ? occurrenceDate : null
  };
}

function getFallbackPinnedOccurrenceDate(task, selectedDate, matchedOccurrence) {
  if (matchedOccurrence?.date instanceof Date) {
    return matchedOccurrence.date;
  }
  if (isCompletionBasedDailyRepeat(task) && selectedDate instanceof Date) {
    return new Date(selectedDate);
  }
  return null;
}

function resolvePinnedOccurrence(task, selectedDate, tasks, now, fallbackId) {
  if (!isRepeatingTask(task)) {
    return buildPinnedOccurrenceResult(fallbackId, selectedDate);
  }
  const targetKey = getLocalDateKey(selectedDate);
  if (!targetKey) {return buildPinnedOccurrenceResult(fallbackId, null);}
  const searchStart = startOfDay(now instanceof Date ? now : new Date());
  const occurrences = getUpcomingOccurrences(task, searchStart, DAYS_PER_YEAR, DAYS_PER_YEAR, tasks);
  const matched = occurrences.find((entry) => getLocalDateKey(entry?.date) === targetKey);
  return buildPinnedOccurrenceResult(
    matched?.occurrenceId || fallbackId,
    getFallbackPinnedOccurrenceDate(task, selectedDate, matched)
  );
}

function removePinnedOccurrenceCompletionMarkers(task, occurrenceDate) {
  const values = Array.isArray(task?.completedOccurrences) ? task.completedOccurrences : [];
  if (!values.length || !isRepeatingTask(task) || !(occurrenceDate instanceof Date)) {
    return values;
  }
  return values.filter((value) => {
    const store = buildCompletedOccurrenceStore([value]);
    return !isOccurrenceCompleted(store, occurrenceDate, task.repeat);
  });
}

export function findBestPinnedPlacement({
  task,
  eventMeta,
  selectedDate,
  timeMaps,
  tasks,
  externalEvents,
  now = new Date()
}) {
  if (!task || !eventMeta || !(selectedDate instanceof Date)) {return null;}
  const durationMs = getEventDurationMs(eventMeta);
  if (!durationMs) {return null;}
  const allowedTimeMaps = buildAllowedTimeMaps(task, eventMeta, timeMaps);
  if (!allowedTimeMaps.length) {return null;}
  const desiredStart = getDesiredStartDate(selectedDate, eventMeta);
  const dayWindows = buildDayWindows(allowedTimeMaps, selectedDate, now);
  if (!dayWindows.length) {return null;}
  const busy = [
    ...buildTaskBusyBlocks(tasks, eventMeta),
    ...buildExternalBusyBlocks(externalEvents)
  ];
  const availableSlots = getAvailableSlotsForTask(dayWindows, busy, task);
  return findBestPlacement(availableSlots, desiredStart, durationMs);
}

export function buildPinnedTaskForDate({
  task,
  eventMeta,
  selectedDate,
  timeMaps,
  tasks,
  externalEvents,
  now = new Date()
}) {
  const placement = findBestPinnedPlacement({
    task,
    eventMeta,
    selectedDate,
    timeMaps,
    tasks,
    externalEvents,
    now
  });
  if (!placement) {return null;}
  const pinnedOccurrence = resolvePinnedOccurrence(
    task,
    selectedDate,
    tasks,
    now,
    eventMeta?.occurrenceId || ""
  );
  const updated = buildUpdatedTaskForDrag(task, eventMeta, placement.start, placement.end, {
    occurrenceId: pinnedOccurrence.occurrenceId,
    timeMapId: placement.timeMapId
  });
  if (!updated) {return null;}
  return {
    ...updated,
    completedOccurrences: removePinnedOccurrenceCompletionMarkers(
      updated,
      pinnedOccurrence.occurrenceDate
    )
  };
}
