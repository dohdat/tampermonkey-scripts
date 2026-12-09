import assert from "assert";
import { beforeEach, describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  querySelector: () => null,
  getElementById: () => null,
  createElement: () => ({
    style: {},
    setAttribute: () => {},
    appendChild: () => {},
    classList: { toggle: () => {} }
  }),
  head: { appendChild: () => {} }
};
global.window = {
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => {}
};

const {
  getMissedTaskRows,
  getRepeatScheduleRows,
  setActiveReportSection,
  getTimeMapUsageRows,
  getUniqueAvailabilityMinutes
} = await import("../src/ui/report.js");
const { sumIntervalsMinutes } = await import("../src/ui/report-timemap-helpers.js");
const { buildTaskReportMetrics } = await import("../src/ui/report-repeat-metrics.js");
const { state } = await import("../src/ui/state/page-state.js");
const {
  CALENDAR_EVENTS_CACHE_PREFIX,
  CALENDAR_EXTERNAL_BUFFER_HOURS,
  MS_PER_HOUR
} = await import("../src/constants.js");
const { REPORT_SECTION_OPTIONS } = await import("../src/ui/constants.js");

function buildRangeKey(range, viewMode, calendarIds) {
  const idsKey = Array.isArray(calendarIds)
    ? calendarIds.filter(Boolean).sort().join(",") || "none"
    : "all";
  return `${CALENDAR_EVENTS_CACHE_PREFIX}${viewMode}:${range.start.toISOString()}_${range.end.toISOString()}_${idsKey}`;
}

