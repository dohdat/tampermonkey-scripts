import assert from "assert";
import { describe, it } from "mocha";

import {
  buildScheduleGroupName,
  runScheduleGroupSelectedAction
} from "../src/ui/tasks/task-schedule-groups.js";

describe("task schedule groups", () => {
  it("builds compact default group names from selected tasks", () => {
    assert.strictEqual(buildScheduleGroupName("not tasks"), "Task batch");
    assert.strictEqual(buildScheduleGroupName([]), "Task batch");
    assert.strictEqual(buildScheduleGroupName([{ title: "  " }]), "Task batch");
    assert.strictEqual(
      buildScheduleGroupName([{ title: "  " }, { title: "Get cash" }]),
      "Task + Get cash"
    );
    assert.strictEqual(
      buildScheduleGroupName([{ title: "Get a haircut" }, { title: "Get cash" }]),
      "Get a haircut + Get cash"
    );
    assert.strictEqual(
      buildScheduleGroupName([{ title: "Get a haircut" }, { title: "Get cash" }, { title: "Drop mail" }]),
      "Get a haircut + 2 more"
    );
  });

  it("groups selected tasks with a shared same-day schedule group", async () => {
    const saved = [];
    const notices = [];
    let loaded = false;

    const result = await runScheduleGroupSelectedAction(["t1", "t2"], {
      tasksCache: [
        { id: "t1", title: "Get a haircut" },
        { id: "t2", title: "Get cash" },
        { id: "t3", title: "Other" }
      ],
      saveTasks: async (tasks) => {
        saved.push(...tasks);
      },
      loadTasks: async () => {
        loaded = true;
      },
      showNotificationBanner: (message) => {
        notices.push(message);
      }
    });

    assert.strictEqual(result, true);
    assert.strictEqual(saved.length, 2);
    assert.ok(saved[0].scheduleGroupId.startsWith("schedule-group-"));
    assert.strictEqual(saved[1].scheduleGroupId, saved[0].scheduleGroupId);
    assert.strictEqual(saved[0].scheduleGroupName, "Get a haircut + Get cash");
    assert.strictEqual(saved[1].scheduleGroupMode, "same-day");
    assert.strictEqual(loaded, true);
    assert.deepStrictEqual(notices, ["2 tasks grouped"]);
  });

  it("does not create a schedule group with fewer than two selected tasks", async () => {
    let saveCalled = false;
    const notices = [];

    const result = await runScheduleGroupSelectedAction(["t1"], {
      tasksCache: [{ id: "t1", title: "Get a haircut" }],
      saveTasks: async () => {
        saveCalled = true;
      },
      loadTasks: async () => {},
      showNotificationBanner: (message) => {
        notices.push(message);
      }
    });

    assert.strictEqual(result, false);
    assert.strictEqual(saveCalled, false);
    assert.deepStrictEqual(notices, ["Select 2+ tasks."]);
  });

  it("handles missing selected ids and non-array task caches", async () => {
    const notices = [];

    const result = await runScheduleGroupSelectedAction(undefined, {
      tasksCache: null,
      saveTasks: async () => {},
      loadTasks: async () => {},
      showNotificationBanner: (message) => {
        notices.push(message);
      }
    });

    assert.strictEqual(result, false);
    assert.deepStrictEqual(notices, ["Select 2+ tasks."]);
  });

  it("falls back to random ids when crypto randomUUID is unavailable", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    const saved = [];
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: null
    });
    try {
      await runScheduleGroupSelectedAction(["t1", "t2"], {
        tasksCache: [
          { id: "t1", title: "Get a haircut" },
          { id: "t2", title: "Get cash" }
        ],
        saveTasks: async (tasks) => saved.push(...tasks),
        loadTasks: async () => {},
        showNotificationBanner: () => {}
      });
    } finally {
      if (descriptor) {
        Object.defineProperty(globalThis, "crypto", descriptor);
      }
    }

    assert.ok(saved[0].scheduleGroupId.startsWith("schedule-group-"));
  });
});
