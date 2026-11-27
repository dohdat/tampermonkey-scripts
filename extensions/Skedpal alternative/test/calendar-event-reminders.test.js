import "fake-indexeddb/auto.js";
import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import {
  GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME,
  GOOGLE_CALENDAR_EVENT_REMINDER_CACHE_KEY
} from "../src/core/constants.js";
import {
  buildGoogleCalendarEventReminderSettings,
  normalizeGoogleCalendarEventReminderMinutes,
  resolveGoogleCalendarEventReminderMinutes
} from "../src/core/google-calendar-event-reminders.js";
import { deleteCalendarCacheEntry, saveSettings } from "../src/data/db.js";
import {
  buildNextGoogleCalendarEventReminder,
  createGoogleCalendarEventReminderAlarmHandler,
  handleCalendarEventReminderSettingsUpdatedMessage,
  scheduleGoogleCalendarEventReminderAlarm,
  showGoogleCalendarEventNotification,
  syncGoogleCalendarEventReminder
} from "../src/background/calendar-event-reminders.js";

describe("google calendar event reminders", () => {
  const originalChrome = globalThis.chrome;
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    await deleteCalendarCacheEntry(GOOGLE_CALENDAR_EVENT_REMINDER_CACHE_KEY);
  });

  afterEach(() => {
    globalThis.chrome = originalChrome;
    globalThis.fetch = originalFetch;
  });

  it("normalizes the reminder lead time", () => {
    assert.strictEqual(normalizeGoogleCalendarEventReminderMinutes(undefined), 1);
    assert.strictEqual(normalizeGoogleCalendarEventReminderMinutes("5.4"), 5);
    assert.strictEqual(normalizeGoogleCalendarEventReminderMinutes("-2"), 0);
    assert.strictEqual(normalizeGoogleCalendarEventReminderMinutes("2000"), 1440);
    assert.strictEqual(resolveGoogleCalendarEventReminderMinutes({
      googleCalendarEventReminderMinutes: 12
    }), 12);
    assert.deepStrictEqual(buildGoogleCalendarEventReminderSettings("7"), {
      googleCalendarEventReminderMinutes: 7
    });
  });

  it("selects the next eligible non-Skedpal calendar event", () => {
    const now = new Date("2026-01-01T10:00:00.000Z");
    const events = [
      {
        id: "generated",
        calendarId: "cal-1",
        title: "Generated task",
        start: new Date("2026-01-01T10:02:00.000Z"),
        end: new Date("2026-01-01T10:30:00.000Z"),
        extendedProperties: { private: { skedpalSource: "personal-skedpal" } }
      },
      {
        id: "transparent",
        calendarId: "cal-1",
        title: "Free hold",
        start: new Date("2026-01-01T10:03:00.000Z"),
        end: new Date("2026-01-01T10:30:00.000Z"),
        isBlocking: false
      },
      {
        id: "meeting",
        calendarId: "cal-1",
        title: "Standup",
        start: new Date("2026-01-01T10:04:00.000Z"),
        end: new Date("2026-01-01T10:30:00.000Z")
      },
      {
        id: "later",
        calendarId: "cal-1",
        title: "Planning",
        start: new Date("2026-01-01T10:20:00.000Z"),
        end: new Date("2026-01-01T10:50:00.000Z")
      }
    ];

    const reminder = buildNextGoogleCalendarEventReminder({
      events,
      settings: { googleCalendarEventReminderMinutes: 2 },
      now
    });

    assert.strictEqual(reminder.eventId, "meeting");
    assert.strictEqual(reminder.title, "Standup");
    assert.strictEqual(reminder.notifyAt.toISOString(), "2026-01-01T10:02:00.000Z");

    const nextReminder = buildNextGoogleCalendarEventReminder({
      events,
      settings: { googleCalendarEventReminderMinutes: 2 },
      now,
      skipReminderKeys: [reminder.key]
    });
    assert.strictEqual(nextReminder.eventId, "later");
  });

  it("schedules a Chrome alarm for the next fetched calendar event", async () => {
    let createdAlarm = null;
    globalThis.chrome = {
      alarms: {
        create(name, info) {
          createdAlarm = { name, info };
        }
      },
      identity: {
        lastError: null,
        getAuthToken: (_options, callback) => callback("token")
      }
    };
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: "evt-1",
            summary: "Design review",
            start: { dateTime: "2026-01-01T10:10:00.000Z" },
            end: { dateTime: "2026-01-01T10:30:00.000Z" }
          }
        ]
      })
    });

    const result = await syncGoogleCalendarEventReminder(
      {
        googleCalendarIds: ["cal-1"],
        googleCalendarEventReminderMinutes: 2
      },
      Date.parse("2026-01-01T10:00:00.000Z")
    );

    assert.strictEqual(result.scheduled, true);
    assert.strictEqual(createdAlarm.name, GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME);
    assert.strictEqual(createdAlarm.info.when, Date.parse("2026-01-01T10:08:00.000Z"));
  });

  it("clears reminders when no calendars are selected", async () => {
    let clearedAlarm = "";
    globalThis.chrome = {
      alarms: {
        clear(name) {
          clearedAlarm = name;
        }
      }
    };

    const result = await syncGoogleCalendarEventReminder(
      { googleCalendarIds: [] },
      Date.parse("2026-01-01T10:00:00.000Z")
    );

    assert.deepStrictEqual(result, { scheduled: false, reason: "no-calendars" });
    assert.strictEqual(clearedAlarm, GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME);
  });

  it("schedules a refresh alarm when no upcoming events are found", async () => {
    let createdAlarm = null;
    globalThis.chrome = {
      alarms: {
        create(name, info) {
          createdAlarm = { name, info };
        }
      }
    };

    const result = await syncGoogleCalendarEventReminder(
      { googleCalendarIds: ["cal-1"] },
      Date.parse("2026-01-01T10:00:00.000Z"),
      { fetchCalendarEventsFn: async () => [] }
    );

    assert.strictEqual(result.scheduled, false);
    assert.strictEqual(result.refreshScheduled, true);
    assert.strictEqual(createdAlarm.name, GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME);
  });

  it("clamps past notification times to an immediate alarm", () => {
    let createdAlarm = null;
    globalThis.chrome = {
      alarms: {
        create(name, info) {
          createdAlarm = { name, info };
        }
      }
    };

    const scheduled = scheduleGoogleCalendarEventReminderAlarm(
      { notifyAt: "2026-01-01T09:59:00.000Z" },
      Date.parse("2026-01-01T10:00:00.000Z")
    );

    assert.strictEqual(scheduled, true);
    assert.strictEqual(createdAlarm.info.when, Date.parse("2026-01-01T10:00:01.000Z"));
    assert.strictEqual(scheduleGoogleCalendarEventReminderAlarm(null), false);
  });

  it("creates a Chrome notification with fallback values", () => {
    const notifications = [];
    globalThis.chrome = {
      notifications: {
        create(id, payload) {
          notifications.push({ id, payload });
        }
      }
    };

    assert.strictEqual(showGoogleCalendarEventNotification(null), false);
    assert.strictEqual(
      showGoogleCalendarEventNotification({
        key: "cal:evt:2026",
        title: "",
        start: "",
        leadMinutes: 0
      }),
      true
    );

    assert.strictEqual(notifications.length, 1);
    assert.strictEqual(notifications[0].payload.title, "Starting now");
    assert.strictEqual(notifications[0].payload.message, "Calendar event");
  });

  it("creates a Chrome notification with event time and extension icon URL", () => {
    const notifications = [];
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `chrome-extension://id/${path}`
      },
      notifications: {
        create(id, payload) {
          notifications.push({ id, payload });
        }
      }
    };

    const shown = showGoogleCalendarEventNotification({
      key: "cal:evt:2026",
      title: "Planning",
      start: "2026-01-01T12:30:00.000Z",
      leadMinutes: 3
    });

    assert.strictEqual(shown, true);
    assert.strictEqual(notifications[0].payload.title, "Starting in 3 minutes");
    assert.ok(notifications[0].payload.message.includes("Planning at"));
    assert.strictEqual(notifications[0].payload.iconUrl, "chrome-extension://id/icons/icon128.png");
  });

  it("responds to settings update messages", async () => {
    const response = await new Promise((resolve) => {
      const returned = handleCalendarEventReminderSettingsUpdatedMessage(
        { settings: { googleCalendarIds: [] } },
        resolve
      );
      assert.strictEqual(returned, true);
    });

    assert.deepStrictEqual(response, {
      ok: true,
      scheduled: false,
      reason: "no-calendars"
    });
  });

  it("responds to settings update messages from persisted settings", async () => {
    await saveSettings({ googleCalendarIds: [] });
    const response = await new Promise((resolve) => {
      handleCalendarEventReminderSettingsUpdatedMessage({}, resolve);
    });

    assert.deepStrictEqual(response, {
      ok: true,
      scheduled: false,
      reason: "no-calendars"
    });
  });

  it("shows the cached reminder when the alarm fires", async () => {
    globalThis.chrome = {
      alarms: {
        create() {}
      },
      identity: {
        lastError: null,
        getAuthToken: (_options, callback) => callback("token")
      }
    };
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: "evt-2",
            summary: "Team sync",
            start: { dateTime: "2026-01-01T11:00:00.000Z" },
            end: { dateTime: "2026-01-01T11:30:00.000Z" }
          }
        ]
      })
    });
    await syncGoogleCalendarEventReminder(
      {
        googleCalendarIds: ["cal-1"],
        googleCalendarEventReminderMinutes: 1
      },
      Date.parse("2026-01-01T10:00:00.000Z")
    );

    const shown = [];
    const syncCalls = [];
    const handler = createGoogleCalendarEventReminderAlarmHandler({
      showNotification: (reminder) => shown.push(reminder.title),
      syncFromSettings: async (_now, options) => syncCalls.push(options.skipReminderKeys)
    });

    handler({ name: GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME });
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.deepStrictEqual(shown, ["Team sync"]);
    assert.strictEqual(syncCalls.length, 1);
    assert.strictEqual(syncCalls[0].length, 1);
  });

  it("ignores non-reminder alarms", () => {
    let called = false;
    const handler = createGoogleCalendarEventReminderAlarmHandler({
      showNotification: () => {
        called = true;
      }
    });

    handler({ name: "other" });

    assert.strictEqual(called, false);
  });
});
