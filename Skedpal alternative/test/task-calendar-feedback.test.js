import assert from "assert";
import { describe, it } from "mocha";

import { buildUnscheduledCalendarMessage } from "../src/ui/tasks/task-calendar-feedback.js";

describe("task calendar feedback", () => {
  it("builds a short unscheduled occurrence message", () => {
    const message = buildUnscheduledCalendarMessage(new Date(2026, 3, 7, 12, 0, 0, 0));

    assert.strictEqual(message, "Occurrence unscheduled.");
  });

  it("falls back when the date is invalid", () => {
    const message = buildUnscheduledCalendarMessage(new Date("invalid"));

    assert.strictEqual(message, "Occurrence unscheduled.");
  });
});
