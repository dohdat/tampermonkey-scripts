import assert from "assert";
import { describe, it } from "mocha";
import {
  getDayRange,
  getTaskStartInRange,
  isTaskScheduledInRange
} from "../src/ui/tasks/task-schedule-range.js";

describe("task schedule range", () => {
  it("builds a full local-day range", () => {
    const { start, end, days } = getDayRange(new Date(2026, 0, 6, 14, 30, 0, 0));
    assert.strictEqual(days, 1);
    assert.deepStrictEqual(
      [start.getHours(), start.getMinutes(), start.getSeconds(), start.getMilliseconds()],
      [0, 0, 0, 0]
    );
    assert.deepStrictEqual(
      [end.getHours(), end.getMinutes(), end.getSeconds(), end.getMilliseconds()],
      [23, 59, 59, 999]
    );
  });

  it("prefers an in-range scheduled instance and falls back to scheduledStart", () => {
    const rangeStart = new Date(2026, 0, 6, 0, 0, 0, 0);
    const rangeEnd = new Date(2026, 0, 6, 23, 59, 59, 999);
    const instanceStart = new Date(2026, 0, 6, 9, 0, 0, 0);
    const fallbackStart = new Date(2026, 0, 6, 12, 0, 0, 0);

    const byInstance = getTaskStartInRange(
      {
        scheduledInstances: [{ start: instanceStart.toISOString() }],
        scheduledStart: fallbackStart.toISOString()
      },
      rangeStart,
      rangeEnd
    );
    assert.strictEqual(byInstance?.toISOString(), instanceStart.toISOString());

    const byFallback = getTaskStartInRange(
      {
        scheduledInstances: [{ start: new Date(2026, 0, 7, 9, 0, 0, 0).toISOString() }],
        scheduledStart: fallbackStart.toISOString()
      },
      rangeStart,
      rangeEnd
    );
    assert.strictEqual(byFallback?.toISOString(), fallbackStart.toISOString());
  });

  it("returns null for invalid or out-of-range task starts", () => {
    const rangeStart = new Date(2026, 0, 6, 0, 0, 0, 0);
    const rangeEnd = new Date(2026, 0, 6, 23, 59, 59, 999);

    assert.strictEqual(
      getTaskStartInRange(
        {
          scheduledInstances: [{ start: "" }],
          scheduledStart: new Date(2026, 0, 7, 10, 0, 0, 0).toISOString()
        },
        rangeStart,
        rangeEnd
      ),
      null
    );
    assert.strictEqual(
      getTaskStartInRange(
        {
          scheduledStart: "bad-date"
        },
        rangeStart,
        rangeEnd
      ),
      null
    );
  });

  it("checks scheduled-range eligibility defensively", () => {
    const rangeStart = new Date(2026, 0, 6, 0, 0, 0, 0);
    const rangeEnd = new Date(2026, 0, 6, 23, 59, 59, 999);

    assert.strictEqual(isTaskScheduledInRange(null, rangeStart, rangeEnd), false);
    assert.strictEqual(
      isTaskScheduledInRange(
        {
          completed: true,
          scheduleStatus: "scheduled",
          scheduledStart: new Date(2026, 0, 6, 10, 0, 0, 0).toISOString()
        },
        rangeStart,
        rangeEnd
      ),
      false
    );
    assert.strictEqual(
      isTaskScheduledInRange(
        {
          completed: false,
          scheduleStatus: "unscheduled",
          scheduledStart: new Date(2026, 0, 6, 10, 0, 0, 0).toISOString()
        },
        rangeStart,
        rangeEnd
      ),
      false
    );
    assert.strictEqual(
      isTaskScheduledInRange(
        {
          completed: false,
          scheduleStatus: "scheduled",
          scheduledStart: new Date(2026, 0, 6, 10, 0, 0, 0).toISOString()
        },
        rangeStart,
        rangeEnd
      ),
      true
    );
  });
});
