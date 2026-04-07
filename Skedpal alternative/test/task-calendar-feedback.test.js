import assert from "assert";
import { describe, it } from "mocha";

import { buildUnscheduledCalendarMessage } from "../src/ui/tasks/task-calendar-feedback.js";

describe("task calendar feedback", () => {
  it("builds an unscheduled occurrence message with the calendar date", () => {
    const message = buildUnscheduledCalendarMessage(new Date(2026, 3, 7, 12, 0, 0, 0));

    assert.ok(message.includes("April 7, 2026"));
    assert.ok(message.includes("unscheduled"));
    assert.ok(message.includes("Reschedule Now"));
  });

  it("falls back when the date is invalid", () => {
    const message = buildUnscheduledCalendarMessage(new Date("invalid"));

    assert.ok(message.startsWith("This occurrence"));
  });
});
