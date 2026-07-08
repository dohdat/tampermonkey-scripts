import assert from "assert";
import { describe, it } from "mocha";

import {
  appendCreatedCalendarEvent,
  buildOptimisticCreatedCalendarEvent,
  isOptimisticCreateEvent,
  removeOptimisticCreatedCalendarEvent,
  replaceOptimisticCreatedCalendarEvent,
  updateCalendarExternalEvent
} from "../src/ui/calendar-create-state.js";
import { CALENDAR_COLOR_OVERRIDES, DEFAULT_CALENDAR_IDS } from "../src/constants.js";

describe("calendar create state", () => {
  it("appends created events with Date-backed start and end values", () => {
    const events = appendCreatedCalendarEvent(null, {
      id: "event-1",
      start: "2026-01-08T10:00:00.000Z",
      end: "2026-01-08T10:30:00.000Z"
    });

    assert.strictEqual(events.length, 1);
    assert.ok(events[0].start instanceof Date);
    assert.ok(events[0].end instanceof Date);
    assert.strictEqual(events[0].source, "external");
  });

  it("builds and detects optimistic created events", () => {
    const calendarId = DEFAULT_CALENDAR_IDS[1];
    const event = buildOptimisticCreatedCalendarEvent({
      calendarId,
      title: "Planning",
      description: "Notes",
      transparency: "transparent",
      start: new Date("2026-01-08T10:00:00.000Z"),
      end: new Date("2026-01-08T10:30:00.000Z")
    }, "optimistic-create:test");

    assert.strictEqual(event.id, "optimistic-create:test");
    assert.strictEqual(event.calendarId, calendarId);
    assert.strictEqual(event.colorHex, CALENDAR_COLOR_OVERRIDES[calendarId]);
    assert.strictEqual(event.isBlocking, false);
    assert.strictEqual(event.source, "external");
    assert.strictEqual(event.pendingCreate, true);
    assert.strictEqual(isOptimisticCreateEvent(event), true);
  });

  it("replaces or removes optimistic created events", () => {
    const optimistic = buildOptimisticCreatedCalendarEvent({
      calendarId: "cal-1",
      start: new Date("2026-01-08T10:00:00.000Z"),
      end: new Date("2026-01-08T10:30:00.000Z")
    }, "optimistic-create:test");
    const events = appendCreatedCalendarEvent(null, optimistic);
    const replaced = replaceOptimisticCreatedCalendarEvent(events, optimistic.id, {
      id: "evt-1",
      calendarId: "cal-1",
      title: "Created",
      start: "2026-01-08T10:00:00.000Z",
      end: "2026-01-08T10:30:00.000Z"
    });

    assert.strictEqual(replaced.length, 1);
    assert.strictEqual(replaced[0].id, "evt-1");
    assert.strictEqual(replaced[0].pendingCreate, undefined);
    assert.strictEqual(replaced[0].source, "external");
    assert.deepStrictEqual(
      removeOptimisticCreatedCalendarEvent(events, optimistic.id),
      []
    );
  });

  it("returns the current list when update payload identity is missing", () => {
    const events = [{ id: "event-1", calendarId: "cal-1" }];

    assert.strictEqual(updateCalendarExternalEvent(events, {}), events);
    assert.deepStrictEqual(updateCalendarExternalEvent(null, {}), []);
  });

  it("updates only the matching external event", () => {
    const events = [
      { id: "event-1", calendarId: "cal-1", title: "Old" },
      { id: "event-2", calendarId: "cal-1", title: "Keep" }
    ];
    const updated = updateCalendarExternalEvent(events, {
      eventId: "event-1",
      calendarId: "cal-1",
      title: "New",
      description: "Video link: https://zoom.us/j/123",
      transparency: "transparent",
      start: new Date("2026-01-08T11:00:00.000Z"),
      end: new Date("2026-01-08T11:30:00.000Z")
    });

    assert.strictEqual(updated[0].title, "New");
    assert.strictEqual(updated[0].description, "Video link: https://zoom.us/j/123");
    assert.strictEqual(updated[0].isBlocking, false);
    assert.strictEqual(updated[1], events[1]);
  });
});
