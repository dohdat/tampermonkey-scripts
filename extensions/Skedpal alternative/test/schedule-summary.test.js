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

  it("counts hidden unscheduled subtasks as the collapsed parent row", () => {
    const counts = getScheduleSummaryCounts([
      {
        id: "interview-parent",
        title: "Interview Tasks",
        scheduleStatus: "unscheduled"
      },
      {
        id: "check-date",
        title: "Check with Sofi to confirm interview date",
        subtaskParentId: "interview-parent",
        scheduleStatus: "scheduled"
      },
      {
        id: "prep-parent",
        title: "Prep for Sofi interview",
        subtaskParentId: "interview-parent",
        scheduleStatus: "unscheduled",
        lastScheduledRun: "2026-04-30T11:00:00.000Z"
      },
      {
        id: "prep-1",
        title: "Review resume",
        subtaskParentId: "prep-parent",
        scheduleStatus: "unscheduled",
        lastScheduledRun: "2026-04-30T11:00:00.000Z"
      },
      {
        id: "prep-2",
        title: "Practice answers",
        subtaskParentId: "prep-parent",
        scheduleStatus: "unscheduled",
        lastScheduledRun: "2026-04-30T11:00:00.000Z"
      },
      {
        id: "prep-3",
        title: "Research Sofi",
        subtaskParentId: "prep-parent",
        scheduleStatus: "unscheduled",
        lastScheduledRun: "2026-04-30T11:00:00.000Z"
      },
      {
        id: "prep-4",
        title: "Prepare questions",
        subtaskParentId: "prep-parent",
        scheduleStatus: "unscheduled",
        lastScheduledRun: "2026-04-30T11:00:00.000Z"
      }
    ], {
      collapsedTasks: new Set(["prep-parent"]),
      now: new Date("2026-04-30T12:00:00.000Z")
    });

    assert.strictEqual(counts.unscheduled, 1);
    assert.deepStrictEqual(
      counts.unscheduledTasks.map((task) => task.id),
      ["prep-parent"]
    );
  });

  it("does not count collapsed descendants waiting behind an earlier sequential-single sibling", () => {
    const counts = getScheduleSummaryCounts([
      {
        id: "interview-parent",
        title: "Interview Tasks",
        scheduleStatus: "unscheduled",
        subtaskScheduleMode: "sequential-single"
      },
      {
        id: "check-date",
        title: "Check with Sofi to confirm interview date",
        subtaskParentId: "interview-parent",
        scheduleStatus: "scheduled",
        scheduledStart: "2026-05-02T14:00:00.000Z",
        order: 1
      },
      {
        id: "prep-parent",
        title: "Prep for Sofi interview",
        subtaskParentId: "interview-parent",
        scheduleStatus: "unscheduled",
        order: 2
      },
      {
        id: "prep-1",
        title: "System Design",
        subtaskParentId: "prep-parent",
        scheduleStatus: "unscheduled",
        order: 1
      },
      {
        id: "prep-2",
        title: "React coding",
        subtaskParentId: "prep-parent",
        scheduleStatus: "unscheduled",
        order: 2
      }
    ], {
      collapsedTasks: new Set(["prep-parent"]),
      now: new Date("2026-04-30T12:00:00.000Z")
    });

    assert.strictEqual(counts.unscheduled, 0);
    assert.deepStrictEqual(counts.unscheduledTasks, []);
    assert.ok(counts.ignoredTasks.some((task) => task.id === "prep-1"));
    assert.ok(counts.ignoredTasks.some((task) => task.id === "prep-2"));
  });

  it("uses sibling title fallback and scheduled descendants for sequential-single waiting rows", () => {
    const counts = getScheduleSummaryCounts([
      {
        id: "parent",
        title: "Parent",
        scheduleStatus: "unscheduled",
        subtaskScheduleMode: "sequential-single"
      },
      {
        id: "branch-a",
        title: "Earlier branch",
        subtaskParentId: "parent",
        scheduleStatus: "unscheduled"
      },
      {
        id: "branch-a-child",
        title: "Scheduled leaf",
        subtaskParentId: "branch-a",
        scheduleStatus: "scheduled"
      },
      {
        id: "branch-b",
        title: "Later branch",
        subtaskParentId: "parent",
        scheduleStatus: "unscheduled"
      },
      {
        id: "branch-b-child",
        title: "Waiting leaf",
        subtaskParentId: "branch-b",
        scheduleStatus: "unscheduled"
      }
    ], {
      now: new Date("2026-04-30T12:00:00.000Z")
    });

    assert.strictEqual(counts.unscheduled, 0);
    assert.ok(counts.ignoredTasks.some((task) => task.id === "branch-b-child"));
  });

  it("keeps repeated tasks from a completed run in needs scheduling", () => {
    const counts = getScheduleSummaryCounts([
      {
        id: "scheduled-task",
        scheduleStatus: "scheduled"
      },
      {
        id: "upcoming-repeat",
        title: "Submit standup notes to Slack",
        scheduleStatus: "unscheduled",
        repeatAnchor: "2026-07-06T08:00:00.000Z",
        repeat: { type: "custom", unit: "day", interval: 1 },
        lastScheduledRun: "2026-07-06T18:00:00.000Z"
      }
    ], {
      now: new Date("2026-07-06T19:00:00.000Z"),
      schedulingHorizonDays: 21,
      settings: {
        schedulingHorizonDays: 21,
        holidayDates: ["2026-07-06"]
      }
    });

    assert.strictEqual(counts.unscheduled, 1);
    assert.strictEqual(counts.ignored, 0);
    assert.deepStrictEqual(counts.unscheduledTasks.map((task) => task.id), ["upcoming-repeat"]);
    assert.ok(!counts.ignoredTasks.some((task) => task.id === "upcoming-repeat"));
  });

  it("keeps sequential-single children out of needs scheduling while an earlier sibling is scheduled", () => {
    const counts = getScheduleSummaryCounts([
      {
        id: "insurance-parent",
        title: "Pay for Home Insurance",
        subtaskScheduleMode: "sequential-single"
      },
      {
        id: "scheduled-insurance",
        title: "142 Puerto Golfito Ct Insurance",
        subtaskParentId: "insurance-parent",
        order: 1,
        scheduleStatus: "scheduled",
        scheduledStart: "2026-07-09T15:00:00.000Z"
      },
      {
        id: "waiting-insurance",
        title: "2925 Florence Ave, #60 Insurance",
        subtaskParentId: "insurance-parent",
        order: 2,
        scheduleStatus: "unscheduled",
        lastScheduledRun: "2026-07-06T18:00:00.000Z"
      }
    ], {
      now: new Date("2026-07-06T19:00:00.000Z"),
      schedulingHorizonDays: 21
    });

    assert.strictEqual(counts.unscheduled, 0);
    assert.strictEqual(counts.ignored, 1);
    assert.deepStrictEqual(counts.unscheduledTasks, []);
    assert.ok(counts.ignoredTasks.some((task) => task.id === "waiting-insurance"));
  });
});
