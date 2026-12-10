import assert from "assert";
import { describe, it } from "mocha";
import { scheduleTasks } from "../src/core/scheduler.js";
import { EXTERNAL_CALENDAR_TIMEMAP_PREFIX } from "../src/constants.js";

function nextWeekday(base, weekday) {
  const date = new Date(base);
  date.setHours(8, 0, 0, 0);
  while (date.getDay() !== weekday) {
    date.setDate(date.getDate() + 1);
  }
  return date;
}

function shiftDate(base, days, hours, minutes) {
  const date = new Date(base);
  date.setDate(date.getDate() + days);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

function toLocalDateKey(date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

describe("scheduler", () => {
  it("schedules only the remaining time for a partially completed repeat occurrence", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [{
      id: "tm-1",
      rules: Array.from({ length: 7 }, (_, day) => ({ day, startTime: "09:00", endTime: "12:00" }))
    }];
    const task = {
      id: "repeat-partial",
      title: "Repeat task",
      durationMin: 60,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      repeat: { type: "custom", unit: "day", interval: 1 }
    };
    const initial = scheduleTasks({
      tasks: [task], timeMaps, busy: [], schedulingHorizonDays: 2, now, settings: {}
    });
    const firstOccurrenceId = initial.scheduled[0].occurrenceId;
    const firstOccurrenceDate = initial.scheduled[0].start.toISOString();
    const result = scheduleTasks({
      tasks: [{
        ...task,
        partialOccurrences: [{
          occurrenceId: firstOccurrenceId,
          occurrenceDate: firstOccurrenceDate,
          remainingDurationMin: 30
        }]
      }],
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      now,
      settings: {}
    });
    const durationByOccurrence = new Map();
    result.scheduled.forEach((placement) => {
      const duration = (placement.end.getTime() - placement.start.getTime()) / 60000;
      durationByOccurrence.set(
        placement.occurrenceId,
        (durationByOccurrence.get(placement.occurrenceId) || 0) + duration
      );
    });

    assert.strictEqual(durationByOccurrence.get(firstOccurrenceId), 30);
    assert.ok([...durationByOccurrence.entries()].some(([id, duration]) => id !== firstOccurrenceId && duration === 60));
  });

  it("uses visible subsection hierarchy order before raw subsection ids", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "project",
        title: "Project task",
        durationMin: 60,
        minBlockMin: 60,
        priority: 4,
        section: "personal",
        subsection: "0ef-projects",
        order: 1,
        timeMapIds: ["tm-1"]
      },
      {
        id: "qualification",
        title: "Qualification task",
        durationMin: 60,
        minBlockMin: 60,
        priority: 4,
        section: "personal",
        subsection: "aba-qualifications",
        order: 1,
        timeMapIds: ["tm-1"]
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      settings: {
        sections: [{ id: "personal", name: "Personal" }],
        subsections: {
          personal: [
            { id: "dataannotation", name: "DataAnnotation", parentId: "" },
            { id: "aba-qualifications", name: "Qualifications", parentId: "dataannotation" },
            { id: "0ef-projects", name: "Projects", parentId: "dataannotation" }
          ]
        }
      }
    });

    assert.deepStrictEqual(
      result.scheduled.map((placement) => placement.taskId),
      ["qualification", "project"]
    );
    assert.strictEqual(result.scheduled[0].start.getHours(), 9);
    assert.strictEqual(result.scheduled[1].start.getHours(), 10);
  });

  it("splits around busy blocks and respects min blocks", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const busy = [
      { start: shiftDate(now, 0, 9, 30), end: shiftDate(now, 0, 10, 0) }
    ];
    const tasks = [
      {
        id: "t1",
        title: "Split",
        durationMin: 60,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy,
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 2);
    assert.strictEqual(result.scheduled[0].start.getHours(), 9);
    assert.strictEqual(result.scheduled[0].start.getMinutes(), 0);
    assert.strictEqual(result.scheduled[0].end.getHours(), 9);
    assert.strictEqual(result.scheduled[0].end.getMinutes(), 30);
    assert.strictEqual(result.scheduled[1].start.getHours(), 10);
    assert.strictEqual(result.scheduled[1].start.getMinutes(), 0);
  });

  it("reuses globally free slots when no task allows external calendar overlap", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = ["first", "second"].map((id) => ({
      id,
      title: id,
      durationMin: 60,
      minBlockMin: 60,
      timeMapIds: ["tm-1"],
      deadline: shiftDate(now, 0, 23, 59)
    }));

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [{ start: shiftDate(now, 0, 9, 0), end: shiftDate(now, 0, 10, 0) }],
      schedulingHorizonDays: 1,
      now
    });

    assert.deepStrictEqual(
      result.scheduled.map((placement) => [placement.taskId, placement.start.getHours()]),
      [["first", 10], ["second", 11]]
    );
  });

  it("rounds placements to the 15-minute grid after odd busy end times", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const busy = [
      { start: shiftDate(now, 0, 9, 2), end: shiftDate(now, 0, 9, 17) }
    ];
    const tasks = [
      {
        id: "t1",
        title: "Round me",
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy,
      schedulingHorizonDays: 1,
      now
    });

    const slot = result.scheduled.find((placement) => placement.taskId === "t1");
    assert.ok(slot);
    assert.strictEqual(slot.start.getHours(), 9);
    assert.strictEqual(slot.start.getMinutes(), 30);
    assert.strictEqual(slot.end.getHours(), 10);
    assert.strictEqual(slot.end.getMinutes(), 0);
  });

  it("keeps same-day schedule group candidates together when slots allow", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const tomorrow = shiftDate(now, 1, 8, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "09:00", endTime: "11:00" },
          { day: tomorrow.getDay(), startTime: "09:00", endTime: "11:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "group-a",
        title: "Group A",
        durationMin: 60,
        minBlockMin: 60,
        priority: 5,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 1, 23, 59),
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      },
      {
        id: "unrelated",
        title: "Unrelated",
        durationMin: 60,
        minBlockMin: 60,
        priority: 4,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 1, 23, 59)
      },
      {
        id: "group-b",
        title: "Group B",
        durationMin: 60,
        minBlockMin: 60,
        priority: 1,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 1, 23, 59),
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      now
    });

    const byTask = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.strictEqual(toLocalDateKey(byTask.get("group-a").start), toLocalDateKey(now));
    assert.strictEqual(
      toLocalDateKey(byTask.get("group-b").start),
      toLocalDateKey(byTask.get("group-a").start)
    );
    assert.strictEqual(byTask.get("group-a").end.getTime(), byTask.get("group-b").start.getTime());
    assert.strictEqual(toLocalDateKey(byTask.get("unrelated").start), toLocalDateKey(tomorrow));
  });

  it("moves an earlier same-day group task to a later common day when needed", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const tomorrow = shiftDate(now, 1, 8, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "09:00", endTime: "10:00" },
          { day: tomorrow.getDay(), startTime: "09:00", endTime: "11:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "group-early",
        title: "Pay parents",
        durationMin: 30,
        minBlockMin: 30,
        priority: 5,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 1, 23, 59),
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      },
      {
        id: "group-later",
        title: "Get a haircut",
        durationMin: 60,
        minBlockMin: 60,
        priority: 1,
        timeMapIds: ["tm-1"],
        startFrom: tomorrow,
        deadline: shiftDate(now, 1, 23, 59),
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      now
    });

    const byTask = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.strictEqual(toLocalDateKey(byTask.get("group-early").start), toLocalDateKey(tomorrow));
    assert.strictEqual(
      toLocalDateKey(byTask.get("group-later").start),
      toLocalDateKey(byTask.get("group-early").start)
    );
    assert.strictEqual(byTask.get("group-early").end.getTime(), byTask.get("group-later").start.getTime());
  });

  it("schedules group members independently when no common slot fits inside the group window", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const tomorrow = shiftDate(now, 1, 8, 0);
    const timeMaps = [{
      id: "tm-1",
      rules: [
        { day: now.getDay(), startTime: "09:00", endTime: "09:30" },
        { day: tomorrow.getDay(), startTime: "09:00", endTime: "09:30" }
      ]
    }];
    const tasks = [
      {
        id: "group-early",
        title: "Early group task",
        durationMin: 30,
        minBlockMin: 30,
        priority: 5,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      },
      {
        id: "group-later",
        title: "Later group task",
        durationMin: 30,
        minBlockMin: 30,
        priority: 1,
        timeMapIds: ["tm-1"],
        startFrom: tomorrow,
        deadline: shiftDate(now, 1, 23, 59),
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      settings: { scheduleGroupWindowDays: 4 },
      now
    });

    const byTask = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.strictEqual(toLocalDateKey(byTask.get("group-early").start), toLocalDateKey(now));
    assert.strictEqual(toLocalDateKey(byTask.get("group-later").start), toLocalDateKey(tomorrow));
    assert.deepStrictEqual(result.unscheduled, []);
  });

  it("falls back independently at the inclusive edge of a four-day group window", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const fourthDay = shiftDate(now, 3, 8, 0);
    const timeMaps = [{
      id: "tm-1",
      rules: [
        { day: now.getDay(), startTime: "09:00", endTime: "09:30" },
        { day: fourthDay.getDay(), startTime: "09:00", endTime: "09:30" }
      ]
    }];
    const tasks = [
      {
        id: "group-early-edge",
        title: "Early group task",
        durationMin: 30,
        minBlockMin: 30,
        priority: 5,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        scheduleGroupId: "four-day-group",
        scheduleGroupName: "Four day group"
      },
      {
        id: "group-later-edge",
        title: "Later group task",
        durationMin: 30,
        minBlockMin: 30,
        priority: 1,
        timeMapIds: ["tm-1"],
        startFrom: fourthDay,
        deadline: shiftDate(now, 3, 23, 59),
        scheduleGroupId: "four-day-group",
        scheduleGroupName: "Four day group"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 4,
      settings: { scheduleGroupWindowDays: 4 },
      now
    });

    const byTask = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.strictEqual(toLocalDateKey(byTask.get("group-early-edge").start), toLocalDateKey(now));
    assert.strictEqual(toLocalDateKey(byTask.get("group-later-edge").start), toLocalDateKey(fourthDay));
    assert.deepStrictEqual(result.unscheduled, []);
  });

  it("does not pull same-label schedule group tasks together outside the group window", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const later = shiftDate(now, 20, 8, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: Array.from({ length: 7 }, (_, day) => ({
          day,
          startTime: "09:00",
          endTime: "11:00"
        }))
      }
    ];
    const tasks = [
      {
        id: "group-early",
        title: "Pay parents",
        durationMin: 30,
        minBlockMin: 30,
        priority: 5,
        timeMapIds: ["tm-1"],
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      },
      {
        id: "group-later",
        title: "Get a haircut",
        durationMin: 60,
        minBlockMin: 60,
        priority: 1,
        timeMapIds: ["tm-1"],
        startFrom: later,
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 30,
      settings: { scheduleGroupWindowDays: 7 },
      now
    });

    const byTask = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.strictEqual(toLocalDateKey(byTask.get("group-early").start), toLocalDateKey(now));
    assert.strictEqual(toLocalDateKey(byTask.get("group-later").start), toLocalDateKey(later));
    assert.notStrictEqual(
      toLocalDateKey(byTask.get("group-later").start),
      toLocalDateKey(byTask.get("group-early").start)
    );
  });

  it("pulls same-label schedule group tasks together inside a custom group window", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const later = shiftDate(now, 20, 8, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: Array.from({ length: 7 }, (_, day) => ({
          day,
          startTime: "09:00",
          endTime: "11:00"
        }))
      }
    ];
    const tasks = [
      {
        id: "group-early",
        title: "Pay parents",
        durationMin: 30,
        minBlockMin: 30,
        priority: 5,
        timeMapIds: ["tm-1"],
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      },
      {
        id: "group-later",
        title: "Get a haircut",
        durationMin: 60,
        minBlockMin: 60,
        priority: 1,
        timeMapIds: ["tm-1"],
        startFrom: later,
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 30,
      settings: { scheduleGroupWindowDays: 21 },
      now
    });

    const byTask = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.strictEqual(toLocalDateKey(byTask.get("group-early").start), toLocalDateKey(later));
    assert.strictEqual(toLocalDateKey(byTask.get("group-later").start), toLocalDateKey(later));
    assert.strictEqual(byTask.get("group-early").end.getTime(), byTask.get("group-later").start.getTime());
  });

  it("keeps recurring schedule group occurrences together only on their matching dates", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const tomorrow = shiftDate(now, 1, 8, 0);
    const timeMaps = [{
      id: "tm-1",
      rules: [
        { day: now.getDay(), startTime: "09:00", endTime: "10:00" },
        { day: tomorrow.getDay(), startTime: "09:00", endTime: "10:00" }
      ]
    }];
    const tasks = [
      {
        id: "daily-a",
        title: "Daily A",
        durationMin: 15,
        minBlockMin: 15,
        priority: 2,
        timeMapIds: ["tm-1"],
        repeat: { type: "custom", unit: "day", interval: 1 },
        scheduleGroupId: "daily-batch",
        scheduleGroupName: "Daily batch"
      },
      {
        id: "daily-b",
        title: "Daily B",
        durationMin: 15,
        minBlockMin: 15,
        priority: 1,
        timeMapIds: ["tm-1"],
        repeat: { type: "custom", unit: "day", interval: 1 },
        scheduleGroupId: "daily-batch",
        scheduleGroupName: "Daily batch"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      settings: { scheduleGroupWindowDays: 4 },
      now
    });

    const placementsByDate = new Map();
    result.scheduled.forEach((placement) => {
      const dateKey = toLocalDateKey(placement.start);
      if (!placementsByDate.has(dateKey)) {
        placementsByDate.set(dateKey, []);
      }
      placementsByDate.get(dateKey).push(placement);
    });
    assert.strictEqual(result.unscheduled.length, 0);
    assert.deepStrictEqual([...placementsByDate.keys()], [
      toLocalDateKey(now),
      toLocalDateKey(tomorrow)
    ]);
    placementsByDate.forEach((placements) => {
      assert.strictEqual(placements.length, 2);
      assert.strictEqual(placements[0].end.getTime(), placements[1].start.getTime());
    });
  });

  it("batches completion-based repeats on their next shared slot inside the group window", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const yesterday = shiftDate(now, -1, 8, 0);
    const tomorrow = shiftDate(now, 1, 8, 0);
    const timeMaps = [{
      id: "tm-1",
      rules: [
        { day: now.getDay(), startTime: "09:00", endTime: "09:30" },
        { day: tomorrow.getDay(), startTime: "09:00", endTime: "10:00" }
      ]
    }];
    const repeat = { type: "custom", unit: "day", interval: 1, dayMode: "completion" };
    const tasks = [
      {
        id: "completion-group-early",
        title: "First flexible batch task",
        durationMin: 30,
        minBlockMin: 30,
        priority: 5,
        timeMapIds: ["tm-1"],
        repeatAnchor: shiftDate(now, -7, 8, 0),
        completedOccurrences: [yesterday.toISOString()],
        repeat,
        scheduleGroupId: "washing-batch",
        scheduleGroupName: "Washing batch"
      },
      {
        id: "completion-group-later",
        title: "Second flexible batch task",
        durationMin: 30,
        minBlockMin: 30,
        priority: 1,
        timeMapIds: ["tm-1"],
        repeatAnchor: shiftDate(now, -7, 8, 0),
        completedOccurrences: [now.toISOString()],
        repeat,
        scheduleGroupId: "washing-batch",
        scheduleGroupName: "Washing batch"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      settings: { scheduleGroupWindowDays: 4 },
      now
    });

    const placements = result.scheduled.filter((placement) => placement.taskId.startsWith("completion-group-"));
    assert.strictEqual(placements.length, 2);
    assert.strictEqual(toLocalDateKey(placements[0].start), toLocalDateKey(tomorrow));
    assert.strictEqual(toLocalDateKey(placements[1].start), toLocalDateKey(tomorrow));
    assert.strictEqual(placements[0].end.getTime(), placements[1].start.getTime());
  });

  it("keeps flexible completion batches together after higher-priority work splits their natural placements", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [{
      id: "tm-1",
      rules: Array.from({ length: 7 }, (_, day) => ({ day, startTime: "09:00", endTime: "10:00" }))
    }];
    const repeat = { type: "custom", unit: "day", interval: 1, dayMode: "completion" };
    const blockers = Array.from({ length: 10 }, (_, day) => ({
      id: `blocker-${day}`,
      title: `Blocker ${day}`,
      durationMin: day === 5 ? 30 : 60,
      minBlockMin: 30,
      priority: 5,
      timeMapIds: ["tm-1"],
      startFrom: shiftDate(now, day, 8, 0),
      deadline: shiftDate(now, day, 23, 59)
    }));
    const tasks = [
      ...blockers,
      {
        id: "flexible-batch-first",
        title: "First flexible batch task",
        durationMin: 30,
        minBlockMin: 30,
        priority: 3,
        timeMapIds: ["tm-1"],
        repeatAnchor: shiftDate(now, -7, 8, 0),
        completedOccurrences: [shiftDate(now, -1, 8, 0).toISOString()],
        repeat,
        scheduleGroupId: "flexible-batch",
        scheduleGroupName: "Flexible batch"
      },
      {
        id: "flexible-batch-second",
        title: "Second flexible batch task",
        durationMin: 30,
        minBlockMin: 30,
        priority: 2,
        timeMapIds: ["tm-1"],
        repeatAnchor: shiftDate(now, -7, 8, 0),
        completedOccurrences: [now.toISOString()],
        repeat,
        scheduleGroupId: "flexible-batch",
        scheduleGroupName: "Flexible batch"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 11,
      settings: { scheduleGroupWindowDays: 4 },
      now
    });

    const placements = result.scheduled.filter((placement) => placement.taskId.startsWith("flexible-batch-"));
    assert.strictEqual(placements.length, 2);
    assert.strictEqual(toLocalDateKey(placements[0].start), toLocalDateKey(placements[1].start));
    assert.strictEqual(placements[0].end.getTime(), placements[1].start.getTime());
  });

  it("replans a group when earlier tasks consume the initial consecutive block", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "09:00", endTime: "10:30" },
          { day: now.getDay(), startTime: "13:00", endTime: "14:30" }
        ]
      }
    ];
    const tasks = [
      {
        id: "blocker",
        title: "Daily required",
        durationMin: 30,
        minBlockMin: 30,
        priority: 5,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "group-early",
        title: "Pay parents",
        durationMin: 30,
        minBlockMin: 30,
        priority: 4,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      },
      {
        id: "group-later",
        title: "Get a haircut",
        durationMin: 60,
        minBlockMin: 60,
        priority: 3,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const byTask = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.strictEqual(byTask.get("blocker").start.getHours(), 9);
    assert.strictEqual(byTask.get("group-early").start.getHours(), 13);
    assert.strictEqual(byTask.get("group-early").end.getTime(), byTask.get("group-later").start.getTime());
    assert.strictEqual(byTask.get("group-later").end.getHours(), 14);
    assert.strictEqual(byTask.get("group-later").end.getMinutes(), 30);
  });

  it("revalidates a task batch before placing the first member", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    now.setHours(7, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "07:15", endTime: "10:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "walk",
        title: "Go for a walk with Cece",
        durationMin: 60,
        minBlockMin: 60,
        priority: 6,
        timeMapIds: ["tm-1"],
        startFrom: shiftDate(now, 0, 8, 0),
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "wash",
        title: "Wash clothes",
        durationMin: 45,
        minBlockMin: 45,
        priority: 5,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        scheduleGroupId: "laundry-batch",
        scheduleGroupName: "Laundry batch"
      },
      {
        id: "dry",
        title: "Dry clothes",
        durationMin: 15,
        minBlockMin: 15,
        priority: 4,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        scheduleGroupId: "laundry-batch",
        scheduleGroupName: "Laundry batch"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const byTask = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.strictEqual(byTask.get("walk").start.getHours(), 8);
    assert.strictEqual(byTask.get("wash").start.getHours(), 9);
    assert.strictEqual(byTask.get("wash").start.getMinutes(), 0);
    assert.strictEqual(byTask.get("wash").end.getTime(), byTask.get("dry").start.getTime());
    assert.strictEqual(byTask.get("dry").end.getHours(), 10);
    assert.strictEqual(byTask.get("dry").end.getMinutes(), 0);
  });

  it("does not let sequential task batch members sandwich another task", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    now.setHours(7, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "07:45", endTime: "10:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "laundry-parent",
        title: "Laundry",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "wash",
        title: "Wash clothes",
        durationMin: 15,
        minBlockMin: 15,
        priority: 6,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        scheduleGroupId: "laundry-batch",
        scheduleGroupName: "Laundry batch",
        subtaskParentId: "laundry-parent",
        order: 1
      },
      {
        id: "walk",
        title: "Go for a walk with Cece",
        durationMin: 60,
        minBlockMin: 60,
        priority: 5,
        timeMapIds: ["tm-1"],
        startFrom: shiftDate(now, 0, 8, 0),
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "dry",
        title: "Dry clothes",
        durationMin: 15,
        minBlockMin: 15,
        priority: 4,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        scheduleGroupId: "laundry-batch",
        scheduleGroupName: "Laundry batch",
        subtaskParentId: "laundry-parent",
        order: 2
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const placements = [...result.scheduled].sort((a, b) => a.start - b.start);
    const byTask = new Map(placements.map((placement) => [placement.taskId, placement]));
    assert.strictEqual(byTask.get("wash").end.getTime(), byTask.get("dry").start.getTime());
    assert.deepStrictEqual(placements.map((placement) => placement.taskId), ["wash", "dry", "walk"]);
  });

  it("keeps task batch members from splitting when the full batch cannot fit together", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    now.setHours(7, 30, 0, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "07:45", endTime: "08:30" },
          { day: now.getDay(), startTime: "15:15", endTime: "16:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "wash",
        title: "Wash sleep blankets",
        durationMin: 45,
        minBlockMin: 15,
        priority: 5,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        scheduleGroupId: "cleaning-batch",
        scheduleGroupName: "Cleaning batch"
      },
      {
        id: "other",
        title: "Clean bathtub",
        durationMin: 30,
        minBlockMin: 30,
        priority: 4,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        scheduleGroupId: "cleaning-batch",
        scheduleGroupName: "Cleaning batch"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [{ start: shiftDate(now, 0, 8, 0), end: shiftDate(now, 0, 8, 30) }],
      schedulingHorizonDays: 1,
      now
    });

    const washPlacements = result.scheduled.filter((placement) => placement.taskId === "wash");
    assert.strictEqual(washPlacements.length, 1);
    assert.strictEqual(washPlacements[0].start.getHours(), 15);
    assert.strictEqual(washPlacements[0].start.getMinutes(), 15);
    assert.strictEqual(washPlacements[0].end.getHours(), 16);
    assert.strictEqual(washPlacements[0].end.getMinutes(), 0);
  });

  it("prefers regular timemap windows before fallback windows", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "09:00", endTime: "10:00", mode: "regular" },
          { day: now.getDay(), startTime: "10:00", endTime: "11:00", mode: "fallback" }
        ]
      }
    ];
    const tasks = [
      {
        id: "prefer-regular",
        title: "Prefer regular",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "prefer-regular");
    assert.strictEqual(result.scheduled[0].timeMapMode, "regular");
    assert.strictEqual(result.scheduled[0].start.getHours(), 9);
    assert.strictEqual(result.scheduled[0].end.getHours(), 10);
  });

  it("uses fallback timemap windows when regular windows cannot fit the task", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "09:00", endTime: "10:00", mode: "regular" },
          { day: now.getDay(), startTime: "10:00", endTime: "11:00", mode: "fallback" }
        ]
      }
    ];
    const busy = [
      { start: shiftDate(now, 0, 9, 0), end: shiftDate(now, 0, 10, 0) }
    ];
    const tasks = [
      {
        id: "needs-fallback",
        title: "Needs fallback",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy,
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "needs-fallback");
    assert.strictEqual(result.scheduled[0].timeMapMode, "fallback");
    assert.strictEqual(result.scheduled[0].start.getHours(), 10);
    assert.strictEqual(result.scheduled[0].end.getHours(), 11);
  });

  it("does not schedule opted-in TimeMaps on holiday dates", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const holidayDate = toLocalDateKey(now);
    const timeMaps = [
      {
        id: "work",
        skipHolidays: true,
        rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:00" }]
      },
      {
        id: "personal",
        skipHolidays: false,
        rules: [{ day: now.getDay(), startTime: "10:00", endTime: "11:00" }]
      }
    ];
    const tasks = [
      {
        id: "work-task",
        title: "Work task",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["work"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "personal-task",
        title: "Personal task",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["personal"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      settings: { holidayDates: [holidayDate] }
    });

    assert.deepStrictEqual(result.scheduled.map((placement) => placement.taskId), [
      "personal-task"
    ]);
    assert.deepStrictEqual(result.unscheduled, ["work-task"]);
  });

  it("fills skipped holiday Work windows with selected fallback TimeMap tasks", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      {
        id: "work",
        skipHolidays: true,
        holidayFallbackTimeMapIds: ["personal", "errands"],
        rules: [{ day: now.getDay(), startTime: "09:00", endTime: "17:00" }]
      },
      {
        id: "personal",
        rules: [{ day: now.getDay(), startTime: "18:00", endTime: "20:00" }]
      },
      {
        id: "errands",
        rules: [{ day: now.getDay(), startTime: "20:00", endTime: "21:00" }]
      }
    ];
    const tasks = [
      {
        id: "work-task",
        title: "Work task",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["work"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "personal-task",
        title: "Personal task",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["personal"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "errands-task",
        title: "Errands task",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["errands"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      settings: { holidayDates: [toLocalDateKey(now)] }
    });

    assert.deepStrictEqual(result.scheduled.map((placement) => placement.taskId).sort(), [
      "errands-task",
      "personal-task",
    ]);
    assert.deepStrictEqual(result.scheduled.map((placement) => placement.timeMapId).sort(), [
      "errands",
      "personal",
    ]);
    assert.deepStrictEqual(
      result.scheduled.map((placement) => placement.start.getHours()).sort((a, b) => a - b),
      [9, 10]
    );
    assert.deepStrictEqual(result.unscheduled, ["work-task"]);
  });

  it("does not use fallback timemap windows without an explicit deadline", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "09:00", endTime: "10:00", mode: "regular" },
          { day: now.getDay(), startTime: "10:00", endTime: "11:00", mode: "fallback" }
        ]
      }
    ];
    const busy = [
      { start: shiftDate(now, 0, 9, 0), end: shiftDate(now, 0, 10, 0) }
    ];
    const tasks = [
      {
        id: "no-deadline-no-fallback",
        title: "No deadline no fallback",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: null
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy,
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 0);
    assert.deepStrictEqual(result.unscheduled, []);
    assert.deepStrictEqual(result.ignored, ["no-deadline-no-fallback"]);
  });

  it("keeps task availability rules inside the assigned timemap", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 6);
    const timeMaps = [
      { id: "weekends", rules: [{ day: now.getDay(), startTime: "06:00", endTime: "18:00" }] }
    ];
    const tasks = [
      {
        id: "after-nine",
        title: "Weekend task after nine",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["weekends"],
        availabilityRules: [{ days: [now.getDay()], startTime: "09:00", endTime: "18:00" }],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "after-nine");
    assert.strictEqual(result.scheduled[0].start.getHours(), 9);
    assert.strictEqual(result.scheduled[0].end.getHours(), 10);
  });

  it("schedules task TimeMap overrides outside the global TimeMap range", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 0);
    const timeMaps = [
      { id: "evenings", rules: [{ day: now.getDay(), startTime: "17:00", endTime: "23:00" }] }
    ];
    const tasks = [
      {
        id: "weekend-override",
        title: "Weekend override",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["evenings"],
        timeMapOverrides: {
          evenings: { rules: [{ day: now.getDay(), startTime: "12:00", endTime: "21:00" }] }
        },
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "weekend-override");
    assert.strictEqual(result.scheduled[0].start.getHours(), 12);
    assert.strictEqual(result.scheduled[0].end.getHours(), 13);
  });

  it("does not expose task TimeMap override windows to other tasks", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 0);
    const timeMaps = [
      { id: "evenings", rules: [{ day: now.getDay(), startTime: "17:00", endTime: "23:00" }] }
    ];
    const tasks = [
      {
        id: "regular",
        title: "Regular evening",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["evenings"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "weekend-override",
        title: "Weekend override",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["evenings"],
        timeMapOverrides: {
          evenings: { rules: [{ day: now.getDay(), startTime: "12:00", endTime: "21:00" }] }
        },
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const regular = result.scheduled.find((placement) => placement.taskId === "regular");
    const override = result.scheduled.find((placement) => placement.taskId === "weekend-override");
    assert.ok(regular);
    assert.ok(override);
    assert.strictEqual(regular.start.getHours(), 17);
    assert.strictEqual(override.start.getHours(), 12);
  });

  it("reserves a narrow task TimeMap override ahead of equal-priority daily repeats", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 6);
    const timeMaps = [
      { id: "weekends", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "church",
        title: "Church",
        durationMin: 90,
        minBlockMin: 90,
        priority: 3,
        timeMapIds: ["weekends"],
        repeatAnchor: now.toISOString(),
        repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [now.getDay()], weeklyMode: "any" },
        timeMapOverrides: {
          weekends: { rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:30" }] }
        }
      },
      {
        id: "daily",
        title: "Daily",
        durationMin: 15,
        minBlockMin: 15,
        priority: 3,
        timeMapIds: ["weekends"],
        repeatAnchor: now.toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        timeMapOverrides: {
          weekends: { rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const byTaskId = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.strictEqual(byTaskId.get("church")?.start.getHours(), 9);
    assert.strictEqual(byTaskId.get("church")?.end.getHours(), 10);
    assert.strictEqual(byTaskId.get("church")?.end.getMinutes(), 30);
    assert.strictEqual(byTaskId.get("daily")?.start.getHours(), 10);
    assert.strictEqual(byTaskId.get("daily")?.start.getMinutes(), 30);
  });

  it("does not let a schedule group move flexible work ahead of a narrow override", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 6);
    const timeMaps = [
      { id: "weekends", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "church",
        title: "Church",
        durationMin: 90,
        minBlockMin: 90,
        priority: 3,
        timeMapIds: ["weekends"],
        repeatAnchor: now.toISOString(),
        repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [now.getDay()], weeklyMode: "any" },
        timeMapOverrides: {
          weekends: { rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:30" }] }
        }
      },
      {
        id: "group-anchor",
        title: "Group anchor",
        durationMin: 15,
        minBlockMin: 15,
        priority: 4,
        timeMapIds: ["weekends"],
        repeatAnchor: now.toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        scheduleGroupId: "baby-drinks",
        scheduleGroupMode: "same-day",
        timeMapOverrides: {
          weekends: { rules: [{ day: now.getDay(), startTime: "10:30", endTime: "12:00" }] }
        }
      },
      {
        id: "group-daily",
        title: "Flexible group task",
        durationMin: 15,
        minBlockMin: 15,
        priority: 3,
        timeMapIds: ["weekends"],
        repeatAnchor: now.toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        scheduleGroupId: "baby-drinks",
        scheduleGroupMode: "same-day",
        timeMapOverrides: {
          weekends: { rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const church = result.scheduled.find((placement) => placement.taskId === "church");
    assert.strictEqual(church?.start.getHours(), 9);
    assert.strictEqual(church?.end.getHours(), 10);
    assert.strictEqual(church?.end.getMinutes(), 30);
  });

  it("protects a narrow task TimeMap override from higher-priority flexible work", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 6);
    const timeMaps = [
      { id: "weekends", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "church",
        title: "Church",
        durationMin: 90,
        minBlockMin: 90,
        priority: 3,
        timeMapIds: ["weekends"],
        repeatAnchor: now.toISOString(),
        repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [now.getDay()], weeklyMode: "any" },
        timeMapOverrides: {
          weekends: { rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:30" }] }
        }
      },
      {
        id: "daily",
        title: "Higher priority daily",
        durationMin: 15,
        minBlockMin: 15,
        priority: 4,
        timeMapIds: ["weekends"],
        repeatAnchor: now.toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        timeMapOverrides: {
          weekends: { rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const church = result.scheduled.find((placement) => placement.taskId === "church");
    const daily = result.scheduled.find((placement) => placement.taskId === "daily");
    assert.strictEqual(church?.start.getHours(), 9);
    assert.strictEqual(church?.end.getHours(), 10);
    assert.strictEqual(church?.end.getMinutes(), 30);
    assert.strictEqual(daily?.start.getHours(), 10);
    assert.strictEqual(daily?.start.getMinutes(), 30);
  });

  it("keeps pinned placements and avoids rescheduling them", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "11:00" }] }
    ];
    const pinnedStart = shiftDate(now, 0, 9, 0);
    const pinnedEnd = shiftDate(now, 0, 10, 0);
    const tasks = [
      {
        id: "pinned",
        title: "Pinned task",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "other",
        title: "Other task",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];
    const pinnedPlacements = [
      {
        taskId: "pinned",
        occurrenceId: `pinned-${toLocalDateKey(shiftDate(now, 0, 23, 59))}`,
        timeMapId: "tm-1",
        start: pinnedStart,
        end: pinnedEnd,
        pinned: true
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      pinnedPlacements
    });

    const pinnedSlots = result.scheduled.filter((slot) => slot.taskId === "pinned");
    assert.strictEqual(pinnedSlots.length, 1);
    assert.strictEqual(pinnedSlots[0].start.getHours(), 9);
    assert.strictEqual(pinnedSlots[0].end.getHours(), 10);
    const other = result.scheduled.find((slot) => slot.taskId === "other");
    assert.ok(other);
    assert.strictEqual(other.start.getHours(), 10);
  });

  it("keeps only the saved pin for a one-off task after the scheduling horizon moves", () => {
    const now = new Date(2026, 11, 10, 14);
    const timeMapId = "tm-1";
    const taskId = "install-guard-rail";
    const pin = {
      taskId,
      occurrenceId: `${taskId}-2026-12-23`,
      timeMapId,
      start: shiftDate(now, 0, 15, 0),
      end: shiftDate(now, 0, 16, 0),
      pinned: true
    };
    const result = scheduleTasks({
      tasks: [{ id: taskId, durationMin: 60, timeMapIds: [timeMapId] }],
      timeMaps: [{
        id: timeMapId,
        rules: [
          { day: now.getDay(), startTime: "15:00", endTime: "16:00" },
          { day: now.getDay(), startTime: "20:15", endTime: "21:15" }
        ]
      }],
      busy: [],
      schedulingHorizonDays: 14,
      now,
      pinnedPlacements: [pin]
    });

    assert.deepStrictEqual(result.scheduled, [pin]);
    assert.deepStrictEqual(result.unscheduled, []);
  });

  it("does not duplicate pinned completion-based daily repeats after the day rolls over", () => {
    const now = new Date(2026, 3, 23, 8, 25, 0, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [{ day: now.getDay(), startTime: "18:00", endTime: "22:00" }]
      }
    ];
    const taskId = "grocery";
    const pinnedStart = new Date(2026, 3, 23, 18, 0, 0, 0);
    const pinnedEnd = new Date(2026, 3, 23, 19, 30, 0, 0);
    const tasks = [
      {
        id: taskId,
        title: "Go to grocery market",
        durationMin: 90,
        minBlockMin: 90,
        timeMapIds: ["tm-1"],
        repeatAnchor: new Date(2026, 3, 22, 19, 8, 0, 0),
        completedOccurrences: [],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      }
    ];
    const pinnedPlacements = [
      {
        taskId,
        occurrenceId: `${taskId}-2026-04-22`,
        timeMapId: "tm-1",
        start: pinnedStart,
        end: pinnedEnd,
        pinned: true
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now,
      pinnedPlacements
    });

    const grocerySlots = result.scheduled.filter((slot) => slot.taskId === taskId);
    assert.strictEqual(grocerySlots.length, 1);
    assert.strictEqual(grocerySlots[0].pinned, true);
    assert.strictEqual(grocerySlots[0].occurrenceId, `${taskId}-2026-04-22`);
  });

  it("drops pinned placements for completed tasks", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "11:00" }] }
    ];
    const pinnedStart = shiftDate(now, 0, 9, 0);
    const pinnedEnd = shiftDate(now, 0, 10, 0);
    const tasks = [
      {
        id: "done-task",
        title: "Done task",
        completed: true,
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "active",
        title: "Active task",
        completed: false,
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];
    const pinnedPlacements = [
      {
        taskId: "done-task",
        occurrenceId: `done-task-${toLocalDateKey(shiftDate(now, 0, 23, 59))}`,
        timeMapId: "tm-1",
        start: pinnedStart,
        end: pinnedEnd,
        pinned: true
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      pinnedPlacements
    });

    assert.strictEqual(
      result.scheduled.some((placement) => placement.taskId === "done-task"),
      false
    );
    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "active");
    assert.strictEqual(result.scheduled[0].start.getHours(), 9);
  });

  it("schedules daily and weekly repeats across days", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      {
        id: "tm-all",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "09:00",
        endTime: "11:00"
      }
    ];
    const tasks = [
      {
        id: "daily",
        title: "Daily",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-all"],
        repeat: { type: "custom", unit: "day", interval: 1 }
      },
      {
        id: "weekly",
        title: "Weekly",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-all"],
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [now.getDay(), (now.getDay() + 2) % 7]
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      now
    });

    assert.strictEqual(result.scheduled.length, 5);
    assert.strictEqual(
      result.scheduled.filter((slot) => slot.taskId === "daily").length,
      3
    );
    assert.strictEqual(
      result.scheduled.filter((slot) => slot.taskId === "weekly").length,
      2
    );
  });

  it("allows overlap with external calendar events when selected", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "11:00" }] }
    ];
    const busy = [
      { calendarId: "cal-1", start: shiftDate(now, 0, 9, 0), end: shiftDate(now, 0, 10, 0) }
    ];
    const deadline = shiftDate(now, 0, 23, 59);
    const tasks = [
      {
        id: "blocked",
        title: "Blocked",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline
      },
      {
        id: "allowed",
        title: "Allowed",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1", `${EXTERNAL_CALENDAR_TIMEMAP_PREFIX}cal-1`],
        deadline
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy,
      schedulingHorizonDays: 1,
      now
    });

    const allowed = result.scheduled.find((slot) => slot.taskId === "allowed");
    const blocked = result.scheduled.find((slot) => slot.taskId === "blocked");
    assert.ok(allowed);
    assert.ok(blocked);
    assert.strictEqual(allowed.start.getHours(), 9);
    assert.strictEqual(blocked.start.getHours(), 10);
  });

  it("does not schedule repeating occurrences before their day", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      {
        id: "tm-all",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "09:00",
        endTime: "10:00"
      }
    ];
    const tasks = [
      {
        id: "weekly",
        title: "Weekly",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-all"],
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [(now.getDay() + 1) % 7]
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      now
    });

    const nextDayStart = new Date(now);
    nextDayStart.setDate(nextDayStart.getDate() + 1);
    nextDayStart.setHours(0, 0, 0, 0);
    assert.strictEqual(result.scheduled.length, 1);
    assert.ok(result.scheduled[0].start >= nextDayStart);
  });

  it("schedules overdue completion-based daily repeats on the current day", () => {
    const now = new Date(2026, 3, 6, 8, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-all",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "09:00",
        endTime: "10:00"
      }
    ];
    const tasks = [
      {
        id: "completion-daily-overdue",
        title: "Take out the trash",
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: ["tm-all"],
        repeatAnchor: new Date(2026, 3, 1, 8, 0, 0, 0),
        completedOccurrences: ["2026-04-01"],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 4,
          dayMode: "completion"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 7,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "completion-daily-overdue");
    assert.strictEqual(result.scheduled[0].start.getFullYear(), 2026);
    assert.strictEqual(result.scheduled[0].start.getMonth(), 3);
    assert.strictEqual(result.scheduled[0].start.getDate(), 6);
  });

  it("schedules overdue completion-based daily repeats on the next available day", () => {
    const now = new Date(2026, 3, 7, 12, 0, 0, 0);
    const tomorrowDay = (now.getDay() + 1) % 7;
    const timeMaps = [
      {
        id: "tm-next-day",
        rules: [{ day: tomorrowDay, startTime: "09:00", endTime: "10:00" }]
      }
    ];
    const tasks = [
      {
        id: "completion-daily-next-day",
        title: "Vacuum and mop",
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: ["tm-next-day"],
        repeatAnchor: new Date(2026, 2, 30, 8, 0, 0, 0),
        completedOccurrences: ["2026-04-03"],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 4,
          dayMode: "completion"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.unscheduled.includes("completion-daily-next-day"), false);
    assert.strictEqual(result.scheduled[0].taskId, "completion-daily-next-day");
    assert.strictEqual(result.scheduled[0].start.getMonth(), 3);
    assert.strictEqual(result.scheduled[0].start.getDate(), 8);
  });

  it("skips completed repeat occurrences", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      {
        id: "tm-all",
        days: [now.getDay(), (now.getDay() + 1) % 7],
        startTime: "09:00",
        endTime: "11:00"
      }
    ];
    const completedDate = new Date(now);
    completedDate.setHours(23, 59, 59, 999);
    const tasks = [
      {
        id: "weekly",
        title: "Weekly",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-all"],
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [now.getDay(), (now.getDay() + 1) % 7]
        },
        completedOccurrences: [completedDate.toISOString()]
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "weekly");
  });

  it("skips completed repeat occurrences stored as local keys", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      {
        id: "tm-all",
        days: [now.getDay(), (now.getDay() + 1) % 7],
        startTime: "09:00",
        endTime: "11:00"
      }
    ];
    const completedDate = new Date(now);
    completedDate.setHours(23, 59, 59, 999);
    const tasks = [
      {
        id: "weekly-local",
        title: "Weekly",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-all"],
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [now.getDay(), (now.getDay() + 1) % 7]
        },
        completedOccurrences: [toLocalDateKey(completedDate)]
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "weekly-local");
  });

  it("skips monthly range occurrences completed inside the window", () => {
    const now = new Date(2026, 1, 5, 8, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-all",
        days: [now.getDay()],
        startTime: "09:00",
        endTime: "11:00"
      }
    ];
    const tasks = [
      {
        id: "monthly-range",
        title: "Monthly range",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-all"],
        repeatAnchor: new Date(2026, 0, 22),
        repeat: {
          type: "custom",
          unit: "month",
          interval: 1,
          monthlyMode: "range",
          monthlyRangeStart: 1,
          monthlyRangeEnd: 10
        },
        completedOccurrences: ["2026-02-02"]
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 10,
      now
    });

    assert.strictEqual(result.scheduled.length, 0);
  });

  it("schedules cross-month monthly ranges inside the active window", () => {
    const now = new Date(2026, 6, 27, 8, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-all",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "09:00",
        endTime: "18:00"
      }
    ];
    const tasks = [
      {
        id: "monthly-cross-month",
        title: "Monthly cross-month",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-all"],
        repeatAnchor: new Date(2026, 7, 26, 0, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "month",
          interval: 1,
          monthlyMode: "range",
          monthlyRangeStart: 26,
          monthlyRangeEnd: 5,
          monthlyRangeStartDate: "2026-07-26",
          monthlyRangeEndDate: "2026-08-05"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].start.getMonth(), 6);
    assert.strictEqual(result.scheduled[0].start.getDate(), 27);
  });

  it("schedules monthly and yearly repeats and honors startFrom", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const startFrom = shiftDate(now, 0, 10, 0);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "monthly",
        title: "Monthly",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        startFrom,
        repeat: {
          type: "custom",
          unit: "month",
          interval: 1,
          monthlyMode: "nth",
          monthlyNth: 1,
          monthlyWeekday: now.getDay()
        }
      },
      {
        id: "yearly",
        title: "Yearly",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        startFrom,
        repeat: {
          type: "custom",
          unit: "year",
          interval: 1,
          yearlyMonth: now.getMonth() + 1,
          yearlyDay: now.getDate()
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 2);
    assert.ok(result.scheduled.every((slot) => slot.start >= startFrom));
  });

  it("schedules weekly any-mode repeats once per week", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0); // Monday
    const timeMaps = [
      {
        id: "tm-week-any",
        rules: [
          { day: 2, startTime: "09:00", endTime: "11:00" },
          { day: 4, startTime: "09:00", endTime: "11:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "weekly-any",
        title: "Weekly any",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-week-any"],
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [2, 4],
          weeklyMode: "any"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    assert.strictEqual(result.scheduled.length, 2);
    assert.ok(result.scheduled.every((slot) => slot.start.getDay() === 2));
  });

  it("schedules multiple weekly any-mode repeats per week", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0); // Monday
    const timeMaps = [
      {
        id: "tm-week-any-count",
        rules: [
          { day: 2, startTime: "09:00", endTime: "11:00" },
          { day: 4, startTime: "09:00", endTime: "11:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "weekly-any-count",
        title: "Weekly any count",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-week-any-count"],
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [2, 4],
          weeklyMode: "any",
          weeklyAnyCount: 2
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 7,
      now
    });

    assert.strictEqual(result.scheduled.length, 2);
    assert.deepStrictEqual(
      result.scheduled.map((slot) => slot.occurrenceId),
      ["weekly-any-count-2026-01-06", "weekly-any-count-2026-01-06-2"]
    );
  });

  it("spaces multiple weekly repeats by the configured minimum gap", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0); // Monday
    const timeMaps = [
      {
        id: "tm-week-gap",
        rules: [{ day: 2, startTime: "09:00", endTime: "18:00" }]
      }
    ];
    const tasks = [
      {
        id: "weekly-gap",
        title: "Weekly gap",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-week-gap"],
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [2],
          weeklyMode: "any",
          weeklyAnyCount: 2,
          weeklyMinimumGapHours: 6
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 7,
      now
    });

    assert.strictEqual(result.scheduled.length, 2);
    assert.deepStrictEqual(
      result.scheduled.map((slot) => `${slot.start.getHours()}:${slot.start.getMinutes()}`),
      ["9:0", "15:0"]
    );
  });

  it("spaces a remaining weekly repeat from its completed same-day occurrence", () => {
    const now = new Date(2026, 0, 5, 10, 0, 0, 0); // Monday
    const tasks = [{
      id: "weekly-gap-completed",
      title: "Weekly gap completed",
      durationMin: 15,
      minBlockMin: 15,
      timeMapIds: ["tm-week-gap-completed"],
      completedOccurrences: [{
        occurrenceDate: "2026-01-05T23:59:59.999Z",
        occurrenceId: "weekly-gap-completed-2026-01-05",
        completedAt: "2026-01-05T17:00:00.000Z"
      }],
      repeat: {
        type: "custom",
        unit: "week",
        interval: 1,
        weeklyDays: [1],
        weeklyMode: "all",
        weeklyAllCount: 2,
        weeklyMinimumGapHours: 6
      }
    }];

    const result = scheduleTasks({
      tasks,
      timeMaps: [{
        id: "tm-week-gap-completed",
        rules: [{ day: 1, startTime: "08:00", endTime: "21:00" }]
      }],
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].occurrenceId, "weekly-gap-completed-2026-01-05-2");
    assert.strictEqual(result.scheduled[0].start.getHours(), 15);
  });

  it("schedules weekly any-mode repeats later in the week when the first day is blocked", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0); // Monday
    const tuesday = new Date(2026, 0, 6, 9, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-week-any",
        rules: [
          { day: 2, startTime: "09:00", endTime: "11:00" },
          { day: 4, startTime: "09:00", endTime: "11:00" }
        ]
      }
    ];
    const busy = [
      { start: new Date(tuesday), end: new Date(2026, 0, 6, 11, 0, 0, 0) }
    ];
    const tasks = [
      {
        id: "weekly-any",
        title: "Weekly any",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-week-any"],
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [2, 4],
          weeklyMode: "any"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy,
      schedulingHorizonDays: 7,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].start.getDay(), 4);
  });

  it("honors weekly any end dates when picking a scheduling window", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0); // Monday
    const tuesday = new Date(2026, 0, 6, 9, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-week-any",
        rules: [
          { day: 2, startTime: "09:00", endTime: "11:00" },
          { day: 4, startTime: "09:00", endTime: "11:00" }
        ]
      }
    ];
    const busy = [
      { start: new Date(tuesday), end: new Date(2026, 0, 6, 11, 0, 0, 0) }
    ];
    const endDate = shiftDate(now, 1, 12, 0);
    const tasks = [
      {
        id: "weekly-any",
        title: "Weekly any",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-week-any"],
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [2, 4],
          weeklyMode: "any",
          end: { type: "on", date: endDate.toISOString() }
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy,
      schedulingHorizonDays: 7,
      now
    });

    assert.strictEqual(result.scheduled.length, 0);
    assert.ok(result.unscheduled.includes("weekly-any"));
  });

  it("clamps weekly any scheduling to the horizon", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0); // Monday
    const timeMaps = [
      {
        id: "tm-week-any",
        rules: [
          { day: 2, startTime: "09:00", endTime: "11:00" },
          { day: 4, startTime: "09:00", endTime: "11:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "weekly-any",
        title: "Weekly any",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-week-any"],
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [2, 4],
          weeklyMode: "any"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].start.getDay(), 2);
  });

  it("does not schedule weekly any occurrences for a week already completed on another selected day", () => {
    const now = new Date(2026, 1, 12, 8, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-week-any-all",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "09:00",
        endTime: "11:00"
      }
    ];
    const tasks = [
      {
        id: "weekly-any-all",
        title: "Weekly any all days",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-week-any-all"],
        repeatAnchor: new Date(2026, 1, 9, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [0, 1, 2, 3, 4, 5, 6],
          weeklyMode: "any"
        },
        completedOccurrences: ["2026-02-11"]
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    assert.ok(result.scheduled.length >= 1);
    const first = [...result.scheduled].sort((a, b) => a.start - b.start)[0];
    assert.ok(first);
    assert.strictEqual(first.start.getDate(), 16);
  });

  it("schedules yearly range repeats within the window", () => {
    const now = new Date(2026, 0, 1, 8, 0, 0, 0);
    const rangeStart = 5;
    const startDate = new Date(2026, 0, rangeStart, 0, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-range",
        rules: [{ day: startDate.getDay(), startTime: "09:00", endTime: "11:00" }]
      }
    ];
    const tasks = [
      {
        id: "yearly-range",
        title: "Yearly range",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-range"],
        repeat: {
          type: "custom",
          unit: "year",
          interval: 1,
          yearlyRangeStartDate: "2026-01-05",
          yearlyRangeEndDate: "2026-01-10"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 15,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].start.getDate(), rangeStart);
    assert.ok(result.scheduled[0].start >= startDate);
  });

  it("schedules yearly ranges that wrap across years", () => {
    const now = new Date(2026, 11, 20, 8, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-all",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "08:00",
        endTime: "23:00"
      }
    ];
    const tasks = [
      {
        id: "yearly-wrap",
        title: "Yearly wrap",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-all"],
        repeat: {
          type: "custom",
          unit: "year",
          interval: 1,
          yearlyRangeStartDate: "2026-11-30",
          yearlyRangeEndDate: "2027-01-06"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 21,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.ok(result.scheduled[0].start >= now);
    assert.ok(result.scheduled[0].start >= new Date("2026-11-30T00:00:00Z"));
    assert.ok(result.scheduled[0].end <= new Date("2027-01-06T23:59:59Z"));
  });

  it("schedules yearly ranges whose end date is outside the horizon", () => {
    const now = new Date(2026, 2, 9, 8, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-all-days",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "09:00",
        endTime: "11:00"
      }
    ];
    const tasks = [
      {
        id: "yearly-overlap",
        title: "Yearly overlap",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-all-days"],
        repeat: {
          type: "custom",
          unit: "year",
          interval: 1,
          yearlyRangeStartDate: "2026-03-01",
          yearlyRangeEndDate: "2026-04-15"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    assert.strictEqual(result.unscheduled.includes("yearly-overlap"), false);
    assert.strictEqual(result.scheduled.length, 1);
    assert.ok(result.scheduled[0].start >= now);
    assert.ok(result.scheduled[0].start <= new Date(2026, 2, 23, 23, 59, 59, 999));
  });

  it("marks unscheduled and ignored tasks", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "11:00" }] }
    ];
    const tasks = [
      {
        id: "past-deadline",
        title: "Past",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, -1, 12, 0)
      },
      {
        id: "ended-repeat",
        title: "Ended",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        repeat: { type: "custom", unit: "day", interval: 1, end: { type: "on", date: shiftDate(now, -1, 12, 0).toISOString() } }
      },
      {
        id: "no-map",
        title: "No map",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-missing"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.ok(result.unscheduled.includes("past-deadline"));
    assert.ok(result.unscheduled.includes("no-map"));
    assert.ok(result.ignored.includes("ended-repeat"));
  });

  it("schedules active tasks with deadlines beyond the horizon", () => {
    const now = nextWeekday(new Date(2026, 3, 14), 2);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "18:00", endTime: "22:00" }] }
    ];
    const tasks = [
      {
        id: "starts-today",
        title: "Starts today",
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        startFrom: shiftDate(now, 0, 0, 0),
        deadline: shiftDate(now, 28, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    assert.strictEqual(result.ignored.includes("starts-today"), false);
    assert.strictEqual(result.unscheduled.includes("starts-today"), false);
    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "starts-today");
    assert.strictEqual(toLocalDateKey(result.scheduled[0].start), toLocalDateKey(now));
  });

  it("normalizes duration/min block and uses full window", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 2);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "09:30" }] }
    ];
    const tasks = [
      {
        id: "t-short",
        title: "Short",
        durationMin: 0,
        minBlockMin: 5,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    const slot = result.scheduled[0];
    const durationMin = (slot.end - slot.start) / (60 * 1000);
    assert.strictEqual(durationMin, 15);
  });

  it("orders by priority when deadlines match", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 3);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:00" }] }
    ];
    const deadline = shiftDate(now, 0, 23, 59);
    const tasks = [
      {
        id: "low",
        title: "Low",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 1,
        deadline
      },
      {
        id: "high",
        title: "High",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 5,
        deadline
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "high");
    assert.ok(result.unscheduled.includes("low"));
  });

  it("prioritizes weekday repeat obligations ahead of floating no-deadline tasks", () => {
    const now = nextWeekday(new Date(2026, 3, 6), 2);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "11:00" }] }
    ];
    const tasks = [
      {
        id: "standup",
        title: "Submit standup notes to Slack",
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        priority: 1,
        repeatAnchor: shiftDate(now, 0, 8, 0),
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [1, 2, 3, 4, 5],
          weeklyMode: "all"
        }
      },
      {
        id: "floating-high",
        title: "Floating high priority work",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 5
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const standup = result.scheduled.find((placement) => placement.taskId === "standup");
    const floating = result.scheduled.find((placement) => placement.taskId === "floating-high");

    assert.ok(standup);
    assert.ok(floating);
    assert.strictEqual(standup.start.getHours(), 9);
    assert.strictEqual(standup.start.getMinutes(), 0);
    assert.strictEqual(floating.start.getHours(), 9);
    assert.strictEqual(floating.start.getMinutes(), 15);
  });

  it("prioritizes weekday repeat obligations ahead of far-deadline work", () => {
    const now = nextWeekday(new Date(2026, 3, 6), 5);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:15" }] }
    ];
    const tasks = [
      {
        id: "far-deadline-work",
        title: "Create MR",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 4,
        deadline: shiftDate(now, 60, 23, 59)
      },
      {
        id: "standup",
        title: "Submit standup notes to Slack",
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        priority: 3,
        repeatAnchor: shiftDate(now, 0, 8, 0),
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [1, 2, 3, 4, 5],
          weeklyMode: "all"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.deepStrictEqual(
      result.scheduled.map((placement) => placement.taskId),
      ["standup", "far-deadline-work"]
    );
  });

  it("prioritizes explicit deadlines ahead of floating no-deadline tasks", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 2);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:00" }] }
    ];
    const tasks = [
      {
        id: "deadline-low",
        title: "Deadline low",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 1,
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "floating-high",
        title: "Floating high",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 5
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "deadline-low");
    assert.ok(result.unscheduled.includes("floating-high"));
  });

  it("orders overdue tasks before non-overdue tasks", () => {
    const now = new Date(2026, 3, 7, 12, 0, 0, 0);
    const tomorrowDay = (now.getDay() + 1) % 7;
    const timeMaps = [
      { id: "tm-1", rules: [{ day: tomorrowDay, startTime: "09:00", endTime: "10:00" }] }
    ];
    const tasks = [
      {
        id: "overdue",
        title: "Overdue repeat",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 3,
        repeatAnchor: new Date(2026, 3, 3, 8, 0, 0, 0),
        completedOccurrences: ["2026-04-03"],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 4,
          dayMode: "completion"
        }
      },
      {
        id: "fresh-high",
        title: "Fresh higher priority",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 3
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "overdue");
    assert.ok(result.unscheduled.includes("fresh-high"));
  });

  it("prioritizes higher-priority one-offs before lower-priority overdue flexible repeats", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:00" }] }
    ];
    const tasks = [
      {
        id: "repeat-low",
        title: "Repeat low",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 1,
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyMode: "any",
          weeklyDays: [1, 2, 3, 4, 5]
        }
      },
      {
        id: "single-high",
        title: "Single high",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 5
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "single-high");
    assert.ok(result.unscheduled.includes("repeat-low"));
  });

  it("keeps daily repeat obligations ahead of higher-priority implicit one-offs", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:00" }] }
    ];
    const tasks = [
      {
        id: "repeat-tight",
        title: "Repeat tight",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 1,
        repeat: { type: "custom", unit: "day", interval: 1 }
      },
      {
        id: "single-high",
        title: "Single high",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 5
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "repeat-tight");
    assert.ok(result.unscheduled.includes("single-high"));
  });

  it("orders by section, subsection, and order when priorities match", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 3);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:00" }] }
    ];
    const deadline = shiftDate(now, 0, 23, 59);
    const tasks = [
      {
        id: "b",
        title: "B",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 3,
        deadline,
        section: "s1",
        subsection: "sub2",
        order: 2
      },
      {
        id: "a",
        title: "A",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 3,
        deadline,
        section: "s1",
        subsection: "sub1",
        order: 1
      },
      {
        id: "c",
        title: "C",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 3,
        deadline,
        section: "s2",
        subsection: "sub1",
        order: 1
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "a");
    assert.ok(result.unscheduled.includes("b"));
    assert.ok(result.unscheduled.includes("c"));
  });

  it("pushes tasks without order after ordered tasks", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 3);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:00" }] }
    ];
    const deadline = shiftDate(now, 0, 23, 59);
    const tasks = [
      {
        id: "ordered",
        title: "Ordered",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 2,
        deadline,
        section: "s1",
        subsection: "sub1",
        order: 1
      },
      {
        id: "missing",
        title: "Missing order",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        priority: 2,
        deadline,
        section: "s1",
        subsection: "sub1"
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "ordered");
    assert.ok(result.unscheduled.includes("missing"));
  });

  it("avoids overlapping tasks across TimeMaps", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 3);
    const timeMaps = [
      { id: "tm-a", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "11:00" }] },
      { id: "tm-b", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "11:00" }] }
    ];
    const deadline = shiftDate(now, 0, 23, 59);
    const tasks = [
      {
        id: "t1",
        title: "Task 1",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-a"],
        deadline
      },
      {
        id: "t2",
        title: "Task 2",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-b"],
        deadline
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const placements = [...result.scheduled].sort((a, b) => a.start - b.start);
    assert.strictEqual(placements.length, 2);
    assert.ok(placements[0].end <= placements[1].start);
  });

  it("enforces sequential subtask ordering", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-1",
        title: "First",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-2",
        title: "Second",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 2
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const placements = [...result.scheduled].sort((a, b) => a.start - b.start);
    assert.strictEqual(placements.length, 2);
    assert.strictEqual(placements[0].taskId, "child-1");
    assert.strictEqual(placements[1].taskId, "child-2");
    assert.strictEqual(placements[0].start.getHours(), 9);
    assert.strictEqual(placements[1].start.getHours(), 10);
  });

  it("uses subsection sequential mode for root tasks in that subsection", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const tomorrow = shiftDate(now, 1, 9, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "09:00", endTime: "12:00" },
          { day: tomorrow.getDay(), startTime: "09:00", endTime: "12:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "qualification-1",
        title: "First qualification",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 2, 23, 59),
        startFrom: tomorrow,
        section: "work",
        subsection: "qualifications",
        order: 1
      },
      {
        id: "qualification-2",
        title: "Second qualification",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 2, 23, 59),
        section: "work",
        subsection: "qualifications",
        order: 2
      },
      {
        id: "open-task",
        title: "Open task",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 2, 23, 59),
        section: "work",
        subsection: "open",
        order: 3
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      now,
      settings: {
        sections: [{ id: "work", name: "Work" }],
        subsections: {
          work: [
            {
              id: "qualifications",
              name: "Qualifications",
              template: { subtaskScheduleMode: "sequential" }
            },
            { id: "open", name: "Open" }
          ]
        }
      }
    });

    const byTaskId = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.ok(byTaskId.get("qualification-1").start >= tomorrow);
    assert.ok(byTaskId.get("qualification-2").start >= byTaskId.get("qualification-1").end);
    assert.strictEqual(byTaskId.get("open-task").start.getDate(), now.getDate());
  });

  it("uses subsection sequential-single mode for root tasks in that subsection", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "qualification-1",
        title: "First qualification",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        section: "work",
        subsection: "qualifications",
        order: 1
      },
      {
        id: "qualification-2",
        title: "Second qualification",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        section: "work",
        subsection: "qualifications",
        order: 2
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      settings: {
        sections: [{ id: "work", name: "Work" }],
        subsections: {
          work: [
            {
              id: "qualifications",
              name: "Qualifications",
              template: { subtaskScheduleMode: "sequential-single" }
            }
          ]
        }
      }
    });

    assert.deepStrictEqual(result.scheduled.map((placement) => placement.taskId), ["qualification-1"]);
    assert.deepStrictEqual(result.deferred, ["qualification-2"]);
  });

  it("keeps sequential ordering stable with mixed candidate sorting", () => {
    const now = new Date("2026-01-21T19:22:31.471Z");
    const timeMaps = [
      {
        id: "tm-work",
        rules: [
          { day: 1, startTime: "07:30", endTime: "18:00" },
          { day: 2, startTime: "07:30", endTime: "18:00" },
          { day: 3, startTime: "07:30", endTime: "18:00" },
          { day: 4, startTime: "07:30", endTime: "18:00" },
          { day: 5, startTime: "07:30", endTime: "18:00" }
        ]
      },
      {
        id: "tm-off",
        rules: [
          { day: 0, startTime: "07:00", endTime: "23:00" },
          { day: 1, startTime: "18:00", endTime: "23:00" },
          { day: 2, startTime: "18:00", endTime: "23:00" },
          { day: 3, startTime: "18:00", endTime: "23:00" },
          { day: 4, startTime: "18:00", endTime: "23:00" },
          { day: 5, startTime: "18:00", endTime: "23:00" },
          { day: 6, startTime: "07:00", endTime: "23:00" }
        ]
      },
      {
        id: "tm-standup",
        rules: [
          { day: 1, startTime: "09:00", endTime: "18:00" },
          { day: 2, startTime: "09:00", endTime: "18:00" },
          { day: 3, startTime: "09:00", endTime: "18:00" },
          { day: 4, startTime: "09:00", endTime: "18:00" },
          { day: 5, startTime: "09:00", endTime: "18:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        durationMin: 30,
        minBlockMin: 15,
        priority: 4,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-work"],
        order: 18,
        subtaskParentId: null,
        subtaskScheduleMode: "sequential",
        repeat: { type: "none" },
        completed: false
      },
      {
        id: "mr-tasks",
        title: "MR tasks",
        durationMin: 30,
        minBlockMin: 15,
        priority: 4,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-work"],
        order: 28,
        subtaskParentId: "parent",
        subtaskScheduleMode: "sequential",
        repeat: { type: "none" },
        completed: true,
        completedOccurrences: []
      },
      {
        id: "test-1",
        title: "Test 1",
        durationMin: 30,
        minBlockMin: 15,
        priority: 4,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-work"],
        order: 34,
        subtaskParentId: "parent",
        subtaskScheduleMode: "sequential",
        repeat: { type: "none" },
        completed: false
      },
      {
        id: "test-2",
        title: "Test 2",
        durationMin: 30,
        minBlockMin: 15,
        priority: 4,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-work"],
        order: 35,
        subtaskParentId: "parent",
        subtaskScheduleMode: "sequential",
        repeat: { type: "none" },
        completed: false
      },
      {
        id: "test-3",
        title: "Test 3",
        durationMin: 30,
        minBlockMin: 15,
        priority: 4,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-work"],
        order: 36,
        subtaskParentId: "parent",
        subtaskScheduleMode: "sequential",
        repeat: { type: "none" },
        completed: false
      },
      {
        id: "standup",
        title: "Standup notes",
        durationMin: 15,
        minBlockMin: 15,
        priority: 3,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-standup"],
        order: 3,
        subtaskParentId: null,
        subtaskScheduleMode: "parallel",
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [4, 1, 2, 3, 5],
          weeklyMode: "all",
          monthlyMode: "day",
          monthlyDay: 15,
          monthlyNth: 3,
          monthlyWeekday: 4,
          monthlyRangeStart: 14,
          monthlyRangeEnd: 14,
          monthlyRangeStartDate: "2026-01-15",
          monthlyRangeEndDate: "2026-01-15",
          yearlyMonth: 1,
          yearlyDay: 15,
          yearlyRangeStartDate: "",
          yearlyRangeEndDate: "",
          end: { type: "never", date: "", count: 1 },
          rrule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TH,MO,TU,WE,FR"
        },
        completed: false,
        completedOccurrences: [
          "2026-01-16T07:59:59.999Z",
          "2026-01-17T07:59:59.999Z",
          "2026-01-20T07:59:59.999Z",
          "2026-01-21T07:59:59.999Z",
          "2026-01-22T07:59:59.999Z"
        ]
      },
      {
        id: "redeem",
        title: "Redeem connected awards",
        durationMin: 30,
        minBlockMin: 15,
        priority: 3,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-work"],
        order: 1,
        subtaskParentId: null,
        subtaskScheduleMode: "parallel",
        repeat: { type: "none" },
        completed: false,
        completedOccurrences: []
      },
      {
        id: "cleanup-yard",
        title: "Clean the backyard storage",
        durationMin: 30,
        minBlockMin: 15,
        priority: 2,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-off"],
        order: 1,
        subtaskParentId: null,
        subtaskScheduleMode: "parallel",
        repeat: {
          type: "custom",
          interval: 3,
          unit: "week",
          weeklyDays: [0, 1, 2, 3, 4, 5, 6],
          weeklyMode: "any",
          monthlyMode: "day",
          monthlyDay: 19,
          yearlyMonth: 1,
          yearlyDay: 19,
          end: { type: "never", date: "", count: 1 }
        },
        completed: false,
        completedOccurrences: [
          "2026-01-13T07:59:59.999Z",
          "2026-01-18T07:59:59.999Z"
        ]
      },
      {
        id: "leave-request",
        title: "Request for leave",
        durationMin: 30,
        minBlockMin: 15,
        priority: 4,
        deadline: null,
        startFrom: "2026-01-23T08:00:00.000Z",
        timeMapIds: ["tm-work"],
        order: 6,
        subtaskParentId: null,
        subtaskScheduleMode: "parallel",
        repeat: { type: "none" },
        completed: false
      },
      {
        id: "lasik",
        title: "Lasik surgery for wifey",
        durationMin: 30,
        minBlockMin: 15,
        priority: 3,
        deadline: null,
        startFrom: "2027-06-01T07:00:00.000Z",
        timeMapIds: ["tm-off"],
        order: 3,
        subtaskParentId: null,
        subtaskScheduleMode: "parallel",
        repeat: { type: "none" },
        completed: false
      },
      {
        id: "clean-plants",
        title: "Clean up the plants on top of aquarium (remove dirts)",
        durationMin: 30,
        minBlockMin: 15,
        priority: 3,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-off"],
        order: 75,
        subtaskParentId: null,
        subtaskScheduleMode: "parallel",
        repeat: { type: "none" },
        completed: false
      },
      {
        id: "sharpen-knives",
        title: "Sharpen knives",
        durationMin: 30,
        minBlockMin: 15,
        priority: 2,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-off"],
        order: 2,
        subtaskParentId: null,
        subtaskScheduleMode: "parallel",
        repeat: {
          type: "custom",
          interval: 3,
          unit: "week",
          weeklyDays: [0, 1, 2, 3, 4, 5, 6],
          weeklyMode: "any",
          monthlyMode: "day",
          monthlyDay: 19,
          yearlyMonth: 1,
          yearlyDay: 19,
          end: { type: "never", date: "", count: 1 }
        },
        completed: false,
        completedOccurrences: ["2026-01-20T07:59:59.999Z"]
      },
      {
        id: "toothbrush",
        title: "Clean the toothbrush wallmount upstairs",
        durationMin: 15,
        minBlockMin: 15,
        priority: 2,
        deadline: null,
        startFrom: null,
        timeMapIds: ["tm-off"],
        order: 4,
        subtaskParentId: null,
        subtaskScheduleMode: "parallel",
        repeat: {
          type: "custom",
          interval: 3,
          unit: "week",
          weeklyDays: [0, 1, 2, 3, 4, 5, 6],
          weeklyMode: "any",
          monthlyMode: "day",
          monthlyDay: 14,
          yearlyMonth: 1,
          yearlyDay: 14,
          end: { type: "never", date: "", count: 1 }
        },
        completed: false,
        completedOccurrences: [
          "2026-01-13T07:59:59.999Z",
          "2026-01-17T07:59:59.999Z",
          "2026-01-16T07:59:59.999Z"
        ]
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    const ordered = result.scheduled
      .filter((slot) => slot.taskId === "test-1" || slot.taskId === "test-2" || slot.taskId === "test-3")
      .sort((a, b) => a.start - b.start)
      .map((slot) => slot.taskId);

    assert.deepStrictEqual(ordered, ["test-1", "test-2", "test-3"]);
  });

  it("respects pinned placements inside sequential chains", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-1",
        title: "Pinned",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-2",
        title: "Next",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 2
      }
    ];
    const pinnedPlacements = [
      {
        taskId: "child-1",
        occurrenceId: `child-1-${toLocalDateKey(shiftDate(now, 0, 23, 59))}`,
        timeMapId: "tm-1",
        start: shiftDate(now, 0, 9, 0),
        end: shiftDate(now, 0, 10, 0),
        pinned: true
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      pinnedPlacements
    });

    const placements = [...result.scheduled].sort((a, b) => a.start - b.start);
    const child2 = placements.find((slot) => slot.taskId === "child-2");
    assert.ok(child2);
    assert.strictEqual(child2.start.getHours(), 10);
  });

  it("respects pinned task ids inside sequential chains", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "08:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-1",
        title: "Pinned",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-2",
        title: "Next",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 2
      }
    ];
    const pinnedPlacements = [
      {
        taskId: "child-1",
        occurrenceId: null,
        timeMapId: "tm-1",
        start: shiftDate(now, 0, 10, 0),
        end: shiftDate(now, 0, 11, 0),
        pinned: true
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      pinnedPlacements,
      pinnedTaskIds: ["child-1"]
    });

    const child2 = result.scheduled.find((slot) => slot.taskId === "child-2");
    assert.ok(child2);
    assert.strictEqual(child2.start.getHours(), 11);
  });

  it("keeps sequential order even when priorities differ", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-1",
        title: "Lower priority",
        durationMin: 60,
        minBlockMin: 60,
        priority: 1,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-2",
        title: "Higher priority",
        durationMin: 60,
        minBlockMin: 60,
        priority: 5,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 2
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const ordered = result.scheduled
      .filter((slot) => slot.taskId === "child-1" || slot.taskId === "child-2")
      .sort((a, b) => a.start - b.start)
      .map((slot) => slot.taskId);

    assert.deepStrictEqual(ordered, ["child-1", "child-2"]);
  });

  it("keeps sequential ordering around a pinned middle subtask", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-1",
        title: "First",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-2",
        title: "Pinned",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 2
      },
      {
        id: "child-3",
        title: "Third",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 3
      }
    ];
    const pinnedPlacements = [
      {
        taskId: "child-2",
        occurrenceId: `child-2-${toLocalDateKey(shiftDate(now, -1, 23, 59))}`,
        timeMapId: "tm-1",
        start: shiftDate(now, 0, 10, 0),
        end: shiftDate(now, 0, 11, 0),
        pinned: true
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      pinnedPlacements
    });

    const byTaskId = new Map(result.scheduled.map((slot) => [slot.taskId, slot]));
    assert.strictEqual(byTaskId.get("child-1").start.getHours(), 9);
    assert.strictEqual(byTaskId.get("child-2").start.getHours(), 10);
    assert.strictEqual(byTaskId.get("child-3").start.getHours(), 11);
  });

  it("defers later sequential subtasks when an earlier one cannot be scheduled", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "10:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-1",
        title: "Too long",
        durationMin: 90,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-2",
        title: "Later",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 2
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.ok(result.unscheduled.includes("child-1"));
    assert.ok(result.deferred.includes("child-2"));
  });

  it("treats null subtask order as unordered for sequential groups", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-1",
        title: "Ordered",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-2",
        title: "Missing",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: null
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const placements = [...result.scheduled].sort((a, b) => a.start - b.start);
    assert.strictEqual(placements.length, 2);
    assert.strictEqual(placements[0].taskId, "child-1");
    assert.strictEqual(placements[1].taskId, "child-2");
  });

  it("orders sequential subtasks by title when order is missing", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-b",
        title: "B task",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: null
      },
      {
        id: "child-a",
        title: "A task",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: null
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const placements = [...result.scheduled].sort((a, b) => a.start - b.start);
    assert.strictEqual(placements.length, 2);
    assert.strictEqual(placements[0].taskId, "child-a");
    assert.strictEqual(placements[1].taskId, "child-b");
  });

  it("orders nested subtasks under sequential parents by order values", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-1",
        title: "Unit test",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-2",
        title: "MR task",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 2
      },
      {
        id: "child-3",
        title: "WDIO test",
        completed: true,
        subtaskParentId: "parent",
        order: 3
      },
      {
        id: "grandchild-1",
        title: "Verification tasks",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "child-3",
        order: 3.1
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const placements = [...result.scheduled].sort((a, b) => a.start - b.start);
    assert.strictEqual(placements.length, 3);
    assert.strictEqual(placements[0].taskId, "child-1");
    assert.strictEqual(placements[1].taskId, "child-2");
    assert.strictEqual(placements[2].taskId, "grandchild-1");
  });

  it("keeps subtree order ahead of later siblings when nested orders clash", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-a",
        title: "Child A",
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-b",
        title: "Child B",
        subtaskParentId: "parent",
        order: 2
      },
      {
        id: "leaf-a",
        title: "Leaf A",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "child-a",
        order: 10
      },
      {
        id: "leaf-b",
        title: "Leaf B",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "child-b",
        order: 2
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const placements = [...result.scheduled].sort((a, b) => a.start - b.start);
    assert.strictEqual(placements.length, 2);
    assert.strictEqual(placements[0].taskId, "leaf-a");
    assert.strictEqual(placements[1].taskId, "leaf-b");
  });

  it("keeps higher-order nested subtasks after later siblings", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 4);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential"
      },
      {
        id: "child-1",
        title: "First",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-2",
        title: "Container",
        completed: true,
        subtaskParentId: "parent",
        order: 2
      },
      {
        id: "child-3",
        title: "Later sibling",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 3
      },
      {
        id: "grandchild-1",
        title: "Nested",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "child-2",
        order: 4
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    const placements = [...result.scheduled].sort((a, b) => a.start - b.start);
    assert.strictEqual(placements.length, 3);
    assert.strictEqual(placements[0].taskId, "child-1");
    assert.strictEqual(placements[1].taskId, "grandchild-1");
    assert.strictEqual(placements[2].taskId, "child-3");
  });

  it("requires single blocks for sequential one-at-a-time subtasks", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 5);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const busy = [
      { start: shiftDate(now, 0, 10, 0), end: shiftDate(now, 0, 11, 0) }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential-single"
      },
      {
        id: "child-1",
        title: "Single",
        durationMin: 90,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy,
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 0);
    assert.ok(result.unscheduled.includes("child-1"));
  });

  it("schedules only one subtask for sequential one-at-a-time parents", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 2);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        completed: true,
        subtaskScheduleMode: "sequential-single"
      },
      {
        id: "child-1",
        title: "First",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      },
      {
        id: "child-2",
        title: "Second",
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 2
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "child-1");
    assert.ok(result.deferred.includes("child-2"));
  });

  it("schedules an unfinished sequential-single child before the next repeat cycle", () => {
    const now = new Date(2026, 3, 7, 8, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }]
      }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Washing clothes tasks",
        subtaskScheduleMode: "sequential-single",
        repeatAnchor: new Date(2026, 3, 6, 8, 0, 0, 0),
        completedOccurrences: [],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      },
      {
        id: "wash",
        title: "Wash & dry clothes",
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        subtaskParentId: "parent",
        order: 1,
        repeatAnchor: new Date(2026, 0, 17, 8, 0, 0, 0),
        completedOccurrences: ["2026-04-06"],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      },
      {
        id: "fold",
        title: "Fold clothes",
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        subtaskParentId: "parent",
        order: 2,
        repeatAnchor: new Date(2026, 3, 6, 8, 0, 0, 0),
        completedOccurrences: [],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "fold");
    assert.ok(result.deferred.includes("wash"));
    assert.strictEqual(result.unscheduled.includes("fold"), false);
  });

  it("schedules unfinished sequential children before the next repeat cycle", () => {
    const now = new Date(2026, 3, 7, 8, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }]
      }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Washing clothes tasks",
        subtaskScheduleMode: "sequential",
        repeatAnchor: new Date(2026, 3, 6, 8, 0, 0, 0),
        completedOccurrences: [],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      },
      {
        id: "wash",
        title: "Wash & dry clothes",
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        subtaskParentId: "parent",
        order: 1,
        repeatAnchor: new Date(2026, 0, 17, 8, 0, 0, 0),
        completedOccurrences: ["2026-04-06"],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      },
      {
        id: "fold",
        title: "Fold clothes",
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        subtaskParentId: "parent",
        order: 2,
        repeatAnchor: new Date(2026, 3, 6, 8, 0, 0, 0),
        completedOccurrences: [],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    assert.strictEqual(result.scheduled.length, 2);
    const placements = [...result.scheduled].sort((a, b) => a.start - b.start);
    assert.strictEqual(placements[0].taskId, "fold");
    assert.strictEqual(placements[1].taskId, "wash");
    assert.strictEqual(placements[0].start.getMonth(), 3);
    assert.strictEqual(placements[0].start.getDate(), 7);
    assert.strictEqual(placements[1].start.getMonth(), 3);
    assert.strictEqual(placements[1].start.getDate(), 14);
  });

  it("pulls a later sequential child forward after the previous repeat step is completed", () => {
    const now = new Date(2026, 3, 25, 20, 45, 0, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: 6, startTime: "20:45", endTime: "23:00" },
          { day: 6, startTime: "09:00", endTime: "12:00" }
        ]
      }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Washing clothes tasks",
        subtaskScheduleMode: "sequential",
        repeatAnchor: new Date(2026, 3, 7, 8, 0, 0, 0),
        completedOccurrences: [],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      },
      {
        id: "wash",
        title: "Wash & dry clothes",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        subtaskParentId: "parent",
        order: 1,
        repeatAnchor: new Date(2026, 3, 7, 8, 0, 0, 0),
        completedOccurrences: [new Date(2026, 3, 25, 23, 59, 59, 999).toISOString()],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      },
      {
        id: "fold",
        title: "Fold clothes",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        subtaskParentId: "parent",
        order: 2,
        repeatAnchor: new Date(2026, 3, 7, 8, 0, 0, 0),
        completedOccurrences: [new Date(2026, 3, 20, 23, 59, 59, 999).toISOString()],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    const fold = result.scheduled.find((placement) => placement.taskId === "fold");
    const wash = result.scheduled.find((placement) => placement.taskId === "wash");
    assert.ok(fold);
    assert.ok(wash);
    assert.strictEqual(fold.start.getMonth(), 3);
    assert.strictEqual(fold.start.getDate(), 25);
    assert.strictEqual(wash.start.getMonth(), 4);
    assert.strictEqual(wash.start.getDate(), 2);
    assert.ok(fold.start < wash.start);
  });

  it("schedules the first child in the next parent cycle after all sequential-single children are completed", () => {
    const now = new Date(2026, 3, 7, 8, 0, 0, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [{ day: 2, startTime: "09:00", endTime: "12:00" }]
      }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Washing clothes tasks",
        subtaskScheduleMode: "sequential-single",
        repeatAnchor: new Date(2026, 3, 7, 8, 0, 0, 0),
        completedOccurrences: [],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      },
      {
        id: "wash",
        title: "Wash & dry clothes",
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        subtaskParentId: "parent",
        order: 1,
        repeatAnchor: new Date(2026, 0, 17, 8, 0, 0, 0),
        completedOccurrences: ["2026-04-07"],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      },
      {
        id: "fold",
        title: "Fold clothes",
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        subtaskParentId: "parent",
        order: 2,
        repeatAnchor: new Date(2026, 3, 7, 8, 0, 0, 0),
        completedOccurrences: ["2026-04-07"],
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        }
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 14,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "wash");
    assert.strictEqual(result.scheduled[0].start.getMonth(), 3);
    assert.strictEqual(result.scheduled[0].start.getDate(), 14);
    assert.ok(result.deferred.includes("fold"));
    assert.strictEqual(result.unscheduled.includes("wash"), false);
  });

  it("skips scheduling parent tasks that have subtasks", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "11:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "child-1",
        title: "Child",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.ok(!result.ignored.includes("parent"));
    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "child-1");
  });

  it("ignores tasks in scheduling-disabled subsections and descendants", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = [
      {
        id: "blocked-parent-subsection",
        title: "Blocked parent subsection",
        section: "s1",
        subsection: "blocked",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "blocked-child-subsection",
        title: "Blocked child subsection",
        section: "s1",
        subsection: "child",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "open-task",
        title: "Open task",
        section: "s1",
        subsection: "open",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      settings: {
        sections: [{ id: "s1", name: "Work" }],
        subsections: {
          s1: [
            { id: "blocked", name: "Blocked", schedulingDisabled: true },
            { id: "child", name: "Child", parentId: "blocked" },
            { id: "open", name: "Open" }
          ]
        }
      },
      pinnedPlacements: [
        {
          taskId: "blocked-parent-subsection",
          occurrenceId: "blocked-parent-subsection-2026-01-05",
          timeMapId: "tm-1",
          start: shiftDate(now, 0, 9, 0),
          end: shiftDate(now, 0, 9, 30)
        }
      ],
      pinnedTaskIds: ["blocked-parent-subsection"]
    });

    assert.deepStrictEqual(
      result.ignored.sort(),
      ["blocked-child-subsection", "blocked-parent-subsection"].sort()
    );
    assert.strictEqual(result.unscheduled.length, 0);
    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "open-task");
  });

  it("schedules parents once all subtasks are completed", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "11:00" }] }
    ];
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59)
      },
      {
        id: "child-1",
        title: "Child",
        completed: true,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        deadline: shiftDate(now, 0, 23, 59),
        subtaskParentId: "parent",
        order: 1
      }
    ];

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.strictEqual(result.scheduled[0].taskId, "parent");
  });

  it("respects zone max hours per day", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const timeMaps = [
      { id: "tm-1", rules: [{ day: now.getDay(), startTime: "09:00", endTime: "12:00" }] }
    ];
    const tasks = ["t1", "t2"].map((id) => ({
      id,
      title: id,
      durationMin: 60,
      minBlockMin: 60,
      priority: id === "t1" ? 5 : 4,
      timeMapIds: ["tm-1"],
      zoneId: "zone-a",
      deadline: shiftDate(now, 0, 23, 59)
    }));

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 1,
      now,
      settings: {
        zones: [{ id: "zone-a", name: "Zone A", maxHoursPerDay: 1, maxHoursPerWeek: null }]
      }
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.deepStrictEqual(result.unscheduled.sort(), ["t2"]);
  });

  it("respects zone max hours per week", () => {
    const now = nextWeekday(new Date(2026, 0, 1), 1);
    const tomorrow = shiftDate(now, 1, 8, 0);
    const timeMaps = [
      {
        id: "tm-1",
        rules: [
          { day: now.getDay(), startTime: "09:00", endTime: "10:00" },
          { day: tomorrow.getDay(), startTime: "09:00", endTime: "10:00" }
        ]
      }
    ];
    const tasks = ["t1", "t2"].map((id, index) => ({
      id,
      title: id,
      durationMin: 60,
      minBlockMin: 60,
      priority: 5 - index,
      timeMapIds: ["tm-1"],
      zoneId: "zone-a",
      deadline: shiftDate(now, 1, 23, 59)
    }));

    const result = scheduleTasks({
      tasks,
      timeMaps,
      busy: [],
      schedulingHorizonDays: 2,
      now,
      settings: {
        zones: [{ id: "zone-a", name: "Zone A", maxHoursPerDay: null, maxHoursPerWeek: 1 }]
      }
    });

    assert.strictEqual(result.scheduled.length, 1);
    assert.deepStrictEqual(result.unscheduled.sort(), ["t2"]);
  });
});
