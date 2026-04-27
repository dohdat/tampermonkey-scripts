import assert from "assert";
import { describe, it } from "mocha";

import {
  buildReminderEntry,
  mergeReminderEntries,
  normalizeReminders,
  removeReminderEntry,
  resolveReminderOnDismiss
} from "../src/ui/tasks/task-reminders-helpers.js";
import {
  REMINDER_CADENCE_REPEAT,
  REMINDER_REPEAT_MODE_LAST_REMINDER,
  TASK_DEADLINE_NOTIFICATION_SOURCE
} from "../src/constants.js";

describe("task reminder helpers", () => {
  it("normalizes reminder entries and filters invalid records", () => {
    const normalized = normalizeReminders([
      null,
      { id: "keep-1", days: "2", remindAt: "2026-01-10T10:00:00.000Z" },
      { id: "drop-1", days: 0, remindAt: "2026-01-10T10:00:00.000Z" },
      { id: "drop-2", days: 2, remindAt: "" },
      { id: "keep-2", days: 1, remindAt: "2026-01-09T10:00:00.000Z", dismissedAt: "x" }
    ]);
    assert.strictEqual(normalized.length, 2);
    assert.strictEqual(normalized[0].id, "keep-1");
    assert.strictEqual(normalized[0].createdAt, "2026-01-10T10:00:00.000Z");
    assert.strictEqual(normalized[1].dismissedAt, "x");
  });

  it("preserves deadline notification metadata when normalizing reminders", () => {
    const normalized = normalizeReminders([
      {
        id: "deadline-reminder",
        days: 10 / 1440,
        remindAt: "2026-05-04T06:50:00.000Z",
        source: TASK_DEADLINE_NOTIFICATION_SOURCE,
        deadline: "2026-05-04T07:00:00.000Z",
        offsetValue: "10",
        offsetUnit: "minutes"
      }
    ]);
    assert.strictEqual(normalized[0].source, TASK_DEADLINE_NOTIFICATION_SOURCE);
    assert.strictEqual(normalized[0].deadline, "2026-05-04T07:00:00.000Z");
    assert.strictEqual(normalized[0].offsetValue, 10);
    assert.strictEqual(normalized[0].offsetUnit, "minutes");
  });

  it("builds reminder entries using the provided base time", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const entry = buildReminderEntry(3, now);
    assert.ok(entry.id);
    assert.strictEqual(entry.days, 3);
    assert.strictEqual(entry.createdAt, now.toISOString());
    assert.strictEqual(entry.remindAt, "2026-01-04T00:00:00.000Z");
  });

  it("builds recurring reminder entries with repeat metadata", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const entry = buildReminderEntry(3, now, {
      cadence: REMINDER_CADENCE_REPEAT,
      repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
    });
    assert.strictEqual(entry.cadence, REMINDER_CADENCE_REPEAT);
    assert.strictEqual(entry.repeatMode, REMINDER_REPEAT_MODE_LAST_REMINDER);
    assert.strictEqual(entry.lastRemindedAt, "");
  });

  it("merges reminder day values without duplicates and ignores dismissed only for collisions", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const existing = [
      { id: "r1", days: 1, remindAt: "2026-01-02T00:00:00.000Z", dismissedAt: "" },
      { id: "r2", days: 2, remindAt: "2026-01-03T00:00:00.000Z", dismissedAt: "x" }
    ];
    const merged = mergeReminderEntries(existing, [1, 2, 3, "3", -1, "bad"], now);
    assert.strictEqual(merged.added, true);
    const days = merged.reminders.map((entry) => entry.days).sort((a, b) => a - b);
    assert.deepStrictEqual(days, [1, 2, 2, 3]);
  });

  it("returns unchanged reminders when no new reminder days are valid", () => {
    const existing = [{ id: "r1", days: 1, remindAt: "2026-01-02T00:00:00.000Z" }];
    const merged = mergeReminderEntries(existing, [0, -1, "bad"]);
    assert.strictEqual(merged.added, false);
    assert.deepStrictEqual(merged.reminders.map((r) => r.id), ["r1"]);
  });

  it("allows recurring reminders with the same day count as one-time reminders", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const existing = [
      { id: "r1", days: 2, remindAt: "2026-01-03T00:00:00.000Z", dismissedAt: "" }
    ];
    const merged = mergeReminderEntries(existing, [2], now, {
      cadence: REMINDER_CADENCE_REPEAT,
      repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
    });
    assert.strictEqual(merged.added, true);
    assert.strictEqual(merged.reminders.length, 2);
    assert.ok(
      merged.reminders.some((entry) => entry.cadence === REMINDER_CADENCE_REPEAT && entry.days === 2)
    );
  });

  it("reschedules recurring reminders from the last reminded day when dismissed", () => {
    const now = new Date("2026-01-10T10:00:00.000Z");
    const result = resolveReminderOnDismiss(
      {
        id: "r1",
        days: 3,
        remindAt: "2026-01-07T10:00:00.000Z",
        createdAt: "2026-01-04T10:00:00.000Z",
        cadence: REMINDER_CADENCE_REPEAT,
        repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
      },
      now
    );
    assert.strictEqual(result.dismissedAt, "");
    assert.strictEqual(result.lastRemindedAt, now.toISOString());
    assert.strictEqual(result.remindAt, "2026-01-13T10:00:00.000Z");
  });

  it("dismisses one-time reminders without rescheduling them", () => {
    const now = new Date("2026-01-10T10:00:00.000Z");
    const result = resolveReminderOnDismiss(
      {
        id: "r1",
        days: 3,
        remindAt: "2026-01-07T10:00:00.000Z",
        createdAt: "2026-01-04T10:00:00.000Z"
      },
      now
    );
    assert.strictEqual(result.dismissedAt, now.toISOString());
    assert.strictEqual(result.remindAt, "2026-01-07T10:00:00.000Z");
  });

  it("removes a reminder entry by id", () => {
    const list = [{ id: "a" }, { id: "b" }];
    assert.deepStrictEqual(removeReminderEntry(list, "b"), {
      reminders: [{ id: "a" }],
      removed: true
    });
    assert.deepStrictEqual(removeReminderEntry(list, "missing"), {
      reminders: list,
      removed: false
    });
    assert.deepStrictEqual(removeReminderEntry(null, "x"), {
      reminders: [],
      removed: false
    });
  });
});
