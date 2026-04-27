import assert from "assert";
import { beforeEach, describe, it } from "mocha";

import {
  handleRepeatOccurrenceCompleteAction,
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

  it("adds a completed occurrence without auto-rescheduling", async () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate("2026-04-10T19:45:00.000Z");
    const callOrder = [];
    let undoHandler = null;
    let bannerMessage = "";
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
        showUndoBanner: (message, handler) => {
          callOrder.push("undo");
          bannerMessage = message;
          undoHandler = handler;
        }
      });

      assert.deepStrictEqual(callOrder, ["save", "load", "close", "undo"]);
      assert.strictEqual(bannerMessage, "1 completion added");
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
        "save",
        "load"
      ]);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("keeps repeat completion banners short", async () => {
    let bannerMessage = "";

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
      showUndoBanner: (message) => {
        bannerMessage = message;
      }
    });

    assert.strictEqual(bannerMessage, "1 completion added");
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
