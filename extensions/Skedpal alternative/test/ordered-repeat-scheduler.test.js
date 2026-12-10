import assert from "assert";
import { describe, it } from "mocha";
import { scheduleTasks } from "../src/core/scheduler.js";

function buildRepeat() {
  return {
    type: "custom",
    unit: "week",
    interval: 1,
    weeklyDays: [1],
    weeklyMode: "any",
    weeklyAnyCount: 1,
    end: { type: "never" },
    repeatSubtasksInOrder: true
  };
}

describe("ordered repeat scheduling", () => {
  it("schedules each child on alternating parent occurrences", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0);
    const repeat = buildRepeat();
    const baseTask = {
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      repeat,
      startFrom: new Date(2026, 0, 5),
      deadline: new Date(2026, 0, 5),
      completedOccurrences: []
    };
    const tasks = [
      {
        ...baseTask,
        id: "parent",
        title: "Buy food",
        durationMin: 60,
        order: 1,
        repeatAnchor: new Date(2026, 0, 5)
      },
      {
        ...baseTask,
        id: "que-huong",
        title: "Buy from Que Huong",
        order: 1,
        subtaskParentId: "parent",
        repeatAnchor: new Date(2026, 0, 12)
      },
      {
        ...baseTask,
        id: "sprouts",
        title: "Buy from Sprouts",
        order: 2,
        subtaskParentId: "parent",
        repeatAnchor: new Date(2026, 0, 19)
      }
    ];
    const result = scheduleTasks({
      tasks,
      timeMaps: [{
        id: "tm-1",
        rules: [{ day: 1, startTime: "09:00", endTime: "17:00" }]
      }],
      busy: [],
      schedulingHorizonDays: 20,
      now,
      settings: {}
    });

    assert.deepStrictEqual(
      result.scheduled.map((placement) => [placement.taskId, placement.start.getDate()]),
      [["que-huong", 5], ["sprouts", 12], ["que-huong", 19]]
    );
    assert.deepStrictEqual(result.unscheduled, []);
  });

  it("keeps future occurrences of a pinned child that inherits its parent's repeat", () => {
    const now = new Date(2026, 0, 5, 8);
    const repeat = buildRepeat();
    const timeMapId = "tm-1";
    const taskId = "child-1";
    const pin = {
      taskId,
      occurrenceId: `${taskId}-2026-01-05`,
      timeMapId,
      start: new Date(2026, 0, 5, 10),
      end: new Date(2026, 0, 5, 10, 30),
      pinned: true
    };
    const result = scheduleTasks({
      tasks: [
        { id: "parent", repeat, repeatAnchor: now },
        { id: taskId, order: 1, subtaskParentId: "parent", durationMin: 30, timeMapIds: [timeMapId] },
        { id: "child-2", order: 2, subtaskParentId: "parent", durationMin: 30, timeMapIds: [timeMapId] }
      ],
      timeMaps: [{ id: timeMapId, rules: [{ day: now.getDay(), startTime: "09:00", endTime: "17:00" }] }],
      busy: [],
      schedulingHorizonDays: 20,
      now,
      pinnedPlacements: [pin]
    });

    assert.deepStrictEqual(result.scheduled.filter((placement) => placement.pinned), [pin]);
    assert.deepStrictEqual(
      result.scheduled.map((placement) => placement.occurrenceId),
      [pin.occurrenceId, "child-2-2026-01-12", `${taskId}-2026-01-19`]
    );
  });

  it("lets ordered repeats override a sequential parent chain", () => {
    const now = new Date(2026, 8, 15, 10, 0, 0, 0);
    const repeat = {
      type: "custom",
      unit: "day",
      interval: 3,
      end: { type: "never" },
      repeatSubtasksInOrder: true
    };
    const baseTask = {
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      repeat,
      repeatAnchor: new Date(2026, 8, 15),
      subtaskScheduleMode: "sequential",
      completedOccurrences: []
    };
    const tasks = [
      { ...baseTask, id: "parent", title: "Buy food", durationMin: 60, order: 1 },
      {
        ...baseTask,
        id: "que-huong",
        title: "Buy from Que Huong",
        order: 1,
        subtaskParentId: "parent"
      },
      {
        ...baseTask,
        id: "sprouts",
        title: "Buy from Sprouts",
        order: 2,
        subtaskParentId: "parent"
      }
    ];
    const result = scheduleTasks({
      tasks,
      timeMaps: [{
        id: "tm-1",
        rules: Array.from({ length: 7 }, (_, day) => ({
          day,
          startTime: "09:00",
          endTime: "17:00"
        }))
      }],
      busy: [],
      schedulingHorizonDays: 8,
      now,
      settings: {}
    });

    assert.deepStrictEqual(
      result.scheduled.map((placement) => [placement.taskId, placement.start.getDate()]),
      [["que-huong", 15], ["sprouts", 18], ["que-huong", 21]]
    );
    assert.deepStrictEqual(result.unscheduled, []);
  });

  it("advances completion-based ordered repeats to the next child", () => {
    const now = new Date(2026, 8, 15, 10, 0, 0, 0);
    const repeat = {
      type: "custom",
      unit: "day",
      interval: 2,
      dayMode: "completion",
      end: { type: "never" },
      repeatSubtasksInOrder: true
    };
    const baseTask = {
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      repeat,
      repeatAnchor: new Date(2026, 8, 15),
      subtaskScheduleMode: "parallel",
      completedOccurrences: []
    };
    const buildTasks = (completedById = {}) => [
      { ...baseTask, id: "parent", title: "Buy food", durationMin: 60, order: 1 },
      {
        ...baseTask,
        id: "que-huong",
        title: "Buy from Que Huong",
        order: 1,
        subtaskParentId: "parent",
        completedOccurrences: completedById["que-huong"] || []
      },
      {
        ...baseTask,
        id: "sprouts",
        title: "Buy from Sprouts",
        order: 2,
        subtaskParentId: "parent",
        completedOccurrences: completedById.sprouts || []
      }
    ];
    const options = {
      timeMaps: [{
        id: "tm-1",
        rules: Array.from({ length: 7 }, (_, day) => ({
          day,
          startTime: "09:00",
          endTime: "17:00"
        }))
      }],
      busy: [],
      schedulingHorizonDays: 8,
      settings: {}
    };

    const first = scheduleTasks({ ...options, tasks: buildTasks(), now });
    assert.deepStrictEqual(
      first.scheduled.map((placement) => [placement.taskId, placement.start.getDate()]),
      [["que-huong", 15]]
    );

    const second = scheduleTasks({
      ...options,
      tasks: buildTasks({ "que-huong": ["2026-09-15"] }),
      now: new Date(2026, 8, 15, 18, 0, 0, 0)
    });
    assert.deepStrictEqual(
      second.scheduled.map((placement) => [placement.taskId, placement.start.getDate()]),
      [["sprouts", 17]]
    );

    const third = scheduleTasks({
      ...options,
      tasks: buildTasks({
        "que-huong": ["2026-09-15"],
        sprouts: ["2026-09-17"]
      }),
      now: new Date(2026, 8, 17, 18, 0, 0, 0)
    });
    assert.deepStrictEqual(
      third.scheduled.map((placement) => [placement.taskId, placement.start.getDate()]),
      [["que-huong", 19]]
    );
  });
});
