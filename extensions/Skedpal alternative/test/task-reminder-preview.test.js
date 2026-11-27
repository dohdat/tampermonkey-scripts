import assert from "assert";
import { describe, it } from "mocha";

import {
  buildPendingReminderEntries,
  buildReminderLabel
} from "../src/ui/tasks/task-reminder-preview.js";
import {
  REMINDER_CADENCE_REPEAT,
  REMINDER_REPEAT_MODE_LAST_REMINDER,
  TASK_DEADLINE_NOTIFICATION_SOURCE
} from "../src/constants.js";

describe("task reminder preview", () => {
  it("formats second-level reminder offsets", () => {
    const label = buildReminderLabel({
      days: 1 / 86400,
      remindAt: "2026-01-10T10:00:01.000Z",
      dismissedAt: "",
      cadence: "once",
      repeatMode: ""
    });
    assert.ok(label.includes("In 1 second"));
  });

  it("falls back to a generic recurring label when repeat mode is unknown", () => {
    const label = buildReminderLabel({
      days: 4,
      remindAt: "2026-01-14T10:00:00.000Z",
      dismissedAt: "",
      cadence: REMINDER_CADENCE_REPEAT,
      repeatMode: "unexpected"
    });
    assert.ok(label.includes("Every 4 days recurring"));
  });

  it("formats deadline notification reminders as before-deadline labels", () => {
    const label = buildReminderLabel({
      days: 10 / 1440,
      remindAt: "2026-05-04T06:50:00.000Z",
      dismissedAt: "",
      cadence: "once",
      repeatMode: "",
      source: TASK_DEADLINE_NOTIFICATION_SOURCE,
      offsetValue: 10,
      offsetUnit: "minutes"
    });
    assert.ok(label.includes("10 minutes before deadline"));
  });

  it("uses the generic repeat text when a recurring day count is invalid", () => {
    const label = buildReminderLabel({
      days: 0,
      remindAt: "bad",
      dismissedAt: "",
      cadence: REMINDER_CADENCE_REPEAT,
      repeatMode: "unexpected"
    });
    assert.ok(label.includes("Repeats recurring"));
    assert.ok(label.includes("Unknown date Unknown time"));
  });

  it("filters duplicate pending reminders against active entries only", () => {
    const result = buildPendingReminderEntries(
      {
        reminders: [
          { id: "r1", days: 2, remindAt: "2026-01-12T10:00:00.000Z", dismissedAt: "" },
          { id: "r2", days: 3, remindAt: "2026-01-13T10:00:00.000Z", dismissedAt: "2026-01-13T12:00:00.000Z" },
          {
            id: "r3",
            days: 4,
            remindAt: "2026-01-14T10:00:00.000Z",
            dismissedAt: "",
            cadence: REMINDER_CADENCE_REPEAT,
            repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
          }
        ]
      },
      [2, 3],
      [4, 5]
    );

    assert.deepStrictEqual(
      result.pendingEntries.map((entry) => [entry.days, entry.cadence]).sort((a, b) => a[0] - b[0]),
      [
        [3, "once"],
        [5, REMINDER_CADENCE_REPEAT]
      ]
    );
    assert.ok(result.pendingEntries.every((entry) => entry.isPending));
  });

  it("handles missing task and pending collections", () => {
    const result = buildPendingReminderEntries(null, null, null);
    assert.deepStrictEqual(result, {
      reminders: [],
      pendingEntries: []
    });
  });
});
