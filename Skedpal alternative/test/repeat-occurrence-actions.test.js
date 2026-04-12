import assert from "assert";
import { describe, it } from "mocha";

import {
  handleRepeatOccurrenceCompleteAction,
  handleRepeatOccurrenceRemoveAction
} from "../src/ui/tasks/repeat-occurrence-actions.js";

describe("repeat occurrence actions", () => {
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

  it("refreshes immediately before waiting on repeat occurrence removal rescheduling", async () => {
    const callOrder = [];
    const deferred = {};
    deferred.promise = new Promise((resolve) => {
      deferred.resolve = resolve;
    });

    const removal = handleRepeatOccurrenceRemoveAction({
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
        callOrder.push("reschedule-start");
        await deferred.promise;
        callOrder.push("reschedule-end");
      },
      loadTasks: async () => {
        callOrder.push("load");
      },
      showUndoBanner: () => {
        callOrder.push("undo");
      }
    });

    await Promise.resolve();
    await Promise.resolve();
    assert.deepStrictEqual(callOrder, ["save", "load", "reschedule-start"]);

    deferred.resolve();
    await removal;

    assert.deepStrictEqual(callOrder, [
      "save",
      "load",
      "reschedule-start",
      "reschedule-end",
      "load",
      "undo"
    ]);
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

  it("refreshes immediately before waiting on repeat occurrence completion rescheduling", async () => {
    const callOrder = [];
    const deferred = {};
    deferred.promise = new Promise((resolve) => {
      deferred.resolve = resolve;
    });

    const completion = handleRepeatOccurrenceCompleteAction({
      taskId: "task-repeat",
      occurrenceIso: "2026-04-10T23:59:59.999Z",
      tasksCache: [
        {
          id: "task-repeat",
          title: "Repeat task",
          repeat: { type: "custom", unit: "day", interval: 1 },
          completedOccurrences: []
        }
      ],
      saveTask: async () => {
        callOrder.push("save");
      },
      requestBackgroundReschedule: async () => {
        callOrder.push("reschedule-start");
        await deferred.promise;
        callOrder.push("reschedule-end");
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

    await Promise.resolve();
    await Promise.resolve();
    assert.deepStrictEqual(callOrder, ["save", "load", "close", "reschedule-start"]);

    deferred.resolve();
    await completion;

    assert.deepStrictEqual(callOrder, [
      "save",
      "load",
      "close",
      "reschedule-start",
      "reschedule-end",
      "load",
      "undo"
    ]);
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
});
