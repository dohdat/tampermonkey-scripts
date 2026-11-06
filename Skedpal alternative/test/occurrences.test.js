import assert from "assert";
import { describe, it } from "mocha";

import { buildOccurrenceDates, getUpcomingOccurrences } from "../src/core/scheduler/occurrences.js";

describe("scheduler occurrences", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const horizonEnd = new Date("2026-01-10T23:59:59Z");

  it("returns non-repeat deadlines that fall within the window", () => {
    const task = {
      id: "t1",
      deadline: new Date("2026-01-05T12:00:00Z"),
      repeat: { type: "none" }
    };
    const dates = buildOccurrenceDates(task, now, horizonEnd);
    assert.strictEqual(dates.length, 1);
    assert.strictEqual(dates[0].toISOString(), "2026-01-05T12:00:00.000Z");
  });

  it("falls back to the horizon end when no deadline is present", () => {
    const task = { id: "t2", deadline: null, repeat: { type: "none" } };
    const dates = buildOccurrenceDates(task, now, horizonEnd);
    assert.strictEqual(dates.length, 1);
    assert.strictEqual(dates[0].toISOString(), horizonEnd.toISOString());
  });

  it("returns no dates for deadlines outside the window", () => {
    const task = {
      id: "t3",
      deadline: new Date("2025-12-20T12:00:00Z"),
      repeat: { type: "none" }
    };
    const dates = buildOccurrenceDates(task, now, horizonEnd);
    assert.deepStrictEqual(dates, []);
  });

  it("returns no dates when an unknown repeat unit is provided", () => {
    const task = {
      id: "t4",
      deadline: new Date("2026-01-05T12:00:00Z"),
      startFrom: new Date("2026-01-05T12:00:00Z"),
      repeat: { type: "custom", unit: "invalid" }
    };
    const dates = buildOccurrenceDates(task, now, horizonEnd);
    assert.deepStrictEqual(dates, []);
  });

  it("falls back to the anchor weekday for weekly repeats with no days set", () => {
    const task = {
      id: "t6",
      startFrom: new Date("2026-01-01T00:00:00Z"),
      repeat: { type: "custom", unit: "week", interval: 1, weeklyMode: "any", weeklyDays: [] }
    };
    const dates = buildOccurrenceDates(task, now, horizonEnd);
    assert.ok(dates.length > 0);
  });

  it("uses the earliest weekday in the week when all weekdays are selected", () => {
    const startFrom = new Date("2026-01-01T00:00:00Z");
    const task = {
      id: "t6b",
      startFrom,
      repeat: {
        type: "custom",
        unit: "week",
        interval: 1,
        weeklyMode: "any",
        weeklyDays: [0, 1, 2, 3, 4, 5, 6]
      }
    };
    const dates = buildOccurrenceDates(task, now, horizonEnd);
    assert.ok(dates.length > 0);
    assert.ok(dates.length > 1);
    assert.strictEqual(dates[1].getDay(), 1);
  });

  it("uses repeatAnchor when resolving weekly any occurrences", () => {
    const anchor = new Date(2026, 0, 1);
    const localNow = new Date(2026, 0, 10);
    const localHorizon = new Date(2026, 1, 1, 23, 59, 59);
    const task = {
      id: "t6c",
      repeatAnchor: anchor,
      startFrom: new Date(2026, 0, 5),
      repeat: {
        type: "custom",
        unit: "week",
        interval: 2,
        weeklyMode: "any",
        weeklyDays: [0, 1, 2, 3, 4, 5, 6]
      }
    };
    const dates = buildOccurrenceDates(task, localNow, localHorizon);
    assert.ok(dates.length > 0);
    assert.strictEqual(dates[0].getDay(), 1);
  });

  it("keeps Saturday and Sunday in the same weekly any window", () => {
    const localNow = new Date(2026, 10, 7);
    const task = {
      id: "weekend-once",
      repeatAnchor: new Date(2026, 10, 1),
      repeat: {
        type: "custom", unit: "week", interval: 1, weeklyMode: "any",
        weeklyAnyCount: 1, weeklyDays: [0, 6]
      }
    };
    const dates = buildOccurrenceDates(task, localNow, new Date(2026, 10, 21, 23, 59, 59));
    assert.deepStrictEqual(dates.map((date) => date.getDate()), [7, 14, 21]);
  });

  it("emits multiple weekly any occurrences per interval when count is configured", () => {
    const localNow = new Date(2026, 0, 5);
    const localHorizon = new Date(2026, 0, 18, 23, 59, 59, 999);
    const task = {
      id: "weekly-any-count",
      repeatAnchor: localNow,
      repeat: {
        type: "custom",
        unit: "week",
        interval: 1,
        weeklyMode: "any",
        weeklyDays: [2, 4],
        weeklyAnyCount: 2
      }
    };

    const dates = buildOccurrenceDates(task, localNow, localHorizon);

    assert.strictEqual(dates.length, 4);
    assert.strictEqual(dates[0].getDate(), 6);
    assert.strictEqual(dates[1].getDate(), 6);
    assert.strictEqual(dates[2].getDate(), 13);
    assert.strictEqual(dates[3].getDate(), 13);
  });

  it("emits multiple weekly all occurrences for every selected day", () => {
    const localNow = new Date(2026, 0, 5);
    const localHorizon = new Date(2026, 0, 11, 23, 59, 59, 999);
    const task = {
      id: "weekly-all-count",
      repeatAnchor: localNow,
      repeat: {
        type: "custom",
        unit: "week",
        interval: 1,
        weeklyMode: "all",
        weeklyDays: [2, 4],
        weeklyAllCount: 2
      }
    };

    const dates = buildOccurrenceDates(task, localNow, localHorizon);

    assert.strictEqual(dates.length, 4);
    assert.deepStrictEqual(dates.map((date) => date.getDate()), [6, 6, 8, 8]);
  });

  it("keeps duplicate weekly occurrence ids distinct and completes only the selected duplicate", () => {
    const localNow = new Date(2026, 0, 5);
    const task = {
      id: "weekly-duplicate-completion",
      repeatAnchor: localNow,
      repeat: {
        type: "custom",
        unit: "week",
        interval: 1,
        weeklyMode: "all",
        weeklyDays: [2],
        weeklyAllCount: 2
      },
      completedOccurrences: []
    };

    const first = getUpcomingOccurrences(task, localNow, 2, 7);
    assert.strictEqual(first.length, 2);
    assert.strictEqual(first[0].occurrenceId, "weekly-duplicate-completion-2026-01-06");
    assert.strictEqual(first[1].occurrenceId, "weekly-duplicate-completion-2026-01-06-2");

    const afterCompletion = getUpcomingOccurrences(
      {
        ...task,
        completedOccurrences: [
          {
            occurrenceDate: first[0].date.toISOString(),
            occurrenceId: first[0].occurrenceId,
            completedAt: "2026-01-06T18:00:00.000Z"
          }
        ]
      },
      localNow,
      2,
      7
    );

    assert.strictEqual(afterCompletion.length, 1);
    assert.strictEqual(afterCompletion[0].occurrenceId, first[1].occurrenceId);
  });

  it("uses the monthly range end day for range repeats", () => {
    const task = {
      id: "t7",
      startFrom: new Date("2026-01-10T00:00:00Z"),
      repeat: { type: "custom", unit: "month", interval: 1, monthlyMode: "range", monthlyRangeEnd: 15 }
    };
    const dates = buildOccurrenceDates(task, now, new Date("2026-03-31T23:59:59Z"));
    assert.ok(dates.length > 0);
    assert.strictEqual(dates[0].getDate(), 15);
  });

  it("uses the configured monthly day when in day mode", () => {
    const task = {
      id: "t7b",
      startFrom: new Date(2026, 0, 10),
      repeat: { type: "custom", unit: "month", interval: 1, monthlyMode: "day", monthlyDay: 8 }
    };
    const dates = buildOccurrenceDates(task, now, new Date(2026, 2, 31, 23, 59, 59));
    assert.ok(dates.length > 0);
    assert.strictEqual(dates[0].getDate(), 8);
  });

  it("parses yearly range end dates from non-string inputs", () => {
    const localNow = new Date(2026, 0, 1);
    const localHorizon = new Date(2027, 11, 31, 23, 59, 59);
    const task = {
      id: "t8",
      startFrom: localNow,
      repeat: {
        type: "custom",
        unit: "year",
        interval: 1,
        yearlyRangeEndDate: new Date(2026, 5, 20)
      }
    };
    const dates = buildOccurrenceDates(task, localNow, localHorizon);
    assert.ok(dates.length > 0);
    assert.strictEqual(dates[0].getMonth(), 5);
    assert.strictEqual(dates[0].getDate(), 20);
  });

  it("includes monthly range occurrences when the window overlaps the horizon", () => {
    const localNow = new Date(2026, 0, 9);
    const localHorizon = new Date(2026, 0, 23, 23, 59, 59, 999);
    const task = {
      id: "t7-overlap-month",
      startFrom: new Date(2026, 0, 1),
      repeat: {
        type: "custom",
        unit: "month",
        interval: 1,
        monthlyMode: "range",
        monthlyRangeStart: 1,
        monthlyRangeEnd: 30
      }
    };
    const dates = buildOccurrenceDates(task, localNow, localHorizon);
    assert.strictEqual(dates.length, 1);
    assert.strictEqual(dates[0].getMonth(), 0);
    assert.strictEqual(dates[0].getDate(), 30);
  });

  it("includes cross-month monthly range occurrences from the range start month", () => {
    const localNow = new Date(2026, 6, 27, 8, 0, 0, 0);
    const localHorizon = new Date(2026, 7, 10, 23, 59, 59, 999);
    const task = {
      id: "t7-cross-month",
      repeatAnchor: new Date(2026, 7, 26),
      repeat: {
        type: "custom",
        unit: "month",
        interval: 1,
        monthlyMode: "range",
        monthlyRangeStart: 26,
        monthlyRangeEnd: 5,
        monthlyRangeStartDate: "2026-07-26",
        monthlyRangeEndDate: "2026-08-05"
      }
    };
    const dates = buildOccurrenceDates(task, localNow, localHorizon);
    assert.strictEqual(dates.length, 1);
    assert.strictEqual(dates[0].getMonth(), 7);
    assert.strictEqual(dates[0].getDate(), 5);
  });

  it("includes yearly range occurrences when the window overlaps the horizon", () => {
    const localNow = new Date(2026, 2, 9);
    const localHorizon = new Date(2026, 2, 23, 23, 59, 59, 999);
    const task = {
      id: "t8-overlap-year",
      startFrom: new Date(2026, 2, 1),
      repeat: {
        type: "custom",
        unit: "year",
        interval: 1,
        yearlyRangeStartDate: "2026-03-01",
        yearlyRangeEndDate: "2026-04-15"
      }
    };
    const dates = buildOccurrenceDates(task, localNow, localHorizon);
    assert.strictEqual(dates.length, 1);
    assert.strictEqual(dates[0].getMonth(), 3);
    assert.strictEqual(dates[0].getDate(), 15);
  });

  it("uses yearly month/day when range start is missing", () => {
    const localNow = new Date(2026, 0, 1);
    const localHorizon = new Date(2026, 11, 31, 23, 59, 59);
    const task = {
      id: "t8b",
      startFrom: localNow,
      repeat: {
        type: "custom",
        unit: "year",
        interval: 1,
        yearlyMonth: 3,
        yearlyDay: 15
      }
    };
    const dates = buildOccurrenceDates(task, localNow, localHorizon);
    assert.ok(dates.length > 0);
    assert.strictEqual(dates[0].getMonth(), 2);
    assert.strictEqual(dates[0].getDate(), 15);
  });

  it("rolls yearly occurrences into the next year when date has passed", () => {
    const localNow = new Date(2026, 6, 10);
    const localHorizon = new Date(2027, 11, 31, 23, 59, 59);
    const task = {
      id: "t8c",
      startFrom: localNow,
      repeat: {
        type: "custom",
        unit: "year",
        interval: 1,
        yearlyMonth: 3,
        yearlyDay: 15
      }
    };
    const dates = buildOccurrenceDates(task, localNow, localHorizon);
    assert.ok(dates.length > 0);
    assert.strictEqual(dates[0].getFullYear(), 2027);
    assert.strictEqual(dates[0].getMonth(), 2);
  });

  it("filters completed occurrences from upcoming results", () => {
    const task = {
      id: "t5",
      deadline: "2026-01-05T12:00:00Z",
      durationMin: 30,
      minBlockMin: 15,
      priority: 1,
      timeMapIds: [],
      repeat: { type: "none" },
      completedOccurrences: []
    };
    const first = getUpcomingOccurrences(task, now, 3, 14);
    assert.strictEqual(first.length, 1);
    const completed = first[0].date.toISOString();
    const second = getUpcomingOccurrences(
      { ...task, completedOccurrences: [completed] },
      now,
      3,
      14
    );
    assert.deepStrictEqual(second, []);
  });

  it("filters completed occurrences stored as local date keys", () => {
    const task = {
      id: "t5-local",
      deadline: "2026-01-05T12:00:00Z",
      durationMin: 30,
      minBlockMin: 15,
      priority: 1,
      timeMapIds: [],
      repeat: { type: "none" },
      completedOccurrences: []
    };
    const first = getUpcomingOccurrences(task, now, 3, 14);
    assert.strictEqual(first.length, 1);
    const completedDate = first[0].date;
    const localKey = `${completedDate.getFullYear()}-${String(
      completedDate.getMonth() + 1
    ).padStart(2, "0")}-${String(completedDate.getDate()).padStart(2, "0")}`;
    const second = getUpcomingOccurrences(
      { ...task, completedOccurrences: [localKey] },
      now,
      3,
      14
    );
    assert.deepStrictEqual(second, []);
  });

  it("treats monthly range completions within the window as completed", () => {
    const localNow = new Date(2026, 1, 5);
    const task = {
      id: "t5-range",
      repeatAnchor: new Date(2026, 0, 22),
      repeat: {
        type: "custom",
        unit: "month",
        interval: 1,
        monthlyMode: "range",
        monthlyRangeStart: 1,
        monthlyRangeEnd: 10
      }
    };
    const first = getUpcomingOccurrences(task, localNow, 1, 60);
    assert.strictEqual(first.length, 1);
    const second = getUpcomingOccurrences(
      { ...task, completedOccurrences: ["2026-02-02"] },
      localNow,
      1,
      60
    );
    assert.strictEqual(second.length, 1);
    assert.strictEqual(second[0].date.getMonth(), 2);
  });

  it("treats cross-month monthly range completions within the window as completed", () => {
    const localNow = new Date(2026, 6, 27);
    const task = {
      id: "t5-cross-month-range",
      repeatAnchor: new Date(2026, 7, 26),
      repeat: {
        type: "custom",
        unit: "month",
        interval: 1,
        monthlyMode: "range",
        monthlyRangeStart: 26,
        monthlyRangeEnd: 5,
        monthlyRangeStartDate: "2026-07-26",
        monthlyRangeEndDate: "2026-08-05"
      }
    };
    const first = getUpcomingOccurrences(task, localNow, 1, 60);
    assert.strictEqual(first.length, 1);
    assert.strictEqual(first[0].date.getMonth(), 7);
    assert.strictEqual(first[0].date.getDate(), 5);
    const second = getUpcomingOccurrences(
      { ...task, completedOccurrences: ["2026-07-27"] },
      localNow,
      1,
      60
    );
    assert.strictEqual(second.length, 1);
    assert.strictEqual(second[0].date.getMonth(), 8);
  });

  it("treats yearly range completions within the window as completed", () => {
    const localNow = new Date(2026, 0, 5);
    const task = {
      id: "t5-year-range",
      repeatAnchor: new Date(2025, 10, 20),
      repeat: {
        type: "custom",
        unit: "year",
        interval: 1,
        yearlyRangeStartDate: "2025-11-15",
        yearlyRangeEndDate: "2026-02-10"
      }
    };
    const first = getUpcomingOccurrences(task, localNow, 1, 800);
    assert.strictEqual(first.length, 1);
    const second = getUpcomingOccurrences(
      { ...task, completedOccurrences: ["2025-12-01"] },
      localNow,
      1,
      800
    );
    assert.strictEqual(second.length, 1);
    assert.strictEqual(second[0].date.getFullYear(), 2027);
  });

  it("advances repeating child occurrences to the next parent cycle after the current cycle is completed", () => {
    const localNow = new Date(2026, 3, 7, 8, 0, 0, 0);
    const parent = {
      id: "parent",
      title: "Washing clothes tasks",
      subtaskScheduleMode: "sequential-single",
      repeatAnchor: new Date(2026, 3, 7, 8, 0, 0, 0),
      completedOccurrences: [],
      repeat: {
        type: "custom",
        unit: "day",
        interval: 7,
        dayMode: "completion"
      }
    };
    const wash = {
      id: "wash",
      title: "Wash & dry clothes",
      subtaskParentId: "parent",
      order: 1,
      repeatAnchor: new Date(2026, 0, 17, 8, 0, 0, 0),
      completedOccurrences: ["2026-04-07"],
      repeat: {
        type: "custom",
        unit: "day",
        interval: 7,
        dayMode: "completion"
      }
    };
    const fold = {
      id: "fold",
      title: "Fold clothes",
      subtaskParentId: "parent",
      order: 2,
      repeatAnchor: new Date(2026, 3, 7, 8, 0, 0, 0),
      completedOccurrences: ["2026-04-07"],
      repeat: {
        type: "custom",
        unit: "day",
        interval: 7,
        dayMode: "completion"
      }
    };

    const washOccurrences = getUpcomingOccurrences(wash, localNow, 1, 21, [parent, wash, fold]);
    const foldOccurrences = getUpcomingOccurrences(fold, localNow, 1, 21, [parent, wash, fold]);

    assert.strictEqual(washOccurrences.length, 1);
    assert.strictEqual(washOccurrences[0].date.getMonth(), 3);
    assert.strictEqual(washOccurrences[0].date.getDate(), 14);
    assert.strictEqual(foldOccurrences.length, 1);
    assert.strictEqual(foldOccurrences[0].date.getMonth(), 3);
    assert.strictEqual(foldOccurrences[0].date.getDate(), 14);
  });

  it("keeps occurrences when completed dates are invalid", () => {
    const task = {
      id: "t5b",
      deadline: "2026-01-05T12:00:00Z",
      durationMin: 30,
      minBlockMin: 15,
      priority: 1,
      timeMapIds: [],
      repeat: { type: "none" },
      completedOccurrences: ["bad-date"]
    };
    const results = getUpcomingOccurrences(task, now, 3, 14);
    assert.strictEqual(results.length, 1);
  });

  it("returns an empty list when no task is provided", () => {
    assert.deepStrictEqual(getUpcomingOccurrences(null), []);
  });

  it("limits repeat occurrences when an end count is provided", () => {
    const task = {
      id: "t9",
      startFrom: new Date("2026-01-01T00:00:00Z"),
      repeat: { type: "custom", unit: "day", interval: 1, end: { type: "after", count: 1 } }
    };
    const dates = buildOccurrenceDates(task, now, horizonEnd);
    assert.strictEqual(dates.length, 1);
  });

  it("reschedules missed completion-based daily repeats to the current day", () => {
    const task = {
      id: "daily-completion-outstanding",
      repeatAnchor: new Date(2026, 0, 1, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 2, dayMode: "completion" }
    };
    const dates = buildOccurrenceDates(task, new Date(2026, 0, 10, 12, 0, 0, 0), horizonEnd);
    assert.strictEqual(dates.length, 1);
    assert.strictEqual(dates[0].getFullYear(), 2026);
    assert.strictEqual(dates[0].getMonth(), 0);
    assert.strictEqual(dates[0].getDate(), 10);
  });

  it("keeps an overdue completion-based daily repeat on today instead of skipping to the next interval", () => {
    const task = {
      id: "daily-completion-overdue",
      repeatAnchor: new Date("2026-04-01T08:00:00Z"),
      completedOccurrences: ["2026-04-01"],
      repeat: { type: "custom", unit: "day", interval: 4, dayMode: "completion" }
    };
    const dates = buildOccurrenceDates(
      task,
      new Date("2026-04-06T12:00:00Z"),
      new Date("2026-04-20T23:59:59Z")
    );
    assert.strictEqual(dates.length, 1);
    assert.strictEqual(dates[0].getFullYear(), 2026);
    assert.strictEqual(dates[0].getMonth(), 3);
    assert.strictEqual(dates[0].getDate(), 6);
  });

  it("advances completion-based daily repeats from the latest completion day", () => {
    const task = {
      id: "daily-completion-next",
      repeatAnchor: new Date("2026-01-01T00:00:00Z"),
      completedOccurrences: ["2026-01-04", "2026-01-09"],
      repeat: { type: "custom", unit: "day", interval: 3, dayMode: "completion" }
    };
    const dates = buildOccurrenceDates(task, new Date("2026-01-10T00:00:00Z"), new Date("2026-01-20T23:59:59Z"));
    assert.strictEqual(dates.length, 1);
    assert.strictEqual(dates[0].getFullYear(), 2026);
    assert.strictEqual(dates[0].getMonth(), 0);
    assert.strictEqual(dates[0].getDate(), 12);
  });

  it("stops completion-based daily repeats after the completion count is reached", () => {
    const task = {
      id: "daily-completion-ended",
      repeatAnchor: new Date("2026-01-01T00:00:00Z"),
      completedOccurrences: ["2026-01-01", "2026-01-03"],
      repeat: {
        type: "custom",
        unit: "day",
        interval: 2,
        dayMode: "completion",
        end: { type: "after", count: 2 }
      }
    };
    const dates = buildOccurrenceDates(task, new Date("2026-01-10T00:00:00Z"), new Date("2026-01-20T23:59:59Z"));
    assert.deepStrictEqual(dates, []);
  });

  it("uses each completion-based daily subtask's own completion chain", () => {
    const localNow = new Date(2026, 3, 11, 12, 0, 0, 0);
    const parent = {
      id: "parent-repeat",
      title: "Washing clothes tasks",
      repeatAnchor: new Date(2026, 3, 6, 8, 0, 0, 0),
      completedOccurrences: [],
      repeat: {
        type: "custom",
        unit: "day",
        interval: 7,
        dayMode: "completion"
      }
    };
    const wash = {
      id: "wash-child",
      title: "Wash & dry clothes",
      subtaskParentId: "parent-repeat",
      repeatAnchor: new Date(2026, 0, 17, 8, 0, 0, 0),
      completedOccurrences: ["2026-04-06"],
      repeat: {
        type: "custom",
        unit: "day",
        interval: 7,
        dayMode: "completion"
      }
    };
    const fold = {
      id: "fold-child",
      title: "Fold clothes",
      subtaskParentId: "parent-repeat",
      repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0),
      completedOccurrences: ["2026-04-11"],
      repeat: {
        type: "custom",
        unit: "day",
        interval: 7,
        dayMode: "completion"
      }
    };

    const washUpcoming = getUpcomingOccurrences(
      wash,
      localNow,
      2,
      30,
      [parent, wash, fold]
    );
    const foldUpcoming = getUpcomingOccurrences(
      fold,
      localNow,
      2,
      30,
      [parent, wash, fold]
    );

    assert.strictEqual(washUpcoming.length, 1);
    assert.strictEqual(washUpcoming[0].date.getMonth(), 3);
    assert.strictEqual(washUpcoming[0].date.getDate(), 13);
    assert.strictEqual(foldUpcoming.length, 1);
    assert.strictEqual(foldUpcoming[0].date.getMonth(), 3);
    assert.strictEqual(foldUpcoming[0].date.getDate(), 18);
  });

  it("uses yearly month/day fields when no range end is provided", () => {
    const localNow = new Date(2026, 0, 1);
    const localHorizon = new Date(2027, 11, 31, 23, 59, 59);
    const task = {
      id: "t10",
      startFrom: localNow,
      repeat: { type: "custom", unit: "year", interval: 1, yearlyMonth: 2, yearlyDay: 10 }
    };
    const dates = buildOccurrenceDates(task, localNow, localHorizon);
    assert.ok(dates.length > 0);
    assert.strictEqual(dates[0].getMonth(), 1);
    assert.strictEqual(dates[0].getDate(), 10);
  });

  it("honors explicit end dates when building repeat contexts", () => {
    const task = {
      id: "t11",
      deadline: new Date("2026-01-01T00:00:00Z"),
      repeat: {
        type: "custom",
        unit: "day",
        interval: 1,
        end: { type: "on", date: "2026-01-02T00:00:00Z" }
      }
    };
    const dates = buildOccurrenceDates(task, now, horizonEnd);
    assert.ok(dates.length <= 2);
  });

  it("clamps repeat end dates that exceed the horizon", () => {
    const task = {
      id: "t12",
      startFrom: new Date(2026, 0, 1),
      repeat: {
        type: "custom",
        unit: "day",
        interval: 1,
        end: { type: "on", date: "2026-12-31T00:00:00Z" }
      }
    };
    const shortHorizon = new Date(2026, 0, 3, 23, 59, 59, 999);
    const dates = buildOccurrenceDates(task, now, shortHorizon);
    assert.ok(dates.every((date) => date <= shortHorizon));
  });

  it("falls back to the current time when no anchor fields exist", () => {
    const task = {
      id: "t13",
      repeat: { type: "custom", unit: "day", interval: 1 }
    };
    const dates = buildOccurrenceDates(task, now, horizonEnd);
    assert.ok(dates.length > 0);
  });

  it("uses taskId when building occurrence ids", () => {
    const task = {
      taskId: "legacy-1",
      deadline: "2026-01-05T12:00:00Z",
      durationMin: 30,
      minBlockMin: 15,
      priority: 1,
      timeMapIds: [],
      repeat: { type: "none" }
    };
    const upcoming = getUpcomingOccurrences(task, now, 1, 7);
    assert.strictEqual(upcoming[0].occurrenceId, "legacy-1-2026-01-05");
  });

  it("skips weekly any occurrences when another selected day in the same week was completed", () => {
    const localNow = new Date(2026, 1, 12, 8, 0, 0, 0);
    const task = {
      id: "weekly-any-window",
      repeatAnchor: new Date(2026, 0, 12),
      repeat: {
        type: "custom",
        unit: "week",
        interval: 1,
        weeklyMode: "any",
        weeklyDays: [0, 1, 2, 3, 4, 5, 6]
      },
      completedOccurrences: ["2026-02-11"]
    };
    const upcoming = getUpcomingOccurrences(task, localNow, 2, 30);
    assert.ok(upcoming.length > 0);
    assert.notStrictEqual(upcoming[0].date.getDate(), 12);
    assert.strictEqual(upcoming[0].date.getDate(), 16);
  });

  it("advances an identified every-12-weeks any-day completion to the next cycle", () => {
    const localNow = new Date(2026, 8, 24, 8, 0, 0, 0);
    const task = {
      id: "mortgage-check",
      repeatAnchor: new Date(2026, 8, 23),
      repeat: {
        type: "custom",
        unit: "week",
        interval: 12,
        weeklyMode: "any",
        weeklyDays: [0, 1, 2, 3, 4, 5, 6],
        weeklyAnyCount: 1
      },
      completedOccurrences: [
        {
          occurrenceDate: "2026-09-23",
          occurrenceId: "mortgage-check-2026-09-23",
          completedAt: "2026-09-23T20:00:00.000Z"
        }
      ]
    };

    const upcoming = getUpcomingOccurrences(task, localNow, 1, 100);

    assert.strictEqual(upcoming.length, 1);
    assert.strictEqual(upcoming[0].date.getFullYear(), 2026);
    assert.strictEqual(upcoming[0].date.getMonth(), 11);
    assert.strictEqual(upcoming[0].date.getDate(), 14);
  });
});
