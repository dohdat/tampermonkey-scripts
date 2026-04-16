import assert from "assert";
import { describe, it } from "mocha";

import { domRefs } from "../src/ui/constants.js";
import { shouldRefreshVisibleCalendar } from "../src/ui/tasks/task-view-refresh.js";

describe("task view refresh", () => {
  it("refreshes the calendar when the standalone calendar view is active", () => {
    domRefs.appShell = { dataset: { activeView: "calendar" } };
    domRefs.tasksCalendarSplitWrap = { dataset: { split: "false" } };

    assert.strictEqual(shouldRefreshVisibleCalendar(), true);
  });

  it("refreshes the calendar when tasks/calendar split mode is active", () => {
    domRefs.appShell = { dataset: { activeView: "tasks" } };
    domRefs.tasksCalendarSplitWrap = { dataset: { split: "true" } };

    assert.strictEqual(shouldRefreshVisibleCalendar(), true);
  });

  it("skips hidden calendar refreshes on the tasks view", () => {
    domRefs.appShell = { dataset: { activeView: "tasks" } };
    domRefs.tasksCalendarSplitWrap = { dataset: { split: "false" } };

    assert.strictEqual(shouldRefreshVisibleCalendar(), false);
  });
});
