import assert from "assert";
import { describe, it } from "mocha";

import {
  appendCreatedCalendarEvent,
  updateCalendarExternalEvent
} from "../src/ui/calendar-create-state.js";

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
      start: new Date("2026-01-08T11:00:00.000Z"),
      end: new Date("2026-01-08T11:30:00.000Z")
    });

    assert.strictEqual(updated[0].title, "New");
    assert.strictEqual(updated[0].description, "Video link: https://zoom.us/j/123");
    assert.strictEqual(updated[1], events[1]);
  });
});
