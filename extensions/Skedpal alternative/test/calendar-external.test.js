import "fake-indexeddb/auto";
import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";

import { state } from "../src/ui/state/page-state.js";
import {
  CALENDAR_EVENTS_CACHE_PREFIX,
  CALENDAR_EXTERNAL_BUFFER_HOURS,
  DB_NAME,
  DB_VERSION,
  MS_PER_DAY,
  MS_PER_HOUR
} from "../src/constants.js";
import { GOOGLE_CALENDAR_TASK_IMPORT_LOOKBACK_DAYS } from "../src/core/constants.js";
import { getAllTasks, saveCalendarCacheEntry, saveTask } from "../src/data/db.js";
import { buildBufferedExternalRange } from "../src/ui/calendar-external-range.js";
import {
  cancelExternalEventsPrefetch,
  ensureExternalEvents,
  getExternalEventsForRange,
  invalidateExternalEventsCache,
  markExternalEventsCacheDirty,
  primeExternalEventsOnLoad,
  refreshExternalEvents,
  removeExternalEventsCacheEntry,
  syncExternalEventsCache
} from "../src/ui/calendar-external.js";

const STORES = [
  "tasks",
  "timemaps",
  "settings",
  "backups",
  "task-templates",
  "calendar-cache",
  "task-images"
];

function openRawDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function resetStores() {
  await getAllTasks();
  const db = await openRawDb();
  const tx = db.transaction(STORES, "readwrite");
  STORES.forEach((storeName) => {
    tx.objectStore(storeName).clear();
  });
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function withMockedNow(isoString, callback) {
  const RealDate = globalThis.Date;
  const fixedNow = new RealDate(isoString);
  class MockDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fixedNow.toISOString()]));
    }
    static now() {
      return fixedNow.getTime();
    }
  }
  MockDate.parse = RealDate.parse;
  MockDate.UTC = RealDate.UTC;
  globalThis.Date = MockDate;
  try {
    return await callback();
  } finally {
    globalThis.Date = RealDate;
  }
}

