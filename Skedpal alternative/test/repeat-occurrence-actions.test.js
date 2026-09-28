import assert from "assert";
import { beforeEach, describe, it } from "mocha";

import {
  handleRepeatOccurrenceCompleteAction,
  handleRepeatOccurrenceMoveAction,
  handleRepeatOccurrenceRemoveAction,
  queueRepeatOccurrenceReschedule,
  resetQueuedRepeatOccurrenceRescheduleForTest
} from "../src/ui/tasks/repeat-occurrence-actions.js";

describe("repeat occurrence actions", () => {
  beforeEach(() => {
    resetQueuedRepeatOccurrenceRescheduleForTest();
  });

  it("returns early when completion input is missing or the task cannot be found", async () => {
    const callOrder = [];

    await handleRepeatOccurrenceCompleteAction({
      taskId: "",
      occurrenceIso: "",
      tasksCache: [],
      saveTask: async () => {
        callOrder.push("save");
      },
      requestBackgroundReschedule: async () => {
        callOrder.push("reschedule");
      },
      loadTasks: async () => {
        callOrder.push("load");
      },
      closeRepeatCompleteModal: () => {
        callOrder.push("close");
      },
      showUndoBanner: () => {
        callOrder.push("undo");
      }
    });

    await handleRepeatOccurrenceCompleteAction({
      taskId: "missing",
      occurrenceIso: "2026-04-10T23:59:59.999Z",
      tasksCache: [],
      saveTask: async () => {
        callOrder.push("save");
      },
      requestBackgroundReschedule: async () => {
        callOrder.push("reschedule");
      },
      loadTasks: async () => {
        callOrder.push("load");
      },
      closeRepeatCompleteModal: () => {
        callOrder.push("close");
      },
      showUndoBanner: () => {
        callOrder.push("undo");
      }
    });

    assert.deepStrictEqual(callOrder, []);
  });

  it("closes without saving when the occurrence is already completed", async () => {
    const callOrder = [];

    await handleRepeatOccurrenceCompleteAction({
      taskId: "task-repeat",
      occurrenceIso: "2026-04-10T23:59:59.999Z",
      tasksCache: [
        {
          id: "task-repeat",
          title: "Repeat task",
          repeat: { type: "custom", unit: "day", interval: 1 },
          completedOccurrences: [
            {
              occurrenceDate: "2026-04-10T23:59:59.999Z",
              completedAt: "2026-04-10T19:00:00.000Z"
            }
          ]
        }
      ],
      saveTask: async () => {
        callOrder.push("save");
      },
      requestBackgroundReschedule: async () => {
        callOrder.push("reschedule");
      },
      loadTasks: async () => {
        callOrder.push("load");
      },
      closeRepeatCompleteModal: () => {
        callOrder.push("close");
      },
      showUndoBanner: () => {
        callOrder.push("undo");
      }
    });

    assert.deepStrictEqual(callOrder, ["close"]);
  });

  it("removes a completed occurrence without auto-rescheduling", async () => {
    const callOrder = [];

    await handleRepeatOccurrenceRemoveAction({
      taskId: "task-repeat",
      occurrenceIso: "2026-04-10T23:59:59.999Z",
      tasksCache: [
        {
          id: "task-repeat",
          title: "Repeat task",
          repeat: { type: "custom", unit: "day", interval: 1 },
          completedOccurrences: ["2026-04-10T23:59:59.999Z"]
        }
      ],
      saveTask: async () => {
        callOrder.push("save");
      },
      requestBackgroundReschedule: async () => {
        callOrder.push("reschedule");
      },
      loadTasks: async () => {
        callOrder.push("load");
      },
      showUndoBanner: () => {
        callOrder.push("undo");
      }
    });

    assert.deepStrictEqual(callOrder, ["save", "load", "undo"]);
  });

  it("removes immediately without rescheduling for non-repeating tasks and supports undo", async () => {
    const callOrder = [];
    let undoHandler = null;

    await handleRepeatOccurrenceRemoveAction({
      taskId: "task-once",
      occurrenceIso: "2026-04-10T23:59:59.999Z",
      tasksCache: [
        {
          id: "task-once",
          title: "One-time task",
          completedOccurrences: ["2026-04-10T23:59:59.999Z"],
          scheduleStatus: ""
        }
      ],
      saveTask: async (payload) => {
        callOrder.push(`save:${payload.scheduleStatus}:${payload.completedOccurrences.length}`);
      },
      requestBackgroundReschedule: async () => {
        callOrder.push("reschedule");
      },
      loadTasks: async () => {
        callOrder.push("load");
      },
      showUndoBanner: (_message, handler) => {
        callOrder.push("undo");
        undoHandler = handler;
      }
    });

    assert.deepStrictEqual(callOrder, [
      "save:unscheduled:0",
      "load",
      "undo"
    ]);

    await undoHandler?.();

    assert.deepStrictEqual(callOrder, [
      "save:unscheduled:0",
      "load",
      "undo",
      "save::1",
      "load"
    ]);
  });

  it("adds a completed occurrence and refreshes its schedule", async () => {
    const OriginalDate = Date;
    const originalSetTimeout = global.setTimeout;
    const fixedNow = new OriginalDate("2026-04-10T19:45:00.000Z");
    const callOrder = [];
    let undoHandler = null;
    let bannerMessage = "";
    let activityMessage = "";
    let savedPayload = null;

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
      global.setTimeout = undefined;
      await handleRepeatOccurrenceCompleteAction({
        taskId: "task-repeat",
        occurrenceIso: "2026-04-10T23:59:59.999Z",
        tasksCache: [
          {
            id: "task-repeat",
            title: "Repeat task",
            streakEnabled: true,
            repeat: { type: "custom", unit: "day", interval: 1 },
            repeatAnchor: "2026-04-09T08:00:00.000Z",
            completedOccurrences: ["2026-04-09"]
          }
        ],
        saveTask: async (payload) => {
          callOrder.push("save");
          savedPayload = payload;
        },
        requestBackgroundReschedule: async () => {
          callOrder.push("reschedule");
        },
        loadTasks: async () => {
          callOrder.push("load");
        },
        closeRepeatCompleteModal: () => {
          callOrder.push("close");
        },
        showUndoBanner: (message, handler, options = {}) => {
          callOrder.push("undo");
          bannerMessage = message;
          activityMessage = options.activityMessage;
          undoHandler = handler;
        }
      });

      await new Promise((resolve) => originalSetTimeout(resolve, 0));

      assert.deepStrictEqual(callOrder, ["save", "load", "close", "undo", "reschedule", "load"]);
      assert.strictEqual(bannerMessage, "1 completion added");
      assert.strictEqual(activityMessage, 'Added completion for "Repeat task".');
      assert.deepStrictEqual(savedPayload.completedOccurrences[1], {
        occurrenceDate: "2026-04-10T23:59:59.999Z",
        completedAt: "2026-04-10T19:45:00.000Z"
      });

      await undoHandler?.();

      assert.deepStrictEqual(callOrder, [
        "save",
        "load",
        "close",
        "undo",
        "reschedule",
        "load",
        "save",
        "load"
      ]);
    } finally {
      global.Date = OriginalDate;
      global.setTimeout = originalSetTimeout;
    }
  });

  it("retains the unscheduled duration when a calendar block is partially completed", async () => {
    let savedPayload = null;
    let bannerMessage = "";
    await handleRepeatOccurrenceCompleteAction({
      taskId: "task-repeat-partial",
      occurrenceIso: "2026-04-10T23:59:59.999Z",
      occurrenceId: "task-repeat-partial-2026-04-10",
      completedDurationMin: 30,
      tasksCache: [{
        id: "task-repeat-partial",
        title: "Repeat task",
        durationMin: 60,
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: []
      }],
      saveTask: async (payload) => {
        savedPayload = payload;
      },
      loadTasks: async () => {},
      closeRepeatCompleteModal: () => {},
      showUndoBanner: (message) => {
        bannerMessage = message;
      }
    });

    assert.deepStrictEqual(savedPayload.completedOccurrences, []);
    assert.deepStrictEqual(savedPayload.partialOccurrences, [{
      occurrenceId: "task-repeat-partial-2026-04-10",
      occurrenceDate: "2026-04-10T23:59:59.999Z",
      remainingDurationMin: 30
    }]);
    assert.deepStrictEqual(savedPayload.scheduledInstances, []);
    assert.strictEqual(savedPayload.scheduleStatus, "unscheduled");
    assert.strictEqual(bannerMessage, "30m completed; 30m remaining");
  });

  it("stores the selected occurrence day by default for completion-based daily repeats", async () => {
    let savedPayload = null;
    const completedAt = new Date("2026-05-23T16:56:00.000Z");

    await handleRepeatOccurrenceCompleteAction({
      taskId: "task-completion-repeat",
      occurrenceIso: "2026-05-25T23:59:59.999Z",
      now: completedAt,
      tasksCache: [
        {
          id: "task-completion-repeat",
          title: "Water plant",
          repeat: { type: "custom", unit: "day", interval: 2, dayMode: "completion" },
          completedOccurrences: ["2026-05-19"]
        }
      ],
      saveTask: async (payload) => {
        savedPayload = payload;
      },
      loadTasks: async () => {},
      closeRepeatCompleteModal: () => {},
      showUndoBanner: () => {}
    });

    assert.deepStrictEqual(savedPayload.completedOccurrences[1], {
      occurrenceDate: "2026-05-25T23:59:59.999Z",
      completedAt: completedAt.toISOString()
    });
  });

  it("stores repeat modal completion dates from the selected due date minus the repeat interval", async () => {
    let savedPayload = null;
    const completedAt = new Date("2026-05-24T17:12:00.000Z");

    await handleRepeatOccurrenceCompleteAction({
      taskId: "task-completion-repeat-modal",
      occurrenceIso: "2026-05-25T23:59:59.999Z",
      completionDateMode: "previous-interval",
      now: completedAt,
      tasksCache: [
        {
          id: "task-completion-repeat-modal",
          title: "Water plant",
          repeat: { type: "custom", unit: "day", interval: 2, dayMode: "completion" },
          completedOccurrences: ["2026-05-19"]
        }
      ],
      saveTask: async (payload) => {
        savedPayload = payload;
      },
      loadTasks: async () => {},
      closeRepeatCompleteModal: () => {},
      showUndoBanner: () => {}
    });

    const expectedOccurrence = new Date("2026-05-25T23:59:59.999Z");
    expectedOccurrence.setDate(expectedOccurrence.getDate() - 2);
    expectedOccurrence.setHours(23, 59, 59, 999);
    assert.deepStrictEqual(savedPayload.completedOccurrences[1], {
      occurrenceDate: expectedOccurrence.toISOString(),
      completedAt: completedAt.toISOString()
    });
  });

  it("does not duplicate completion-based daily repeats already completed for the prior interval", async () => {
    const callOrder = [];
    const completedAt = new Date("2026-05-23T16:56:00.000Z");

    await handleRepeatOccurrenceCompleteAction({
      taskId: "task-completion-repeat-duplicate",
      occurrenceIso: "2026-05-25T23:59:59.999Z",
      completionDateMode: "previous-interval",
      now: completedAt,
      tasksCache: [
        {
          id: "task-completion-repeat-duplicate",
          title: "Water plant",
          repeat: { type: "custom", unit: "day", interval: 2, dayMode: "completion" },
          completedOccurrences: ["2026-05-23"]
        }
      ],
      saveTask: async () => {
        callOrder.push("save");
      },
      loadTasks: async () => {
        callOrder.push("load");
      },
      closeRepeatCompleteModal: () => {
        callOrder.push("close");
      },
      showUndoBanner: () => {
        callOrder.push("undo");
      }
    });

    assert.deepStrictEqual(callOrder, ["close"]);
  });

  it("keeps repeat completion banners short", async () => {
    let bannerMessage = "";
    let activityMessage = "";

    await handleRepeatOccurrenceCompleteAction({
      taskId: "task-repeat-disabled",
      occurrenceIso: "2026-04-10T23:59:59.999Z",
      tasksCache: [
        {
          id: "task-repeat-disabled",
          title: "Repeat task",
          streakEnabled: false,
          repeat: { type: "custom", unit: "day", interval: 1 },
          repeatAnchor: "2026-04-09T08:00:00.000Z",
          completedOccurrences: ["2026-04-09"]
        }
      ],
      saveTask: async () => {},
      requestBackgroundReschedule: async () => {},
      loadTasks: async () => {},
      closeRepeatCompleteModal: () => {},
      showUndoBanner: (message, _handler, options = {}) => {
        bannerMessage = message;
        activityMessage = options.activityMessage;
      }
    });

    assert.strictEqual(bannerMessage, "1 completion added");
    assert.strictEqual(activityMessage, 'Added completion for "Repeat task".');
  });

  it("moves a completed occurrence to a selected occurrence and preserves completion time", async () => {
    const callOrder = [];
    let savedPayload = null;
    let undoHandler = null;
    let bannerMessage = "";
    let activityMessage = "";
    const previousTask = {
      id: "task-repeat-move",
      title: "Repeat task",
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: [
        {
          occurrenceDate: "2026-04-10T23:59:59.999Z",
          completedAt: "2026-04-10T19:45:00.000Z"
        },
        "2026-04-09"
      ]
    };

    await handleRepeatOccurrenceMoveAction({
      taskId: "task-repeat-move",
      fromOccurrenceIso: "2026-04-10T23:59:59.999Z",
      toOccurrenceIso: "2026-04-11T23:59:59.999Z",
      tasksCache: [previousTask],
      saveTask: async (payload) => {
        callOrder.push("save");
        savedPayload = payload;
      },
      loadTasks: async () => {
        callOrder.push("load");
      },
      closeRepeatCompleteModal: () => {
        callOrder.push("close");
      },
      showUndoBanner: (message, handler, options = {}) => {
        callOrder.push("undo");
        bannerMessage = message;
        activityMessage = options.activityMessage;
        undoHandler = handler;
      }
    });

    assert.deepStrictEqual(callOrder, ["save", "load", "undo"]);
    assert.strictEqual(bannerMessage, "1 completion updated");
    assert.strictEqual(activityMessage, 'Updated completion for "Repeat task".');
    assert.deepStrictEqual(savedPayload.completedOccurrences, [
      "2026-04-09",
      {
        occurrenceDate: "2026-04-11T23:59:59.999Z",
        completedAt: "2026-04-10T19:45:00.000Z"
      }
    ]);

    await undoHandler?.();

    assert.deepStrictEqual(callOrder, [
      "save",
      "load",
      "undo",
      "save",
      "load"
    ]);
  });

  it("moves completed occurrences that do not have a recorded completion time", async () => {
    let savedPayload = null;

    await handleRepeatOccurrenceMoveAction({
      taskId: "task-repeat-move-string",
      fromOccurrenceIso: "2026-04-10T23:59:59.999Z",
      toOccurrenceIso: "2026-04-11T23:59:59.999Z",
      tasksCache: [
        {
          id: "task-repeat-move-string",
          repeat: { type: "custom", unit: "day", interval: 1 },
          completedOccurrences: ["2026-04-10"]
        }
      ],
      saveTask: async (payload) => {
        savedPayload = payload;
      },
      loadTasks: async () => {},
      closeRepeatCompleteModal: () => {},
      showUndoBanner: () => {}
    });

    assert.deepStrictEqual(savedPayload.completedOccurrences, [
      "2026-04-11T23:59:59.999Z"
    ]);
  });

  it("moves a completed occurrence without duplicating an already completed target", async () => {
    let savedPayload = null;

    await handleRepeatOccurrenceMoveAction({
      taskId: "task-repeat-move-dedupe",
      fromOccurrenceIso: "2026-04-10T23:59:59.999Z",
      toOccurrenceIso: "2026-04-11T23:59:59.999Z",
      tasksCache: [
        {
          id: "task-repeat-move-dedupe",
          repeat: { type: "custom", unit: "day", interval: 1 },
          completedOccurrences: [
            "2026-04-10T23:59:59.999Z",
            "2026-04-11"
          ]
        }
      ],
      saveTask: async (payload) => {
        savedPayload = payload;
      },
      loadTasks: async () => {},
      closeRepeatCompleteModal: () => {},
      showUndoBanner: () => {}
    });

    assert.deepStrictEqual(savedPayload.completedOccurrences, ["2026-04-11"]);
  });

  it("returns early when move input is missing, the task is missing, or no source marker exists", async () => {
    const callOrder = [];
    const invokeMove = (taskId, fromOccurrenceIso, toOccurrenceIso, tasksCache) =>
      handleRepeatOccurrenceMoveAction({
        taskId,
        fromOccurrenceIso,
        toOccurrenceIso,
        tasksCache,
        saveTask: async () => {
          callOrder.push("save");
        },
        loadTasks: async () => {
          callOrder.push("load");
        },
        closeRepeatCompleteModal: () => {
          callOrder.push("close");
        },
        showUndoBanner: () => {
          callOrder.push("undo");
        }
      });

    await invokeMove("", "", "", []);
    await invokeMove(
      "missing",
      "2026-04-10T23:59:59.999Z",
      "2026-04-11T23:59:59.999Z",
      []
    );
    await invokeMove(
      "task-repeat-move-missing-source",
      "2026-04-10T23:59:59.999Z",
      "2026-04-11T23:59:59.999Z",
      [
        {
          id: "task-repeat-move-missing-source",
          repeat: { type: "custom", unit: "day", interval: 1 },
          completedOccurrences: ["2026-04-09"]
        }
      ]
    );

    assert.deepStrictEqual(callOrder, []);
  });

  it("returns early when removal input is missing, the task is missing, or no marker changes", async () => {
    const callOrder = [];
    const invokeRemove = (taskId, occurrenceIso, tasksCache) =>
      handleRepeatOccurrenceRemoveAction({
        taskId,
        occurrenceIso,
        tasksCache,
        saveTask: async () => {
          callOrder.push("save");
        },
        requestBackgroundReschedule: async () => {
          callOrder.push("reschedule");
        },
        loadTasks: async () => {
          callOrder.push("load");
        },
        showUndoBanner: () => {
          callOrder.push("undo");
        }
      });

    await invokeRemove("", "", []);
    await invokeRemove("missing", "2026-04-10T23:59:59.999Z", []);
    await invokeRemove("task-repeat", "2026-04-10T23:59:59.999Z", [
      {
        id: "task-repeat",
        title: "Repeat task",
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: ["2026-04-09T23:59:59.999Z"]
      }
    ]);

    assert.deepStrictEqual(callOrder, []);
  });

  it("does not queue repeat occurrence rescheduling for non-repeating tasks", () => {
    const queued = queueRepeatOccurrenceReschedule(
      { id: "task-once", title: "One-time task" },
      async () => {},
      async () => {}
    );

    assert.strictEqual(queued, false);
  });

  it("runs queued repeat occurrence rescheduling immediately when timers are unavailable", async () => {
    const originalSetTimeout = global.setTimeout;
    const callOrder = [];
    const task = {
      id: "task-repeat",
      title: "Repeat task",
      repeat: { type: "custom", unit: "day", interval: 1 }
    };

    try {
      global.setTimeout = undefined;

      queueRepeatOccurrenceReschedule(task, async () => {
        callOrder.push("reschedule");
      }, async () => {
        callOrder.push("load");
      });

      await new Promise((resolve) => originalSetTimeout(resolve, 0));

      assert.deepStrictEqual(callOrder, ["reschedule", "load"]);
    } finally {
      global.setTimeout = originalSetTimeout;
    }
  });

  it("logs queued repeat occurrence reschedule failures", async () => {
    const originalSetTimeout = global.setTimeout;
    const originalWarn = console.warn;
    const warnings = [];
    const task = {
      id: "task-repeat-failure",
      title: "Repeat task",
      repeat: { type: "custom", unit: "day", interval: 1 }
    };

    try {
      global.setTimeout = undefined;
      console.warn = (...args) => warnings.push(args);
      queueRepeatOccurrenceReschedule(
        task,
        async () => {
          throw new Error("reschedule failed");
        },
        async () => {}
      );
      await new Promise((resolve) => setImmediate(resolve));
      assert.strictEqual(warnings.length, 1);
      assert.strictEqual(warnings[0][0], "Failed to refresh repeating task schedule.");
    } finally {
      global.setTimeout = originalSetTimeout;
      console.warn = originalWarn;
    }
  });

  it("clears any pending queued repeat occurrence reschedule timer on reset", () => {
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    const task = {
      id: "task-repeat",
      title: "Repeat task",
      repeat: { type: "custom", unit: "day", interval: 1 }
    };
    const cleared = [];

    try {
      global.setTimeout = () => 42;
      global.clearTimeout = (id) => {
        cleared.push(id);
      };

      queueRepeatOccurrenceReschedule(task, async () => {}, async () => {}, { debounceMs: 5 });
      resetQueuedRepeatOccurrenceRescheduleForTest();

      assert.deepStrictEqual(cleared, [42]);
    } finally {
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });

  it("debounces queued repeat occurrence reschedules into one trailing refresh", async () => {
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    const callOrder = [];
    const task = {
      id: "task-repeat",
      title: "Repeat task",
      repeat: { type: "custom", unit: "day", interval: 1 }
    };
    let nextTimerId = 0;
    const timers = new Map();

    try {
      global.setTimeout = (callback) => {
        const id = ++nextTimerId;
        timers.set(id, callback);
        return id;
      };
      global.clearTimeout = (id) => {
        timers.delete(id);
      };

      queueRepeatOccurrenceReschedule(task, async () => {
        callOrder.push("reschedule");
      }, async () => {
        callOrder.push("load");
      }, { debounceMs: 5 });
      queueRepeatOccurrenceReschedule(task, async () => {
        callOrder.push("reschedule");
      }, async () => {
        callOrder.push("load");
      }, { debounceMs: 5 });

      assert.strictEqual(timers.size, 1);

      const [[timerId, callback]] = timers.entries();
      timers.delete(timerId);
      callback();
      await new Promise((resolve) => originalSetTimeout(resolve, 0));

      assert.deepStrictEqual(callOrder, ["reschedule", "load"]);
    } finally {
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });
});
