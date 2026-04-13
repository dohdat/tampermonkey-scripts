import assert from "assert";
import { describe, it } from "mocha";

import { getRepeatStreak } from "../src/core/scheduler/repeat-streaks.js";

describe("repeat streaks", () => {
  it("returns an idle streak for non-repeating tasks", () => {
    const streak = getRepeatStreak({ id: "once", repeat: { type: "none" } });
    assert.deepStrictEqual(
      {
        current: streak.current,
        best: streak.best,
        status: streak.status,
        shouldDisplay: streak.shouldDisplay
      },
      {
        current: 0,
        best: 0,
        status: "idle",
        shouldDisplay: false
      }
    );
  });

  it("tracks an active daily streak and marks it at risk in the last 6 hours", () => {
    const streak = getRepeatStreak(
      {
        id: "daily",
        streakEnabled: true,
        repeatAnchor: new Date(2026, 3, 10, 8, 0, 0),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: ["2026-04-10", "2026-04-11"]
      },
      { now: new Date(2026, 3, 12, 19, 0, 0) }
    );

    assert.strictEqual(streak.current, 2);
    assert.strictEqual(streak.best, 2);
    assert.strictEqual(streak.status, "at-risk");
    assert.strictEqual(streak.isAtRisk, true);
    assert.strictEqual(streak.isLastChance, false);
    assert.strictEqual(streak.shouldDisplay, true);
  });

  it("marks an active streak as last chance in the final 2 hours", () => {
    const streak = getRepeatStreak(
      {
        id: "daily-last-chance",
        streakEnabled: true,
        repeatAnchor: new Date(2026, 3, 11, 8, 0, 0),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: ["2026-04-11"]
      },
      { now: new Date(2026, 3, 12, 22, 30, 0) }
    );

    assert.strictEqual(streak.current, 1);
    assert.strictEqual(streak.status, "last-chance");
    assert.strictEqual(streak.isAtRisk, true);
    assert.strictEqual(streak.isLastChance, true);
  });

  it("resets a scheduled streak after a missed closed cycle", () => {
    const streak = getRepeatStreak(
      {
        id: "daily-broken",
        streakEnabled: true,
        repeatAnchor: "2026-04-10T08:00:00.000Z",
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: ["2026-04-10", "2026-04-11"]
      },
      { now: new Date("2026-04-14T09:00:00.000Z") }
    );

    assert.strictEqual(streak.current, 0);
    assert.strictEqual(streak.best, 2);
    assert.strictEqual(streak.status, "broken");
  });

  it("keeps a weekly any streak active while the current window is still open", () => {
    const streak = getRepeatStreak(
      {
        id: "weekly-any",
        streakEnabled: true,
        repeatAnchor: "2026-03-29T08:00:00.000Z",
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyMode: "any",
          weeklyDays: [1, 3, 5]
        },
        completedOccurrences: ["2026-03-30"]
      },
      { now: new Date("2026-04-08T09:00:00.000Z") }
    );

    assert.strictEqual(streak.current, 1);
    assert.strictEqual(streak.best, 1);
    assert.strictEqual(streak.hasOpenCycle, true);
    assert.strictEqual(streak.isAtRisk, false);
    assert.strictEqual(streak.status, "active");
  });

  it("counts completion-mode streaks until the interval expires", () => {
    const active = getRepeatStreak(
      {
        id: "completion-mode",
        streakEnabled: true,
        repeatAnchor: "2026-04-01T08:00:00.000Z",
        repeat: { type: "custom", unit: "day", interval: 3, dayMode: "completion" },
        completedOccurrences: ["2026-04-01", "2026-04-04", "2026-04-07"]
      },
      { now: new Date("2026-04-09T09:00:00.000Z") }
    );
    const broken = getRepeatStreak(
      {
        id: "completion-mode",
        streakEnabled: true,
        repeatAnchor: "2026-04-01T08:00:00.000Z",
        repeat: { type: "custom", unit: "day", interval: 3, dayMode: "completion" },
        completedOccurrences: ["2026-04-01", "2026-04-04", "2026-04-07"]
      },
      { now: new Date("2026-04-11T09:00:00.000Z") }
    );

    assert.strictEqual(active.current, 3);
    assert.strictEqual(active.best, 3);
    assert.strictEqual(active.status, "active");
    assert.strictEqual(broken.current, 0);
    assert.strictEqual(broken.best, 3);
    assert.strictEqual(broken.status, "broken");
  });

  it("returns an idle completion-mode streak before any completions", () => {
    const streak = getRepeatStreak(
      {
        id: "completion-idle",
        streakEnabled: true,
        repeatAnchor: "2026-04-01T08:00:00.000Z",
        repeat: { type: "custom", unit: "day", interval: 2, dayMode: "completion" },
        completedOccurrences: []
      },
      { now: new Date("2026-04-01T09:00:00.000Z") }
    );

    assert.strictEqual(streak.current, 0);
    assert.strictEqual(streak.best, 0);
    assert.strictEqual(streak.status, "idle");
  });

  it("restarts a completion-mode streak after a gap larger than the interval", () => {
    const streak = getRepeatStreak(
      {
        id: "completion-gap",
        streakEnabled: true,
        repeatAnchor: "2026-04-01T08:00:00.000Z",
        repeat: { type: "custom", unit: "day", interval: 2, dayMode: "completion" },
        completedOccurrences: ["2026-04-01", "2026-04-03", "2026-04-10"]
      },
      { now: new Date("2026-04-11T09:00:00.000Z") }
    );

    assert.strictEqual(streak.current, 1);
    assert.strictEqual(streak.best, 2);
    assert.strictEqual(streak.status, "active");
  });

  it("keeps a scheduled streak active after the current cycle is completed", () => {
    const streak = getRepeatStreak(
      {
        id: "weekly-complete",
        streakEnabled: true,
        repeatAnchor: "2026-03-29T08:00:00.000Z",
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyMode: "any",
          weeklyDays: [1, 3, 5]
        },
        completedOccurrences: ["2026-03-30", "2026-04-08"]
      },
      { now: new Date("2026-04-08T12:00:00.000Z") }
    );

    assert.strictEqual(streak.current, 2);
    assert.strictEqual(streak.best, 2);
    assert.strictEqual(streak.hasOpenCycle, false);
    assert.strictEqual(streak.status, "active");
  });

  it("returns an idle scheduled streak when the first cycle has not started yet", () => {
    const streak = getRepeatStreak(
      {
        id: "future-repeat",
        streakEnabled: true,
        repeatAnchor: "2026-05-01T08:00:00.000Z",
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: []
      },
      { now: new Date("2026-04-20T09:00:00.000Z") }
    );

    assert.strictEqual(streak.current, 0);
    assert.strictEqual(streak.best, 0);
    assert.strictEqual(streak.status, "idle");
  });

  it("returns an idle streak when the repeat task has streaks disabled", () => {
    const streak = getRepeatStreak(
      {
        id: "repeat-disabled",
        streakEnabled: false,
        repeatAnchor: "2026-04-10T08:00:00.000Z",
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: ["2026-04-10", "2026-04-11"]
      },
      { now: new Date("2026-04-12T09:00:00.000Z") }
    );

    assert.strictEqual(streak.current, 0);
    assert.strictEqual(streak.best, 0);
    assert.strictEqual(streak.status, "idle");
    assert.strictEqual(streak.shouldDisplay, false);
  });
});
