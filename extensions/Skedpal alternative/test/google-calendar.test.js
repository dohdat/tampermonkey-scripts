import assert from "assert";
import { describe, it } from "mocha";

import {
  clearCachedAuthTokens,
  connectGoogleCalendarAuth,
  createSecondaryCalendar,
  createCalendarEvent,
  deleteCalendarEvent,
  updateCalendarEvent,
  addCalendarEventGuests,
  setCalendarEventGuests,
  fetchCalendarEvents,
  fetchCalendarList,
  ensureSkedpalSetupCalendars,
  fetchFreeBusy,
  fetchTimedBusy,
  getAuthStatus,
  DEFAULT_CALENDAR_IDS,
  normalizeBusyBlocks,
  normalizeBusyBlocksFromEvents,
  normalizeGoogleEvent,
  parseAllDayDate,
  parseGoogleEventTime
} from "../src/background/google-calendar.js";
import { fetchCalendarEvent, fetchCalendarSeriesInstances } from "../src/background/google-calendar-event-fetch.js";
import { CALENDAR_COLOR_OVERRIDES } from "../src/constants.js";

describe("google calendar helpers", () => {
  let originalFetch = null;
  let originalChrome = null;

  function installChrome({ onRemoveToken, onAuthToken, profile } = {}) {
    globalThis.chrome = {
      runtime: {
        id: "test-extension-id",
        lastError: null
      },
      identity: {
        lastError: null,
        getAuthToken: (opts, cb) => {
          if (typeof onAuthToken === "function") {onAuthToken(opts);}
          cb("test-token");
        },
        getProfileUserInfo: (_opts, cb) => cb(profile || { email: "user@example.com", id: "user-1" }),
        removeCachedAuthToken: () => {
          if (typeof onRemoveToken === "function") {onRemoveToken();}
        }
      }
    };
  }

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    originalChrome = globalThis.chrome;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.chrome = originalChrome;
  });

  it("fetches series instances across pages and keeps moved occurrences stable", async () => {
    installChrome();
    const seen = [];
    globalThis.fetch = async (url) => {
      const request = new URL(url);
      seen.push(request);
      const items = request.searchParams.has("pageToken")
        ? [{ id: "next", start: { dateTime: "2026-12-22T14:00:00Z" } }]
        : [
          { id: "moved", originalStartTime: { dateTime: "2026-12-07T09:00:00-05:00" }, start: { dateTime: "2026-12-08T14:00:00Z" } },
          { id: "cancelled", status: "cancelled" },
          { id: "all-day", start: { date: "2026-12-09" } }
        ];
      const nextPageToken = seen.length === 1 ? "page-two" : undefined;
      return { ok: true, json: async () => ({ items, nextPageToken }) };
    };
    const result = await fetchCalendarSeriesInstances({
      calendarId: "work/cal", seriesId: "demo", timeMin: "2026-12-01T00:00:00Z", timeMax: "2027-01-01T00:00:00Z"
    });
    assert.match(seen[0].pathname, /work%2Fcal\/events\/demo\/instances$/);
    assert.equal(seen[1].searchParams.get("pageToken"), "page-two");
    assert.deepEqual(result, [
      { id: "demo:2026-12-07T14:00:00.000Z", start: "2026-12-08T14:00:00Z" },
      { id: "next", start: "2026-12-22T14:00:00Z" }
    ]);
  });

  it("parses all-day dates as local midnight", () => {
    const date = parseAllDayDate("2026-01-07");
    assert.ok(date instanceof Date);
    assert.strictEqual(date.getFullYear(), 2026);
    assert.strictEqual(date.getMonth(), 0);
    assert.strictEqual(date.getDate(), 7);
    assert.strictEqual(date.getHours(), 0);
  });

  it("returns null for invalid all-day date values", () => {
    assert.strictEqual(parseAllDayDate("bad-date"), null);
    assert.strictEqual(parseAllDayDate("2026-01"), null);
  });

  it("parses google event time fields", () => {
    const withDateTime = parseGoogleEventTime({ dateTime: "2026-01-07T15:30:00Z" });
    const withDate = parseGoogleEventTime({ date: "2026-01-07" });
    assert.ok(withDateTime instanceof Date);
    assert.ok(withDate instanceof Date);
    assert.strictEqual(withDate.getFullYear(), 2026);
  });

  it("returns null when no google event time fields are present", () => {
    assert.strictEqual(parseGoogleEventTime(null), null);
    assert.strictEqual(parseGoogleEventTime({}), null);
  });

  it("normalizes google events and skips invalid ones", () => {
    const valid = normalizeGoogleEvent(
      {
        id: "evt-1",
        summary: "Focus block",
        description: "Notes here",
        location: "Room 2",
        organizer: { email: "owner@example.com", displayName: "Calendar owner" },
        created: "2026-01-06T12:34:56.000Z",
        htmlLink: "https://calendar.google.com/event?id=evt-1",
        colorId: "2",
        start: { dateTime: "2026-01-07T15:00:00Z" },
        end: { dateTime: "2026-01-07T15:30:00Z" }
      },
      "calendar-1"
    );
    assert.ok(valid);
    assert.strictEqual(valid.calendarId, "calendar-1");
    assert.strictEqual(valid.colorId, "2");
    assert.strictEqual(valid.title, "Focus block");
    assert.strictEqual(valid.description, "Notes here");
    assert.strictEqual(valid.location, "Room 2");
    assert.deepStrictEqual(valid.organizer, { email: "owner@example.com", displayName: "Calendar owner" });
    assert.strictEqual(valid.createdAt, "2026-01-06T12:34:56.000Z");
    const cancelled = normalizeGoogleEvent(
      { status: "cancelled", start: { dateTime: "2026-01-07T15:00:00Z" } },
      "calendar-1"
    );
    assert.strictEqual(cancelled, null);
  });

  it("marks all-day events when normalizing google events", () => {
    const event = normalizeGoogleEvent(
      {
        id: "evt-all-day",
        summary: "Day off",
        start: { date: "2026-01-07" },
        end: { date: "2026-01-08" }
      },
      "calendar-1"
    );
    assert.ok(event);
    assert.strictEqual(event.allDay, true);
  });

  it("applies default titles and color overrides for normalized events", () => {
    const calendarId = Object.keys(CALENDAR_COLOR_OVERRIDES)[0];
    const event = normalizeGoogleEvent(
      {
        id: "evt-2",
        start: { dateTime: "2026-01-07T09:00:00Z" },
        end: { dateTime: "2026-01-07T10:00:00Z" }
      },
      calendarId
    );
    assert.ok(event);
    assert.strictEqual(event.title, "Busy");
    assert.strictEqual(event.colorHex, CALENDAR_COLOR_OVERRIDES[calendarId]);
  });

  it("skips events that have invalid or reversed times", () => {
    const invalid = normalizeGoogleEvent(
      {
        id: "evt-3",
        start: { dateTime: "2026-01-07T10:00:00Z" },
        end: { dateTime: "2026-01-07T10:00:00Z" }
      },
      "calendar-1"
    );
    assert.strictEqual(invalid, null);
  });

  it("normalizes freebusy ranges into busy blocks", () => {
    const busy = normalizeBusyBlocks("calendar-1", [
      { start: "2026-01-07T10:00:00Z", end: "2026-01-07T11:00:00Z" },
      { start: "bad", end: "2026-01-07T12:00:00Z" }
    ]);
    assert.strictEqual(busy.length, 1);
    assert.ok(busy[0].start instanceof Date);
  });

  it("normalizes busy blocks from timed events only", () => {
    const busy = normalizeBusyBlocksFromEvents([
      {
        calendarId: "calendar-1",
        start: "2026-01-07T10:00:00Z",
        end: "2026-01-07T11:00:00Z",
        allDay: false
      },
      {
        calendarId: "calendar-1",
        start: "2026-01-07T00:00:00Z",
        end: "2026-01-08T00:00:00Z",
        allDay: true
      },
      {
        calendarId: "calendar-1",
        start: "2026-01-07T12:00:00Z",
        end: "2026-01-07T13:00:00Z",
        allDay: false,
        isBlocking: false
      }
    ]);
    assert.strictEqual(busy.length, 1);
    assert.ok(busy[0].start instanceof Date);
    assert.ok(busy[0].end instanceof Date);
  });

  it("defaults to the configured calendar ids for freebusy", async () => {
    installChrome();
    let capturedBody = "";
    globalThis.fetch = async (_url, options) => {
      capturedBody = options?.body || "";
      return { ok: true, status: 200, json: async () => ({ calendars: {} }) };
    };
    await fetchFreeBusy({
      timeMin: "2026-01-07T00:00:00Z",
      timeMax: "2026-01-08T00:00:00Z"
    });
    const parsed = JSON.parse(capturedBody);
    assert.deepStrictEqual(
      parsed.items.map((item) => item.id),
      DEFAULT_CALENDAR_IDS
    );
  });

  it("fetches paged calendar events", async () => {
    installChrome();
    let callCount = 0;
    globalThis.fetch = async () => {
      callCount += 1;
      if (callCount === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [
              {
                id: "evt-1",
                summary: "Block 1",
                colorId: "2",
                start: { dateTime: "2026-01-07T09:00:00Z" },
                end: { dateTime: "2026-01-07T10:00:00Z" }
              }
            ],
            nextPageToken: "next"
          })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            {
              id: "evt-2",
              summary: "Block 2",
              status: "cancelled",
              start: { dateTime: "2026-01-07T11:00:00Z" },
              end: { dateTime: "2026-01-07T12:00:00Z" }
            }
          ]
        })
      };
    };
    const events = await fetchCalendarEvents({
      timeMin: "2026-01-07T00:00:00Z",
      timeMax: "2026-01-08T00:00:00Z",
      calendarIds: ["calendar-1"]
    });
    assert.strictEqual(events.length, 1);
    assert.strictEqual(events[0].title, "Block 1");
    assert.strictEqual(events[0].colorHex, "");
  });

  it("returns sync tokens and deleted events when incremental sync is enabled", async () => {
    installChrome();
    let capturedUrl = "";
    globalThis.fetch = async (url) => {
      capturedUrl = String(url || "");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            {
              id: "evt-1",
              summary: "Block 1",
              start: { dateTime: "2026-01-07T09:00:00Z" },
              end: { dateTime: "2026-01-07T10:00:00Z" }
            },
            {
              id: "evt-2",
              status: "cancelled",
              start: { dateTime: "2026-01-07T11:00:00Z" },
              end: { dateTime: "2026-01-07T12:00:00Z" }
            }
          ],
          nextSyncToken: "sync-next"
        })
      };
    };
    const result = await fetchCalendarEvents({
      timeMin: "2026-01-07T00:00:00Z",
      timeMax: "2026-01-08T00:00:00Z",
      calendarIds: ["calendar-1"],
      syncTokensByCalendar: { "calendar-1": "sync-1" },
      includeSyncTokens: true
    });
    assert.ok(capturedUrl.includes("syncToken=sync-1"));
    assert.strictEqual(result.events.length, 1);
    assert.strictEqual(result.deletedEvents.length, 1);
    assert.strictEqual(result.deletedEvents[0].id, "evt-2");
    assert.strictEqual(result.syncTokensByCalendar["calendar-1"], "sync-next");
    assert.strictEqual(result.isIncremental, true);
  });

  it("fetches multiple calendars in parallel", async () => {
    installChrome();
    let activeFetches = 0;
    let maxActiveFetches = 0;
    globalThis.fetch = async (url) => {
      activeFetches += 1;
      maxActiveFetches = Math.max(maxActiveFetches, activeFetches);
      await new Promise((resolve) => setTimeout(resolve, String(url).includes("calendar-a") ? 20 : 5));
      activeFetches -= 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            {
              id: String(url).includes("calendar-a") ? "evt-a" : "evt-b",
              summary: String(url).includes("calendar-a") ? "A" : "B",
              start: { dateTime: "2026-01-07T09:00:00Z" },
              end: { dateTime: "2026-01-07T10:00:00Z" }
            }
          ]
        })
      };
    };
    const events = await fetchCalendarEvents({
      timeMin: "2026-01-07T00:00:00Z",
      timeMax: "2026-01-08T00:00:00Z",
      calendarIds: ["calendar-a", "calendar-b"]
    });
    assert.strictEqual(maxActiveFetches, 2);
    assert.deepStrictEqual(events.map((event) => event.calendarId), ["calendar-a", "calendar-b"]);
  });

  it("resyncs a calendar when the sync token is gone", async () => {
    installChrome();
    let callCount = 0;
    globalThis.fetch = async () => {
      callCount += 1;
      if (callCount === 1) {
        return {
          ok: false,
          status: 410,
          text: async () => "gone"
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            {
              id: "evt-3",
              summary: "Resynced",
              start: { dateTime: "2026-01-07T13:00:00Z" },
              end: { dateTime: "2026-01-07T14:00:00Z" }
            }
          ],
          nextSyncToken: "sync-2"
        })
      };
    };
    const result = await fetchCalendarEvents({
      timeMin: "2026-01-07T00:00:00Z",
      timeMax: "2026-01-08T00:00:00Z",
      calendarIds: ["calendar-1"],
      syncTokensByCalendar: { "calendar-1": "stale" },
      includeSyncTokens: true
    });
    assert.strictEqual(result.events.length, 1);
    assert.strictEqual(result.events[0].title, "Resynced");
    assert.strictEqual(result.syncTokensByCalendar["calendar-1"], "sync-2");
  });

  it("throws when calendar events fetch fails", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 500,
      text: async () => "bad"
    });
    await assert.rejects(
      () =>
        fetchCalendarEvents({
          timeMin: "2026-01-07T00:00:00Z",
          timeMax: "2026-01-08T00:00:00Z",
          calendarIds: ["calendar-1"]
        }),
      /Google Calendar events error/
    );
  });

  it("fetches calendar list entries", async () => {
    const authCalls = [];
    installChrome({ onAuthToken: (opts) => authCalls.push(opts) });
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: "cal-1",
            summary: "Primary Calendar",
            primary: true,
            accessRole: "owner",
            backgroundColor: "#123456",
            foregroundColor: "#ffffff"
          }
        ]
      })
    });
    const calendars = await fetchCalendarList();
    assert.strictEqual(calendars.length, 1);
    assert.strictEqual(calendars[0].id, "cal-1");
    assert.strictEqual(calendars[0].summary, "Primary Calendar");
    assert.strictEqual(calendars[0].backgroundColor, "#123456");
    assert.deepStrictEqual(authCalls, [{ interactive: false }]);
  });

  it("creates secondary calendars through the calendar insert endpoint", async () => {
    installChrome();
    let capturedUrl = "";
    let capturedBody = "";
    globalThis.fetch = async (url, options) => {
      capturedUrl = url;
      capturedBody = options?.body || "";
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "cal-created",
          summary: "Skedpal Sync",
          accessRole: "owner"
        })
      };
    };
    const calendar = await createSecondaryCalendar("Skedpal Sync");
    assert.strictEqual(capturedUrl, "https://www.googleapis.com/calendar/v3/calendars");
    assert.strictEqual(JSON.parse(capturedBody).summary, "Skedpal Sync");
    assert.strictEqual(calendar.id, "cal-created");
    assert.strictEqual(calendar.summary, "Skedpal Sync");
  });

  it("rejects invalid or failed secondary calendar creation", async () => {
    await assert.rejects(() => createSecondaryCalendar(" "), /Missing calendar summary/);
    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 403,
      text: async () => "denied"
    });
    await assert.rejects(
      () => createSecondaryCalendar("Skedpal Sync"),
      /Google Calendar create calendar error \(403\): denied/
    );
  });

  it("ensures named Skedpal calendars without duplicating existing ones", async () => {
    installChrome();
    const createdNames = [];
    globalThis.fetch = async (_url, options) => {
      const body = JSON.parse(options?.body || "{}");
      createdNames.push(body.summary);
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: `created-${createdNames.length}`, summary: body.summary })
      };
    };
    const result = await ensureSkedpalSetupCalendars(
      [{ id: "sync-existing", summary: "Skedpal Sync" }],
      { sync: true, tasks: true }
    );
    assert.deepStrictEqual(createdNames, ["Skedpal Tasks"]);
    assert.strictEqual(result.created.length, 1);
    assert.ok(result.calendars.find((calendar) => calendar.id === "sync-existing"));
    assert.ok(result.calendars.find((calendar) => calendar.summary === "Skedpal Tasks"));
  });

  it("uses interactive auth when explicitly connecting Google Calendar", async () => {
    const authCalls = [];
    installChrome({ onAuthToken: (opts) => authCalls.push(opts) });
    const auth = await connectGoogleCalendarAuth();
    assert.strictEqual(auth.signedIn, true);
    assert.strictEqual(auth.profile.email, "user@example.com");
    assert.deepStrictEqual(authCalls, [{ interactive: true }]);
  });

  it("reports silent Google Calendar auth status", async () => {
    const authCalls = [];
    installChrome({ onAuthToken: (opts) => authCalls.push(opts) });
    const auth = await getAuthStatus();
    assert.strictEqual(auth.signedIn, true);
    assert.strictEqual(auth.profile.email, "user@example.com");
    assert.deepStrictEqual(authCalls, [{ interactive: false }]);
  });

  it("reports unsigned Google Calendar auth status without prompting", async () => {
    const authCalls = [];
    globalThis.chrome = {
      identity: {
        lastError: { message: "not signed in" },
        getAuthToken: (opts, cb) => {
          authCalls.push(opts);
          cb(null);
        }
      }
    };
    const auth = await getAuthStatus();
    assert.strictEqual(auth.signedIn, false);
    assert.deepStrictEqual(authCalls, [{ interactive: false }]);
  });

  it("throws when calendar list fetch fails", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 403,
      text: async () => "denied"
    });
    await assert.rejects(() => fetchCalendarList(), /Google Calendar list error/);
  });

  it("clears cached tokens when the identity API supports it", async () => {
    globalThis.chrome = {
      identity: {
        clearAllCachedAuthTokens: (cb) => cb()
      }
    };
    const cleared = await clearCachedAuthTokens();
    assert.strictEqual(cleared, true);
  });

  it("clears cached tokens with removeCachedAuthToken fallback", async () => {
    let removed = "";
    globalThis.chrome = {
      identity: {
        lastError: null,
        getAuthToken: (_opts, cb) => cb("token-1"),
        removeCachedAuthToken: ({ token }, cb) => {
          removed = token;
          if (typeof cb === "function") {cb();}
        }
      }
    };
    const cleared = await clearCachedAuthTokens();
    assert.strictEqual(cleared, true);
    assert.strictEqual(removed, "token-1");
  });

  it("returns false when clearing tokens is unavailable", async () => {
    globalThis.chrome = undefined;
    const cleared = await clearCachedAuthTokens();
    assert.strictEqual(cleared, false);
  });

  it("returns false when token retrieval fails", async () => {
    globalThis.chrome = {
      identity: {
        lastError: { message: "fail" },
        getAuthToken: (_opts, cb) => cb(null)
      }
    };
    const cleared = await clearCachedAuthTokens();
    assert.strictEqual(cleared, false);
  });

  it("rejects fetches when the identity API is unavailable", async () => {
    globalThis.chrome = {};
    await assert.rejects(() => fetchCalendarList(), /chrome.identity API not available/);
  });

  it("rejects fetches when auth tokens are missing", async () => {
    globalThis.chrome = {
      runtime: {
        id: "test-extension-id",
        lastError: null
      },
      identity: {
        lastError: null,
        getAuthToken: (_opts, cb) => cb(null)
      }
    };
    await assert.rejects(() => fetchCalendarList(), /No cached Google OAuth token/);
  });

  it("surfaces runtime auth errors from Chrome identity", async () => {
    globalThis.chrome = {
      runtime: {
        id: "test-extension-id",
        lastError: { message: "OAuth2 request failed" }
      },
      identity: {
        lastError: null,
        getAuthToken: (_opts, cb) => cb(null)
      }
    };
    await assert.rejects(() => fetchCalendarList(), /OAuth2 request failed/);
  });

  it("deletes calendar events", async () => {
    installChrome();
    let capturedUrl = "";
    let capturedMethod = "";
    globalThis.fetch = async (url, options) => {
      capturedUrl = url;
      capturedMethod = options?.method || "";
      return { ok: true, status: 204, text: async () => "" };
    };
    const deleted = await deleteCalendarEvent("cal-1", "evt-1");
    assert.strictEqual(deleted, true);
    assert.ok(capturedUrl.includes("/calendars/cal-1/events/evt-1"));
    assert.strictEqual(capturedMethod, "DELETE");
  });

  it("throws when deleting without identifiers", async () => {
    await assert.rejects(
      () => deleteCalendarEvent("", "evt-1"),
      /Missing calendarId or eventId/
    );
  });

  it("throws when delete responses fail", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 500,
      text: async () => "nope"
    });
    await assert.rejects(
      () => deleteCalendarEvent("cal-1", "evt-1"),
      /Google Calendar delete error/
    );
  });

  it("treats deleted and missing delete responses as successful", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 410,
      text: async () => "gone"
    });
    assert.strictEqual(await deleteCalendarEvent("cal-1", "evt-1"), true);

    globalThis.fetch = async () => ({
      ok: false,
      status: 404,
      text: async () => "missing"
    });
    assert.strictEqual(await deleteCalendarEvent("cal-1", "evt-1"), true);
  });

  it("fetches a single calendar event", async () => {
    installChrome();
    let capturedUrl = "";
    let capturedMethod = "";
    globalThis.fetch = async (url, options) => {
      capturedUrl = url;
      capturedMethod = options?.method || "";
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "evt-1",
          summary: "Focus block",
          start: { dateTime: "2026-01-08T09:00:00Z" },
          end: { dateTime: "2026-01-08T09:30:00Z" }
        }),
        text: async () => ""
      };
    };

    const event = await fetchCalendarEvent("cal-1", "evt-1");
    assert.strictEqual(event.id, "evt-1");
    assert.strictEqual(event.title, "Focus block");
    assert.strictEqual(capturedMethod, "GET");
    assert.ok(capturedUrl.includes("/calendars/cal-1/events/evt-1"));
  });

  it("returns null when a single calendar event is missing or gone", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 404,
      text: async () => "missing"
    });
    assert.strictEqual(await fetchCalendarEvent("cal-1", "evt-1"), null);

    globalThis.fetch = async () => ({
      ok: false,
      status: 410,
      text: async () => "gone"
    });
    assert.strictEqual(await fetchCalendarEvent("cal-1", "evt-1"), null);
  });

  it("throws when fetching a single calendar event fails", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 500,
      text: async () => "nope"
    });
    await assert.rejects(
      () => fetchCalendarEvent("cal-1", "evt-1"),
      /Google Calendar event fetch error/
    );
  });

  it("updates calendar events", async () => {
    installChrome();
    let capturedUrl = "";
    let capturedMethod = "";
    let capturedBody = "";
    globalThis.fetch = async (url, options) => {
      capturedUrl = url;
      capturedMethod = options?.method || "";
      capturedBody = options?.body || "";
      return { ok: true, status: 200, text: async () => "" };
    };
    const updated = await updateCalendarEvent(
      "cal-1",
      "evt-1",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z"
    );
    assert.strictEqual(updated, true);
    assert.ok(capturedUrl.includes("/calendars/cal-1/events/evt-1"));
    assert.ok(capturedUrl.includes("sendUpdates=none"));
    assert.strictEqual(capturedMethod, "PATCH");
    assert.ok(capturedBody.includes("\"dateTime\":\"2026-01-07T10:00:00Z\""));
  });

  it("allows calendar event updates to choose notification behavior", async () => {
    installChrome();
    let capturedUrl = "";
    globalThis.fetch = async (url) => {
      capturedUrl = url;
      return { ok: true, status: 200, text: async () => "" };
    };
    await updateCalendarEvent(
      "cal-1",
      "evt-1",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z",
      { sendUpdates: "all" }
    );
    assert.ok(capturedUrl.includes("sendUpdates=all"));
  });

  it("returns the updated Google event when patch responses include one", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        id: "evt-1",
        summary: "Accepted",
        htmlLink: "https://calendar.google.com/event?eid=evt-1",
        start: { dateTime: "2026-01-07T10:00:00Z" },
        end: { dateTime: "2026-01-07T11:00:00Z" }
      })
    });

    const event = await updateCalendarEvent(
      "cal-1",
      "evt-1",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z"
    );

    assert.strictEqual(event.id, "evt-1");
    assert.strictEqual(event.calendarId, "cal-1");
    assert.strictEqual(event.end.toISOString(), "2026-01-07T11:00:00.000Z");
  });

  it("includes updated summaries when patching calendar events", async () => {
    installChrome();
    let capturedBody = "";
    globalThis.fetch = async (_url, options) => {
      capturedBody = options?.body || "";
      return { ok: true, status: 200, text: async () => "" };
    };
    await updateCalendarEvent(
      "cal-1",
      "evt-1",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z",
      { title: "New summary" }
    );
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.summary, "New summary");
  });

  it("includes descriptions when patching calendar events", async () => {
    installChrome();
    let capturedBody = "";
    globalThis.fetch = async (_url, options) => {
      capturedBody = options?.body || "";
      return { ok: true, status: 200, text: async () => "" };
    };
    await updateCalendarEvent(
      "cal-1",
      "evt-1",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z",
      { description: "Task notes\n\nsource=skedpal" }
    );
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.description, "Task notes\n\nsource=skedpal");
  });

  it("includes colorId when updating calendar events", async () => {
    installChrome();
    let capturedBody = "";
    globalThis.fetch = async (_url, options) => {
      capturedBody = options?.body || "";
      return { ok: true, status: 200, text: async () => "" };
    };
    await updateCalendarEvent(
      "cal-1",
      "evt-2",
      "2026-01-07T12:00:00Z",
      "2026-01-07T13:00:00Z",
      { colorId: "9" }
    );
    assert.ok(capturedBody.includes("\"colorId\":\"9\""));
  });

  it("includes transparency when updating calendar events", async () => {
    installChrome();
    let capturedBody = "";
    globalThis.fetch = async (_url, options) => {
      capturedBody = options?.body || "";
      return { ok: true, status: 200, text: async () => "" };
    };
    await updateCalendarEvent(
      "cal-1",
      "evt-2",
      "2026-01-07T12:00:00Z",
      "2026-01-07T13:00:00Z",
      { transparency: "transparent" }
    );
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.transparency, "transparent");
  });

  it("includes attendees when updating calendar events with guests", async () => {
    installChrome();
    let capturedUrl = "";
    let capturedBody = "";
    globalThis.fetch = async (url, options) => {
      capturedUrl = url;
      capturedBody = options?.body || "";
      return { ok: true, status: 200, text: async () => "" };
    };
    await updateCalendarEvent(
      "cal-1",
      "evt-2",
      "2026-01-07T12:00:00Z",
      "2026-01-07T13:00:00Z",
      { attendees: ["Guest@example.com"], sendUpdates: "all" }
    );
    const parsed = JSON.parse(capturedBody);
    assert.deepStrictEqual(parsed.attendees, [{ email: "guest@example.com" }]);
    assert.ok(capturedUrl.includes("sendUpdates=all"));
  });

  it("adds calendar event guests without dropping existing attendees", async () => {
    installChrome();
    const requests = [];
    globalThis.fetch = async (url, options) => {
      requests.push({ url, options });
      if (options?.method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            attendees: [
              { email: "owner@example.com", responseStatus: "accepted" }
            ]
          })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          attendees: [
            { email: "owner@example.com", responseStatus: "accepted" },
            { email: "guest@example.com", responseStatus: "needsAction" }
          ]
        })
      };
    };

    const attendees = await addCalendarEventGuests(
      "cal-1",
      "evt-2",
      ["guest@example.com", "owner@example.com"]
    );
    const patchRequest = requests.find((request) => request.options?.method === "PATCH");
    const payload = JSON.parse(patchRequest.options.body);

    assert.ok(patchRequest.url.includes("sendUpdates=all"));
    assert.deepStrictEqual(
      payload.attendees.map((attendee) => attendee.email),
      ["owner@example.com", "guest@example.com"]
    );
    assert.deepStrictEqual(
      attendees.map((attendee) => attendee.email),
      ["owner@example.com", "guest@example.com"]
    );
  });

  it("sets calendar event guests and removes omitted attendees", async () => {
    installChrome();
    const requests = [];
    globalThis.fetch = async (_url, options) => {
      requests.push({ options });
      if (options?.method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            attendees: [
              { email: "keep@example.com", responseStatus: "accepted" },
              { email: "remove@example.com", responseStatus: "needsAction" }
            ]
          })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ attendees: [{ email: "keep@example.com" }] })
      };
    };

    const attendees = await setCalendarEventGuests("cal-1", "evt-2", ["keep@example.com"]);
    const payload = JSON.parse(requests.find((request) => request.options?.method === "PATCH").options.body);
    assert.deepStrictEqual(payload.attendees.map((attendee) => attendee.email), ["keep@example.com"]);
    assert.deepStrictEqual(attendees.map((attendee) => attendee.email), ["keep@example.com"]);

    requests.length = 0;
    await setCalendarEventGuests("cal-1", "evt-2", []);
    const emptyPayload = JSON.parse(requests.find((request) => request.options?.method === "PATCH").options.body);
    assert.deepStrictEqual(emptyPayload.attendees, []);
  });

  it("validates and reports calendar event guest update failures", async () => {
    await assert.rejects(
      () => addCalendarEventGuests("", "evt-2", ["guest@example.com"]),
      /Missing calendar guest update data/
    );
    await assert.rejects(
      () => setCalendarEventGuests("", "evt-2", []),
      /Missing calendar guest update data/
    );
    await assert.rejects(
      () => addCalendarEventGuests("cal-1", "evt-2", []),
      /Missing guest email/
    );

    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 403,
      text: async () => "denied"
    });
    await assert.rejects(
      () => addCalendarEventGuests("cal-1", "evt-2", ["guest@example.com"]),
      /Google Calendar event guests error/
    );

    let callCount = 0;
    globalThis.fetch = async (_url, options) => {
      callCount += 1;
      if (options?.method === "GET") {
        return { ok: true, status: 200, json: async () => ({ attendees: [] }) };
      }
      return { ok: false, status: 500, text: async () => "patch failed" };
    };
    await assert.rejects(
      () => addCalendarEventGuests("cal-1", "evt-2", ["guest@example.com"]),
      /Google Calendar add guests error/
    );
    assert.strictEqual(callCount, 2);

    globalThis.fetch = async (_url, options) => {
      if (options?.method === "GET") {
        return { ok: true, status: 200, json: async () => ({ attendees: [] }) };
      }
      return { ok: false, status: 500, text: async () => "set failed" };
    };
    await assert.rejects(
      () => setCalendarEventGuests("cal-1", "evt-2", []),
      /Google Calendar set guests error/
    );
  });

  it("throws when updating without required data", async () => {
    await assert.rejects(
      () => updateCalendarEvent("cal-1", "", "2026-01-07T10:00:00Z", "2026-01-07T11:00:00Z"),
      /Missing calendar update data/
    );
  });

  it("throws when update responses fail", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 500,
      text: async () => "nope"
    });
    await assert.rejects(
      () =>
        updateCalendarEvent(
          "cal-1",
          "evt-1",
          "2026-01-07T10:00:00Z",
          "2026-01-07T11:00:00Z"
        ),
      /Google Calendar update error/
    );
  });

  it("throws when creating without required data", async () => {
    await assert.rejects(
      () => createCalendarEvent("", "Title", "2026-01-07T10:00:00Z", "2026-01-07T11:00:00Z"),
      /Missing calendar create data/
    );
  });

  it("recreates an event when its deterministic id belongs to a cancelled event", async () => {
    installChrome();
    const requests = [];
    const responses = [
      { ok: false, status: 409, text: async () => "Already exists" },
      { ok: true, status: 200, json: async () => ({ id: "skedpal7461736b", status: "cancelled" }) },
      {
        ok: true,
        status: 200,
        json: async () => ({
          id: "replacement-event",
          summary: "Created",
          start: { dateTime: "2026-01-07T10:00:00Z" },
          end: { dateTime: "2026-01-07T11:00:00Z" }
        })
      }
    ];
    globalThis.fetch = async (url, options) => {
      requests.push({ url, options });
      return responses.shift();
    };
    const created = await createCalendarEvent(
      "cal-1",
      "Created",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z",
      { eventId: "skedpal7461736b" }
    );

    assert.strictEqual(created.id, "replacement-event");
    assert.strictEqual(created.title, "Created");
    assert.strictEqual(requests.length, 3);
    assert.strictEqual(requests[1].options.method, "GET");
    assert.ok(!Object.prototype.hasOwnProperty.call(JSON.parse(requests[2].options.body), "id"));
  });

  it("returns the existing event when a deterministic event-id conflict is still active", async () => {
    installChrome();
    const responses = [
      { ok: false, status: 409, text: async () => "Already exists" },
      {
        ok: true,
        status: 200,
        json: async () => ({
          id: "skedpal7461736b",
          summary: "Created",
          start: { dateTime: "2026-01-07T10:00:00Z" },
          end: { dateTime: "2026-01-07T11:00:00Z" }
        })
      }
    ];
    globalThis.fetch = async () => responses.shift();
    const created = await createCalendarEvent(
      "cal-1",
      "Created",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z",
      { eventId: "skedpal7461736b" }
    );
    assert.strictEqual(created.id, "skedpal7461736b");
  });

  it("creates calendar events and normalizes responses", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        id: "evt-5",
        summary: "Created",
        start: { dateTime: "2026-01-07T10:00:00Z" },
        end: { dateTime: "2026-01-07T11:00:00Z" }
      })
    });
    const created = await createCalendarEvent(
      "cal-1",
      "Created",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z"
    );
    assert.ok(created);
    assert.strictEqual(created.title, "Created");
  });

  it("includes colorId when creating calendar events", async () => {
    installChrome();
    let capturedBody = "";
    globalThis.fetch = async (_url, options) => {
      capturedBody = options?.body || "";
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "evt-6",
          summary: "Created",
          start: { dateTime: "2026-01-07T10:00:00Z" },
          end: { dateTime: "2026-01-07T11:00:00Z" }
        })
      };
    };
    await createCalendarEvent(
      "cal-1",
      "Created",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z",
      { colorId: "1" }
    );
    assert.ok(capturedBody.includes("\"colorId\":\"1\""));
  });

  it("sends all-day start and exclusive end as date-only fields", async () => {
    installChrome();
    let body;
    globalThis.fetch = async (_url, options) => {
      body = JSON.parse(options.body);
      return { ok: true, json: async () => ({ ...body, id: "evt-all-day" }) };
    };
    const event = await createCalendarEvent(
      "cal-1", "All-day event", "2026-03-08", "2026-03-10", { allDay: true }
    );
    assert.deepStrictEqual(body.start, { date: "2026-03-08" });
    assert.deepStrictEqual(body.end, { date: "2026-03-10" });
    assert.strictEqual(event.allDay, true);
    assert.deepStrictEqual([event.start, event.end], [new Date(2026, 2, 8), new Date(2026, 2, 10)]);
  });

  it("includes descriptions when creating calendar events", async () => {
    installChrome();
    let capturedBody = "";
    globalThis.fetch = async (_url, options) => {
      capturedBody = options?.body || "";
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "evt-6",
          summary: "Created",
          start: { dateTime: "2026-01-07T10:00:00Z" },
          end: { dateTime: "2026-01-07T11:00:00Z" }
        })
      };
    };
    await createCalendarEvent(
      "cal-1",
      "Created",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z",
      { description: "Task notes\n\nsource=skedpal" }
    );
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.description, "Task notes\n\nsource=skedpal");
  });

  it("includes transparency when creating calendar events", async () => {
    installChrome();
    let capturedBody = "";
    globalThis.fetch = async (_url, options) => {
      capturedBody = options?.body || "";
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "evt-7",
          summary: "Created",
          start: { dateTime: "2026-01-07T10:00:00Z" },
          end: { dateTime: "2026-01-07T11:00:00Z" },
          transparency: "transparent"
        })
      };
    };
    const event = await createCalendarEvent(
      "cal-1",
      "Created",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z",
      { transparency: "transparent" }
    );
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.transparency, "transparent");
    assert.strictEqual(event.isBlocking, false);
  });

  it("includes attendees and sends updates when creating calendar events with guests", async () => {
    installChrome();
    let capturedUrl = "";
    let capturedBody = "";
    globalThis.fetch = async (url, options) => {
      capturedUrl = url;
      capturedBody = options?.body || "";
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "evt-8",
          summary: "Created",
          start: { dateTime: "2026-01-07T10:00:00Z" },
          end: { dateTime: "2026-01-07T11:00:00Z" },
          attendees: [{ email: "guest@example.com" }]
        })
      };
    };
    await createCalendarEvent(
      "cal-1",
      "Created",
      "2026-01-07T10:00:00Z",
      "2026-01-07T11:00:00Z",
      { attendees: ["Guest@example.com"] }
    );
    const parsed = JSON.parse(capturedBody);
    assert.deepStrictEqual(parsed.attendees, [{ email: "guest@example.com" }]);
    assert.ok(capturedUrl.includes("sendUpdates=all"));
  });

  it("throws when create responses fail", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 500,
      text: async () => "nope"
    });
    await assert.rejects(
      () =>
        createCalendarEvent(
          "cal-1",
          "Created",
          "2026-01-07T10:00:00Z",
          "2026-01-07T11:00:00Z"
        ),
      /Google Calendar create error/
    );
  });

  it("fetches timed busy blocks while ignoring all-day events", async () => {
    installChrome();
    let capturedUrl = "";
    globalThis.fetch = async (url) => {
      capturedUrl = String(url || "");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            {
              id: "evt-7",
              start: { dateTime: "2026-01-07T13:00:00Z" },
              end: { dateTime: "2026-01-07T14:00:00Z" }
            },
            {
              id: "evt-8",
              start: { date: "2026-01-07" },
              end: { date: "2026-01-08" }
            },
            {
              id: "evt-9",
              transparency: "transparent",
              start: { dateTime: "2026-01-07T15:00:00Z" },
              end: { dateTime: "2026-01-07T15:30:00Z" }
            }
          ]
        })
      };
    };
    const busy = await fetchTimedBusy({
      timeMin: "2026-01-07T00:00:00Z",
      timeMax: "2026-01-08T00:00:00Z",
      calendarIds: ["calendar-1"]
    });
    assert.ok(capturedUrl.includes("/events?"));
    assert.strictEqual(
      new URL(capturedUrl).searchParams.get("fields"),
      "items(start,end,status,transparency),nextPageToken"
    );
    assert.strictEqual(busy.length, 1);
  });

  it("retries freebusy requests after auth errors", async () => {
    let removed = false;
    installChrome({ onRemoveToken: () => { removed = true; } });
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      if (fetchCalls === 1) {
        return {
          ok: false,
          status: 401,
          text: async () => "unauthorized"
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          calendars: {
            "calendar-1": {
              busy: [{ start: "2026-01-07T13:00:00Z", end: "2026-01-07T14:00:00Z" }]
            }
          }
        })
      };
    };
    const busy = await fetchFreeBusy({
      timeMin: "2026-01-07T00:00:00Z",
      timeMax: "2026-01-08T00:00:00Z",
      calendarIds: ["calendar-1"]
    });
    assert.strictEqual(busy.length, 1);
    assert.ok(removed);
  });

  it("throws when freebusy responses fail", async () => {
    installChrome();
    globalThis.fetch = async () => ({
      ok: false,
      status: 500,
      text: async () => "nope"
    });
    await assert.rejects(
      () =>
        fetchFreeBusy({
          timeMin: "2026-01-07T00:00:00Z",
          timeMax: "2026-01-08T00:00:00Z",
          calendarIds: ["calendar-1"]
        }),
      /Google Calendar freeBusy error/
    );
  });
});