function buildBufferedRange(range) {
  return {
    start: new Date(range.start.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
    end: new Date(range.end.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
    days: range.days
  };
}

describe("report", () => {
  beforeEach(() => {
    state.tasksTimeMapsCache = [];
  });

  it("counts calendar prep when only the preceding day has a TimeMap", () => {
    const friday = new Date(2026, 11, 4, 8);
    const saturday = new Date(2026, 11, 5, 10);
    const task = {
      id: "prep", durationMin: 30, timeMapIds: ["work"],
      repeat: { type: "custom", unit: "calendar-event", calendarId: "work", seriesId: "demo", daysBefore: 1 },
      calendarRepeatOccurrences: {
        calendarId: "work", seriesId: "demo", instances: [{ id: "meeting", start: saturday.toISOString() }]
      }
    };
    const timeMaps = [{ id: "work", rules: [{ day: friday.getDay(), startTime: "14:00", endTime: "17:00" }] }];
    assert.deepStrictEqual(buildTaskReportMetrics(task, friday, { schedulingHorizonDays: 1 }, [task], timeMaps), {
      expectedCount: 1, missedLastRun: 0
    });
    assert.deepStrictEqual(buildTaskReportMetrics(task, new Date(2026, 11, 5, 12), { schedulingHorizonDays: 1 }, [task], timeMaps), {
      expectedCount: 0, missedLastRun: 1
    });
  });

  it("ranks missed tasks by missed percentage then priority", () => {
    const tasks = [
      {
        id: "t1",
        title: "Low priority",
        scheduleStatus: "unscheduled",
        missedCount: 2,
        expectedCount: 8,
        missedLastRun: 4,
        priority: 1,
        section: "s1",
        subsection: "sub1"
      },
      {
        id: "t2",
        title: "High priority",
        scheduleStatus: "unscheduled",
        missedCount: 2,
        expectedCount: 4,
        missedLastRun: 4,
        priority: 5,
        section: "s1",
        subsection: "sub1"
      },
      {
        id: "t3",
        title: "Most missed",
        scheduleStatus: "unscheduled",
        missedCount: 4,
        expectedCount: 10,
        missedLastRun: 5,
        priority: 2,
        section: "s1",
        subsection: "sub1"
      }
    ];
    const settings = {
      sections: [{ id: "s1", name: "Work" }],
      subsections: { s1: [{ id: "sub1", name: "Focus" }] }
    };

    const rows = getMissedTaskRows(tasks, settings);

    assert.strictEqual(rows[0].id, "t2");
    assert.strictEqual(rows[1].id, "t3");
    assert.strictEqual(rows[2].id, "t1");
  });

  it("includes section and subsection labels", () => {
    const tasks = [
      {
        id: "t4",
        title: "Task",
        scheduleStatus: "unscheduled",
        missedCount: 1,
        priority: 1,
        section: "s2",
        subsection: "sub2"
      }
    ];
    const settings = {
      sections: [{ id: "s2", name: "Personal" }],
      subsections: { s2: [{ id: "sub2", name: "Errands" }] }
    };

    const rows = getMissedTaskRows(tasks, settings);

    assert.strictEqual(rows[0].sectionLabel, "Personal");
    assert.strictEqual(rows[0].subsectionLabel, "Errands");
  });

  it("accepts valid report sections without forcing a fallback", () => {
    const previousSection = state.reportActiveSection;
    try {
      state.reportActiveSection = "repeats";
      assert.strictEqual(setActiveReportSection("repeats"), false);
      assert.strictEqual(state.reportActiveSection, "repeats");

      assert.strictEqual(setActiveReportSection("reminders"), true);
      assert.strictEqual(state.reportActiveSection, "reminders");
    } finally {
      state.reportActiveSection = previousSection;
    }
  });

  it("keeps zones before repeats and task batches below reminders in the report navigation", () => {
    assert.deepStrictEqual(
      REPORT_SECTION_OPTIONS.map((option) => option.label),
      ["TimeMaps", "Zones", "Repeats", "Reminders", "Task batches"]
    );
  });

  it("includes scheduled tasks when they have missed counts", () => {
    const tasks = [
      {
        id: "t5",
        title: "Scheduled but missed",
        scheduleStatus: "scheduled",
        missedCount: 3,
        expectedCount: 10,
        missedLastRun: 4,
        priority: 2,
        section: "",
        subsection: ""
      }
    ];

    const rows = getMissedTaskRows(tasks, {});

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "t5");
    assert.strictEqual(rows[0].expectedCount, 10);
    assert.strictEqual(rows[0].missedLastRun, 4);
  });

  it("limits missed rows to the requested tasks while still checking the full hierarchy", () => {
    const parent = { id: "parent", scheduleStatus: "unscheduled", missedCount: 1 };
    const child = { id: "child", subtaskParentId: "parent", scheduleStatus: "unscheduled", missedCount: 1 };
    const other = { id: "other", scheduleStatus: "unscheduled", missedCount: 1 };
    const tasks = [parent, child, other];
    const now = new Date(2026, 7, 16);
    const allRows = getMissedTaskRows(tasks, {}, now, []);

    assert.deepStrictEqual(allRows.map((row) => row.id).sort(), ["child", "other"]);
    assert.deepStrictEqual(
      getMissedTaskRows(tasks, {}, now, [], { candidateTasks: [parent] }),
      []
    );
    assert.deepStrictEqual(
      getMissedTaskRows(tasks, {}, now, [], { candidateTasks: [child] }),
      allRows.filter((row) => row.id === child.id)
    );
  });

  it("does not report pending partial work as missed", () => {
    const tasks = [{
      id: "partially-completed-task",
      title: "Long task",
      scheduleStatus: "unscheduled",
      durationMin: 60,
      remainingDurationMin: 30,
      missedCount: 1,
      expectedCount: 1,
      missedLastRun: 1
    }];

    assert.deepStrictEqual(getMissedTaskRows(tasks, {}), []);
  });

  it("excludes repeat tasks that suppress missed repeat notifications", () => {
    const tasks = [
      {
        id: "quiet-repeat",
        title: "Walk",
        scheduleStatus: "unscheduled",
        missedCount: 3,
        expectedCount: 5,
        missedLastRun: 3,
        priority: 3,
        repeat: { type: "custom", unit: "day", interval: 1 },
        suppressMissedRepeatNotifications: true
      },
      {
        id: "normal-repeat",
        title: "Workout",
        scheduleStatus: "unscheduled",
        missedCount: 1,
        expectedCount: 5,
        missedLastRun: 1,
        priority: 3,
        repeat: { type: "custom", unit: "day", interval: 1 }
      }
    ];

    const rows = getMissedTaskRows(tasks, {});

    assert.deepStrictEqual(rows.map((row) => row.id), ["normal-repeat"]);
  });

  it("excludes scheduled tasks with zero missed runs", () => {
    const tasks = [
      {
        id: "t6",
        title: "Scheduled and fine",
        scheduleStatus: "scheduled",
        missedCount: 4,
        expectedCount: 10,
        missedLastRun: 0,
        priority: 2,
        section: "",
        subsection: ""
      }
    ];

    const rows = getMissedTaskRows(tasks, {});

    assert.strictEqual(rows.length, 0);
  });

  it("excludes parent tasks that have subtasks", () => {
    const tasks = [
      {
        id: "parent",
        title: "Parent task",
        scheduleStatus: "unscheduled",
        missedCount: 2
      },
      {
        id: "child",
        title: "Child task",
        scheduleStatus: "unscheduled",
        missedCount: 2,
        subtaskParentId: "parent"
      }
    ];

    const rows = getMissedTaskRows(tasks, {});

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "child");
  });

  it("excludes unscheduled tasks with zero missed counts", () => {
    const tasks = [
      {
        id: "t7",
        title: "Unscheduled but fine",
        scheduleStatus: "unscheduled",
        missedCount: 0,
        expectedCount: 0,
        missedLastRun: 0
      }
    ];

    const rows = getMissedTaskRows(tasks, {});

    assert.strictEqual(rows.length, 0);
  });

  it("excludes flexible completion-based repeats before they are missed", () => {
    const now = new Date(2026, 3, 4, 12, 0, 0, 0);
    const tasks = [
      {
        id: "t7b",
        title: "Vacuum and mop",
        scheduleStatus: "unscheduled",
        missedCount: 0,
        expectedCount: 0,
        missedLastRun: 0,
        priority: 3,
        repeat: {
          type: "custom",
          unit: "day",
          interval: 4,
          dayMode: "completion"
        },
        repeatAnchor: new Date(2026, 3, 1, 8, 0, 0, 0).toISOString(),
        completedOccurrences: ["2026-04-01"],
        scheduledInstances: []
      }
    ];

    const rows = getMissedTaskRows(tasks, { schedulingHorizonDays: 14 }, now);

    assert.strictEqual(rows.length, 0);
  });

  it("includes first-occurrence unscheduled repeat tasks even when task status is scheduled", () => {
    const now = new Date(2026, 3, 9, 12, 0, 0, 0);
    const tasks = [
      {
        id: "repeat-scheduled-later",
        title: "Leetcode",
        scheduleStatus: "scheduled",
        missedCount: 0,
        expectedCount: 0,
        missedLastRun: 0,
        priority: 2,
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [1, 2, 3, 4, 5]
        },
        repeatAnchor: new Date(2026, 3, 6, 8, 0, 0, 0).toISOString(),
        completedOccurrences: [],
        scheduledInstances: [
          {
            start: new Date(2026, 3, 10, 11, 15, 0, 0).toISOString(),
            end: new Date(2026, 3, 10, 11, 45, 0, 0).toISOString(),
            occurrenceId: "repeat-scheduled-later-2026-04-10"
          }
        ]
      }
    ];

    const rows = getMissedTaskRows(tasks, { schedulingHorizonDays: 14 }, now);

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "repeat-scheduled-later");
    assert.strictEqual(rows[0].status, "scheduled");
    assert.strictEqual(rows[0].firstOccurrenceUnscheduled, true);
  });

  it("does not include weekly-any tasks before the selected week window is due", () => {
    const now = new Date(2026, 3, 9, 12, 0, 0, 0);
    const tasks = [
      {
        id: "weekly-any-pending",
        title: "Connected awards ($100)",
        scheduleStatus: "unscheduled",
        missedCount: 0,
        expectedCount: 0,
        missedLastRun: 0,
        priority: 3,
        repeat: {
          type: "custom",
          unit: "week",
          interval: 12,
          weeklyDays: [0, 1, 2, 3, 4, 5, 6],
          weeklyMode: "any"
        },
        repeatAnchor: new Date(2026, 1, 13, 9, 0, 0, 0).toISOString(),
        completedOccurrences: ["2026-02-14T07:59:59.999Z"],
        scheduledInstances: []
      }
    ];

    const rows = getMissedTaskRows(tasks, { schedulingHorizonDays: 21 }, now);

    assert.strictEqual(rows.length, 0);
  });

  it("includes missed tasks across actionable status fallbacks", () => {
    const tasks = [
      {
        id: "t8",
        title: "Ignored with misses",
        scheduleStatus: "ignored",
        expectedCount: 0,
        missedCount: 2,
        missedLastRun: 0
      },
      {
        id: "t8b",
        title: "Ignored out of range",
        scheduleStatus: "ignored",
        expectedCount: 3,
        missedCount: 0,
        missedLastRun: 3
      },
      {
        id: "t10",
        title: "Unscheduled no misses",
        scheduleStatus: "unscheduled",
        expectedCount: 2,
        missedCount: 0,
        missedLastRun: 0
      }
    ];

    const rows = getMissedTaskRows(tasks, {});

    const ids = rows.map((row) => row.id);
    assert.ok(ids.includes("t8"));
    assert.ok(!ids.includes("t10"));
    assert.ok(!ids.includes("t8b"));
  });

  it("skips stale missed counts for scheduled one-off tasks", () => {
    const rows = getMissedTaskRows(
      [
        {
          id: "scheduled-one-off",
          title: "Scheduled one-off",
          scheduleStatus: "scheduled",
          expectedCount: 0,
          missedCount: 1,
          missedLastRun: 0,
          repeat: { type: "none" }
        }
      ],
      {}
    );

    assert.strictEqual(rows.length, 0);
  });

  it("falls back to default section labels", () => {
    const rows = getMissedTaskRows(
      [
        {
          id: "t11",
          title: "Untitled",
          scheduleStatus: "unscheduled",
          missedCount: 1,
          expectedCount: 0,
          section: "",
          subsection: ""
        }
      ],
      {}
    );

    assert.strictEqual(rows[0].sectionLabel, "No section");
    assert.strictEqual(rows[0].subsectionLabel, "No subsection");
  });

  it("sorts equally missed tasks by status, deadline, and title", () => {
    const rows = getMissedTaskRows(
      [
        {
          id: "ignored",
          title: "Ignored",
          scheduleStatus: "ignored",
          missedCount: 1,
          expectedCount: 0,
          priority: 2
        },
        {
          id: "unscheduled",
          title: "Unscheduled",
          scheduleStatus: "unscheduled",
          missedCount: 1,
          expectedCount: 0,
          priority: 2
        }
      ],
      {}
    );

    assert.deepStrictEqual(rows.map((row) => row.id), [
      "unscheduled",
      "ignored"
    ]);
  });

  it("uses task field fallbacks when schedule metadata is missing or invalid", () => {
    const rows = getMissedTaskRows(
      [
        {
          id: "fallback-task",
          title: "",
          missedCount: 2,
          startFrom: "not-a-date",
          timeMapIds: "tm-1"
        }
      ],
      {}
    );

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].title, "Untitled task");
    assert.strictEqual(rows[0].status, "unscheduled");
    assert.deepStrictEqual(rows[0].timeMapIds, []);
  });

  it("excludes completed tasks from missed rows", () => {
    const rows = getMissedTaskRows(
      [
        {
          id: "t12",
          title: "Done",
          scheduleStatus: "unscheduled",
          missedCount: 3,
          completed: true
        }
      ],
      {}
    );
    assert.strictEqual(rows.length, 0);
  });

  it("excludes repeat tasks with no expected occurrences", () => {
    const rows = getMissedTaskRows(
      [
        {
          id: "repeat-out",
          title: "Repeat out of range",
          scheduleStatus: "unscheduled",
          expectedCount: 0,
          missedCount: 10,
          startFrom: "2035-01-01T00:00:00.000Z",
          repeat: { type: "custom", unit: "year", interval: 1 }
        },
        {
          id: "non-repeat",
          title: "Non repeat",
          scheduleStatus: "unscheduled",
          expectedCount: 0,
          missedCount: 10
        }
      ],
      {}
    );
    const ids = rows.map((row) => row.id);
    assert.ok(!ids.includes("repeat-out"));
    assert.ok(ids.includes("non-repeat"));
  });

  it("shows only the next sequential-single subtask in missed rows", () => {
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        subtaskScheduleMode: "sequential-single"
      },
      {
        id: "child-1",
        title: "First",
        subtaskParentId: "parent",
        scheduleStatus: "unscheduled",
        missedCount: 2,
        order: 1
      },
      {
        id: "child-2",
        title: "Second",
        subtaskParentId: "parent",
        scheduleStatus: "unscheduled",
        missedCount: 2,
        order: 2
      }
    ];

    const rows = getMissedTaskRows(tasks, {});

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "child-1");
  });

  it("recomputes repeat missed metrics client-side instead of stale stored values", () => {
    const now = new Date(2026, 1, 13, 12, 0, 0);
    const tasks = [
      {
        id: "repeat-stale",
        title: "Repeat task",
        scheduleStatus: "scheduled",
        repeat: { type: "custom", unit: "day", interval: 1 },
        repeatAnchor: new Date(2026, 1, 12, 0, 0, 0).toISOString(),
        completedOccurrences: ["2026-02-12"],
        expectedCount: 99,
        missedLastRun: 99,
        missedCount: 99
      }
    ];
    const settings = { schedulingHorizonDays: 14 };

    const rows = getMissedTaskRows(tasks, settings, now);

    assert.strictEqual(rows.length, 0);
  });

  it("excludes missed repeat rows when assigned TimeMap dates are skipped holidays", () => {
    const now = new Date(2026, 6, 21, 23, 59, 59, 999);
    const task = {
      id: "internal-demo",
      title: "Book Internal Sprint Demo",
      scheduleStatus: "scheduled",
      repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [2] },
      repeatAnchor: new Date(2026, 6, 21, 9, 0, 0, 0).toISOString(),
      completedOccurrences: [],
      expectedCount: 99,
      missedLastRun: 99,
      missedCount: 99,
      timeMapIds: ["work"]
    };
    const timeMaps = [
      {
        id: "work",
        skipHolidays: true,
        rules: [{ day: 2, startTime: "09:00", endTime: "17:00" }]
      }
    ];
    const settings = {
      schedulingHorizonDays: 7,
      holidayDates: ["2026-07-21", "2026-07-28"]
    };

    const holidayRows = getMissedTaskRows([task], settings, now, timeMaps);
    const activeRows = getMissedTaskRows(
      [task],
      { ...settings, holidayDates: [] },
      now,
      timeMaps
    );

    assert.deepStrictEqual(holidayRows, []);
    assert.strictEqual(activeRows.length, 1);
    assert.strictEqual(activeRows[0].id, "internal-demo");
    assert.strictEqual(activeRows[0].missedLastRun, 1);
  });

  it("groups active repeating tasks by repeat schedule summary", () => {
    const rows = getRepeatScheduleRows([
      {
        id: "repeat-a",
        title: "Morning walk",
        priority: 5,
        repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" }
      },
      {
        id: "repeat-b",
        title: "Stretch",
        priority: 1,
        repeat: { type: "custom", unit: "day", interval: 60, dayMode: "completion" }
      },
      {
        id: "repeat-c",
        title: "Review budget",
        priority: 2,
        repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [1, 3] }
      },
      {
        id: "repeat-child",
        title: "Child repeat",
        subtaskParentId: "repeat-c",
        priority: 5,
        repeat: { type: "custom", unit: "week", interval: 8, weeklyDays: [1, 3] }
      },
      {
        id: "done-repeat",
        title: "Archived repeat",
        completed: true,
        repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [5] }
      },
      {
        id: "one-off",
        title: "One-off task",
        repeat: { type: "none" }
      }
    ]);

    assert.strictEqual(rows.length, 2);
    assert.strictEqual(rows[0].scheduleLabel, "From last completed day");
    assert.strictEqual(rows[0].taskCount, 2);
    assert.deepStrictEqual(
      rows[0].tasks.map((task) => task.title),
      ["Stretch", "Morning walk"]
    );
    assert.strictEqual(rows[1].scheduleLabel, "Weekly");
    assert.deepStrictEqual(
      rows[1].tasks.map((task) => task.id),
      ["repeat-c"]
    );
  });

  it("uses the earliest future scheduled instance for recurring tasks", () => {
    const now = new Date("2026-12-01T12:00:00.000Z");
    const repeat = { type: "custom", unit: "day", interval: 1, dayMode: "completion" };
    const [row] = getRepeatScheduleRows([
      {
        id: "first", title: "First", repeat, scheduledStart: "2026-12-03T08:00:00.000Z",
        scheduledInstances: [
          { start: "2026-11-30T08:00:00.000Z" },
          { start: "2026-12-02T08:00:00.000Z" },
          { start: "invalid" }
        ]
      },
      { id: "past", title: "Past", repeat, scheduledStart: "2026-11-30T08:00:00.000Z" }
    ], now);

    const timesByTaskId = new Map(row.tasks.map((task) => [task.id, task.nextScheduledStart]));
    assert.strictEqual(timesByTaskId.get("first"), "2026-12-02T08:00:00.000Z");
    assert.ok(!timesByTaskId.get("past"));
  });

  it("supports month, year, and custom repeat labels and sorts matching rows by label", () => {
    const rows = getRepeatScheduleRows([
      {
        id: "custom-b",
        title: "Beta custom",
        priority: 0,
        repeat: { type: "custom", unit: "quarter", interval: 1 }
      },
      {
        id: "custom-a",
        title: "Alpha custom",
        priority: 0,
        repeat: { type: "custom", unit: "quarter", interval: 1 }
      },
      {
        id: "monthly-task",
        title: "Monthly review",
        priority: 1,
        repeat: { type: "custom", unit: "month", interval: 1 }
      },
      {
        id: "yearly-task",
        title: "Yearly plan",
        priority: 1,
        repeat: { type: "custom", unit: "year", interval: 1 }
      }
    ]);

    assert.deepStrictEqual(
      rows.map((row) => row.scheduleLabel),
      ["Custom repeat", "Monthly", "Yearly"]
    );
    assert.deepStrictEqual(
      rows[0].tasks.map((task) => task.title),
      ["Alpha custom", "Beta custom"]
    );
  });

  it("builds timemap usage rows from scheduled instances", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(Date.UTC(2026, 0, 5, 12, 0, 0));
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };
    try {
      const timeMaps = [
        {
          id: "tm-1",
          name: "Focus",
          color: "#22c55e",
          rules: [{ day: 1, startTime: "09:00", endTime: "11:00" }]
        }
      ];
      const tasks = [
        {
          id: "t1",
          scheduleStatus: "scheduled",
          scheduledInstances: [
            {
              start: "2026-01-05T09:00:00",
              end: "2026-01-05T10:00:00",
              timeMapId: "tm-1"
            }
          ]
        }
      ];
      const settings = { schedulingHorizonDays: 1 };

      const rows = getTimeMapUsageRows(tasks, timeMaps, settings);

      assert.strictEqual(rows.length, 1);
      assert.strictEqual(rows[0].id, "tm-1");
      assert.strictEqual(rows[0].scheduledMinutes, 60);
      assert.strictEqual(rows[0].capacityMinutes, 120);
      assert.strictEqual(rows[0].percent, 50);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("includes assigned tasks for each timemap", () => {
    const timeMaps = [
      { id: "tm-a", name: "A", rules: [] },
      { id: "tm-b", name: "B", rules: [] }
    ];
    const tasks = [
      {
        id: "task-1",
        title: "Alpha",
        priority: 2,
        timeMapIds: ["tm-a", "tm-a"]
      },
      {
        id: "task-2",
        title: "Beta",
        priority: 5,
        timeMapIds: ["tm-a", "tm-b"],
        timeMapOverrides: {
          "tm-b": { rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }] }
        }
      },
      {
        id: "task-2-complete",
        title: "Completed task",
        timeMapIds: ["tm-a"],
        completed: true,
        scheduleStatus: "completed"
      },
      {
        id: "task-3",
        title: "Gamma child",
        subtaskParentId: "task-1",
        timeMapIds: ["tm-a"]
      }
    ];

    const rows = getTimeMapUsageRows(tasks, timeMaps, { schedulingHorizonDays: 1 });
    const rowA = rows.find((row) => row.id === "tm-a");
    const rowB = rows.find((row) => row.id === "tm-b");

    assert.ok(rowA);
    assert.ok(rowB);
    assert.strictEqual(rowA.assignedTaskCount, 2);
    assert.deepStrictEqual(
      rowA.assignedTasks.map((task) => task.title),
      ["Beta", "Alpha"]
    );
    assert.deepStrictEqual(
      rowA.assignedTasks.map((task) => task.priority),
      [5, 2]
    );
    assert.strictEqual(rowB.assignedTaskCount, 1);
    assert.deepStrictEqual(
      rowB.assignedTasks.map((task) => task.title),
      ["Beta"]
    );
    assert.deepStrictEqual(
      rowA.assignedTasks.map((task) => task.hasTimeMapOverride),
      [false, false]
    );
    assert.deepStrictEqual(
      rowB.assignedTasks.map((task) => task.hasTimeMapOverride),
      [true]
    );
  });

  it("merges interval totals across overlapping and disjoint ranges", () => {
    const total = sumIntervalsMinutes([
      [0, 30 * 60 * 1000],
      [15 * 60 * 1000, 45 * 60 * 1000],
      [60 * 60 * 1000, 90 * 60 * 1000]
    ]);
    assert.strictEqual(total, 75);
  });

  it("adds external calendar minutes to timemap usage", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(Date.UTC(2026, 0, 5, 12, 0, 0));
    const previousExternalRange = state.calendarExternalRange;
    const previousExternalEvents = state.calendarExternalEvents;
    const previousExternalKey = state.calendarExternalRangeKey;
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };
    try {
      const scheduledStart = new OriginalDate("2026-01-05T09:00:00");
      const scheduledEnd = new OriginalDate("2026-01-05T10:00:00");
      const ruleDay = scheduledStart.getDay();
      const timeMaps = [
        {
          id: "tm-1",
          name: "Focus",
          rules: [
            { day: ruleDay, startTime: "09:00", endTime: "11:00" },
            { day: ruleDay, startTime: "11:00", endTime: "10:00" }
          ]
        }
      ];
      const tasks = [
        {
          id: "t1",
          scheduleStatus: "scheduled",
          scheduledInstances: [
            {
              start: scheduledStart.toISOString(),
              end: scheduledEnd.toISOString(),
              timeMapId: "tm-1"
            }
          ]
        }
      ];
      const rangeStart = new OriginalDate(scheduledStart);
      rangeStart.setHours(0, 0, 0, 0);
      const rangeEnd = new OriginalDate(rangeStart);
      rangeEnd.setDate(rangeEnd.getDate() + 1);
      const bufferedRange = buildBufferedRange({
        start: rangeStart,
        end: rangeEnd,
        days: 1
      });
      state.calendarExternalRange = bufferedRange;
      state.calendarExternalRangeKey = buildRangeKey(
        bufferedRange,
        "report",
        state.settingsCache.googleCalendarIds
      );
      state.calendarExternalEvents = [
        {
          start: new OriginalDate(scheduledStart.getTime() + 30 * 60 * 1000),
          end: new OriginalDate(scheduledEnd),
          source: "external"
        },
        {
          start: new OriginalDate(2026, 0, 5, 12, 0, 0),
          end: new OriginalDate(2026, 0, 5, 12, 30, 0),
          source: "external"
        },
        {
          start: new OriginalDate("bad"),
          end: new OriginalDate("bad"),
          source: "external"
        }
      ];
      const settings = { schedulingHorizonDays: 1 };

      const rows = getTimeMapUsageRows(tasks, timeMaps, settings);

      assert.strictEqual(rows[0].scheduledMinutes, 60);
      assert.strictEqual(rows[0].capacityMinutes, 120);
    } finally {
      global.Date = OriginalDate;
      state.calendarExternalRange = previousExternalRange;
      state.calendarExternalEvents = previousExternalEvents;
      state.calendarExternalRangeKey = previousExternalKey;
    }
  });

  it("ignores external events that do not overlap timemap availability", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 0, 5, 12, 0, 0);
    const previousExternalRange = state.calendarExternalRange;
    const previousExternalEvents = state.calendarExternalEvents;
    const previousExternalKey = state.calendarExternalRangeKey;
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };
    try {
      const ruleDay = new OriginalDate(2026, 0, 5).getDay();
      const nextRuleDay = (ruleDay + 1) % 7;
      const timeMaps = [
        {
          id: "tm-2",
          name: "Bounds",
          rules: [
            { day: ruleDay, startTime: "09:00", endTime: "10:00" },
            { day: nextRuleDay, startTime: "09:00", endTime: "10:00" }
          ]
        }
      ];
      const baseRange = {
        start: new OriginalDate(2026, 0, 5, 0, 0, 0),
        end: new OriginalDate(2026, 0, 6, 0, 0, 0),
        days: 1
      };
      const bufferedRange = buildBufferedRange(baseRange);
      state.calendarExternalRange = bufferedRange;
      state.calendarExternalRangeKey = buildRangeKey(
        bufferedRange,
        "report",
        state.settingsCache.googleCalendarIds
      );
      state.calendarExternalEvents = [
        {
          start: new OriginalDate(2026, 0, 5, 10, 0, 0),
          end: new OriginalDate(2026, 0, 5, 9, 0, 0),
          source: "external"
        },
        {
          start: new OriginalDate(2026, 0, 5, 23, 0, 0),
          end: new OriginalDate(2026, 0, 6, 0, 0, 0),
          source: "external"
        }
      ];
      const settings = { schedulingHorizonDays: 1 };

      const rows = getTimeMapUsageRows([], timeMaps, settings);

      assert.strictEqual(rows[0].scheduledMinutes, 0);
      assert.strictEqual(rows[0].capacityMinutes, 120);
    } finally {
      global.Date = OriginalDate;
      state.calendarExternalRange = previousExternalRange;
      state.calendarExternalEvents = previousExternalEvents;
      state.calendarExternalRangeKey = previousExternalKey;
    }
  });

  it("ignores invalid timemap rules and instances", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(Date.UTC(2026, 0, 5, 12, 0, 0));
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };
    try {
      const timeMaps = [
        {
          id: "tm-bad",
          name: "Bad rules",
          rules: [{ day: "nope", startTime: "bad", endTime: "bad" }]
        }
      ];
      const tasks = [
        {
          id: "t13",
          scheduleStatus: "scheduled",
          scheduledInstances: [
            { start: "bad", end: "bad", timeMapId: "tm-bad" },
            { start: "2026-01-05T09:00:00.000Z", end: "2026-01-05T09:00:00.000Z", timeMapId: "tm-bad" },
            { start: "2026-01-05T09:00:00.000Z", end: "2026-01-05T10:00:00.000Z", timeMapId: "" }
          ]
        }
      ];
      const settings = { schedulingHorizonDays: 1 };

      const rows = getTimeMapUsageRows(tasks, timeMaps, settings);

      assert.strictEqual(rows[0].scheduledMinutes, 0);
      assert.strictEqual(rows[0].capacityMinutes, 0);
      assert.strictEqual(rows[0].percent, 0);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("ranks oversubscribed timemaps ahead of empty ones", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(Date.UTC(2026, 0, 5, 12, 0, 0));
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };
    try {
      const timeMaps = [
        { id: "tm-empty", name: "Empty", rules: [] },
        {
          id: "tm-over",
          name: "Overbooked",
          color: "#f97316",
          rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }]
        }
      ];
      const tasks = [
        {
          id: "t12",
          scheduleStatus: "scheduled",
          scheduledInstances: [
            {
              start: "2026-01-05T09:00:00.000Z",
              end: "2026-01-05T11:00:00.000Z",
              timeMapId: "tm-over"
            }
          ]
        }
      ];
      const settings = { schedulingHorizonDays: 1 };

      const rows = getTimeMapUsageRows(tasks, timeMaps, settings);

      assert.strictEqual(rows[0].id, "tm-over");
      assert.strictEqual(rows[0].isOverSubscribed, true);
      assert.strictEqual(rows[1].id, "tm-empty");
      assert.strictEqual(rows[1].capacityMinutes, 0);
      assert.strictEqual(rows[1].percent, 0);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("computes unique availability across overlapping timemaps", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 0, 5, 12, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };
    try {
      const ruleDay = new OriginalDate(2026, 0, 5).getDay();
      const timeMaps = [
        { id: "tm-a", name: "A", rules: [{ day: ruleDay, startTime: "07:00", endTime: "11:00" }] },
        { id: "tm-b", name: "B", rules: [{ day: ruleDay, startTime: "09:00", endTime: "13:00" }] }
      ];
      const settings = { schedulingHorizonDays: 1 };

      const rows = getTimeMapUsageRows([], timeMaps, settings);
      const horizonStart = new OriginalDate(fixedNow.getTime());
      horizonStart.setHours(0, 0, 0, 0);
      const horizonEnd = new OriginalDate(horizonStart);
      horizonEnd.setDate(horizonEnd.getDate() + 1);
      const uniqueMinutes = getUniqueAvailabilityMinutes(
        timeMaps,
        horizonStart,
        horizonEnd
      );

      assert.strictEqual(rows.length, 2);
      assert.strictEqual(uniqueMinutes, 360);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("includes ignored tasks when they have missed counts", () => {
    const rows = getMissedTaskRows(
      [
        {
          id: "ignored-1",
          title: "Ignored task",
          scheduleStatus: "ignored",
          missedCount: 2,
          expectedCount: 0,
          missedLastRun: 0
        }
      ],
      {}
    );
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "ignored-1");
  });

  it("excludes sequential-single subtasks that are not next in line", () => {
    const rows = getMissedTaskRows(
      [
        { id: "parent", subtaskScheduleMode: "sequential-single" },
        {
          id: "child-1",
          subtaskParentId: "parent",
          order: 1,
          completed: false,
          scheduleStatus: "unscheduled",
          missedCount: 1
        },
        {
          id: "child-2",
          subtaskParentId: "parent",
          order: 2,
          completed: false,
          scheduleStatus: "unscheduled",
          missedCount: 2
        }
      ],
      {}
    );
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "child-1");
  });

  it("excludes completed earlier sequential-single repeat children from report rows", () => {
    const now = new Date(2026, 3, 11, 12, 0, 0, 0);
    const rows = getMissedTaskRows(
      [
        {
          id: "parent",
          title: "Washing clothes tasks",
          subtaskScheduleMode: "sequential-single",
          repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0),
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
          subtaskParentId: "parent",
          order: 1,
          scheduleStatus: "scheduled",
          repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0),
          completedOccurrences: ["2026-04-11"],
          repeat: {
            type: "custom",
            unit: "day",
            interval: 7,
            dayMode: "completion"
          },
          scheduledInstances: []
        },
        {
          id: "fold",
          title: "Fold clothes",
          subtaskParentId: "parent",
          order: 2,
          scheduleStatus: "scheduled",
          repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0),
          completedOccurrences: [],
          repeat: {
            type: "custom",
            unit: "day",
            interval: 7,
            dayMode: "completion"
          },
          scheduledInstances: [
            {
              start: new Date(2026, 3, 11, 18, 15, 0, 0).toISOString(),
              end: new Date(2026, 3, 11, 18, 45, 0, 0).toISOString(),
              occurrenceId: "fold-2026-04-11"
            }
          ]
        }
      ],
      {},
      now
    );

    assert.deepStrictEqual(rows, []);
  });

  it("uses fallback labels for unknown section/subsection ids", () => {
    const rows = getMissedTaskRows(
      [
        {
          id: "unknown-labels",
          title: "Task",
          scheduleStatus: "unscheduled",
          missedCount: 1,
          section: "missing-section",
          subsection: "missing-subsection"
        }
      ],
      { sections: [], subsections: {} }
    );
    assert.strictEqual(rows[0].sectionLabel, "Untitled section");
    assert.strictEqual(rows[0].subsectionLabel, "Untitled subsection");
  });
});
