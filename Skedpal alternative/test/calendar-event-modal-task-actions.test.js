import "fake-indexeddb/auto.js";
import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

global.document = {
  getElementById: () => null,
  querySelectorAll: () => []
};

const { DB_NAME, TASK_STATUS_COMPLETED, TASK_STATUS_UNSCHEDULED } =
  await import("../src/constants.js");
const { getAllTasks, saveTask } = await import("../src/data/db.js");
const {
  resetTaskCompletionSoundContext
} = await import("../src/ui/task-completion-sound.js");

function createAudioLog() {
  return {
    starts: [],
    stops: [],
    resumeCalls: 0
  };
}

function clearDb(dbName) {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

function installWindowStub() {
  const dispatched = [];
  const audioLog = createAudioLog();
  global.window = {
    dispatchEvent: (event) => {
      dispatched.push(event);
      return true;
    },
    AudioContext: class {
      constructor() {
        this.state = "running";
        this.currentTime = 0;
        this.destination = {};
      }

      createOscillator() {
        return {
          type: "sine",
          frequency: {
            setValueAtTime: () => {},
            exponentialRampToValueAtTime: () => {}
          },
          connect: () => {},
          disconnect: () => {},
          start: (time) => {
            audioLog.starts.push(time);
          },
          stop: (time) => {
            audioLog.stops.push(time);
          }
        };
      }

      createGain() {
        return {
          gain: {
            setValueAtTime: () => {},
            exponentialRampToValueAtTime: () => {}
          },
          connect: () => {},
          disconnect: () => {}
        };
      }

      async resume() {
        audioLog.resumeCalls += 1;
      }

      close() {
        return Promise.resolve();
      }
    }
  };
  global.Event = class Event {
    constructor(type) {
      this.type = type;
    }
  };
  return { dispatched, audioLog };
}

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
  timeMapId,
  start,
  end,
  occurrenceId,
  pinned = false
}) {
  return {
    id,
    title,
    priority,
    timeMapIds: timeMapId ? [timeMapId] : [],
    scheduleStatus: "scheduled",
    scheduledInstances: [
      {
        start: start.toISOString(),
        end: end.toISOString(),
        timeMapId: timeMapId || "",
        occurrenceId,
        pinned
      }
    ]
  };
}

