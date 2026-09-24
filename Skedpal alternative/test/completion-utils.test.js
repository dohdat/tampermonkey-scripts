import assert from "assert";
import { describe, it } from "mocha";

import {
  buildCompletedOccurrenceStore,
  isCompletionRecordedInRange,
  isOccurrenceCompleted
} from "../src/core/scheduler/completion-utils.js";

describe("completion utils", () => {
  it("treats weekly any completions within the selected week window as completed", () => {
    const repeat = {
      type: "custom",
      unit: "week",
      weeklyMode: "any",
      weeklyDays: [0, 1, 2, 3, 4, 5, 6]
    };
    const occurrenceDate = new Date(2026, 1, 12);
    const store = buildCompletedOccurrenceStore(["2026-02-11"]);
    assert.strictEqual(isOccurrenceCompleted(store, occurrenceDate, repeat), true);
  });

  it("does not complete weekly any occurrences from a different week", () => {
    const repeat = {
      type: "custom",
      unit: "week",
      weeklyMode: "any",
      weeklyDays: [0, 1, 2, 3, 4, 5, 6]
    };
    const occurrenceDate = new Date(2026, 1, 12);
    const store = buildCompletedOccurrenceStore(["2026-02-01"]);
    assert.strictEqual(isOccurrenceCompleted(store, occurrenceDate, repeat), false);
  });

  it("uses occurrenceDate from object completion markers", () => {
    const repeat = { type: "custom", unit: "day", interval: 1 };
    const occurrenceDate = new Date(2026, 1, 12);
    const store = buildCompletedOccurrenceStore([
      {
        occurrenceDate: "2026-02-12",
        completedAt: "2026-02-13T04:45:00.000Z"
      }
    ]);
    assert.strictEqual(isOccurrenceCompleted(store, occurrenceDate, repeat), true);
  });

  it("treats identified single weekly-any completions as complete for the whole week", () => {
    const repeat = {
      type: "custom",
      unit: "week",
      weeklyMode: "any",
      weeklyDays: [0, 1, 2, 3, 4, 5, 6]
    };
    const store = buildCompletedOccurrenceStore([
      {
        occurrenceDate: "2026-09-23",
        occurrenceId: "mortgage-2026-09-23",
        completedAt: "2026-09-23T20:00:00.000Z"
      }
    ]);

    assert.strictEqual(
      isOccurrenceCompleted(store, new Date(2026, 8, 24), repeat, "mortgage-2026-09-24"),
      true
    );
  });

  it("keeps identified multi-count weekly-any occurrences independent", () => {
    const repeat = {
      type: "custom",
      unit: "week",
      weeklyMode: "any",
      weeklyAnyCount: 2,
      weeklyDays: [0, 1, 2, 3, 4, 5, 6]
    };
    const store = buildCompletedOccurrenceStore([
      {
        occurrenceDate: "2026-09-23",
        occurrenceId: "mortgage-2026-09-23",
        completedAt: "2026-09-23T20:00:00.000Z"
      }
    ]);

    assert.strictEqual(
      isOccurrenceCompleted(store, new Date(2026, 8, 24), repeat, "mortgage-2026-09-24"),
      false
    );
  });

  it("matches completion markers by occurrence id when duplicate occurrences share a date", () => {
    const repeat = { type: "custom", unit: "week", weeklyMode: "all", weeklyAllCount: 2 };
    const occurrenceDate = new Date(2026, 1, 12);
    const store = buildCompletedOccurrenceStore([
      {
        occurrenceDate: "2026-02-12",
        occurrenceId: "task-2026-02-12",
        completedAt: "2026-02-13T04:45:00.000Z"
      }
    ]);

    assert.strictEqual(
      isOccurrenceCompleted(store, occurrenceDate, repeat, "task-2026-02-12"),
      true
    );
    assert.strictEqual(
      isOccurrenceCompleted(store, occurrenceDate, repeat, "task-2026-02-12-2"),
      false
    );
  });

  it("handles yearly range dates provided as Date objects", () => {
    const repeat = {
      type: "custom",
      unit: "year",
      yearlyRangeStartDate: new Date(2026, 5, 15),
      yearlyRangeEndDate: new Date(2026, 5, 10)
    };
    const occurrenceDate = new Date(2026, 5, 10);
    const store = buildCompletedOccurrenceStore(["2025-12-01"]);
    assert.strictEqual(isOccurrenceCompleted(store, occurrenceDate, repeat), true);
  });

  it("returns false when yearly range dates are invalid", () => {
    const repeat = {
      type: "custom",
      unit: "year",
      yearlyRangeStartDate: "bad-date",
      yearlyRangeEndDate: "2026-02-10"
    };
    const occurrenceDate = new Date(2026, 1, 10);
    const store = buildCompletedOccurrenceStore(["2026-02-05"]);
    assert.strictEqual(isOccurrenceCompleted(store, occurrenceDate, repeat), false);
  });

  it("returns false when yearly range dates are blank strings", () => {
    const repeat = {
      type: "custom",
      unit: "year",
      yearlyRangeStartDate: "",
      yearlyRangeEndDate: ""
    };
    const occurrenceDate = new Date(2026, 1, 10);
    const store = buildCompletedOccurrenceStore(["2026-02-05"]);
    assert.strictEqual(isOccurrenceCompleted(store, occurrenceDate, repeat), false);
  });

  it("returns false when yearly range dates are omitted", () => {
    const repeat = {
      type: "custom",
      unit: "year"
    };
    const occurrenceDate = new Date(2026, 1, 10);
    const store = buildCompletedOccurrenceStore(["2026-02-05"]);
    assert.strictEqual(isOccurrenceCompleted(store, occurrenceDate, repeat), false);
  });

  it("checks whether a completion was recorded inside a date range", () => {
    const store = buildCompletedOccurrenceStore(["2026-02-05"]);
    assert.strictEqual(
      isCompletionRecordedInRange(
        store,
        new Date(2026, 1, 1),
        new Date(2026, 1, 10, 23, 59, 59, 999)
      ),
      true
    );
    assert.strictEqual(
      isCompletionRecordedInRange(store, new Date(2026, 1, 6), new Date(2026, 1, 10)),
      false
    );
  });

  it("rejects invalid completion range inputs", () => {
    const store = buildCompletedOccurrenceStore([]);
    assert.strictEqual(isCompletionRecordedInRange(null, new Date(), new Date()), false);
    assert.strictEqual(isCompletionRecordedInRange(store, "bad", new Date()), false);
    assert.strictEqual(isCompletionRecordedInRange(store, new Date(), "bad"), false);
    assert.strictEqual(isCompletionRecordedInRange(store, new Date(), new Date()), false);
  });
});