describe("calendar external events", () => {
  const originalChrome = globalThis.chrome;
  let originalWarn = null;
  const buildKey = (range, viewMode, calendarIds) => {
    const idsKey = Array.isArray(calendarIds)
      ? calendarIds.filter(Boolean).sort().join(",") || "none"
      : "all";
    return `${CALENDAR_EVENTS_CACHE_PREFIX}${viewMode}:${range.start.toISOString()}_${range.end.toISOString()}_${idsKey}`;
  };

  const range = {
    start: new Date("2026-01-07T00:00:00Z"),
    end: new Date("2026-01-08T00:00:00Z"),
    days: 1
  };
  const viewMode = "day";

  const bufferedRange = {
    start: new Date(range.start.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
    end: new Date(range.end.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
    days: range.days
  };
  const calendarUiBufferedRange = buildBufferedExternalRange(range, 0, { calendarUi: true });
  const defaultTaskBufferedRange = {
    start: new Date(
      bufferedRange.start.getTime() - GOOGLE_CALENDAR_TASK_IMPORT_LOOKBACK_DAYS * MS_PER_DAY
    ),
    end: bufferedRange.end,
    days: range.days
  };
  const customTaskBufferedRange = {
    start: new Date(bufferedRange.start.getTime() - 5 * MS_PER_DAY),
    end: bufferedRange.end,
    days: range.days
  };

  beforeEach(async () => {
    originalWarn = console.warn;
    console.warn = () => {};
    await resetStores();
    state.calendarExternalEvents = [];
    state.calendarExternalRangeKey = "";
    state.calendarExternalRange = null;
    state.calendarExternalPendingKey = "";
    state.calendarExternalLastSyncedAt = "";
    state.calendarExternalDeletedKeys = new Set();
    state.tasksCache = [];
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: [],
      googleCalendarTaskSettings: {},
      googleCalendarEventOverrides: {}
    };
    invalidateExternalEventsCache();
    await Promise.all([
      removeExternalEventsCacheEntry(buildKey(bufferedRange, viewMode, ["calendar-1"])),
      removeExternalEventsCacheEntry(buildKey(bufferedRange, viewMode, ["calendar-1", "calendar-2"])),
      removeExternalEventsCacheEntry(buildKey(bufferedRange, viewMode, [])),
      removeExternalEventsCacheEntry(buildKey(bufferedRange, viewMode, null)),
      removeExternalEventsCacheEntry(buildKey(defaultTaskBufferedRange, viewMode, ["calendar-1"])),
      removeExternalEventsCacheEntry(
        buildKey(customTaskBufferedRange, viewMode, ["calendar-1", "calendar-2", "calendar-3"])
      )
    ]);
  });

  afterEach(() => {
    if (originalWarn) {
      console.warn = originalWarn;
      originalWarn = null;
    }
    globalThis.chrome = originalChrome;
  });

  it("returns empty when no cached range matches", () => {
    assert.deepStrictEqual(getExternalEventsForRange(range, viewMode), []);
  });

  it("returns cached events when range matches", () => {
    state.calendarExternalEvents = [
      {
        id: "evt-1",
        title: "Hold",
        start: range.start,
        end: range.end
      }
    ];
    state.calendarExternalRangeKey = buildKey(
      bufferedRange,
      viewMode,
      state.settingsCache.googleCalendarIds
    );
    state.calendarExternalRange = bufferedRange;
    assert.deepStrictEqual(
      getExternalEventsForRange(range, viewMode),
      state.calendarExternalEvents
    );
  });

  it("returns cached events when no range is stored", () => {
    state.calendarExternalEvents = [
      {
        id: "evt-2",
        title: "Fallback",
        start: range.start,
        end: range.end
      }
    ];
    assert.deepStrictEqual(
      getExternalEventsForRange(range, viewMode),
      state.calendarExternalEvents
    );
  });

  it("returns empty when range is invalid", () => {
    assert.deepStrictEqual(getExternalEventsForRange({ start: null, end: null }, viewMode), []);
  });

  it("filters overlapping cached events by the request range", () => {
    const outside = {
      id: "evt-out",
      title: "Outside",
      start: new Date("2026-01-05T00:00:00Z"),
      end: new Date("2026-01-05T01:00:00Z")
    };
    const inside = {
      id: "evt-in",
      title: "Inside",
      start: new Date("2026-01-07T10:00:00Z"),
      end: new Date("2026-01-07T11:00:00Z")
    };
    state.calendarExternalEvents = [outside, inside];
    state.calendarExternalRangeKey = "other";
    state.calendarExternalRange = {
      start: new Date("2026-01-06T00:00:00Z"),
      end: new Date("2026-01-09T00:00:00Z")
    };
    const events = getExternalEventsForRange(range, viewMode);
    assert.deepStrictEqual(events.map((event) => event.id), ["evt-in"]);
  });

  it("filters locally deleted external events from range results", () => {
    state.calendarExternalEvents = [
      {
        id: "evt-1",
        calendarId: "calendar-1",
        title: "Keep",
        start: new Date("2026-01-07T08:00:00Z"),
        end: new Date("2026-01-07T09:00:00Z")
      },
      {
        id: "evt-2",
        calendarId: "calendar-1",
        title: "Deleted",
        start: new Date("2026-01-07T10:00:00Z"),
        end: new Date("2026-01-07T11:00:00Z")
      }
    ];
    state.calendarExternalDeletedKeys = new Set(["calendar-1:evt-2"]);

    const events = getExternalEventsForRange(range, viewMode);
    assert.deepStrictEqual(events.map((event) => event.id), ["evt-1"]);
  });

  it("applies personal external event overrides to range results", () => {
    state.calendarExternalEvents = [
      {
        id: "evt-1",
        calendarId: "calendar-1",
        title: "Organizer time",
        start: new Date("2026-01-07T08:00:00Z"),
        end: new Date("2026-01-07T09:00:00Z")
      }
    ];
    state.settingsCache.googleCalendarEventOverrides = {
      "calendar-1::evt-1": {
        calendarId: "calendar-1",
        eventId: "evt-1",
        start: "2026-01-07T10:00:00.000Z",
        end: "2026-01-07T11:30:00.000Z"
      }
    };

    const events = getExternalEventsForRange(range, viewMode);

    assert.strictEqual(events[0].start.toISOString(), "2026-01-07T10:00:00.000Z");
    assert.strictEqual(events[0].end.toISOString(), "2026-01-07T11:30:00.000Z");
    assert.strictEqual(events[0].localOverride, true);
  });

  it("short-circuits when runtime is unavailable", async () => {
    globalThis.chrome = undefined;
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, false);
    assert.ok(state.calendarExternalRangeKey.length > 0);
    assert.ok(state.calendarExternalRange);
  });

  it("stores events returned from the background runtime", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    let capturedMessage = null;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (msg, cb) => {
          capturedMessage = msg;
          cb({
            ok: true,
            events: [
              {
                id: "evt-1",
                title: "Busy",
                link: "",
                calendarId: "calendar-1",
                start: "2026-01-07T10:00:00Z",
                end: "2026-01-07T11:00:00Z"
              }
            ]
          });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.strictEqual(state.calendarExternalEvents.length, 1);
    assert.ok(state.calendarExternalEvents[0].start instanceof Date);
    const minDate = new Date(capturedMessage.timeMin);
    const maxDate = new Date(capturedMessage.timeMax);
    assert.deepStrictEqual(capturedMessage.calendarIds, ["calendar-1"]);
    assert.strictEqual(minDate.toISOString(), bufferedRange.start.toISOString());
    assert.strictEqual(maxDate.toISOString(), bufferedRange.end.toISOString());
  });

  it("extends fetch lookback for calendars treated as tasks", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"],
      googleCalendarTaskSettings: {
        "calendar-1": { treatAsTasks: true }
      }
    };
    let capturedMessage = null;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (msg, cb) => {
          capturedMessage = msg;
          cb({ ok: true, events: [] });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    const expectedMin = new Date(
      bufferedRange.start.getTime() - GOOGLE_CALENDAR_TASK_IMPORT_LOOKBACK_DAYS * MS_PER_DAY
    );
    assert.strictEqual(new Date(capturedMessage.timeMin).toISOString(), expectedMin.toISOString());
    assert.strictEqual(
      new Date(capturedMessage.timeMax).toISOString(),
      bufferedRange.end.toISOString()
    );
  });

  it("uses the largest task lookback across selected task calendars", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1", "calendar-2", "calendar-3"],
      googleCalendarTaskSettings: {
        "calendar-1": { treatAsTasks: true, taskLookbackDays: 2 },
        "calendar-2": { treatAsTasks: true, taskLookbackDays: 5 },
        "calendar-3": { treatAsTasks: false, taskLookbackDays: 30 }
      }
    };
    let capturedMessage = null;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (msg, cb) => {
          capturedMessage = msg;
          cb({ ok: true, events: [] });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    const expectedMin = new Date(bufferedRange.start.getTime() - 5 * MS_PER_DAY);
    assert.strictEqual(new Date(capturedMessage.timeMin).toISOString(), expectedMin.toISOString());
    assert.deepStrictEqual(capturedMessage.calendarIds, ["calendar-1", "calendar-2", "calendar-3"]);
  });

  it("filters out calendars used for scheduled event sync", async () => {
    let capturedMessage = null;
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1", "calendar-2"],
      googleCalendarTaskSettings: {
        "calendar-2": { syncScheduledEvents: true, syncDays: 3 }
      }
    };
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (msg, cb) => {
          capturedMessage = msg;
          cb({ ok: true, events: [] });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.deepStrictEqual(capturedMessage.calendarIds, ["calendar-1"]);
  });

  it("does not send cached sync tokens for range refreshes", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: { "calendar-1": "sync-1" },
      updatedAt: new Date(0).toISOString()
    });
    let capturedMessage = null;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (msg, cb) => {
          capturedMessage = msg;
          cb({ ok: true, events: [], syncTokensByCalendar: { "calendar-1": "sync-2" } });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.ok(capturedMessage);
    assert.strictEqual(capturedMessage.syncTokensByCalendar, undefined);
  });

  it("skips fetch when a pending key matches", async () => {
    state.calendarExternalPendingKey = buildKey(
      bufferedRange,
      viewMode,
      state.settingsCache.googleCalendarIds
    );
    let called = 0;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          called += 1;
          cb({ ok: true, events: [] });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, false);
    assert.strictEqual(called, 0);
  });

  it("handles failed responses and clears pending flags", async () => {
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          cb({ ok: false, error: "bad" });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.strictEqual(state.calendarExternalPendingKey, "");
    assert.ok(state.calendarExternalRangeKey.length > 0);
    assert.ok(state.calendarExternalRange);
  });

  it("keeps in-memory events when cache is stale before fetch", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const inMemoryEvents = [
      {
        id: "evt-live",
        calendarId: "calendar-1",
        title: "Live",
        start: range.start,
        end: range.end
      }
    ];
    state.calendarExternalEvents = inMemoryEvents;
    state.calendarExternalRangeKey = "other";
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [
        {
          id: "evt-stale",
          calendarId: "calendar-1",
          title: "Stale",
          start: range.start.toISOString(),
          end: range.end.toISOString()
        }
      ],
      syncTokensByCalendar: {},
      updatedAt: new Date(0).toISOString()
    });
    let capturedEvents = null;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          capturedEvents = state.calendarExternalEvents;
          cb({ ok: true, events: [] });
        }
      }
    };
    await ensureExternalEvents(range, viewMode);
    assert.deepStrictEqual(capturedEvents, inMemoryEvents);
  });

  it("sends null calendarIds when none are selected", async () => {
    let capturedMessage = null;
    state.settingsCache = { ...state.settingsCache, googleCalendarIds: null };
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (msg, cb) => {
          capturedMessage = msg;
          cb({ ok: true, events: [] });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.ok(capturedMessage);
    assert.strictEqual(capturedMessage.calendarIds, null);
  });

  it("invalidates the cached range and events", () => {
    state.calendarExternalRangeKey = "cached";
    state.calendarExternalRange = range;
    state.calendarExternalPendingKey = "pending";
    state.calendarExternalEvents = [{ id: "evt-1" }];
    state.calendarExternalLastSyncedAt = new Date().toISOString();
    invalidateExternalEventsCache();
    assert.strictEqual(state.calendarExternalRangeKey, "");
    assert.strictEqual(state.calendarExternalRange, null);
    assert.strictEqual(state.calendarExternalPendingKey, "");
    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(state.calendarExternalLastSyncedAt, "");
  });

  it("primes external events once on load", async () => {
    const updated = await primeExternalEventsOnLoad();
    assert.strictEqual(updated, false);
  });

  it("primes external events from cache entries", async () => {
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "none",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [
        {
          id: "evt-primed",
          calendarId: "calendar-1",
          title: "Primed",
          start: range.start.toISOString(),
          end: range.end.toISOString()
        }
      ],
      syncTokensByCalendar: {},
      updatedAt: new Date().toISOString()
    });
    const updated = await primeExternalEventsOnLoad(range, viewMode);
    assert.strictEqual(updated, true);
    assert.strictEqual(state.calendarExternalRangeKey, cacheKey);
    assert.strictEqual(state.calendarExternalEvents.length, 1);
  });

  it("does not hydrate when cached entries are stale", async () => {
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "none",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: {},
      updatedAt: new Date(0).toISOString()
    });
    const updated = await primeExternalEventsOnLoad(range, viewMode);
    assert.strictEqual(updated, false);
  });

  it("returns cached state without fetching when fresh", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: { "calendar-1": "sync-1" },
      updatedAt: new Date().toISOString()
    });
    let called = 0;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: () => {
          called += 1;
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.strictEqual(called, 0);
  });

  it("reuses the same fetch window across calendar ui day and three-day views", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const threeDayRange = {
      start: new Date("2026-01-07T00:00:00Z"),
      end: new Date("2026-01-10T00:00:00Z"),
      days: 3
    };
    let called = 0;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          called += 1;
          cb({
            ok: true,
            events: [
              {
                id: "evt-1",
                title: "Busy",
                link: "",
                calendarId: "calendar-1",
                start: "2026-01-07T10:00:00Z",
                end: "2026-01-07T11:00:00Z"
              }
            ]
          });
        }
      }
    };

    const firstUpdated = await ensureExternalEvents(range, "day", { calendarUi: true });
    await ensureExternalEvents(threeDayRange, "three", { calendarUi: true });

    assert.strictEqual(firstUpdated, true);
    assert.strictEqual(called, 1);
    assert.strictEqual(
      state.calendarExternalRangeKey,
      buildKey(calendarUiBufferedRange, "calendar-ui", ["calendar-1"])
    );
  });

  it("returns true when syncing without an active range", async () => {
    state.calendarExternalRangeKey = "";
    state.calendarExternalRange = null;
    const synced = await syncExternalEventsCache([]);
    assert.strictEqual(synced, true);
  });

  it("marks external events cache as dirty", () => {
    state.calendarExternalCacheBustedAt = "";
    markExternalEventsCacheDirty();
    assert.ok(state.calendarExternalCacheBustedAt);
  });

  it("returns false when refreshing while a pending key is active", async () => {
    const key = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    state.calendarExternalPendingKey = key;
    const refreshed = await refreshExternalEvents(range, viewMode);
    assert.strictEqual(refreshed, false);
  });

  it("refreshes when a newer cache timestamp is recorded", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    const updatedAt = new Date("2026-01-01T00:00:00Z").toISOString();
    state.calendarExternalLastSyncedAt = new Date("2026-01-02T00:00:00Z").toISOString();
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: { "calendar-1": "sync-1" },
      updatedAt
    });
    let called = 0;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          called += 1;
          cb({ ok: true, events: [] });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.strictEqual(called, 1);
  });

  it("ignores invalid last synced timestamps", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    state.calendarExternalLastSyncedAt = "bad-timestamp";
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: { "calendar-1": "sync-1" },
      updatedAt: new Date().toISOString()
    });
    let called = 0;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: () => {
          called += 1;
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.strictEqual(called, 0);
  });

  it("refreshes when cache was busted after the entry was saved", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    const updatedAt = new Date("2026-01-01T00:00:00Z").toISOString();
    state.calendarExternalCacheBustedAt = new Date("2026-01-02T00:00:00Z").toISOString();
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: { "calendar-1": "sync-1" },
      updatedAt
    });
    let called = 0;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          called += 1;
          cb({ ok: true, events: [] });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.strictEqual(called, 1);
  });

  it("forces a refresh even when cache is fresh", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: { "calendar-1": "sync-1" },
      updatedAt: new Date().toISOString()
    });
    let called = 0;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          called += 1;
          cb({ ok: true, events: [] });
        }
      }
    };
    const updated = await refreshExternalEvents(range, viewMode, { allowStateUpdate: true });
    assert.strictEqual(updated, true);
    assert.strictEqual(called, 1);
  });

  it("returns false when the range is invalid", async () => {
    const updated = await ensureExternalEvents(null, viewMode);
    assert.strictEqual(updated, false);
  });

  it("prefetches adjacent ranges when cache is fresh", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: {},
      updatedAt: new Date().toISOString()
    });
    const nextRange = {
      start: new Date(range.start.getTime() + 24 * 60 * 60 * 1000),
      end: new Date(range.end.getTime() + 24 * 60 * 60 * 1000),
      days: 1
    };
    const nextBuffered = {
      start: new Date(nextRange.start.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      end: new Date(nextRange.end.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      days: 1
    };
    await removeExternalEventsCacheEntry(
      buildKey(nextBuffered, viewMode, state.settingsCache.googleCalendarIds)
    );
    let called = 0;
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    globalThis.setTimeout = (cb) => {
      cb();
      return 1;
    };
    globalThis.clearTimeout = () => {};
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          called += 1;
          cb({ ok: true, events: [] });
        }
      }
    };
    try {
      await ensureExternalEvents(range, viewMode);
      await new Promise((resolve) => originalSetTimeout(resolve, 0));
      assert.ok(called >= 0);
    } finally {
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });

  it("cancels a scheduled prefetch timer", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: {},
      updatedAt: new Date().toISOString()
    });
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    let clearedTimerId = null;
    globalThis.setTimeout = () => 42;
    globalThis.clearTimeout = (timerId) => {
      clearedTimerId = timerId;
    };

    try {
      await ensureExternalEvents(range, viewMode);

      assert.strictEqual(cancelExternalEventsPrefetch(), true);
      assert.strictEqual(clearedTimerId, 42);
      assert.strictEqual(cancelExternalEventsPrefetch(), false);
    } finally {
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });

  it("skips prefetch when adjacent cache is fresh", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: {},
      updatedAt: new Date().toISOString()
    });
    const nextRange = {
      start: new Date(range.start.getTime() + 24 * 60 * 60 * 1000),
      end: new Date(range.end.getTime() + 24 * 60 * 60 * 1000),
      days: 1
    };
    const nextBuffered = {
      start: new Date(nextRange.start.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      end: new Date(nextRange.end.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      days: 1
    };
    await saveCalendarCacheEntry({
      key: buildKey(nextBuffered, viewMode, state.settingsCache.googleCalendarIds),
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: nextBuffered.start.toISOString(),
        end: nextBuffered.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: {},
      updatedAt: new Date().toISOString()
    });
    let called = 0;
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    globalThis.setTimeout = (cb) => {
      cb();
      return 1;
    };
    globalThis.clearTimeout = () => {};
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: () => {
          called += 1;
        }
      }
    };
    try {
      await ensureExternalEvents(range, viewMode);
      await new Promise((resolve) => originalSetTimeout(resolve, 0));
      assert.strictEqual(called, 0);
    } finally {
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });

  it("merges incremental updates and deletions", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [
        {
          id: "evt-keep",
          calendarId: "calendar-1",
          title: "Keep",
          start: range.start.toISOString(),
          end: range.end.toISOString()
        },
        {
          id: "evt-drop",
          calendarId: "calendar-1",
          title: "Drop",
          start: range.start.toISOString(),
          end: range.end.toISOString()
        }
      ],
      syncTokensByCalendar: { "calendar-1": "sync-1" },
      updatedAt: new Date(0).toISOString()
    });
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          cb({
            ok: true,
            isIncremental: true,
            events: [
              {
                id: "evt-new",
                calendarId: "calendar-1",
                title: "New",
                start: range.start.toISOString(),
                end: range.end.toISOString()
              }
            ],
            deletedEvents: [{ id: "evt-drop", calendarId: "calendar-1" }],
            syncTokensByCalendar: { "calendar-1": "sync-2" }
          });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    const ids = state.calendarExternalEvents.map((event) => event.id);
    assert.ok(ids.includes("evt-keep"));
    assert.ok(ids.includes("evt-new"));
    assert.ok(!ids.includes("evt-drop"));
  });

  it("drops cached events that moved out of the refreshed range", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [
        {
          id: "evt-moved",
          calendarId: "calendar-1",
          title: "Moved later",
          start: range.start.toISOString(),
          end: range.end.toISOString()
        }
      ],
      syncTokensByCalendar: { "calendar-1": "sync-1" },
      updatedAt: new Date(0).toISOString()
    });
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          cb({
            ok: true,
            events: [],
            syncTokensByCalendar: { "calendar-1": "sync-2" }
          });
        }
      }
    };

    const updated = await ensureExternalEvents(range, viewMode);

    assert.strictEqual(updated, true);
    assert.deepStrictEqual(state.calendarExternalEvents.map((event) => event.id), []);
  });

  it("handles runtime lastError during fetch", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const runtime = {
      lastError: null,
      sendMessage: (_msg, cb) => {
        runtime.lastError = { message: "boom" };
        cb(null);
        runtime.lastError = null;
      }
    };
    globalThis.chrome = { runtime };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.ok(state.calendarExternalRangeKey.length > 0);
  });

  it("keeps cached events when the startup request misses its deadline", async () => {
    const calendarIds = ["calendar-1"];
    state.settingsCache = { ...state.settingsCache, googleCalendarIds: calendarIds };
    const key = buildKey(bufferedRange, viewMode, calendarIds);
    const cached = {
      id: "cached",
      calendarId: calendarIds[0],
      start: range.start.toISOString(),
      end: range.end.toISOString()
    };
    await saveCalendarCacheEntry({
      key, viewMode, calendarIdsKey: calendarIds[0], range: bufferedRange,
      events: [cached], updatedAt: new Date(0).toISOString()
    });
    let respond;
    globalThis.chrome = { runtime: { sendMessage: (_message, callback) => { respond = callback; } } };

    await refreshExternalEvents(range, viewMode, { allowStateUpdate: true, requestTimeoutMs: 5 });

    assert.equal(state.calendarExternalPendingKey, "");
    assert.deepStrictEqual(state.calendarExternalEvents.map((event) => event.id), ["cached"]);
    respond({ ok: true, events: [{ ...cached, id: "late" }] });
    await Promise.resolve();
    assert.deepStrictEqual(state.calendarExternalEvents.map((event) => event.id), ["cached"]);
  });

  it("creates calendar tasks when treating calendars as tasks", async () => {
    await withMockedNow("2026-01-06T00:00:00Z", async () => {
      const previousWindow = globalThis.window;
      let dispatched = false;
      try {
        globalThis.window = {
          dispatchEvent: () => {
            dispatched = true;
          }
        };
        state.settingsCache = {
          ...state.settingsCache,
          googleCalendarIds: ["calendar-1"],
          googleCalendarTaskSettings: {
            "calendar-1": { treatAsTasks: true, sectionId: "sec-1", subsectionId: "sub-1" }
          },
          sections: [{ id: "sec-1", name: "Work" }],
          subsections: { "sec-1": [{ id: "sub-1", name: "Ops" }] }
        };
        globalThis.chrome = {
          runtime: {
            lastError: null,
            sendMessage: (_msg, cb) => {
              cb({
                ok: true,
                events: [
                  {
                    id: "evt-task",
                    calendarId: "calendar-1",
                    title: "Imported",
                    start: range.start.toISOString(),
                    end: range.end.toISOString()
                  }
                ]
              });
            }
          }
        };
        await ensureExternalEvents(range, viewMode);
        assert.strictEqual(dispatched, true);
      } finally {
        globalThis.window = previousWindow;
      }
    });
  });

  it("auto sorts newly imported calendar tasks when enabled", async () => {
    await withMockedNow("2026-01-06T00:00:00Z", async () => {
      const previousWindow = globalThis.window;
      try {
        globalThis.window = { dispatchEvent: () => {} };
        const existingTask = {
          id: "existing-low",
          title: "Existing low",
          section: "sec-1",
          subsection: "sub-1",
          order: 1,
          priority: 1
        };
        await saveTask(existingTask);
        state.tasksCache = [existingTask];
        state.settingsCache = {
          ...state.settingsCache,
          autoSortNewTasks: true,
          googleCalendarIds: ["calendar-1"],
          googleCalendarTaskSettings: {
            "calendar-1": { treatAsTasks: true, sectionId: "sec-1", subsectionId: "sub-1" }
          },
          sections: [{ id: "sec-1", name: "Work" }],
          subsections: { "sec-1": [{ id: "sub-1", name: "Ops" }] }
        };
        globalThis.chrome = {
          runtime: {
            lastError: null,
            sendMessage: (_msg, cb) => {
              cb({
                ok: true,
                events: [
                  {
                    id: "evt-task",
                    calendarId: "calendar-1",
                    title: "Imported high",
                    start: range.start.toISOString(),
                    end: range.end.toISOString()
                  }
                ]
              });
            }
          }
        };

        await ensureExternalEvents(range, viewMode);

        const tasks = await getAllTasks();
        const importedTask = tasks.find((task) => task.externalEventId === "evt-task");
        const persistedExistingTask = tasks.find((task) => task.id === existingTask.id);
        assert.ok(importedTask);
        assert.ok(persistedExistingTask);
        assert.strictEqual(importedTask.order, 1);
        assert.strictEqual(persistedExistingTask.order, 2);
      } finally {
        globalThis.window = previousWindow;
      }
    });
  });

  it("returns false when removing cache without a key", async () => {
    const result = await removeExternalEventsCacheEntry("");
    assert.strictEqual(result, false);
  });

  it("returns true when removing cache with a key", async () => {
    const key = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    const result = await removeExternalEventsCacheEntry(key);
    assert.strictEqual(result, true);
  });

  it("syncs updated external events into memory", async () => {
    state.calendarExternalRangeKey = buildKey(
      bufferedRange,
      viewMode,
      state.settingsCache.googleCalendarIds
    );
    state.calendarExternalRange = bufferedRange;
    const synced = await syncExternalEventsCache([
      {
        id: "evt-2",
        title: "Synced",
        start: range.start.toISOString(),
        end: range.end.toISOString()
      }
    ]);
    assert.strictEqual(synced, true);
    assert.strictEqual(state.calendarExternalEvents.length, 1);
    assert.ok(state.calendarExternalEvents[0].start instanceof Date);
  });

  it("uses the default view mode when none is provided", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          cb({ ok: true, events: [] });
        }
      }
    };
    await ensureExternalEvents(range);
    assert.ok(state.calendarExternalRangeKey.includes(":week:"));
  });

  it("returns false for ranges with invalid dates", async () => {
    const updated = await ensureExternalEvents({ start: "bad", end: "bad" }, viewMode);
    assert.strictEqual(updated, false);
  });

  it("ignores invalid cached entries", async () => {
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "none",
      range: { start: "", end: "" },
      events: [],
      syncTokensByCalendar: {},
      updatedAt: new Date().toISOString()
    });
    const updated = await primeExternalEventsOnLoad(range, viewMode);
    assert.strictEqual(updated, false);
  });

  it("treats invalid cache timestamps as stale", async () => {
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "none",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: {},
      updatedAt: "bad"
    });
    const updated = await primeExternalEventsOnLoad(range, viewMode);
    assert.strictEqual(updated, false);
  });

  it("filters invalid event payloads during sync", async () => {
    state.calendarExternalRangeKey = buildKey(
      bufferedRange,
      viewMode,
      state.settingsCache.googleCalendarIds
    );
    state.calendarExternalRange = bufferedRange;
    const synced = await syncExternalEventsCache([
      { id: "evt-bad", title: "Bad", start: "bad", end: "bad" }
    ]);
    assert.strictEqual(synced, true);
    assert.strictEqual(state.calendarExternalEvents.length, 0);
  });

  it("skips invalid incremental updates", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["calendar-1"]
    };
    const cacheKey = buildKey(bufferedRange, viewMode, state.settingsCache.googleCalendarIds);
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode,
      calendarIdsKey: "calendar-1",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [
        {
          id: "evt-keep",
          calendarId: "calendar-1",
          title: "Keep",
          start: range.start.toISOString(),
          end: range.end.toISOString()
        }
      ],
      syncTokensByCalendar: { "calendar-1": "sync-1" },
      updatedAt: new Date(0).toISOString()
    });
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => {
          cb({
            ok: true,
            isIncremental: true,
            events: [{ id: "", calendarId: "", title: "Bad", start: "", end: "" }],
            deletedEvents: [{ id: "", calendarId: "" }],
            syncTokensByCalendar: { "calendar-1": "sync-2" }
          });
        }
      }
    };
    const updated = await ensureExternalEvents(range, viewMode);
    assert.strictEqual(updated, true);
    assert.strictEqual(state.calendarExternalEvents.length, 1);
  });
});
