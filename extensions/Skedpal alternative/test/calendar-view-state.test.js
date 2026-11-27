import assert from "assert";
import { describe, it } from "mocha";

import {
  isCalendarSplitVisible,
  isCalendarVisible,
  resolveCalendarNavigationUpdate,
  resolveCalendarTodayUpdate,
  resolveCalendarViewModeUpdate,
  resolveInitialCalendarViewMode
} from "../src/ui/calendar-view-state.js";

describe("calendar view state", () => {
  it("resolves split visibility and calendar visibility", () => {
    assert.strictEqual(isCalendarSplitVisible({ dataset: { split: "true" } }), true);
    assert.strictEqual(isCalendarSplitVisible({ dataset: { split: "false" } }), false);
    assert.strictEqual(isCalendarVisible(true, "tasks"), true);
    assert.strictEqual(isCalendarVisible(false, "calendar"), true);
    assert.strictEqual(isCalendarVisible(false, "tasks"), false);
  });

  it("builds view mode transitions only when the target mode changes", () => {
    assert.strictEqual(resolveCalendarViewModeUpdate("week", "week", "three"), null);
    assert.deepStrictEqual(
      resolveCalendarViewModeUpdate("", "day", "three"),
      {
        previousViewMode: "three",
        nextViewMode: "day",
        allowExternalFetch: true
      }
    );
  });

  it("builds navigation updates for backward and forward movement", () => {
    const anchorDate = new Date("2026-01-08T00:00:00.000Z");
    const calls = [];
    const options = {
      getActiveCalendarViewModeFn: (splitVisible) => {
        calls.push(["view", splitVisible]);
        return "week";
      },
      getCalendarViewStepFn: (viewMode) => {
        calls.push(["step", viewMode]);
        return 7;
      },
      addCalendarDaysFn: (date, step) => {
        calls.push(["add", step]);
        return new Date(date.getTime() + step * 24 * 60 * 60 * 1000);
      }
    };

    const backward = resolveCalendarNavigationUpdate(
      "backward",
      anchorDate,
      false,
      options
    );
    const forward = resolveCalendarNavigationUpdate(
      "forward",
      anchorDate,
      true,
      options
    );

    assert.strictEqual(backward.nextAnchorDate.toISOString(), "2026-01-01T00:00:00.000Z");
    assert.strictEqual(forward.nextAnchorDate.toISOString(), "2026-01-15T00:00:00.000Z");
    assert.deepStrictEqual(calls, [
      ["view", false],
      ["step", "week"],
      ["add", -7],
      ["view", true],
      ["step", "week"],
      ["add", 7]
    ]);
  });

  it("builds month navigation updates by calendar month", () => {
    const anchorDate = new Date("2026-01-31T00:00:00.000Z");
    const calls = [];
    const options = {
      getActiveCalendarViewModeFn: () => "month",
      getCalendarViewStepFn: () => {
        calls.push(["step"]);
        return 7;
      },
      addCalendarDaysFn: () => {
        calls.push(["days"]);
        return anchorDate;
      },
      addCalendarMonthsFn: (date, step) => {
        calls.push(["months", step]);
        return new Date(date.getTime() + step);
      }
    };

    const backward = resolveCalendarNavigationUpdate(
      "backward",
      anchorDate,
      false,
      options
    );
    const forward = resolveCalendarNavigationUpdate(
      "forward",
      anchorDate,
      false,
      options
    );

    assert.strictEqual(backward.nextAnchorDate.getTime(), anchorDate.getTime() - 1);
    assert.strictEqual(forward.nextAnchorDate.getTime(), anchorDate.getTime() + 1);
    assert.deepStrictEqual(calls, [
      ["months", -1],
      ["months", 1]
    ]);
  });

  it("falls back to day-step navigation when month stepping is unavailable", () => {
    const anchorDate = new Date("2026-01-08T00:00:00.000Z");
    const update = resolveCalendarNavigationUpdate(
      "forward",
      anchorDate,
      false,
      {
        getActiveCalendarViewModeFn: () => "month",
        getCalendarViewStepFn: () => 7,
        addCalendarDaysFn: (date, step) =>
          new Date(date.getTime() + step * 24 * 60 * 60 * 1000)
      }
    );

    assert.strictEqual(update.nextAnchorDate.toISOString(), "2026-01-15T00:00:00.000Z");
  });

  it("builds today updates and initial view mode defaults", () => {
    const now = new Date("2026-01-08T12:34:56.000Z");
    assert.deepStrictEqual(resolveCalendarTodayUpdate(false, now), {
      nextAnchorDate: now,
      allowExternalFetch: true,
      focusBlock: "center"
    });
    assert.deepStrictEqual(resolveCalendarTodayUpdate(true, now), {
      nextAnchorDate: now,
      allowExternalFetch: true,
      focusBlock: "start"
    });
    assert.strictEqual(resolveInitialCalendarViewMode(true, "day", "three"), "day");
    assert.strictEqual(resolveInitialCalendarViewMode(false, "day", "three"), "three");
  });
});
