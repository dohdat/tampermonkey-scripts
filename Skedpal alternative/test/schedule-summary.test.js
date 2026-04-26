import assert from "assert";
import { describe, it } from "mocha";
import {
  buildScheduleSummaryMarkup,
  getScheduleSummaryCounts
} from "../src/ui/tasks/schedule-summary.js";

describe("schedule summary helper", () => {
  it("counts only active leaf tasks for actionable schedule totals", () => {
    const counts = getScheduleSummaryCounts([
      {
        id: "done-1",
        completed: true,
        scheduleStatus: "unscheduled",
        lastScheduledRun: "2026-04-16T01:00:00.000Z"
      },
      {
        id: "deleted-1",
        deleted: true,
        scheduleStatus: "unscheduled",
        lastScheduledRun: "2026-04-16T02:00:00.000Z"
      },
      {
        id: "active-scheduled",
        scheduleStatus: "scheduled",
        lastScheduledRun: "2026-04-16T03:00:00.000Z"
      },
      {
        id: "active-unscheduled",
        scheduleStatus: "unscheduled",
        lastScheduledRun: "2026-04-16T04:00:00.000Z"
      },
      {
        id: "future-unscheduled",
        scheduleStatus: "unscheduled",
        startFrom: "2026-06-01T07:00:00.000Z",
        lastScheduledRun: "2026-04-16T04:30:00.000Z"
      },
      {
        id: "repeat-outside-window",
        scheduleStatus: "unscheduled",
        repeat: { type: "custom", unit: "month" },
        expectedCount: 0,
        lastScheduledRun: "2026-04-16T04:45:00.000Z"
      },
      {
        id: "active-ignored",
        scheduleStatus: "ignored",
        lastScheduledRun: "2026-04-16T05:00:00.000Z"
      },
      {
        id: "parent-1",
        scheduleStatus: "unscheduled",
        subtaskScheduleMode: "sequential-single",
        lastScheduledRun: "2026-04-16T05:30:00.000Z"
      },
      {
        id: "child-1",
        subtaskParentId: "parent-1",
        scheduleStatus: "scheduled",
        lastScheduledRun: "2026-04-16T06:00:00.000Z"
      },
      {
        id: "child-deferred",
        subtaskParentId: "parent-1",
        scheduleStatus: "unscheduled",
        expectedCount: 1,
        lastScheduledRun: "2026-04-16T06:30:00.000Z"
      }
    ], {
      now: new Date("2026-04-16T12:00:00.000Z"),
      schedulingHorizonDays: 21
    });

    assert.deepStrictEqual(
      {
        scheduled: counts.scheduled,
        unscheduled: counts.unscheduled,
        ignored: counts.ignored
      },
      {
        scheduled: 2,
        unscheduled: 1,
        ignored: 4
      }
    );
    assert.deepStrictEqual(
      counts.unscheduledTasks.map((task) => task.id),
      ["active-unscheduled"]
    );
    assert.ok(counts.ignoredTasks.some((task) => task.id === "future-unscheduled"));
    assert.ok(counts.ignoredTasks.some((task) => task.id === "repeat-outside-window"));
    assert.ok(counts.ignoredTasks.some((task) => task.id === "child-deferred"));
    assert.ok(!counts.unscheduledTasks.some((task) => task.id === "parent-1"));
    assert.strictEqual(counts.lastRun?.toISOString(), "2026-04-16T06:30:00.000Z");
  });

  it("does not render an expandable needs-scheduling list when there are no actionable tasks", () => {
    const markup = buildScheduleSummaryMarkup({
      scheduled: 1,
      unscheduled: 0,
      ignored: 3,
      unscheduledTasks: []
    });

    assert.ok(markup.includes('data-test-skedpal="schedule-summary-unscheduled"'));
    assert.ok(!markup.includes('data-schedule-summary-unscheduled-toggle="true"'));
    assert.ok(!markup.includes('data-test-skedpal="schedule-summary-unscheduled-list"'));
  });
});
