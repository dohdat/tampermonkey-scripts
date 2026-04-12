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
});
