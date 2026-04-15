import assert from "assert";
import { describe, it } from "mocha";

import {
  buildPinnedTaskForDate,
  findBestPinnedPlacement
} from "../src/ui/calendar-event-pin.js";
import { filterPinnedInputs } from "../src/core/scheduler/pinned-filter-utils.js";

function buildTimeMap(id, day, startTime, endTime) {
  return {
    id,
    rules: [{ day, startTime, endTime }]
  };
}

function buildScheduledTask({
  id,
  title,
  priority = 3,
  timeMapIds = ["tm-1"],
  start,
  end,
  occurrenceId,
  pinned = false
}) {
  return {
    id,
    title,
    priority,
    timeMapIds,
    scheduleStatus: "scheduled",
    scheduledInstances: [
      {
        start: start.toISOString(),
        end: end.toISOString(),
        timeMapId: timeMapIds[0],
        occurrenceId,
        pinned
      }
    ]
  };
}

describe("calendar event pin", () => {
  it("prefers the current event time on the selected date when the slot is free", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 0, 0, 0)
    };
    const selectedDate = new Date(2026, 0, 12, 0, 0, 0, 0);

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate,
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 0, 10, 9, 0, 0, 0)
    });

    assert.ok(placement);
    assert.strictEqual(placement.timeMapId, "tm-1");
    assert.strictEqual(placement.start.getHours(), 10);
    assert.strictEqual(placement.start.getMinutes(), 0);
    assert.strictEqual(placement.end.getHours(), 11);
  });

  it("falls forward to the next available slot when the preferred time is blocked", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 0, 0, 0)
    };
    const selectedDate = new Date(2026, 0, 12, 0, 0, 0, 0);
    const externalEvents = [
      {
        id: "ext-1",
        calendarId: "cal-1",
        start: new Date(2026, 0, 12, 10, 0, 0, 0),
        end: new Date(2026, 0, 12, 11, 0, 0, 0)
      }
    ];

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate,
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents,
      now: new Date(2026, 0, 10, 9, 0, 0, 0)
    });

    assert.ok(placement);
    assert.strictEqual(placement.start.getHours(), 9);
    assert.strictEqual(placement.end.getHours(), 10);
  });

  it("ignores external busy blocks created by SkedPal calendar sync", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 0, 0, 0)
    };
    const selectedDate = new Date(2026, 0, 12, 0, 0, 0, 0);
    const externalEvents = [
      {
        id: "evt-sync-1",
        calendarId: "cal-1",
        start: new Date(2026, 0, 12, 10, 0, 0, 0),
        end: new Date(2026, 0, 12, 11, 0, 0, 0),
        extendedProperties: {
          private: {
            skedpalSource: "personal-skedpal",
            skedpalInstanceId: "task-1:occ-1"
          }
        }
      }
    ];

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate,
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents,
      now: new Date(2026, 0, 10, 9, 0, 0, 0)
    });

    assert.ok(placement);
    assert.strictEqual(placement.start.getHours(), 10);
    assert.strictEqual(placement.end.getHours(), 11);
  });

  it("ignores all-day and transparent external events when pinning", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 0, 0, 0)
    };
    const selectedDate = new Date(2026, 0, 12, 0, 0, 0, 0);
    const externalEvents = [
      {
        id: "all-day",
        calendarId: "cal-1",
        allDay: true,
        start: new Date(2026, 0, 12, 0, 0, 0, 0),
        end: new Date(2026, 0, 13, 0, 0, 0, 0)
      },
      {
        id: "transparent",
        calendarId: "cal-1",
        isBlocking: false,
        start: new Date(2026, 0, 12, 10, 0, 0, 0),
        end: new Date(2026, 0, 12, 11, 0, 0, 0)
      }
    ];

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate,
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents,
      now: new Date(2026, 0, 10, 9, 0, 0, 0)
    });

    assert.ok(placement);
    assert.strictEqual(placement.start.getHours(), 10);
    assert.strictEqual(placement.end.getHours(), 11);
  });

  it("ignores unpinned task events because the scheduler can move them later", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 0, 0, 0)
    };
    const competingTask = {
      id: "task-2",
      title: "Competing",
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 0, 12, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 12, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-2",
          pinned: false
        }
      ]
    };

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate: new Date(2026, 0, 12, 0, 0, 0, 0),
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task, competingTask],
      externalEvents: [],
      now: new Date(2026, 0, 10, 9, 0, 0, 0)
    });

    assert.ok(placement);
    assert.strictEqual(placement.start.getHours(), 10);
    assert.strictEqual(placement.end.getHours(), 11);
  });

  it("finds the best remaining slot for a backup-like same-priority evening schedule", () => {
    const timeMapId = "tm-evening";
    const task = {
      id: "vacuum-and-mop",
      title: "Vacuum and mop",
      priority: 3,
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: [timeMapId],
      scheduledInstances: [
        {
          start: new Date(2026, 3, 16, 18, 0, 0, 0).toISOString(),
          end: new Date(2026, 3, 16, 18, 30, 0, 0).toISOString(),
          timeMapId,
          occurrenceId: "vacuum-and-mop-2026-04-16",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: task.id,
      occurrenceId: "vacuum-and-mop-2026-04-16",
      timeMapId,
      start: new Date(2026, 3, 16, 18, 0, 0, 0),
      end: new Date(2026, 3, 16, 18, 30, 0, 0)
    };
    const tasks = [
      task,
      buildScheduledTask({
        id: "water-change",
        title: "Water change",
        start: new Date(2026, 3, 15, 17, 0, 0, 0),
        end: new Date(2026, 3, 15, 17, 30, 0, 0),
        occurrenceId: "water-change-2026-04-15",
        timeMapIds: [timeMapId]
      }),
      buildScheduledTask({
        id: "cut-nails",
        title: "Cut nails",
        start: new Date(2026, 3, 15, 17, 30, 0, 0),
        end: new Date(2026, 3, 15, 18, 0, 0, 0),
        occurrenceId: "cut-nails-2026-04-15",
        timeMapIds: [timeMapId]
      }),
      buildScheduledTask({
        id: "clean-cabinet-1",
        title: "Clean cabinet 1",
        priority: 2,
        start: new Date(2026, 3, 15, 18, 30, 0, 0),
        end: new Date(2026, 3, 15, 19, 0, 0, 0),
        occurrenceId: "clean-cabinet-1-2026-04-15",
        timeMapIds: [timeMapId]
      }),
      buildScheduledTask({
        id: "clean-cabinet-2",
        title: "Clean cabinet 2",
        start: new Date(2026, 3, 15, 19, 0, 0, 0),
        end: new Date(2026, 3, 15, 19, 30, 0, 0),
        occurrenceId: "clean-cabinet-2-2026-04-15",
        timeMapIds: [timeMapId]
      }),
      buildScheduledTask({
        id: "clean-office-items",
        title: "Clean office items",
        start: new Date(2026, 3, 15, 20, 0, 0, 0),
        end: new Date(2026, 3, 15, 20, 30, 0, 0),
        occurrenceId: "clean-office-items-2026-04-15",
        timeMapIds: [timeMapId]
      }),
      buildScheduledTask({
        id: "clean-room",
        title: "Clean room",
        start: new Date(2026, 3, 15, 20, 30, 0, 0),
        end: new Date(2026, 3, 15, 21, 0, 0, 0),
        occurrenceId: "clean-room-2026-04-15",
        timeMapIds: [timeMapId]
      }),
      buildScheduledTask({
        id: "amazon-prime",
        title: "Amazon Prime",
        start: new Date(2026, 3, 15, 21, 0, 0, 0),
        end: new Date(2026, 3, 15, 21, 30, 0, 0),
        occurrenceId: "amazon-prime-2026-04-15",
        timeMapIds: [timeMapId]
      }),
      buildScheduledTask({
        id: "tool-box",
        title: "Tool box",
        start: new Date(2026, 3, 15, 21, 30, 0, 0),
        end: new Date(2026, 3, 15, 22, 0, 0, 0),
        occurrenceId: "tool-box-2026-04-15",
        timeMapIds: [timeMapId]
      })
    ];

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate: new Date(2026, 3, 15, 0, 0, 0, 0),
      timeMaps: [buildTimeMap(timeMapId, 3, "17:00", "23:00")],
      tasks,
      externalEvents: [],
      now: new Date(2026, 3, 15, 16, 30, 0, 0)
    });

    assert.ok(placement);
    assert.strictEqual(placement.start.getHours(), 18);
    assert.strictEqual(placement.start.getMinutes(), 0);
    assert.strictEqual(placement.end.getHours(), 18);
    assert.strictEqual(placement.end.getMinutes(), 30);
  });

  it("falls back to the event timemap when the task has no assigned timemap ids", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: [],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 0, 0, 0)
    };

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate: new Date(2026, 0, 12, 0, 0, 0, 0),
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 0, 10, 9, 0, 0, 0)
    });

    assert.ok(placement);
    assert.strictEqual(placement.timeMapId, "tm-1");
  });

  it("returns an updated pinned task when a valid placement is found", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 0, 0, 0)
    };

    const updated = buildPinnedTaskForDate({
      task,
      eventMeta,
      selectedDate: new Date(2026, 0, 12, 0, 0, 0, 0),
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 0, 10, 9, 0, 0, 0)
    });

    assert.ok(updated);
    assert.strictEqual(updated.scheduledInstances[0].pinned, true);
    assert.strictEqual(updated.scheduledInstances[0].start, new Date(2026, 0, 12, 10, 0, 0, 0).toISOString());
  });

  it("rebinds repeating pins to the selected day's occurrence id when that day is valid", () => {
    const task = {
      id: "task-repeat",
      title: "Prep",
      timeMapIds: ["tm-1"],
      repeat: { type: "custom", unit: "day", interval: 1 },
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 0, 15, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 15, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "task-repeat-2026-01-15",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-repeat",
      occurrenceId: "task-repeat-2026-01-15",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 15, 10, 0, 0, 0),
      end: new Date(2026, 0, 15, 11, 0, 0, 0)
    };

    const updated = buildPinnedTaskForDate({
      task,
      eventMeta,
      selectedDate: new Date(2026, 0, 12, 0, 0, 0, 0),
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 0, 10, 9, 0, 0, 0)
    });

    assert.ok(updated);
    assert.strictEqual(updated.scheduledInstances[0].occurrenceId, "task-repeat-2026-01-12");
    assert.strictEqual(updated.scheduledInstances[0].start, new Date(2026, 0, 12, 10, 0, 0, 0).toISOString());
  });

  it("keeps the original occurrence id when the selected day is not a valid repeat day", () => {
    const task = {
      id: "task-weekly",
      title: "Prep",
      timeMapIds: ["tm-1"],
      repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [1] },
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 0, 19, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 19, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "task-weekly-2026-01-19",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-weekly",
      occurrenceId: "task-weekly-2026-01-19",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 19, 10, 0, 0, 0),
      end: new Date(2026, 0, 19, 11, 0, 0, 0)
    };

    const updated = buildPinnedTaskForDate({
      task,
      eventMeta,
      selectedDate: new Date(2026, 0, 20, 0, 0, 0, 0),
      timeMaps: [buildTimeMap("tm-1", 2, "09:00", "12:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 0, 10, 9, 0, 0, 0)
    });

    assert.ok(updated);
    assert.strictEqual(updated.scheduledInstances[0].occurrenceId, "task-weekly-2026-01-19");
    assert.strictEqual(updated.scheduledInstances[0].start, new Date(2026, 0, 20, 10, 0, 0, 0).toISOString());
  });

  it("clears matching completion markers so a pinned repeat occurrence survives reschedule", () => {
    const task = {
      id: "task-repeat-complete",
      title: "Cece's shower",
      timeMapIds: ["tm-1"],
      repeat: { type: "custom", unit: "day", interval: 2, dayMode: "completion" },
      repeatAnchor: new Date(2026, 3, 11, 0, 0, 0, 0).toISOString(),
      completedOccurrences: [
        "2026-04-11T06:59:59.999Z",
        "2026-04-12T04:00:00.000Z"
      ],
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 3, 14, 20, 30, 0, 0).toISOString(),
          end: new Date(2026, 3, 14, 21, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "task-repeat-complete-2026-04-14",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-repeat-complete",
      occurrenceId: "task-repeat-complete-2026-04-14",
      timeMapId: "tm-1",
      start: new Date(2026, 3, 14, 20, 30, 0, 0),
      end: new Date(2026, 3, 14, 21, 0, 0, 0)
    };

    const updated = buildPinnedTaskForDate({
      task,
      eventMeta,
      selectedDate: new Date(2026, 3, 11, 0, 0, 0, 0),
      timeMaps: [buildTimeMap("tm-1", 6, "20:00", "22:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 3, 11, 8, 0, 0, 0)
    });

    assert.ok(updated);
    assert.deepStrictEqual(updated.completedOccurrences, ["2026-04-11T06:59:59.999Z"]);
    const filtered = filterPinnedInputs(
      [updated],
      [{
        taskId: updated.id,
        occurrenceId: updated.scheduledInstances[0].occurrenceId,
        start: updated.scheduledInstances[0].start,
        end: updated.scheduledInstances[0].end
      }],
      [updated.scheduledInstances[0].occurrenceId],
      []
    );
    assert.strictEqual(filtered.filteredPlacements.length, 1);
  });

  it("returns null when no slot can fit the event duration", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 30, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 30, 0, 0)
    };

    const updated = buildPinnedTaskForDate({
      task,
      eventMeta,
      selectedDate: new Date(2026, 0, 12, 0, 0, 0, 0),
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "10:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 0, 10, 9, 0, 0, 0)
    });

    assert.strictEqual(updated, null);
  });

  it("returns null when the selected date is invalid or missing", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 0, 0, 0)
    };

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate: "2026-01-12",
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents: []
    });

    assert.strictEqual(placement, null);
  });

  it("returns null when no allowed timemap can be resolved", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: [],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 0, 0, 0).toISOString(),
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 0, 0, 0)
    };

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate: new Date(2026, 0, 12, 0, 0, 0, 0),
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents: []
    });

    assert.strictEqual(placement, null);
  });

  it("returns null when the selected day is already over", () => {
    const task = {
      id: "task-1",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 5, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 5, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 5, 10, 0, 0, 0),
      end: new Date(2026, 0, 5, 11, 0, 0, 0)
    };
    const selectedDate = new Date(2026, 0, 12, 0, 0, 0, 0);

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate,
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 0, 12, 23, 59, 59, 999)
    });

    assert.strictEqual(placement, null);
  });

  it("returns null once less than a full block remains in the selected day's window", () => {
    const task = {
      id: "task-evening",
      title: "Evening task",
      timeMapIds: ["tm-1"],
      scheduledInstances: [
        {
          start: new Date(2026, 3, 16, 18, 0, 0, 0).toISOString(),
          end: new Date(2026, 3, 16, 18, 30, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-evening",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-evening",
      occurrenceId: "occ-evening",
      timeMapId: "tm-1",
      start: new Date(2026, 3, 16, 18, 0, 0, 0),
      end: new Date(2026, 3, 16, 18, 30, 0, 0)
    };

    const placement = findBestPinnedPlacement({
      task,
      eventMeta,
      selectedDate: new Date(2026, 3, 15, 0, 0, 0, 0),
      timeMaps: [buildTimeMap("tm-1", 3, "17:00", "23:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 3, 15, 22, 31, 0, 0)
    });

    assert.strictEqual(placement, null);
  });
});
