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
