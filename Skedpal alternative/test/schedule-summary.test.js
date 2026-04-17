import assert from "assert";
import { describe, it } from "mocha";
import { getScheduleSummaryCounts } from "../src/ui/tasks/schedule-summary.js";

describe("schedule summary helper", () => {
  it("ignores completed and deleted records when counting active schedule totals", () => {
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
        id: "active-ignored",
        scheduleStatus: "ignored",
        lastScheduledRun: "2026-04-16T05:00:00.000Z"
      }
    ]);

    assert.deepStrictEqual(
      {
        scheduled: counts.scheduled,
        unscheduled: counts.unscheduled,
        ignored: counts.ignored
      },
      {
        scheduled: 1,
        unscheduled: 1,
        ignored: 1
      }
    );
    assert.strictEqual(counts.lastRun?.toISOString(), "2026-04-16T05:00:00.000Z");
  });
});
