import assert from "assert";
import { describe, it } from "mocha";

import { domRefs } from "../src/ui/constants.js";
import {
  isTasksViewActive,
  isTodayViewActive,
  shouldRefreshVisibleCalendar
} from "../src/ui/tasks/task-view-refresh.js";

describe("task view refresh", () => {
  it("detects when the tasks view is active", () => {
    domRefs.appShell = { dataset: { activeView: "tasks" } };

    assert.strictEqual(isTasksViewActive(), true);

    domRefs.appShell.dataset.activeView = "calendar";
    assert.strictEqual(isTasksViewActive(), false);
  });

  it("only refreshes the today surface when a today list is mounted and active", () => {
    domRefs.appShell = { dataset: { activeView: "today" } };
    domRefs.todayList = null;
    assert.strictEqual(isTodayViewActive(), false);

    domRefs.todayList = {};
    assert.strictEqual(isTodayViewActive(), true);

    domRefs.appShell.dataset.activeView = "tasks";
    assert.strictEqual(isTodayViewActive(), false);
  });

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
