import assert from "node:assert/strict";

import {
  SUBTASK_SCHEDULE_SEQUENTIAL,
  TASK_STATUS_SCHEDULED,
  TASK_STATUS_UNSCHEDULED,
  SUBTASK_SCHEDULE_PARALLEL
} from "../src/constants.js";
import { filterActionableNeedsSchedulingTasks } from "../src/ui/tasks/needs-scheduling-notification-utils.js";

describe("needs scheduling notification utils", () => {
  it("clears an existing calendar prep alert only when holidays block every remaining prep slot", () => {
    const now = new Date(2026, 11, 28, 14);
    const task = {
      id: "qe-prep",
      timeMapIds: ["work"],
      repeat: { type: "custom", unit: "calendar-event", calendarId: "work", seriesId: "sync", daysBefore: 1 },
      calendarRepeatOccurrences: {
        calendarId: "work",
        seriesId: "sync",
        instances: [{ id: "meeting", start: new Date(2026, 11, 31, 8).toISOString() }]
      },
      scheduleStatus: TASK_STATUS_UNSCHEDULED,
      lastScheduledRun: now.toISOString()
    };
    const timeMap = {
      id: "work",
      skipHolidays: true,
      rules: [{ day: 2, startTime: "09:00", endTime: "17:00" }]
    };
    const options = {
      now,
      horizonDays: 14,
      settings: { holidayDates: ["2026-12-29"] },
      timeMaps: [timeMap]
    };
    assert.deepEqual(filterActionableNeedsSchedulingTasks([task], options), []);
    assert.deepEqual(filterActionableNeedsSchedulingTasks([task], {
      ...options, timeMaps: [{ ...timeMap, skipHolidays: false }]
    }), [task]);
  });

  it("alerts for future-dated tasks after a scheduler attempt finds no slot", () => {
    const now = new Date("2026-07-05T21:00:00.000Z");
    const tasks = [
      {
        id: "sprint-demo",
        title: "Sprint Demo",
        scheduleStatus: TASK_STATUS_UNSCHEDULED,
        startFrom: "2026-07-06T00:00:00.000Z",
        deadline: "2026-07-07T23:59:59.000Z",
        lastScheduledRun: "2026-07-05T21:00:00.000Z"
      },
      {
        id: "standup-notes",
        title: "Submit standup notes to Slack",
        scheduleStatus: TASK_STATUS_UNSCHEDULED,
        startFrom: "2026-07-06T00:00:00.000Z",
        deadline: "2026-07-07T23:59:59.000Z",
        lastScheduledRun: "2026-07-05T21:00:00.000Z"
      }
    ];

    assert.deepStrictEqual(
      filterActionableNeedsSchedulingTasks(tasks, { now }).map((task) => task.id),
      ["sprint-demo", "standup-notes"]
    );
  });

  it("keeps future-dated tasks quiet until the scheduler has tried them", () => {
    const now = new Date("2026-07-05T21:00:00.000Z");
    const tasks = [
      {
        id: "future-task",
        title: "Future task",
        scheduleStatus: TASK_STATUS_UNSCHEDULED,
        startFrom: "2026-07-06T00:00:00.000Z",
        deadline: "2026-07-07T23:59:59.000Z"
      }
    ];

    assert.deepStrictEqual(filterActionableNeedsSchedulingTasks(tasks, { now }), []);
  });

  it("keeps intentionally partial work out of needs scheduling alerts", () => {
    const now = new Date("2026-07-05T21:00:00.000Z");
    const tasks = [
      {
        id: "partially-completed-one-off",
        scheduleStatus: TASK_STATUS_UNSCHEDULED,
        remainingDurationMin: 30,
        lastScheduledRun: "2026-07-05T21:00:00.000Z"
      },
      {
        id: "partially-completed-repeat",
        scheduleStatus: TASK_STATUS_UNSCHEDULED,
        repeat: { type: "daily" },
        partialOccurrences: [{ remainingDurationMin: 15 }],
        lastScheduledRun: "2026-07-05T21:00:00.000Z"
      }
    ];

    assert.deepStrictEqual(filterActionableNeedsSchedulingTasks(tasks, { now }), []);
  });

  it("does not alert for sequenced subtasks waiting behind an earlier scheduled sibling", () => {
    const now = new Date("2026-07-05T21:00:00.000Z");
    const parent = {
      id: "home-insurance",
      title: "Pay for Home Insurance",
      subtaskScheduleMode: SUBTASK_SCHEDULE_SEQUENTIAL
    };
    const scheduledSibling = {
      id: "puerto-golfito",
      title: "142 Puerto Golfito Ct Insurance",
      subtaskParentId: parent.id,
      order: 1,
      scheduleStatus: TASK_STATUS_SCHEDULED,
      scheduledStart: "2026-07-09T15:00:00.000Z"
    };
    const waitingTask = {
      id: "florence-insurance",
      title: "2925 Florence Ave, #60 Insurance",
      subtaskParentId: parent.id,
      order: 3,
      scheduleStatus: TASK_STATUS_UNSCHEDULED,
      startFrom: "2026-07-06T00:00:00.000Z",
      lastScheduledRun: "2026-07-05T21:00:00.000Z"
    };
    const allTasks = [parent, scheduledSibling, waitingTask];

    assert.deepStrictEqual(
      filterActionableNeedsSchedulingTasks([waitingTask], { allTasks, now }),
      []
    );
  });

  it("does not alert for nested subtasks waiting behind an earlier scheduled branch", () => {
    const now = new Date("2026-07-05T21:00:00.000Z");
    const root = {
      id: "root-parent",
      title: "Root parent",
      subtaskScheduleMode: SUBTASK_SCHEDULE_SEQUENTIAL
    };
    const earlierBranch = {
      id: "earlier-branch",
      title: "Earlier branch",
      subtaskParentId: root.id,
      order: 1
    };
    const scheduledDescendant = {
      id: "scheduled-descendant",
      title: "Scheduled descendant",
      subtaskParentId: earlierBranch.id,
      order: 1,
      scheduledInstances: [{ start: "2026-07-09T15:00:00.000Z" }]
    };
    const currentBranch = {
      id: "current-branch",
      title: "Current branch",
      subtaskParentId: root.id,
      order: 2
    };
    const waitingTask = {
      id: "waiting-nested-task",
      title: "Waiting nested task",
      subtaskParentId: currentBranch.id,
      order: 1,
      scheduleStatus: TASK_STATUS_UNSCHEDULED,
      lastScheduledRun: "2026-07-05T21:00:00.000Z"
    };
    const allTasks = [root, earlierBranch, scheduledDescendant, currentBranch, waitingTask];

    assert.deepStrictEqual(
      filterActionableNeedsSchedulingTasks([waitingTask], { allTasks, now }),
      []
    );
  });

  it("ignores inactive scheduled siblings when deciding whether an alert is deferred", () => {
    const now = new Date("2026-07-05T21:00:00.000Z");
    const parent = {
      id: "parent",
      subtaskScheduleMode: SUBTASK_SCHEDULE_SEQUENTIAL
    };
    const completedSibling = {
      id: "completed-sibling",
      subtaskParentId: parent.id,
      order: 1,
      completed: true,
      scheduleStatus: TASK_STATUS_SCHEDULED,
      scheduledStart: "2026-07-09T15:00:00.000Z"
    };
    const waitingTask = {
      id: "waiting-task",
      subtaskParentId: parent.id,
      order: 2,
      scheduleStatus: TASK_STATUS_UNSCHEDULED,
      lastScheduledRun: "2026-07-05T21:00:00.000Z"
    };
    const allTasks = [parent, completedSibling, waitingTask];

    assert.deepStrictEqual(
      filterActionableNeedsSchedulingTasks([waitingTask], { allTasks, now })
        .map((task) => task.id),
      ["waiting-task"]
    );
  });

  it("returns no actionable tasks for invalid task collections", () => {
    assert.deepStrictEqual(filterActionableNeedsSchedulingTasks(null), []);
  });

  it("alerts for unscheduled repeating tasks even if their next occurrence is not due yet", () => {
    const now = new Date("2026-07-05T21:00:00.000Z");
    const tasks = [
      {
        id: "future-repeat",
        title: "Future repeat",
        scheduleStatus: TASK_STATUS_UNSCHEDULED,
        repeat: { type: "custom", unit: "week", interval: 1, weeklyMode: "any", weeklyDays: [] },
        repeatAnchor: "2026-08-01T00:00:00.000Z",
        lastScheduledRun: "2026-07-05T21:00:00.000Z"
      }
    ];

    assert.deepStrictEqual(
      filterActionableNeedsSchedulingTasks(tasks, {
        now,
        settings: { schedulingHorizonDays: "bad" }
      }).map((task) => task.id),
      ["future-repeat"]
    );
  });

  it("does not alert for repeating tasks that skip missed repeat alerts", () => {
    const task = {
      id: "quiet-repeat",
      title: "Quiet repeat",
      scheduleStatus: TASK_STATUS_UNSCHEDULED,
      repeat: { type: "custom", unit: "day", interval: 1 },
      suppressMissedRepeatNotifications: true,
      lastScheduledRun: "2026-07-05T21:00:00.000Z"
    };

    assert.deepStrictEqual(
      filterActionableNeedsSchedulingTasks([task]).map((entry) => entry.id),
      []
    );
  });

  it("keeps actionable tasks when parent context is missing", () => {
    const now = new Date("2026-07-05T21:00:00.000Z");
    const task = {
      id: "orphan-child",
      subtaskParentId: "missing-parent",
      scheduleStatus: TASK_STATUS_UNSCHEDULED,
      lastScheduledRun: "2026-07-05T21:00:00.000Z"
    };

    assert.deepStrictEqual(
      filterActionableNeedsSchedulingTasks([task], { allTasks: [task], now })
        .map((actionableTask) => actionableTask.id),
      ["orphan-child"]
    );
  });

  it("keeps actionable tasks under parallel parents", () => {
    const now = new Date("2026-07-05T21:00:00.000Z");
    const parent = {
      id: "parallel-parent",
      subtaskScheduleMode: SUBTASK_SCHEDULE_PARALLEL
    };
    const scheduledSibling = {
      id: "scheduled-sibling",
      subtaskParentId: parent.id,
      order: 1,
      scheduleStatus: TASK_STATUS_SCHEDULED,
      scheduledStart: "2026-07-09T15:00:00.000Z"
    };
    const task = {
      id: "parallel-child",
      subtaskParentId: parent.id,
      order: 2,
      scheduleStatus: TASK_STATUS_UNSCHEDULED,
      lastScheduledRun: "2026-07-05T21:00:00.000Z"
    };

    assert.deepStrictEqual(
      filterActionableNeedsSchedulingTasks([task], {
        allTasks: [parent, scheduledSibling, task],
        now
      }).map((actionableTask) => actionableTask.id),
      ["parallel-child"]
    );
  });

  it("handles defensive date and partial hierarchy inputs", () => {
    const sequencedParent = {
      id: "sequenced-parent",
      subtaskScheduleMode: SUBTASK_SCHEDULE_SEQUENTIAL
    };
    const unscheduledSibling = {
      id: "unscheduled-sibling",
      title: "A",
      subtaskParentId: sequencedParent.id
    };
    const partialContextTask = {
      id: "partial-context-child",
      title: "B",
      subtaskParentId: sequencedParent.id,
      scheduleStatus: TASK_STATUS_UNSCHEDULED,
      lastScheduledRun: "2026-07-05T21:00:00.000Z"
    };
    const dateInstanceTask = {
      id: "date-instance-task",
      scheduleStatus: TASK_STATUS_UNSCHEDULED,
      startFrom: new Date("2026-07-08T00:00:00.000Z"),
      deadline: "2026-07-04T23:59:59.000Z",
      lastScheduledRun: "bad-date"
    };

    assert.deepStrictEqual(
      filterActionableNeedsSchedulingTasks(
        [partialContextTask, dateInstanceTask],
        {
          allTasks: [sequencedParent, unscheduledSibling],
          now: "bad-now",
          settings: { schedulingHorizonDays: 7 }
        }
      ).map((task) => task.id),
      ["partial-context-child"]
    );
  });
});
