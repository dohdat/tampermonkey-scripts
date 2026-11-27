import assert from "assert";
import { describe, it } from "mocha";

import {
  acceptReminderEntry,
  buildReminderEntry,
  buildReminderTaskUpdate,
  buildReminderTaskUpdates,
  mergeReminderEntries,
  normalizeReminders,
  removeReminderEntry,
  resolveReminderOnDismiss,
  resolveReminderTimeMapDate
} from "../src/ui/tasks/task-reminders-helpers.js";
import {
  REMINDER_CADENCE_REPEAT,
  REMINDER_REPEAT_MODE_LAST_REMINDER,
  TASK_DEADLINE_NOTIFICATION_SOURCE
} from "../src/constants.js";

describe("task reminder helpers", () => {
  const weekdayWorkTimeMap = {
    id: "tm-work",
    name: "Work",
    rules: [1, 2, 3, 4, 5].map((day) => ({
      day,
      startTime: "09:00",
      endTime: "17:00"
    }))
  };
  const workTimeMapWithWeekendFallback = {
    ...weekdayWorkTimeMap,
    rules: [
      ...weekdayWorkTimeMap.rules,
      { day: 0, startTime: "07:00", endTime: "22:00", mode: "fallback" },
      { day: 6, startTime: "07:00", endTime: "22:00", mode: "fallback" }
    ]
  };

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

  it("moves reminder dates onto the next allowed task TimeMap window", () => {
    const saturday = new Date(2026, 4, 30, 15, 46, 0);
    const resolved = resolveReminderTimeMapDate(saturday, {
      task: { id: "task-1", timeMapIds: ["tm-work"] },
      timeMaps: [weekdayWorkTimeMap]
    });

    assert.strictEqual(resolved.getDay(), 1);
    assert.strictEqual(resolved.getHours(), 15);
    assert.strictEqual(resolved.getMinutes(), 46);
  });

  it("skips fallback TimeMap windows when resolving reminder dates", () => {
    const sunday = new Date(2026, 4, 31, 11, 24, 0);
    const resolved = resolveReminderTimeMapDate(sunday, {
      task: { id: "task-1", timeMapIds: ["tm-work"] },
      timeMaps: [workTimeMapWithWeekendFallback]
    });

    assert.strictEqual(resolved.getDay(), 1);
    assert.strictEqual(resolved.getDate(), 1);
    assert.strictEqual(resolved.getHours(), 11);
    assert.strictEqual(resolved.getMinutes(), 24);
  });

  it("keeps reminder dates unchanged when no allowed TimeMap window exists", () => {
    const saturday = new Date(2026, 4, 30, 15, 46, 0);
    const resolved = resolveReminderTimeMapDate(saturday, {
      task: { id: "task-1", timeMapIds: ["tm-missing"] },
      timeMaps: [weekdayWorkTimeMap]
    });

    assert.strictEqual(resolved.getTime(), saturday.getTime());
  });

  it("uses task TimeMaps when adding and repeating reminders", () => {
    const now = new Date(2026, 4, 28, 15, 46, 0);
    const task = { id: "task-1", timeMapIds: ["tm-work"], reminders: [] };
    const updated = buildReminderTaskUpdate(task, [2], [2], now, {
      timeMaps: [weekdayWorkTimeMap]
    });
    const reminderDates = updated.task.reminders.map((entry) => new Date(entry.remindAt));

    assert.strictEqual(updated.changed, true);
    assert.strictEqual(reminderDates.length, 2);
    assert.ok(reminderDates.every((date) => date.getDay() === 1));
    assert.ok(reminderDates.every((date) => date.getHours() === 15));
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

  it("accepts a recurring reminder by moving it from the accepted time", () => {
    const now = new Date("2026-01-10T10:00:00.000Z");
    const result = acceptReminderEntry(
      [
        {
          id: "accept-me",
          days: 2,
          remindAt: "2026-01-08T10:00:00.000Z",
          createdAt: "2026-01-06T10:00:00.000Z",
          cadence: REMINDER_CADENCE_REPEAT,
          repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
        },
        {
          id: "keep-me",
          days: 4,
          remindAt: "2026-01-14T10:00:00.000Z",
          createdAt: "2026-01-10T10:00:00.000Z"
        }
      ],
      "accept-me",
      now
    );

    assert.strictEqual(result.accepted, true);
    assert.strictEqual(result.reminders[0].lastRemindedAt, now.toISOString());
    assert.strictEqual(result.reminders[0].remindAt, "2026-01-12T10:00:00.000Z");
    assert.strictEqual(result.reminders[0].dismissedAt, "");
    assert.strictEqual(result.reminders[1].remindAt, "2026-01-14T10:00:00.000Z");
  });

  it("accepts a future recurring reminder by moving from its current reminder time", () => {
    const now = new Date("2026-06-15T22:35:15.000Z");
    const first = acceptReminderEntry(
      [
        {
          id: "repeat",
          days: 2,
          remindAt: "2026-06-15T22:35:15.000Z",
          createdAt: "2026-06-15T22:35:15.000Z",
          cadence: REMINDER_CADENCE_REPEAT,
          repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
        }
      ],
      "repeat",
      now
    );
    const second = acceptReminderEntry(first.reminders, "repeat", now);

    assert.strictEqual(first.reminders[0].lastRemindedAt, "2026-06-15T22:35:15.000Z");
    assert.strictEqual(first.reminders[0].remindAt, "2026-06-17T22:35:15.000Z");
    assert.strictEqual(second.reminders[0].lastRemindedAt, "2026-06-17T22:35:15.000Z");
    assert.strictEqual(second.reminders[0].remindAt, "2026-06-19T22:35:15.000Z");
  });

  it("returns unchanged reminders when accepting an unknown reminder id", () => {
    const reminders = [
      { id: "r1", days: 1, remindAt: "2026-01-01T00:00:00.000Z" }
    ];
    const result = acceptReminderEntry(reminders, "missing");

    assert.strictEqual(result.accepted, false);
    assert.deepStrictEqual(result.reminders.map((entry) => entry.id), ["r1"]);
  });

  it("reschedules recurring reminders onto the next allowed task TimeMap window", () => {
    const now = new Date(2026, 4, 28, 15, 46, 0);
    const result = resolveReminderOnDismiss(
      {
        id: "r1",
        days: 2,
        remindAt: new Date(2026, 4, 28, 15, 46, 0).toISOString(),
        createdAt: new Date(2026, 4, 26, 15, 46, 0).toISOString(),
        cadence: REMINDER_CADENCE_REPEAT,
        repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
      },
      now,
      {
        task: { id: "task-1", timeMapIds: ["tm-work"] },
        timeMaps: [weekdayWorkTimeMap]
      }
    );
    const next = new Date(result.remindAt);

    assert.strictEqual(result.dismissedAt, "");
    assert.strictEqual(result.lastRemindedAt, now.toISOString());
    assert.strictEqual(next.getDay(), 1);
    assert.strictEqual(next.getHours(), 15);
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

  it("returns no reminder updates when no target task ids are provided", () => {
    const result = buildReminderTaskUpdates(
      [{ id: "task-1", reminders: [] }],
      [],
      [1],
      [],
      new Date(2026, 4, 29, 12, 0, 0)
    );

    assert.deepStrictEqual(result, { updates: [], changed: false });
  });
});
