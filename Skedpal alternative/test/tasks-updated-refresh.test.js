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

describe("tasks updated refresh", () => {
  beforeEach(() => {
    resetQueuedTasksUpdatedRefreshForTest();
  });

  it("runs the queued refresh immediately when timers are unavailable", async () => {
    const originalSetTimeout = global.setTimeout;
    const callOrder = [];

    try {
      global.setTimeout = undefined;

      queueTasksUpdatedRefresh(async () => {
        callOrder.push("load");
      }, async () => {
        callOrder.push("summary");
      });

      await new Promise((resolve) => originalSetTimeout(resolve, 0));

      assert.deepStrictEqual(callOrder, ["load", "summary"]);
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
      await new Promise((resolve) => originalSetTimeout(resolve, 0));

      assert.deepStrictEqual(callOrder, ["load", "summary"]);
    } finally {
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });
});
