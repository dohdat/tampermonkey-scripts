import assert from "assert";
import { describe, it, beforeEach } from "mocha";

import { DEFAULT_SETTINGS } from "../src/data/db.js";
import { state } from "../src/ui/state/page-state.js";
import {
  applyExternalEventOverrides,
  buildExternalEventOverrideKey,
  clearExternalEventHiddenOverride,
  normalizeExternalEventOverrides,
  persistExternalEventOverride
} from "../src/ui/calendar-external-overrides.js";

describe("calendar external event overrides", () => {
  beforeEach(() => {
    state.settingsCache = { ...DEFAULT_SETTINGS, googleCalendarEventOverrides: {} };
  });

  it("builds stable keys for event copies", () => {
    assert.strictEqual(
      buildExternalEventOverrideKey("cal-1", "evt-1"),
      "cal-1::evt-1"
    );
    assert.strictEqual(buildExternalEventOverrideKey("", "evt-1"), "");
  });

  it("normalizes only valid override entries", () => {
    const overrides = normalizeExternalEventOverrides({
      "cal-1::evt-1": {
        calendarId: "cal-1",
        eventId: "evt-1",
        start: "2026-05-10T16:30:00.000Z",
        end: "2026-05-10T23:00:00.000Z"
      },
      bad: {
        calendarId: "cal-1",
        eventId: "evt-bad",
        start: "bad",
        end: "2026-05-10T23:00:00.000Z"
      }
    });

    assert.deepStrictEqual(Object.keys(overrides), ["cal-1::evt-1"]);
    assert.ok(overrides["cal-1::evt-1"].start instanceof Date);
  });

  it("applies local start and end overrides to matching events", () => {
    state.settingsCache.googleCalendarEventOverrides = {
      "cal-1::evt-1": {
        calendarId: "cal-1",
        eventId: "evt-1",
        start: "2026-05-10T16:30:00.000Z",
        end: "2026-05-10T23:00:00.000Z",
        title: "Personal title",
        isBlocking: false
      }
    };
    const events = applyExternalEventOverrides([
      {
        id: "evt-1",
        calendarId: "cal-1",
        title: "Organizer title",
        start: new Date("2026-05-10T10:00:00.000Z"),
        end: new Date("2026-05-10T11:00:00.000Z")
      }
    ]);

    assert.strictEqual(events[0].start.toISOString(), "2026-05-10T16:30:00.000Z");
    assert.strictEqual(events[0].end.toISOString(), "2026-05-10T23:00:00.000Z");
    assert.strictEqual(events[0].title, "Personal title");
    assert.strictEqual(events[0].isBlocking, false);
    assert.strictEqual(events[0].localOverride, true);
  });

  it("omits events with a locally hidden override", () => {
    state.settingsCache.googleCalendarEventOverrides = {
      "cal-1::evt-1": {
        calendarId: "cal-1",
        eventId: "evt-1",
        start: "2026-05-10T10:00:00.000Z",
        end: "2026-05-10T11:00:00.000Z",
        hidden: true
      }
    };

    const events = applyExternalEventOverrides([
      {
        id: "evt-1",
        calendarId: "cal-1",
        start: new Date("2026-05-10T10:00:00.000Z"),
        end: new Date("2026-05-10T11:00:00.000Z")
      }
    ]);

    assert.deepStrictEqual(events, []);
  });

  it("keeps collapsed events visible while marking their local display state", () => {
    state.settingsCache.googleCalendarEventOverrides = {
      "cal-1::evt-1": {
        calendarId: "cal-1",
        eventId: "evt-1",
        start: "2026-05-10T10:00:00.000Z",
        end: "2026-05-10T11:00:00.000Z",
        collapsed: true
      }
    };

    const events = applyExternalEventOverrides([{
      id: "evt-1",
      calendarId: "cal-1",
      start: new Date("2026-05-10T10:00:00.000Z"),
      end: new Date("2026-05-10T11:00:00.000Z")
    }]);

    assert.strictEqual(events.length, 1);
    assert.strictEqual(events[0].collapsed, true);
  });

  it("clears only the hidden flag when restoring a locally hidden event", async () => {
    state.settingsCache.googleCalendarEventOverrides = {
      "cal-1::evt-1": {
        calendarId: "cal-1",
        eventId: "evt-1",
        start: "2026-05-10T10:00:00.000Z",
        end: "2026-05-10T11:00:00.000Z",
        title: "Personal title",
        hidden: true
      }
    };
    let saved = null;

    const cleared = await clearExternalEventHiddenOverride("cal-1", "evt-1", {
      saveSettingsFn: async (settings) => {
        saved = settings;
      }
    });

    assert.strictEqual(cleared, true);
    assert.strictEqual(saved.googleCalendarEventOverrides["cal-1::evt-1"].hidden, undefined);
    assert.strictEqual(saved.googleCalendarEventOverrides["cal-1::evt-1"].title, "Personal title");
  });

  it("persists overrides into settings", async () => {
    let saved = null;
    const ok = await persistExternalEventOverride(
      {
        calendarId: "cal-1",
        eventId: "evt-1",
        start: new Date("2026-05-10T16:30:00.000Z"),
        end: new Date("2026-05-10T23:00:00.000Z"),
        transparency: "transparent"
      },
      {
        saveSettingsFn: async (settings) => {
          saved = settings;
        }
      }
    );

    assert.strictEqual(ok, true);
    assert.ok(saved.googleCalendarEventOverrides["cal-1::evt-1"]);
    assert.strictEqual(
      state.settingsCache.googleCalendarEventOverrides["cal-1::evt-1"].start,
      "2026-05-10T16:30:00.000Z"
    );
    assert.strictEqual(
      state.settingsCache.googleCalendarEventOverrides["cal-1::evt-1"].isBlocking,
      false
    );
  });
});
