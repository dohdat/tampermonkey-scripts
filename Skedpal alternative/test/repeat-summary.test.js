import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  querySelector: () => null,
  getElementById: () => null
};

const {
  buildMonthlySummaryPart,
  buildRepeatSummary,
  buildRepeatEndPart,
  buildRepeatFrequencyPart,
  buildWeeklyMinimumGapPart,
  buildWeeklySummaryPart,
  buildYearlySummaryPart,
  resolveWeeklyDays
} = await import("../src/ui/repeat-summary.js");

describe("repeat summary helpers", () => {
  it("resolves weekly day arrays from multiple fields", () => {
    assert.deepStrictEqual(resolveWeeklyDays({ weeklyDays: [1, 3] }, [2]), [1, 3]);
    assert.deepStrictEqual(resolveWeeklyDays({ byWeekdays: [4, 5] }, [2]), [4, 5]);
    assert.deepStrictEqual(resolveWeeklyDays({}, [2]), [2]);
  });

  it("builds repeat frequency label with singular/plural unit", () => {
    assert.strictEqual(buildRepeatFrequencyPart("week", 1), "Every 1 week");
    assert.strictEqual(buildRepeatFrequencyPart("week", 2), "Every 2 weeks");
  });

  it("builds weekly summary part for all and any modes", () => {
    assert.strictEqual(
      buildWeeklySummaryPart({ weeklyDays: [1, 3], weeklyMode: "all" }, "week", []),
      "on Mon, Wed"
    );
    assert.strictEqual(
      buildWeeklySummaryPart({ weeklyDays: [1, 3], weeklyMode: "any" }, "week", []),
      "on any of Mon, Wed"
    );
    assert.strictEqual(buildWeeklySummaryPart({ weeklyDays: [] }, "week", [9]), "");
    assert.strictEqual(buildWeeklySummaryPart({ weeklyDays: [1] }, "day", []), "");
  });

  it("builds weekly minimum gap summary only for multi-repeat weekly rules", () => {
    assert.strictEqual(
      buildWeeklyMinimumGapPart(
        { weeklyMode: "all", weeklyAllCount: 2, weeklyMinimumGapHours: 1 },
        "week"
      ),
      "min gap 1 hour"
    );
    assert.strictEqual(
      buildWeeklyMinimumGapPart(
        { weeklyMode: "any", weeklyAnyCount: 2, weeklyMinimumGapHours: 0 },
        "week"
      ),
      "min gap 0 hours"
    );
    assert.strictEqual(
      buildWeeklyMinimumGapPart(
        { weeklyMode: "all", weeklyAllCount: 1, weeklyMinimumGapHours: 4 },
        "week"
      ),
      ""
    );
    assert.strictEqual(buildWeeklyMinimumGapPart({ weeklyAnyCount: 2 }, "day"), "");
  });

  it("builds yearly summary for range and fixed day modes", () => {
    const range = buildYearlySummaryPart(
      { yearlyRangeStartDate: "2026-03-01", yearlyRangeEndDate: "2026-03-10" },
      "year"
    );
    assert.ok(range.includes("between"));
    const fixed = buildYearlySummaryPart({ yearlyMonth: 4, yearlyDay: 21 }, "year");
    assert.strictEqual(fixed, "on 4/21");
    assert.strictEqual(buildYearlySummaryPart({}, "month"), "");
  });

  it("builds monthly summary parts for each mode", () => {
    assert.strictEqual(buildMonthlySummaryPart({ monthlyMode: "day", monthlyDay: 4 }, "month"), "on day 4");
    assert.strictEqual(
      buildMonthlySummaryPart({ monthlyMode: "range", monthlyRangeStart: 2, monthlyRangeEnd: 6 }, "month"),
      "between day 2 and day 6"
    );
    assert.strictEqual(
      buildMonthlySummaryPart({ monthlyMode: "nth", monthlyNth: 2, monthlyWeekday: 2 }, "month"),
      "on the 2nd Tue"
    );
  });

  it("builds repeat end labels for on-date and after-count", () => {
    const onDate = buildRepeatEndPart({ type: "on", date: "2026-04-09" });
    assert.ok(onDate.startsWith("until "));
    assert.strictEqual(buildRepeatEndPart({ type: "after", count: 1 }), "for 1 time");
    assert.strictEqual(buildRepeatEndPart({ type: "after", count: 3 }), "for 3 times");
    assert.strictEqual(buildRepeatEndPart({ type: "never" }), "");
  });

  it("builds full repeat summaries and falls back for disabled repeats", () => {
    assert.strictEqual(buildRepeatSummary(null), "Does not repeat");
    assert.strictEqual(
      buildRepeatSummary({
        type: "custom",
        unit: "week",
        interval: 2,
        weeklyDays: [1, 3],
        weeklyMode: "all",
        weeklyAllCount: 2,
        weeklyMinimumGapHours: 4,
        end: { type: "after", count: 3 }
      }),
      "Every 2 weeks, on Mon, Wed, min gap 4 hours, for 3 times"
    );
  });

  it("includes ordered subtask behavior in the repeat summary", () => {
    assert.strictEqual(
      buildRepeatSummary({
        type: "custom",
        unit: "week",
        interval: 1,
        weeklyDays: [1],
        repeatSubtasksInOrder: true,
        end: { type: "never" }
      }),
      "Every 1 week, on Mon, ordered subtasks"
    );
  });
});
