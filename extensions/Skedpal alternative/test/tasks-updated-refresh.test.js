import assert from "assert";
import { beforeEach, describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  getElementById: () => null,
  querySelector: () => null
};

const {
  cancelQueuedTasksUpdatedRefresh,
  queueTasksUpdatedRefresh,
  resetQueuedTasksUpdatedRefreshForTest
} = await import("../src/ui/tasks/tasks-updated-refresh.js");
const { refreshQuickAddTaskViews } = await import("../src/ui/tasks/task-add-row-submit.js");

describe("tasks updated refresh", () => {
  async function flushRefreshWork(originalSetTimeout) {
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => originalSetTimeout(resolve, 0));
  }

  beforeEach(() => {
    resetQueuedTasksUpdatedRefreshForTest();
  });

  it("leaves the queued refresh available when quick add cannot refresh immediately", async () => {
    const warn = console.warn;
    const warnings = [];
    console.warn = (...args) => warnings.push(args);
    try {
      assert.equal(await refreshQuickAddTaskViews(async () => false), false);
      assert.equal(await refreshQuickAddTaskViews(async () => {throw new Error("Refresh failed");}), false);
      assert.equal(warnings.length, 1);
    } finally {
      console.warn = warn;
    }
  });

  it("runs the queued refresh immediately when timers are unavailable", async () => {
    const originalSetTimeout = global.setTimeout;
    const callOrder = [];
    const loadedTasks = [{ id: "task-1" }];

    try {
      global.setTimeout = undefined;

      queueTasksUpdatedRefresh(async () => {
        callOrder.push("load");
        return loadedTasks;
      }, async () => {
        callOrder.push("summary");
      });

      await flushRefreshWork(originalSetTimeout);

      assert.deepStrictEqual(callOrder, ["load", "summary"]);
    } finally {
      global.setTimeout = originalSetTimeout;
    }
  });

  it("passes the loaded task list into the summary refresh", async () => {
    const originalSetTimeout = global.setTimeout;
    const loadedTasks = [{ id: "task-1" }];
    let receivedTasks = null;

    try {
      global.setTimeout = undefined;

      queueTasksUpdatedRefresh(async () => loadedTasks, async (tasks) => {
        receivedTasks = tasks;
      });

      await flushRefreshWork(originalSetTimeout);

      assert.strictEqual(receivedTasks, loadedTasks);
    } finally {
      global.setTimeout = originalSetTimeout;
    }
  });

  it("cancels any pending queued refresh", () => {
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    const cleared = [];

    try {
      global.setTimeout = () => 7;
      global.clearTimeout = (id) => {
        cleared.push(id);
      };

      queueTasksUpdatedRefresh(async () => {}, async () => {}, { debounceMs: 5 });
      cancelQueuedTasksUpdatedRefresh();

      assert.deepStrictEqual(cleared, [7]);
    } finally {
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });

  it("debounces repeated task update refreshes into one trailing refresh", async () => {
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    const callOrder = [];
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

      queueTasksUpdatedRefresh(async () => {
        callOrder.push("load");
      }, async () => {
        callOrder.push("summary");
      }, { debounceMs: 5 });
      queueTasksUpdatedRefresh(async () => {
        callOrder.push("load");
      }, async () => {
        callOrder.push("summary");
      }, { debounceMs: 5 });

      assert.strictEqual(timers.size, 1);

      const [[timerId, callback]] = timers.entries();
      timers.delete(timerId);
      callback();
      await flushRefreshWork(originalSetTimeout);

      assert.deepStrictEqual(callOrder, ["load", "summary"]);
    } finally {
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });

  it("defers queued refresh work while the caller reports an active drag", async () => {
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    const callOrder = [];
    let nextTimerId = 0;
    let dragging = true;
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

      queueTasksUpdatedRefresh(async () => {
        callOrder.push("load");
      }, async () => {
        callOrder.push("summary");
      }, {
        debounceMs: 5,
        shouldDefer: () => dragging
      });

      assert.strictEqual(timers.size, 1);
      let [[timerId, callback]] = timers.entries();
      timers.delete(timerId);
      callback();
      await flushRefreshWork(originalSetTimeout);

      assert.deepStrictEqual(callOrder, []);
      assert.strictEqual(timers.size, 1);

      dragging = false;
      [[timerId, callback]] = timers.entries();
      timers.delete(timerId);
      callback();
      await flushRefreshWork(originalSetTimeout);

      assert.deepStrictEqual(callOrder, ["load", "summary"]);
    } finally {
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });
});