describe("calendar event modal task actions", () => {
  let actions = null;
  let dispatchedEvents = null;
  let audioLog = null;

  beforeEach(async () => {
    await clearDb(DB_NAME);
    resetTaskCompletionSoundContext();
    ({ dispatched: dispatchedEvents, audioLog } = installWindowStub());
    delete global.chrome;
    actions = await import("../src/ui/calendar-event-modal-task-actions.js");
  });

  afterEach(() => {
    resetTaskCompletionSoundContext();
  });

  it("returns early when toggling completion without a task", async () => {
    await actions.toggleTaskCompletionFallback(null);

    const saved = await getAllTasks();
    assert.strictEqual(saved.find((task) => task.id === "missing-task"), undefined);
    assert.deepStrictEqual(dispatchedEvents, []);
  });

  it("toggles a task complete and emits an update event", async () => {
    await actions.toggleTaskCompletionFallback({
      id: "task-1",
      title: "Prep",
      completed: false
    });

    const saved = await getAllTasks();
    const task = saved.find((entry) => entry.id === "task-1");
    assert.ok(task);
    assert.strictEqual(task.completed, true);
    assert.strictEqual(task.scheduleStatus, TASK_STATUS_COMPLETED);
    assert.ok(task.completedAt);
    assert.strictEqual(dispatchedEvents[0]?.type, "skedpal:tasks-updated");
    assert.ok(audioLog.starts.length > 0);
  });

  it("does not complete a task with outstanding checklist items", async () => {
    await actions.toggleTaskCompletionFallback({
      id: "task-checklist",
      title: "Prep",
      completed: false,
      notes: "[ ] Milk\n[x] Prune juice"
    });

    assert.strictEqual((await getAllTasks()).find((task) => task.id === "task-checklist"), undefined);
    assert.deepStrictEqual(dispatchedEvents, []);
  });

  it("toggles a completed task back to unscheduled", async () => {
    await actions.toggleTaskCompletionFallback({
      id: "task-2",
      title: "Prep",
      completed: true,
      completedAt: new Date("2026-04-10T12:00:00.000Z").toISOString(),
      scheduleStatus: TASK_STATUS_COMPLETED
    });

    const saved = await getAllTasks();
    const task = saved.find((entry) => entry.id === "task-2");
    assert.ok(task);
    assert.strictEqual(task.completed, false);
    assert.strictEqual(task.completedAt, null);
    assert.strictEqual(task.scheduleStatus, TASK_STATUS_UNSCHEDULED);
    assert.strictEqual(audioLog.starts.length, 0);
  });

  it("returns null when deferring without a task", async () => {
    const updated = await actions.deferTaskToDate(null, "2026-04-20");

    assert.strictEqual(updated, null);
    assert.strictEqual((await getAllTasks()).find((task) => task.id === "missing-task"), undefined);
  });

  it("defers a task to the selected local date and clears scheduling fields", async () => {
    const updated = await actions.deferTaskToDate(
      {
        id: "task-3",
        title: "Prep",
        scheduleStatus: "scheduled",
        scheduledStart: "2026-04-11T16:00:00.000Z",
        scheduledEnd: "2026-04-11T17:00:00.000Z",
        scheduledTimeMapId: "tm-1",
        scheduledInstances: [{ start: "2026-04-11T16:00:00.000Z", end: "2026-04-11T17:00:00.000Z" }]
      },
      "2026-04-20"
    );

    assert.ok(updated);
    assert.strictEqual(updated.scheduleStatus, TASK_STATUS_UNSCHEDULED);
    assert.strictEqual(updated.startFrom, new Date(2026, 3, 20, 0, 0, 0, 0).toISOString());
    assert.strictEqual(updated.scheduledStart, null);
    assert.strictEqual(updated.scheduledEnd, null);
    assert.strictEqual(updated.scheduledTimeMapId, null);
    assert.deepStrictEqual(updated.scheduledInstances, []);

    const saved = await getAllTasks();
    const task = saved.find((entry) => entry.id === "task-3");
    assert.ok(task);
    assert.strictEqual(task.startFrom, updated.startFrom);
    assert.strictEqual(dispatchedEvents[0]?.type, "skedpal:tasks-updated");
  });

  it("defers a task to the selected date-time and clears scheduling fields", async () => {
    const target = new Date(2026, 3, 20, 15, 30, 0, 0).toISOString();
    const updated = await actions.deferTaskToDate(
      {
        id: "task-3-hours",
        title: "Prep with timestamp",
        scheduleStatus: "scheduled",
        scheduledStart: "2026-04-11T16:00:00.000Z",
        scheduledEnd: "2026-04-11T17:00:00.000Z",
        scheduledTimeMapId: "tm-1",
        scheduledInstances: [{ start: "2026-04-11T16:00:00.000Z", end: "2026-04-11T17:00:00.000Z" }]
      },
      target
    );

    assert.ok(updated);
    assert.strictEqual(updated.scheduleStatus, TASK_STATUS_UNSCHEDULED);
    assert.strictEqual(updated.startFrom, target);
    assert.strictEqual(updated.scheduledStart, null);
    assert.strictEqual(updated.scheduledEnd, null);
    assert.deepStrictEqual(updated.scheduledInstances, []);
  });

  it("sorts the deferred task container by priority after moving a task to the future", async () => {
    const section = "section-personal";
    const subsection = "cleaning";
    await saveTask({
      id: "current-low",
      title: "Current low",
      section,
      subsection,
      priority: 1,
      order: 3
    });
    await saveTask({
      id: "future-low",
      title: "Future low",
      section,
      subsection,
      startFrom: new Date(2099, 0, 1, 0, 0, 0, 0).toISOString(),
      priority: 2,
      order: 1
    });

    const updated = await actions.deferTaskToDate(
      {
        id: "future-high",
        title: "Future high",
        section,
        subsection,
        priority: 5,
        order: 2,
        scheduleStatus: "scheduled",
        scheduledStart: "2026-04-11T16:00:00.000Z",
        scheduledEnd: "2026-04-11T17:00:00.000Z",
        scheduledTimeMapId: "tm-1",
        scheduledInstances: [{ start: "2026-04-11T16:00:00.000Z", end: "2026-04-11T17:00:00.000Z" }]
      },
      "2099-01-02"
    );

    const savedById = new Map((await getAllTasks()).map((task) => [task.id, task]));
    assert.strictEqual(savedById.get("current-low").order, 1);
    assert.strictEqual(savedById.get("future-high").order, 2);
    assert.strictEqual(savedById.get("future-low").order, 3);
    assert.strictEqual(updated.order, 2);
    assert.strictEqual(dispatchedEvents[0]?.type, "skedpal:tasks-updated");
  });

  it("uses the defer path when the chosen date is on or after the scheduled day", async () => {
    const result = await actions.deferScheduledTaskToDate({
      task: {
        id: "task-defer-later",
        title: "Prep",
        scheduleStatus: "scheduled",
        scheduledStart: "2026-04-13T17:00:00.000Z",
        scheduledEnd: "2026-04-13T18:00:00.000Z",
        scheduledTimeMapId: "tm-1",
        scheduledInstances: [
          {
            start: "2026-04-13T17:00:00.000Z",
            end: "2026-04-13T18:00:00.000Z",
            timeMapId: "tm-1",
            occurrenceId: "occ-later"
          }
        ]
      },
      eventMeta: {
        taskId: "task-defer-later",
        occurrenceId: "occ-later",
        timeMapId: "tm-1",
        start: new Date(2026, 3, 13, 10, 0, 0, 0),
        end: new Date(2026, 3, 13, 11, 0, 0, 0)
      },
      dateValue: "2026-04-15",
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [],
      externalEvents: []
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.mode, "defer");
    assert.strictEqual(result.updated.scheduleStatus, TASK_STATUS_UNSCHEDULED);
    assert.deepStrictEqual(result.updated.scheduledInstances, []);
  });

  it("uses the pin path when deferring to a day before the scheduled day", async () => {
    const task = {
      id: "task-defer-earlier",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 3, 13, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 3, 13, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-earlier",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-defer-earlier",
      occurrenceId: "occ-earlier",
      timeMapId: "tm-1",
      start: new Date(2026, 3, 13, 10, 0, 0, 0),
      end: new Date(2026, 3, 13, 11, 0, 0, 0)
    };

    const result = await actions.deferScheduledTaskToDate({
      task,
      eventMeta,
      dateValue: "2026-04-11",
      timeMaps: [buildTimeMap("tm-1", 6, "09:00", "12:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 3, 10, 9, 0, 0, 0)
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.mode, "pin");
    assert.strictEqual(result.updated.scheduledInstances[0].pinned, true);
    assert.strictEqual(
      result.updated.scheduledInstances[0].start,
      new Date(2026, 3, 11, 10, 0, 0, 0).toISOString()
    );
  });

  it("pins a backup-like repeating task into the best remaining slot on today", async () => {
    const timeMapId = "tm-evening";
    const task = {
      id: "vacuum-and-mop",
      title: "Vacuum and mop",
      durationMin: 30,
      minBlockMin: 30,
      priority: 3,
      timeMapIds: [timeMapId],
      repeat: {
        type: "custom",
        unit: "day",
        interval: 4,
        dayMode: "completion"
      },
      repeatAnchor: new Date(2026, 3, 11, 0, 0, 0, 0).toISOString(),
      completedOccurrences: [
        "2026-04-11T06:59:59.999Z",
        "2026-04-13T06:59:59.999Z"
      ],
      scheduleStatus: "scheduled",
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
        timeMapId,
        start: new Date(2026, 3, 15, 17, 0, 0, 0),
        end: new Date(2026, 3, 15, 17, 30, 0, 0),
        occurrenceId: "water-change-2026-04-15"
      }),
      buildScheduledTask({
        id: "cut-nails",
        title: "Cut nails",
        timeMapId,
        start: new Date(2026, 3, 15, 17, 30, 0, 0),
        end: new Date(2026, 3, 15, 18, 0, 0, 0),
        occurrenceId: "cut-nails-2026-04-15"
      }),
      buildScheduledTask({
        id: "clean-cabinet-1",
        title: "Clean cabinet 1",
        priority: 2,
        timeMapId,
        start: new Date(2026, 3, 15, 18, 30, 0, 0),
        end: new Date(2026, 3, 15, 19, 0, 0, 0),
        occurrenceId: "clean-cabinet-1-2026-04-15"
      }),
      buildScheduledTask({
        id: "clean-cabinet-2",
        title: "Clean cabinet 2",
        timeMapId,
        start: new Date(2026, 3, 15, 19, 0, 0, 0),
        end: new Date(2026, 3, 15, 19, 30, 0, 0),
        occurrenceId: "clean-cabinet-2-2026-04-15"
      })
    ];

    const result = await actions.deferScheduledTaskToDate({
      task,
      eventMeta,
      dateValue: "2026-04-15",
      timeMaps: [buildTimeMap(timeMapId, 3, "17:00", "23:00")],
      tasks,
      externalEvents: [],
      now: new Date(2026, 3, 15, 16, 30, 0, 0)
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.mode, "pin");
    assert.strictEqual(result.updated.scheduledInstances[0].pinned, true);
    assert.strictEqual(
      result.updated.scheduledInstances[0].start,
      new Date(2026, 3, 15, 18, 0, 0, 0).toISOString()
    );
    assert.strictEqual(
      result.updated.scheduledInstances[0].end,
      new Date(2026, 3, 15, 18, 30, 0, 0).toISOString()
    );
  });

  it("returns false when pinning without a valid task, event, or date", async () => {
    const task = { id: "task-4", title: "Prep" };
    const eventMeta = {
      taskId: "task-4",
      start: new Date(2026, 3, 11, 9, 0, 0, 0),
      end: new Date(2026, 3, 11, 10, 0, 0, 0)
    };

    const result = await actions.pinTaskOccurrenceToDate({
      task,
      eventMeta,
      dateValue: "not-a-date",
      timeMaps: [],
      tasks: [],
      externalEvents: []
    });

    assert.deepStrictEqual(result, { ok: false, updated: null });
    assert.strictEqual((await getAllTasks()).find((entry) => entry.id === "task-4"), undefined);
  });

  it("returns false when no valid pin slot exists on the selected date", async () => {
    const task = {
      id: "task-5",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 3, 11, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 3, 11, 11, 30, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1"
        }
      ]
    };
    const eventMeta = {
      taskId: "task-5",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 3, 11, 10, 0, 0, 0),
      end: new Date(2026, 3, 11, 11, 30, 0, 0)
    };

    const result = await actions.pinTaskOccurrenceToDate({
      task,
      eventMeta,
      dateValue: "2026-04-20",
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "10:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 3, 12, 9, 0, 0, 0)
    });

    assert.deepStrictEqual(result, { ok: false, updated: null });
    assert.strictEqual((await getAllTasks()).find((entry) => entry.id === "task-5"), undefined);
    assert.deepStrictEqual(dispatchedEvents, []);
  });

  it("pins a task occurrence to the best slot on the selected date and persists it", async () => {
    const task = {
      id: "task-6",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 3, 11, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 3, 11, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const otherTask = {
      id: "task-7",
      title: "Busy",
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 3, 20, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 3, 20, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-2"
        }
      ]
    };
    const eventMeta = {
      taskId: "task-6",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 3, 11, 10, 0, 0, 0),
      end: new Date(2026, 3, 11, 11, 0, 0, 0)
    };

    const result = await actions.pinTaskOccurrenceToDate({
      task,
      eventMeta,
      dateValue: "2026-04-20",
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task, otherTask],
      externalEvents: [],
      now: new Date(2026, 3, 12, 9, 0, 0, 0)
    });

    assert.strictEqual(result.ok, true);
    assert.ok(result.updated);
    assert.strictEqual(result.updated.scheduledInstances[0].pinned, true);
    assert.strictEqual(
      result.updated.scheduledInstances[0].start,
      new Date(2026, 3, 20, 10, 0, 0, 0).toISOString()
    );

    const saved = await getAllTasks();
    const pinnedTask = saved.find((entry) => entry.id === "task-6");
    assert.ok(pinnedTask);
    assert.strictEqual(
      pinnedTask.scheduledInstances[0].start,
      result.updated.scheduledInstances[0].start
    );
    assert.strictEqual(dispatchedEvents[0]?.type, "skedpal:tasks-updated");
  });

  it("requests a background reschedule after pinning when the runtime is available", async () => {
    let sentMessage = null;
    global.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (message, callback) => {
          sentMessage = message;
          callback({ ok: true });
        }
      }
    };
    const task = {
      id: "task-8",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 3, 11, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 3, 11, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-8",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 3, 11, 10, 0, 0, 0),
      end: new Date(2026, 3, 11, 11, 0, 0, 0)
    };

    const result = await actions.pinTaskOccurrenceToDate({
      task,
      eventMeta,
      dateValue: "2026-04-20",
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 3, 12, 9, 0, 0, 0)
    });

    assert.deepStrictEqual(sentMessage, { type: "reschedule" });
    assert.strictEqual(result.tasks, undefined);
    assert.strictEqual(result.updated.id, "task-8");
  });

  it("keeps the pinned task when background reschedule reports a runtime error", async () => {
    global.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_message, callback) => {
          global.chrome.runtime.lastError = { message: "scheduler unavailable" };
          callback(null);
          global.chrome.runtime.lastError = null;
        }
      }
    };
    const task = {
      id: "task-9",
      title: "Prep",
      timeMapIds: ["tm-1"],
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 3, 11, 10, 0, 0, 0).toISOString(),
          end: new Date(2026, 3, 11, 11, 0, 0, 0).toISOString(),
          timeMapId: "tm-1",
          occurrenceId: "occ-1",
          pinned: false
        }
      ]
    };
    const eventMeta = {
      taskId: "task-9",
      occurrenceId: "occ-1",
      timeMapId: "tm-1",
      start: new Date(2026, 3, 11, 10, 0, 0, 0),
      end: new Date(2026, 3, 11, 11, 0, 0, 0)
    };

    const result = await actions.pinTaskOccurrenceToDate({
      task,
      eventMeta,
      dateValue: "2026-04-20",
      timeMaps: [buildTimeMap("tm-1", 1, "09:00", "12:00")],
      tasks: [task],
      externalEvents: [],
      now: new Date(2026, 3, 12, 9, 0, 0, 0)
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.tasks, undefined);
    assert.strictEqual(result.updated.id, "task-9");
    assert.strictEqual(result.updated.scheduledInstances[0].pinned, true);
  });
});
