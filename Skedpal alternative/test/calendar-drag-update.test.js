import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  createElement: () => ({
    style: {},
    draggable: true
  }),
  addEventListener: () => {},
  removeEventListener: () => {},
  body: {
    appendChild: () => {},
    removeChild: () => {}
  },
  documentElement: {},
  querySelectorAll: () => [],
  getElementById: () => null
};
global.window = {
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => {},
  setTimeout: global.setTimeout,
  clearTimeout: global.clearTimeout
};

const {
  buildUpdatedTaskForDrag,
  buildUpdatedTasksForScheduleGroupDrag,
  buildUpdatedTasksForScheduleGroupPin,
  buildExternalUpdatePayload,
  formatRescheduledMessage
} = await import("../src/ui/calendar.js");
const {
  buildCalendarDragGroup,
  getCalendarDragTargets,
  moveCalendarDragGroupNodes
} = await import("../src/ui/calendar-drag-groups.js");

describe("calendar drag updates", () => {
  it("updates the matching instance and recomputes schedule bounds", () => {
    const task = {
      id: "task-1",
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: "2026-01-06T10:00:00.000Z",
          end: "2026-01-06T11:00:00.000Z",
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        },
        {
          start: "2026-01-07T09:00:00.000Z",
          end: "2026-01-07T10:00:00.000Z",
          timeMapId: "tm-1",
          occurrenceId: "occ-2",
          pinned: false
        }
      ],
      scheduledStart: "2026-01-06T10:00:00.000Z",
      scheduledEnd: "2026-01-07T10:00:00.000Z",
      scheduledTimeMapId: "tm-1"
    };
    const eventMeta = {
      taskId: "task-1",
      occurrenceId: "occ-1",
      instanceIndex: 0,
      start: new Date("2026-01-06T10:00:00.000Z"),
      end: new Date("2026-01-06T11:00:00.000Z")
    };
    const newStart = new Date("2026-01-08T09:30:00.000Z");
    const newEnd = new Date("2026-01-08T10:30:00.000Z");
    const updated = buildUpdatedTaskForDrag(task, eventMeta, newStart, newEnd);
    assert.ok(updated);
    assert.strictEqual(updated.scheduledInstances[0].start, newStart.toISOString());
    assert.strictEqual(updated.scheduledInstances[0].end, newEnd.toISOString());
    assert.strictEqual(updated.scheduledInstances[0].pinned, true);
    assert.strictEqual(updated.scheduledInstances[1].pinned, false);
    assert.strictEqual(updated.scheduledStart, "2026-01-07T09:00:00.000Z");
    assert.strictEqual(updated.scheduledEnd, "2026-01-08T10:30:00.000Z");
    assert.strictEqual(updated.scheduledTimeMapId, "tm-1");
  });

  it("falls back to the instance index when occurrenceId is missing", () => {
    const task = {
      id: "task-2",
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: "2026-01-09T08:00:00.000Z",
          end: "2026-01-09T09:00:00.000Z",
          timeMapId: "tm-2",
          occurrenceId: null,
          pinned: false
        },
        {
          start: "2026-01-09T10:00:00.000Z",
          end: "2026-01-09T10:30:00.000Z",
          timeMapId: "tm-2",
          occurrenceId: null,
          pinned: false
        }
      ],
      scheduledStart: "2026-01-09T08:00:00.000Z",
      scheduledEnd: "2026-01-09T10:30:00.000Z",
      scheduledTimeMapId: "tm-2"
    };
    const eventMeta = {
      taskId: "task-2",
      occurrenceId: "",
      instanceIndex: 1,
      start: new Date("2026-01-09T10:00:00.000Z"),
      end: new Date("2026-01-09T10:30:00.000Z")
    };
    const newStart = new Date("2026-01-09T12:00:00.000Z");
    const newEnd = new Date("2026-01-09T12:30:00.000Z");
    const updated = buildUpdatedTaskForDrag(task, eventMeta, newStart, newEnd);
    assert.ok(updated);
    assert.strictEqual(updated.scheduledInstances[1].start, newStart.toISOString());
    assert.strictEqual(updated.scheduledInstances[1].end, newEnd.toISOString());
    assert.strictEqual(updated.scheduledInstances[1].pinned, true);
    assert.strictEqual(updated.scheduledInstances[0].pinned, false);
  });

  it("builds an external update payload from day and minutes", () => {
    const eventMeta = {
      eventId: "evt-9",
      calendarId: "cal-9"
    };
    const payload = buildExternalUpdatePayload(eventMeta, "2026-01-08", 240, 90);
    assert.ok(payload);
    assert.strictEqual(payload.eventId, "evt-9");
    assert.strictEqual(payload.calendarId, "cal-9");
    assert.strictEqual(payload.start.getFullYear(), 2026);
    assert.strictEqual(payload.start.getMonth(), 0);
    assert.strictEqual(payload.start.getDate(), 8);
    assert.strictEqual(payload.start.getHours(), 4);
    assert.strictEqual(payload.start.getMinutes(), 0);
    assert.strictEqual(payload.end.getHours(), 5);
    assert.strictEqual(payload.end.getMinutes(), 30);
  });

  it("pins an instance when resized (same start, new end)", () => {
    const task = {
      id: "task-resize",
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: "2026-01-10T09:00:00.000Z",
          end: "2026-01-10T09:30:00.000Z",
          timeMapId: "tm-3",
          occurrenceId: "occ-resize",
          pinned: false
        }
      ],
      scheduledStart: "2026-01-10T09:00:00.000Z",
      scheduledEnd: "2026-01-10T09:30:00.000Z",
      scheduledTimeMapId: "tm-3"
    };
    const eventMeta = {
      taskId: "task-resize",
      occurrenceId: "occ-resize",
      instanceIndex: 0,
      start: new Date("2026-01-10T09:00:00.000Z"),
      end: new Date("2026-01-10T09:30:00.000Z")
    };
    const sameStart = new Date("2026-01-10T09:00:00.000Z");
    const resizedEnd = new Date("2026-01-10T10:15:00.000Z");
    const updated = buildUpdatedTaskForDrag(task, eventMeta, sameStart, resizedEnd);
    assert.ok(updated);
    assert.strictEqual(updated.scheduledInstances[0].start, sameStart.toISOString());
    assert.strictEqual(updated.scheduledInstances[0].end, resizedEnd.toISOString());
    assert.strictEqual(updated.scheduledInstances[0].pinned, true);
  });

  it("accepts occurrence and timemap overrides when provided", () => {
    const task = {
      id: "task-override",
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: "2026-01-10T09:00:00.000Z",
          end: "2026-01-10T09:30:00.000Z",
          timeMapId: "tm-3",
          occurrenceId: "occ-old",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-override",
      occurrenceId: "occ-old",
      instanceIndex: 0,
      start: new Date("2026-01-10T09:00:00.000Z"),
      end: new Date("2026-01-10T09:30:00.000Z")
    };
    const updated = buildUpdatedTaskForDrag(
      task,
      eventMeta,
      new Date("2026-01-11T08:00:00.000Z"),
      new Date("2026-01-11T08:30:00.000Z"),
      {
        occurrenceId: "occ-new",
        timeMapId: "tm-4"
      }
    );

    assert.ok(updated);
    assert.strictEqual(updated.scheduledInstances[0].occurrenceId, "occ-new");
    assert.strictEqual(updated.scheduledInstances[0].timeMapId, "tm-4");
  });

  it("moves same-day schedule group task instances by the same drag delta", () => {
    const tasks = [
      {
        id: "task-group-a",
        scheduleStatus: "scheduled",
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        scheduledInstances: [
          {
            start: "2026-01-10T15:00:00.000Z",
            end: "2026-01-10T15:30:00.000Z",
            timeMapId: "tm-1",
            occurrenceId: "occ-a",
            pinned: false
          }
        ]
      },
      {
        id: "task-group-b",
        scheduleStatus: "scheduled",
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        scheduledInstances: [
          {
            start: "2026-01-10T15:30:00.000Z",
            end: "2026-01-10T16:30:00.000Z",
            timeMapId: "tm-1",
            occurrenceId: "occ-b",
            pinned: false
          }
        ]
      },
      {
        id: "task-other",
        scheduleStatus: "scheduled",
        scheduledInstances: [
          {
            start: "2026-01-10T17:00:00.000Z",
            end: "2026-01-10T17:30:00.000Z",
            timeMapId: "tm-1",
            occurrenceId: "occ-c",
            pinned: false
          }
        ]
      }
    ];
    const eventMeta = {
      taskId: "task-group-a",
      occurrenceId: "occ-a",
      instanceIndex: 0,
      scheduleGroupId: "parents-errands",
      scheduleGroupName: "Parents errands",
      start: new Date("2026-01-10T15:00:00.000Z"),
      end: new Date("2026-01-10T15:30:00.000Z")
    };

    const updates = buildUpdatedTasksForScheduleGroupDrag(
      tasks,
      eventMeta,
      new Date("2026-01-11T18:00:00.000Z"),
      new Date("2026-01-11T18:30:00.000Z")
    );

    assert.strictEqual(updates.length, 2);
    const first = updates.find((task) => task.id === "task-group-a");
    const second = updates.find((task) => task.id === "task-group-b");
    assert.strictEqual(first.scheduledInstances[0].start, "2026-01-11T18:00:00.000Z");
    assert.strictEqual(first.scheduledInstances[0].end, "2026-01-11T18:30:00.000Z");
    assert.strictEqual(first.scheduledInstances[0].pinned, true);
    assert.strictEqual(second.scheduledInstances[0].start, "2026-01-11T18:30:00.000Z");
    assert.strictEqual(second.scheduledInstances[0].end, "2026-01-11T19:30:00.000Z");
    assert.strictEqual(second.scheduledInstances[0].pinned, true);
  });

  it("pins same-day schedule group task instances together", () => {
    const tasks = [
      {
        id: "task-group-a",
        scheduleStatus: "scheduled",
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        scheduledInstances: [
          {
            start: "2026-01-10T15:00:00.000Z",
            end: "2026-01-10T15:30:00.000Z",
            timeMapId: "tm-1",
            occurrenceId: "occ-a",
            pinned: false
          }
        ]
      },
      {
        id: "task-group-b",
        scheduleStatus: "scheduled",
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        scheduledInstances: [
          {
            start: "2026-01-10T15:30:00.000Z",
            end: "2026-01-10T16:30:00.000Z",
            timeMapId: "tm-1",
            occurrenceId: "occ-b",
            pinned: false
          }
        ]
      },
      {
        id: "task-group-other-day",
        scheduleStatus: "scheduled",
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        scheduledInstances: [
          {
            start: "2026-01-11T15:30:00.000Z",
            end: "2026-01-11T16:30:00.000Z",
            timeMapId: "tm-1",
            occurrenceId: "occ-other-day",
            pinned: false
          }
        ]
      }
    ];
    const eventMeta = {
      taskId: "task-group-a",
      occurrenceId: "occ-a",
      instanceIndex: 0,
      scheduleGroupId: "parents-errands",
      scheduleGroupName: "Parents errands",
      start: new Date("2026-01-10T15:00:00.000Z"),
      end: new Date("2026-01-10T15:30:00.000Z")
    };

    const updates = buildUpdatedTasksForScheduleGroupPin(tasks, eventMeta, true);

    assert.strictEqual(updates.length, 2);
    const first = updates.find((task) => task.id === "task-group-a");
    const second = updates.find((task) => task.id === "task-group-b");
    assert.strictEqual(first.scheduledInstances[0].pinned, true);
    assert.strictEqual(second.scheduledInstances[0].pinned, true);
    assert.strictEqual(updates.some((task) => task.id === "task-group-other-day"), false);
  });

  it("falls back to the clicked task when pinning without group metadata", () => {
    const tasks = [
      {
        id: "task-single",
        scheduleStatus: "scheduled",
        scheduledInstances: [
          {
            start: "2026-01-10T15:00:00.000Z",
            end: "2026-01-10T15:30:00.000Z",
            timeMapId: "tm-1",
            occurrenceId: "occ-single",
            pinned: true
          }
        ]
      }
    ];
    const eventMeta = {
      taskId: "task-single",
      occurrenceId: "occ-single",
      instanceIndex: 0,
      scheduleGroupId: "",
      start: new Date("2026-01-10T15:00:00.000Z"),
      end: new Date("2026-01-10T15:30:00.000Z")
    };

    const updates = buildUpdatedTasksForScheduleGroupPin(tasks, eventMeta, false);

    assert.strictEqual(updates.length, 1);
    assert.strictEqual(updates[0].id, "task-single");
    assert.strictEqual(updates[0].scheduledInstances[0].pinned, false);
  });

  it("returns no grouped pin updates for invalid input", () => {
    assert.deepStrictEqual(buildUpdatedTasksForScheduleGroupPin(null, null, true), []);
    assert.deepStrictEqual(
      buildUpdatedTasksForScheduleGroupPin([], { taskId: "missing" }, true),
      []
    );
  });

  it("moves grouped drag blocks and the group rail into the hovered day", () => {
    const blockA = { id: "block-a" };
    const blockB = { id: "block-b" };
    const rail = { id: "rail" };
    const appended = [];
    const dayCol = {
      appendChild: (node) => appended.push(node)
    };

    moveCalendarDragGroupNodes({
      groupTargets: [{ block: blockA }, { block: blockB }],
      groupRail: rail
    }, dayCol);

    assert.deepStrictEqual(appended, [blockA, blockB, rail]);
  });

  it("falls back to single-card grouped drag state when no group metadata is available", () => {
    const block = { id: "block" };
    const dayCol = { querySelectorAll: () => [] };
    const eventMeta = {
      start: new Date("2026-01-10T15:00:00.000Z")
    };

    const group = buildCalendarDragGroup(block, dayCol, eventMeta, 45, {
      getEventMetaFromBlock: () => null
    });
    const targets = getCalendarDragTargets({ block });

    assert.deepStrictEqual(group.groupTargets, []);
    assert.strictEqual(group.groupRail, null);
    assert.strictEqual(group.minStartMinutes, 0);
    assert.strictEqual(group.maxStartMinutes, 1395);
    assert.strictEqual(targets.length, 1);
    assert.strictEqual(targets[0].durationMinutes, 15);
  });

  it("formats reschedule messages defensively", () => {
    const message = formatRescheduledMessage(new Date("2026-01-08T16:00:00"));
    assert.strictEqual(message, "Event moved.");
    assert.strictEqual(formatRescheduledMessage(null), "Event moved.");
  });
});
