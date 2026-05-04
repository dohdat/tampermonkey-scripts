import assert from "assert";
import { describe, it } from "mocha";

import {
  buildSchedulePersistenceSignatureMap,
  getScheduleChangedTasks
} from "../src/background/schedule-persistence.js";

describe("schedule persistence helpers", () => {
  it("ignores timestamp-only schedule run changes", () => {
    const tasks = [
      {
        id: "task-a",
        scheduleStatus: "scheduled",
        scheduledStart: "2026-01-07T09:00:00.000Z",
        lastScheduledRun: "2026-01-07T00:00:00.000Z"
      }
    ];
    const signatures = buildSchedulePersistenceSignatureMap(tasks);
    tasks[0].lastScheduledRun = "2026-01-07T01:00:00.000Z";
    assert.deepStrictEqual(getScheduleChangedTasks(tasks, signatures), []);
  });

  it("detects schedule and metric changes", () => {
    const tasks = [
      {
        id: "task-a",
        scheduleStatus: "unscheduled",
        scheduledInstances: [],
        missedLastRun: 0
      },
      {
        id: "task-b",
        scheduleStatus: "scheduled",
        scheduledInstances: []
      }
    ];
    const signatures = buildSchedulePersistenceSignatureMap(tasks);
    tasks[0].scheduleStatus = "scheduled";
    tasks[0].scheduledInstances = [
      {
        start: "2026-01-07T09:00:00.000Z",
        end: "2026-01-07T10:00:00.000Z"
      }
    ];
    tasks[1].missedLastRun = 1;
    assert.deepStrictEqual(
      getScheduleChangedTasks(tasks, signatures).map((task) => task.id),
      ["task-a", "task-b"]
    );
  });
});
