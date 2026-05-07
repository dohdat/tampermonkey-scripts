import {
  getCalendarCacheEntry,
  saveCalendarCacheEntry,
  deleteCalendarCacheEntry,
  saveTasks
} from "../data/db.js";
import {
  CALENDAR_EVENTS_CACHE_PREFIX,
  CALENDAR_EXTERNAL_CACHE_TTL_MS,
  CALENDAR_EXTERNAL_PREFETCH_DELAY_MS,
  MS_PER_DAY
} from "../constants.js";
import { GOOGLE_CALENDAR_TASK_IMPORT_LOOKBACK_DAYS } from "../core/constants.js";
import { state } from "./state/page-state.js";
import { applyExternalEventOverrides } from "./calendar-external-overrides.js";
import {
  buildBufferedExternalRange,
  getExternalCacheViewMode
} from "./calendar-external-range.js";
import {
  buildCalendarTaskUpdates,
  getCalendarTaskCalendarIds
} from "./calendar-task-import.js";
import { maybeAutoSortSubsectionOnAdd } from "./tasks/task-auto-sort.js";
import { getCalendarSyncSettings } from "./utils.js";

const pendingFetches = new Set();
const memoryCache = new Map();
let fetchChain = Promise.resolve();
let prefetchTimeoutId = null;

export function cancelExternalEventsPrefetch() {
  if (!prefetchTimeoutId) {return false;}
  clearTimeout(prefetchTimeoutId);
  prefetchTimeoutId = null;
  return true;
}

