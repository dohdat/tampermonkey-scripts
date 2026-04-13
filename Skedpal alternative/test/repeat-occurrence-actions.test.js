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
      closeRepeatCompleteModal: () => {
        callOrder.push("close");
      },
      showUndoBanner: () => {
        callOrder.push("undo");
      }
    });

    assert.deepStrictEqual(callOrder, ["close"]);
  });

  it("queues repeat occurrence removal rescheduling after the immediate refresh", async () => {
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
      scheduleRepeatOccurrenceReschedule: () => {
        callOrder.push("queue");
        return true;
      },
      showUndoBanner: () => {
        callOrder.push("undo");
      }
    });

    assert.deepStrictEqual(callOrder, ["save", "load", "queue", "undo"]);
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

  it("queues repeat occurrence completion rescheduling after the immediate refresh", async () => {
    const callOrder = [];
    let undoHandler = null;
    let bannerMessage = "";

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
      scheduleRepeatOccurrenceReschedule: () => {
        callOrder.push("queue");
        return true;
      },
      showUndoBanner: (message, handler) => {
        callOrder.push("undo");
        bannerMessage = message;
        undoHandler = handler;
      }
    });

    assert.deepStrictEqual(callOrder, ["save", "load", "close", "queue", "undo"]);
    assert.strictEqual(bannerMessage.startsWith("1 completion added."), true);
    assert.ok(bannerMessage.includes("Streak: 2."));

    await undoHandler?.();

    assert.deepStrictEqual(callOrder, [
      "save",
      "load",
      "close",
      "queue",
      "undo",
      "save",
      "load"
    ]);
  });

  it("omits the streak suffix when repeat streak tracking is disabled", async () => {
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
      scheduleRepeatOccurrenceReschedule: () => true,
      showUndoBanner: (message) => {
        bannerMessage = message;
      }
    });

    assert.strictEqual(bannerMessage, "1 completion added.");
    assert.strictEqual(bannerMessage.includes("Streak:"), false);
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