function normalizeCacheRange(range) {
  if (!range?.start || !range?.end) {return null;}
  const start = range.start instanceof Date ? range.start : new Date(range.start);
  const end = range.end instanceof Date ? range.end : new Date(range.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {return null;}
  return { start, end, days: range.days };
}

function buildCalendarIdsKey(calendarIds) {
  if (!Array.isArray(calendarIds)) {return "all";}
  return calendarIds.filter(Boolean).sort().join(",") || "none";
}

function buildCacheKey(range, viewMode, calendarIds, options = {}) {
  if (!range?.start || !range?.end) {return "";}
  const idsKey = buildCalendarIdsKey(calendarIds);
  const mode = getExternalCacheViewMode(viewMode, options);
  return `${CALENDAR_EVENTS_CACHE_PREFIX}${mode}:${range.start.toISOString()}_${range.end.toISOString()}_${idsKey}`;
}

function getTaskImportLookbackDays(calendarIds) {
  const ids = Array.isArray(calendarIds) ? calendarIds : getSelectedCalendarIds();
  const settingsMap = state.settingsCache?.googleCalendarTaskSettings;
  if (!ids?.length || !settingsMap || typeof settingsMap !== "object") {return 0;}
  return ids.reduce((maxDays, calendarId) => {
    const entry = settingsMap[calendarId];
    if (!entry?.treatAsTasks) {return maxDays;}
    const parsed = Number(entry.taskLookbackDays);
    const days = Number.isFinite(parsed) && parsed >= 0
      ? parsed
      : GOOGLE_CALENDAR_TASK_IMPORT_LOOKBACK_DAYS;
    return Math.max(maxDays, days);
  }, 0);
}

function buildBufferedRange(range, calendarIds = null, options = {}) {
  const lookbackDays = getTaskImportLookbackDays(calendarIds);
  return buildBufferedExternalRange(range, lookbackDays, options);
}

function serializeEvent(event) {
  if (!event) {return null;}
  const start = event.start instanceof Date ? event.start.toISOString() : event.start;
  const end = event.end instanceof Date ? event.end.toISOString() : event.end;
  if (!start || !end) {return null;}
  return { ...event, start, end };
}

function serializeEvents(events) {
  return (events || []).map(serializeEvent).filter(Boolean);
}

function coerceEvents(events) {
  return (events || [])
    .map((event) => {
      const start = new Date(event.start);
      const end = new Date(event.end);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {return null;}
      return {
        ...event,
        start,
        end,
        source: "external"
      };
    })
    .filter(Boolean);
}

function normalizeCacheEntry(entry) {
  if (!entry?.key || !entry.range?.start || !entry.range?.end) {return null;}
  const range = normalizeCacheRange(entry.range);
  if (!range) {return null;}
  return {
    ...entry,
    range,
    events: coerceEvents(entry.events || [])
  };
}

async function getCacheEntry(key) {
  if (!key) {return null;}
  if (memoryCache.has(key)) {return memoryCache.get(key);}
  const entry = await getCalendarCacheEntry(key);
  const normalized = normalizeCacheEntry(entry);
  if (normalized) {
    memoryCache.set(key, normalized);
  }
  return normalized;
}

function isCacheFresh(entry) {
  if (!entry?.updatedAt) {return false;}
  const updatedAt = new Date(entry.updatedAt);
  if (Number.isNaN(updatedAt.getTime())) {return false;}
  if (isStaleAgainstLastSynced(updatedAt)) {return false;}
  if (isStaleAgainstCacheBust(updatedAt)) {return false;}
  return Date.now() - updatedAt.getTime() < CALENDAR_EXTERNAL_CACHE_TTL_MS;
}

function setExternalRange(range) {
  state.calendarExternalRange = range
    ? { start: new Date(range.start), end: new Date(range.end), days: range.days }
    : null;
}

function isStaleAgainstLastSynced(updatedAt) {
  if (!updatedAt) {return false;}
  const lastSyncedAt = state.calendarExternalLastSyncedAt
    ? new Date(state.calendarExternalLastSyncedAt)
    : null;
  if (!lastSyncedAt || Number.isNaN(lastSyncedAt.getTime())) {return false;}
  return updatedAt < lastSyncedAt;
}

function isStaleAgainstCacheBust(updatedAt) {
  if (!updatedAt) {return false;}
  const bustedAt = state.calendarExternalCacheBustedAt
    ? new Date(state.calendarExternalCacheBustedAt)
    : null;
  if (!bustedAt || Number.isNaN(bustedAt.getTime())) {return false;}
  return updatedAt <= bustedAt;
}

function updateExternalLastSyncedAt(updatedAt) {
  if (!updatedAt) {return;}
  const next = updatedAt instanceof Date ? updatedAt : new Date(updatedAt);
  if (Number.isNaN(next.getTime())) {return;}
  const current = state.calendarExternalLastSyncedAt
    ? new Date(state.calendarExternalLastSyncedAt)
    : null;
  if (!current || Number.isNaN(current.getTime()) || next > current) {
    state.calendarExternalLastSyncedAt = next.toISOString();
  }
}

function setExternalStateFromCache(entry) {
  if (!entry) {return;}
  const events = Array.isArray(entry.events) ? entry.events : [];
  state.calendarExternalEvents = filterExternalEventsForDisplay(events);
  setExternalRange(entry.range);
  state.calendarExternalRangeKey = entry.key;
  updateExternalLastSyncedAt(entry.updatedAt);
}

function setEmptyExternalState(range, key) {
  state.calendarExternalEvents = [];
  setExternalRange(range);
  state.calendarExternalRangeKey = key;
}

function getRuntime() {
  return globalThis.chrome?.runtime || null;
}

function getSelectedCalendarIds() {
  const selected = Array.isArray(state.settingsCache?.googleCalendarIds)
    ? state.settingsCache.googleCalendarIds
    : null;
  if (!selected) {return null;}
  const syncSettings = getCalendarSyncSettings(state.settingsCache);
  const hiddenIds = new Set(
    Object.entries(syncSettings)
      .filter(([, entry]) => entry?.syncScheduledEvents)
      .map(([calendarId]) => calendarId)
  );
  return selected.filter((id) => !hiddenIds.has(id));
}

function shouldSkipFetch(key) {
  return !key || pendingFetches.has(key) || state.calendarExternalPendingKey === key;
}

function buildEventKey(event) {
  if (!event?.id || !event?.calendarId) {return "";}
  return `${event.calendarId}:${event.id}`;
}

function getDeletedExternalEventKeys() {
  if (state.calendarExternalDeletedKeys instanceof Set) {
    return state.calendarExternalDeletedKeys;
  }
  const normalized = Array.isArray(state.calendarExternalDeletedKeys)
    ? new Set(state.calendarExternalDeletedKeys.filter(Boolean))
    : new Set();
  state.calendarExternalDeletedKeys = normalized;
  return normalized;
}

function filterLocallyDeletedExternalEvents(events) {
  const deletedKeys = getDeletedExternalEventKeys();
  if (!deletedKeys.size) {return events || [];}
  return (events || []).filter((event) => !deletedKeys.has(buildEventKey(event)));
}

function mergeEventUpdates(baseEvents, updates, deletedEvents, range) {
  const map = new Map();
  (baseEvents || []).forEach((event) => {
    const key = buildEventKey(event);
    if (key) {
      map.set(key, event);
    }
  });
  (deletedEvents || []).forEach((entry) => {
    if (!entry?.id || !entry?.calendarId) {return;}
    map.delete(`${entry.calendarId}:${entry.id}`);
  });
  (updates || []).forEach((event) => {
    const key = buildEventKey(event);
    if (!key) {return;}
    map.set(key, event);
  });
  const merged = Array.from(map.values());
  if (!range?.start || !range?.end) {return merged;}
  return merged.filter((event) => event.end > range.start && event.start < range.end);
}

async function saveCacheEntry(entry) {
  if (!entry?.key) {return;}
  memoryCache.set(entry.key, entry);
  await saveCalendarCacheEntry({
    key: entry.key,
    viewMode: entry.viewMode,
    calendarIdsKey: entry.calendarIdsKey,
    range: {
      start: entry.range.start.toISOString(),
      end: entry.range.end.toISOString()
    },
    events: serializeEvents(entry.events),
    syncTokensByCalendar: entry.syncTokensByCalendar || {},
    updatedAt: entry.updatedAt
  });
}

function enqueueFetch(task) {
  const next = fetchChain.then(task, task);
  fetchChain = next.catch(() => {});
  return next;
}

function getRangeDays(range) {
  if (Number.isFinite(range?.days) && range.days > 0) {return range.days;}
  if (!range?.start || !range?.end) {return 1;}
  const ms = range.end.getTime() - range.start.getTime();
  return Math.max(1, Math.round(ms / MS_PER_DAY));
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function buildAdjacentRange(range, offsetDays) {
  if (!range?.start || !range?.end) {return null;}
  return { start: addDays(range.start, offsetDays), end: addDays(range.end, offsetDays), days: range.days };
}

function schedulePrefetch(range, viewMode, options = {}) {
  if (!range?.start || !range?.end) {return;}
  cancelExternalEventsPrefetch();
  prefetchTimeoutId = setTimeout(() => {
    prefetchTimeoutId = null;
    const rangeDays = getRangeDays(range);
    const nextRange = buildAdjacentRange(range, rangeDays);
    if (nextRange) {
      void prefetchExternalEvents(nextRange, viewMode, options);
    }
  }, CALENDAR_EXTERNAL_PREFETCH_DELAY_MS);
}

async function requestExternalEvents(runtime, payload) {
  return new Promise((resolve, reject) => {
    runtime.sendMessage(payload, (resp) => {
      if (runtime.lastError) {
        reject(new Error(runtime.lastError.message));
      } else {
        resolve(resp);
      }
    });
  });
}

async function syncCalendarTasksFromEvents(events) {
  const tasksToSync = coerceEvents(events || []);
  const { tasksToSave } = buildCalendarTaskUpdates({
    events: tasksToSync,
    settings: state.settingsCache,
    tasks: state.tasksCache
  });
  if (!tasksToSave.length) {return;}
  const existingTaskIds = new Set((state.tasksCache || []).map((task) => task.id).filter(Boolean));
  await saveTasks(tasksToSave);
  const autoSortTargets = [];
  const autoSortTargetKeys = new Set();
  tasksToSave.forEach((task) => {
    if (!task?.id || existingTaskIds.has(task.id)) {return;}
    const sectionId = task.section || "";
    const subsectionId = task.subsection || "";
    const key = `${sectionId}::${subsectionId}`;
    if (autoSortTargetKeys.has(key)) {return;}
    autoSortTargetKeys.add(key);
    autoSortTargets.push({ sectionId, subsectionId });
  });
  if (autoSortTargets.length) {
    await Promise.all(
      autoSortTargets.map(({ sectionId, subsectionId }) =>
        maybeAutoSortSubsectionOnAdd(sectionId, subsectionId)
      )
    );
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("skedpal:tasks-updated"));
  }
}

function filterExternalEventsForDisplay(events) {
  const treatedCalendarIds = getCalendarTaskCalendarIds(state.settingsCache);
  const visibleEvents = filterLocallyDeletedExternalEvents(events);
  return applyExternalEventOverrides(visibleEvents, state.settingsCache).filter(
    (event) => !treatedCalendarIds.has(event.calendarId)
  );
}

function prepareExternalFetchState({
  fetchRange,
  key,
  existingEntry,
  allowStateUpdate
}) {
  if (!allowStateUpdate) {return;}
  state.calendarExternalRangeKey = key;
  setExternalRange(fetchRange);
  if (!existingEntry) {
    state.calendarExternalEvents = [];
  }
  state.calendarExternalPendingKey = key;
}

function filterEventsForRange(events, range) {
  if (!range?.start || !range?.end) {return [];}
  return (events || []).filter((event) => event.end > range.start && event.start < range.end);
}

function hasExternalRangeOverlap(range) {
  if (!state.calendarExternalRange?.start || !state.calendarExternalRange?.end) {return false;}
  return (
    state.calendarExternalRange.end > range.start &&
    state.calendarExternalRange.start < range.end
  );
}

function resolveCachedStateUsage(cached, key) {
  const hasStateEvents = Array.isArray(state.calendarExternalEvents)
    ? state.calendarExternalEvents.length > 0
    : false;
  const cacheIsFresh = Boolean(cached) && isCacheFresh(cached);
  const shouldApply =
    Boolean(cached) &&
    state.calendarExternalRangeKey !== key &&
    (cacheIsFresh || !hasStateEvents);
  return { cacheIsFresh, shouldApply };
}

export function getExternalEventsForRange(range, viewMode = "week", options = {}) {
  if (!range?.start || !range?.end) {return [];}
  const calendarIds = getSelectedCalendarIds();
  const buffered = buildBufferedRange(range, calendarIds, options);
  const key = buildCacheKey(buffered, viewMode, calendarIds, options);
  const matchesKey = key && state.calendarExternalRangeKey === key;
  const overlaps = hasExternalRangeOverlap(range);
  const events = filterExternalEventsForDisplay(state.calendarExternalEvents || []);
  if (matchesKey || overlaps) {
    return filterEventsForRange(events, range);
  }
  if (!events.length) {return [];}
  return filterEventsForRange(events, range);
}

export function invalidateExternalEventsCache() {
  state.calendarExternalRangeKey = "";
  state.calendarExternalPendingKey = "";
  state.calendarExternalEvents = [];
  state.calendarExternalRange = null;
  state.calendarExternalCacheBustedAt = "";
  state.calendarExternalLastSyncedAt = "";
  state.calendarExternalDeletedKeys = new Set();
  memoryCache.clear();
  pendingFetches.clear();
  fetchChain = Promise.resolve();
  cancelExternalEventsPrefetch();
}

export async function syncExternalEventsCache(events) {
  state.calendarExternalEvents = filterExternalEventsForDisplay(coerceEvents(events || []));
  const key = state.calendarExternalRangeKey;
  if (!key || !state.calendarExternalRange) {return true;}
  const cached = await getCacheEntry(key);
  const entry = {
    key,
    viewMode: cached?.viewMode || "week",
    calendarIdsKey: cached?.calendarIdsKey || buildCalendarIdsKey(getSelectedCalendarIds()),
    range: state.calendarExternalRange,
    events: state.calendarExternalEvents,
    syncTokensByCalendar: cached?.syncTokensByCalendar || {},
    updatedAt: new Date().toISOString()
  };
  await saveCacheEntry(entry);
  updateExternalLastSyncedAt(entry.updatedAt);
  return true;
}

export function markExternalEventsCacheDirty() {
  state.calendarExternalCacheBustedAt = new Date().toISOString();
}

export async function primeExternalEventsOnLoad(range, viewMode = "week") {
  if (!range?.start || !range?.end) {return false;}
  return hydrateExternalEvents(range, viewMode);
}

export async function hydrateExternalEvents(range, viewMode = "week", options = {}) {
  const calendarIds = getSelectedCalendarIds();
  const buffered = buildBufferedRange(range, calendarIds, options);
  const key = buildCacheKey(buffered, viewMode, calendarIds, options);
  if (!key || state.calendarExternalRangeKey === key) {return false;}
  const cached = await getCacheEntry(key);
  if (!cached || !isCacheFresh(cached)) {return false;}
  setExternalStateFromCache(cached);
  return true;
}

async function applyExternalEventsUpdate({
  fetchRange,
  viewMode,
  calendarIdsKey,
  existingEntry,
  response,
  allowStateUpdate,
  options = {}
}) {
  const updatedAt = new Date().toISOString();
  const updates = coerceEvents(response.events || []);
  const deletedEvents = response.deletedEvents || [];
  const baseEvents = existingEntry?.events || [];
  const mergedEvents = response.isIncremental
    ? mergeEventUpdates(baseEvents, updates, deletedEvents, fetchRange)
    : updates.filter((event) => event.end > fetchRange.start && event.start < fetchRange.end);
  const filteredEvents = filterLocallyDeletedExternalEvents(mergedEvents);
  const entry = {
    key:
      existingEntry?.key
      || buildCacheKey(fetchRange, viewMode, getSelectedCalendarIds(), options),
    viewMode,
    calendarIdsKey,
    range: fetchRange,
    events: filteredEvents,
    syncTokensByCalendar: response.syncTokensByCalendar || {},
    updatedAt
  };
  await saveCacheEntry(entry);
  updateExternalLastSyncedAt(updatedAt);
  if (allowStateUpdate && state.calendarExternalRangeKey === entry.key) {
    setExternalStateFromCache(entry);
  }
  return entry;
}

function handleExternalFetchUnavailable(fetchRange, key, allowStateUpdate) {
  if (allowStateUpdate) {
    setEmptyExternalState(fetchRange, key);
  }
  return { updated: false };
}

function handleExternalFetchFailure(fetchRange, key, allowStateUpdate) {
  if (allowStateUpdate) {
    setEmptyExternalState(fetchRange, key);
  }
  return { updated: true };
}

function assertExternalResponseOk(response) {
  if (!response?.ok) {
    throw new Error(response?.error || "Calendar events fetch failed");
  }
  return response;
}

async function fetchExternalEvents({
  range,
  viewMode,
  calendarIds,
  existingEntry,
  allowStateUpdate,
  options = {}
}) {
  const runtime = getRuntime();
  const fetchRange = buildBufferedRange(range, calendarIds, options);
  const calendarIdsKey = buildCalendarIdsKey(calendarIds);
  const key = buildCacheKey(fetchRange, viewMode, calendarIds, options);
  if (!runtime?.sendMessage || !fetchRange) {
    return handleExternalFetchUnavailable(fetchRange, key, allowStateUpdate);
  }
  prepareExternalFetchState({ fetchRange, key, existingEntry, allowStateUpdate });
  pendingFetches.add(key);
  try {
    const response = assertExternalResponseOk(await requestExternalEvents(runtime, {
      type: "calendar-events",
      timeMin: fetchRange.start.toISOString(),
      timeMax: fetchRange.end.toISOString(),
      calendarIds,
      syncTokensByCalendar: existingEntry?.syncTokensByCalendar || {}
    }));
    const updatedEntry = await applyExternalEventsUpdate({
      fetchRange,
      viewMode,
      calendarIdsKey,
      existingEntry,
      response,
      allowStateUpdate,
      options
    });
    await syncCalendarTasksFromEvents(response.events);
    if (allowStateUpdate && state.calendarExternalRangeKey === updatedEntry.key) {
      state.calendarExternalEvents = filterExternalEventsForDisplay(updatedEntry.events);
    }
    return { updated: true };
  } catch (error) {
    console.warn("Failed to fetch external calendar events.", error);
    return handleExternalFetchFailure(fetchRange, key, allowStateUpdate);
  } finally {
    pendingFetches.delete(key);
    if (state.calendarExternalPendingKey === key) {state.calendarExternalPendingKey = "";}
  }
}

async function prefetchExternalEvents(range, viewMode, options = {}) {
  const calendarIds = getSelectedCalendarIds();
  const fetchRange = buildBufferedRange(range, calendarIds, options);
  if (!fetchRange) {return false;}
  const key = buildCacheKey(fetchRange, viewMode, calendarIds, options);
  if (shouldSkipFetch(key)) {return false;}
  const cached = await getCacheEntry(key);
  if (cached && isCacheFresh(cached)) {return false;}
  await enqueueFetch(() =>
    fetchExternalEvents({
      range,
      viewMode,
      calendarIds,
      existingEntry: cached,
      allowStateUpdate: false,
      options
    })
  );
  return true;
}

export async function ensureExternalEvents(range, viewMode = "week", options = {}) {
  const calendarIds = getSelectedCalendarIds();
  const fetchRange = buildBufferedRange(range, calendarIds, options);
  if (!fetchRange) {return false;}
  const key = buildCacheKey(fetchRange, viewMode, calendarIds, options);
  if (shouldSkipFetch(key)) {return false;}

  let stateUpdated = false;
  const cached = await getCacheEntry(key);
  const { cacheIsFresh, shouldApply } = resolveCachedStateUsage(cached, key);
  if (shouldApply) {
    setExternalStateFromCache(cached);
    stateUpdated = true;
  }
  if (cacheIsFresh) {
    schedulePrefetch(range, viewMode, options);
    return stateUpdated;
  }

  const result = await enqueueFetch(() =>
    fetchExternalEvents({
      range,
      viewMode,
      calendarIds,
      existingEntry: cached,
      allowStateUpdate: true,
      options
    })
  );
  schedulePrefetch(range, viewMode, options);
  return Boolean(result?.updated) || stateUpdated;
}

export async function refreshExternalEvents(range, viewMode = "week", options = {}) {
  const calendarIds = getSelectedCalendarIds();
  const fetchRange = buildBufferedRange(range, calendarIds, options);
  if (!fetchRange) {return false;}
  const key = buildCacheKey(fetchRange, viewMode, calendarIds, options);
  if (shouldSkipFetch(key)) {return false;}
  const cached = await getCacheEntry(key);
  const result = await enqueueFetch(() =>
    fetchExternalEvents({
      range,
      viewMode,
      calendarIds,
      existingEntry: cached,
      allowStateUpdate: Boolean(options.allowStateUpdate),
      options
    })
  );
  return Boolean(result?.updated);
}

export async function removeExternalEventsCacheEntry(key) {
  if (!key) {return false;}
  memoryCache.delete(key);
  await deleteCalendarCacheEntry(key);
  return true;
}
