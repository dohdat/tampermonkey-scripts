import assert from "assert";
import { describe, it } from "mocha";

import {
  buildSelectedTaskCompletionPlan,
  completeSelectedTasks
} from "../src/ui/tasks/task-complete-selected.js";

describe("task complete selected", () => {
  it("builds completion updates for selected roots and descendants", () => {
    const tasks = [
      { id: "task-1", title: "Parent", completed: false, scheduleStatus: "scheduled" },
      {
        id: "task-1a",
        title: "Child",
        completed: false,
        scheduleStatus: "scheduled",
        subtaskParentId: "task-1"
      }
    ];

    const plan = buildSelectedTaskCompletionPlan(["task-1"], tasks, {
      completedAt: "2026-04-13T10:00:00.000Z"
    });

    assert.deepStrictEqual(plan.eligibleRootIds, ["task-1"]);
    assert.strictEqual(plan.updates.length, 2);
    assert.strictEqual(plan.updates[0].completed, true);
    assert.strictEqual(plan.updates[0].completedAt, "2026-04-13T10:00:00.000Z");
    assert.strictEqual(plan.updates[1].completed, true);
  });

  it("skips repeating and already completed roots in the plan", () => {
    const tasks = [
      { id: "repeat-1", title: "Repeat", completed: false, repeat: { type: "daily" } },
      { id: "done-1", title: "Done", completed: true },
      { id: "task-2", title: "Normal", completed: false }
    ];

    const plan = buildSelectedTaskCompletionPlan(["repeat-1", "done-1", "task-2"], tasks);

    assert.deepStrictEqual(plan.repeatRootIds, ["repeat-1"]);
    assert.deepStrictEqual(plan.alreadyCompletedRootIds, ["done-1"]);
    assert.deepStrictEqual(plan.eligibleRootIds, ["task-2"]);
    assert.strictEqual(plan.updates.length, 1);
  });

  it("ignores missing root ids in the completion plan", () => {
    const tasks = [{ id: "task-real", title: "Real", completed: false }];

    const plan = buildSelectedTaskCompletionPlan(["missing", "task-real"], tasks);

    assert.deepStrictEqual(plan.rootIds, ["missing", "task-real"]);
    assert.deepStrictEqual(plan.eligibleRootIds, ["task-real"]);
    assert.strictEqual(plan.updates.length, 1);
  });

  it("completes selected tasks and supports undo", async () => {
    const tasks = [
      { id: "task-3", title: "Alpha", completed: false, scheduleStatus: "scheduled" },
      {
        id: "task-3a",
        title: "Alpha child",
        completed: false,
        scheduleStatus: "scheduled",
        subtaskParentId: "task-3"
      }
    ];
    const saved = [];
    let undoHandler = null;
    let soundCalls = 0;
    let loadCalls = 0;
    let notificationMessage = "";
    let activityMessage = "";

    const result = await completeSelectedTasks({
      tasks,
      rootTaskIds: ["task-3"],
      completedAt: "2026-04-13T10:00:00.000Z",
      saveTask: async (task) => {
        saved.push({ ...task });
      },
      getAllTasks: async () => saved.slice(0, 2),
      loadTasks: async () => {
        loadCalls += 1;
      },
      playTaskCompletionSound: () => {
        soundCalls += 1;
      },
      showUndoBanner: (message, undo, options = {}) => {
        notificationMessage = message;
        activityMessage = options.activityMessage;
        undoHandler = undo;
      },
      showNotificationBanner: () => {},
      persistGoogleCalendarTaskCompletionSettings: async () => {}
    });

    assert.strictEqual(result, true);
    assert.strictEqual(saved.length, 2);
    assert.strictEqual(saved.every((task) => task.completed), true);
    assert.strictEqual(soundCalls, 1);
    assert.strictEqual(loadCalls, 1);
    assert.strictEqual(notificationMessage, "1 task completed");
    assert.strictEqual(activityMessage, 'Completed "Alpha".');

    await undoHandler();

    assert.strictEqual(saved.length, 4);
    assert.strictEqual(saved[2].completed, false);
    assert.strictEqual(loadCalls, 2);
  });

  it("uses the multi-task completion headline for multiple roots", async () => {
    const tasks = [
      { id: "task-a", title: "A", completed: false, scheduleStatus: "scheduled" },
      { id: "task-b", title: "B", completed: false, scheduleStatus: "scheduled" }
    ];
    let bannerMessage = "";
    let activityMessage = "";

    await completeSelectedTasks({
      tasks,
      rootTaskIds: ["task-a", "task-b"],
      saveTask: async () => {},
      loadTasks: async () => {},
      playTaskCompletionSound: () => {},
      showUndoBanner: (message, _undo, options = {}) => {
        bannerMessage = message;
        activityMessage = options.activityMessage;
      },
      showNotificationBanner: () => {},
      persistGoogleCalendarTaskCompletionSettings: async () => {}
    });

    assert.strictEqual(bannerMessage, "2 tasks completed");
    assert.strictEqual(activityMessage, 'Completed 2 tasks: "A", "B".');
  });

  it("can complete tasks without an injected notification handler", async () => {
    const tasks = [{ id: "task-no-notify", title: "Quiet", completed: false, scheduleStatus: "scheduled" }];
    const originalWindow = global.window;
    global.window = {
      ...(originalWindow || {}),
      setTimeout: () => 0
    };

    try {
      const result = await completeSelectedTasks({
        tasks,
        rootTaskIds: ["task-no-notify"],
        saveTask: async () => {},
        loadTasks: async () => {},
        persistGoogleCalendarTaskCompletionSettings: async () => {}
      });

      assert.strictEqual(result, true);
    } finally {
      global.window = originalWindow;
    }
  });

  it("can show the fallback notification banner when repeating roots are skipped", async () => {
    const tasks = [
      { id: "repeat-no-notify-1", title: "Repeat 1", completed: false, repeat: { type: "daily" } },
      { id: "repeat-no-notify-2", title: "Repeat 2", completed: false, repeat: { type: "weekly" } }
    ];
    const originalWindow = global.window;
    global.window = {
      ...(originalWindow || {}),
      setTimeout: () => 0
    };

    try {
      const result = await completeSelectedTasks({
        tasks,
        rootTaskIds: ["repeat-no-notify-1", "repeat-no-notify-2"]
      });

      assert.strictEqual(result, false);
    } finally {
      global.window = originalWindow;
    }
  });

  it("derives root ids from selected cards when explicit ids are absent", async () => {
    const tasks = [
      { id: "task-parent", title: "Parent", completed: false, scheduleStatus: "scheduled" },
      {
        id: "task-child",
        title: "Child",
        completed: false,
        scheduleStatus: "scheduled",
        subtaskParentId: "task-parent"
      }
    ];
    const cards = [
      { dataset: { taskId: "task-parent" } },
      { dataset: { taskId: "task-child" } }
    ];
    const saved = [];

    const result = await completeSelectedTasks({
      tasks,
      cards,
      saveTask: async (task) => {
        saved.push(task.id);
      },
      loadTasks: async () => {},
      playTaskCompletionSound: () => {},
      showUndoBanner: () => {},
      showNotificationBanner: () => {},
      persistGoogleCalendarTaskCompletionSettings: async () => {}
    });

    assert.strictEqual(result, true);
    assert.deepStrictEqual(saved, ["task-parent", "task-child"]);
  });

  it("opens the repeat modal when a single repeating root is selected", async () => {
    const tasks = [
      { id: "repeat-only", title: "Repeat", completed: false, repeat: { type: "weekly" } }
    ];
    let openedTaskId = "";

    const result = await completeSelectedTasks({
      tasks,
      rootTaskIds: ["repeat-only"],
      openRepeatCompleteModal: (task) => {
        openedTaskId = task.id;
      },
      showNotificationBanner: () => {}
    });

    assert.strictEqual(result, true);
    assert.strictEqual(openedTaskId, "repeat-only");
  });

  it("skips repeating roots during mixed bulk completion", async () => {
    const tasks = [
      { id: "repeat-mixed", title: "Repeat", completed: false, repeat: { type: "daily" } },
      { id: "task-4", title: "Beta", completed: false, scheduleStatus: "scheduled" }
    ];
    const saved = [];
    const notifications = [];

    const result = await completeSelectedTasks({
      tasks,
      rootTaskIds: ["repeat-mixed", "task-4"],
      saveTask: async (task) => {
        saved.push(task.id);
      },
      loadTasks: async () => {},
      playTaskCompletionSound: () => {},
      showUndoBanner: () => {},
      showNotificationBanner: (message) => {
        notifications.push(message);
      }
    });

    assert.strictEqual(result, true);
    assert.deepStrictEqual(saved, ["task-4"]);
    assert.strictEqual(
      notifications.includes("1 repeat skipped"),
      true
    );
  });

  it("notifies when only repeating roots are selected in bulk", async () => {
    const tasks = [
      { id: "repeat-1", title: "Repeat 1", completed: false, repeat: { type: "daily" } },
      { id: "repeat-2", title: "Repeat 2", completed: false, repeat: { type: "weekly" } }
    ];
    const notifications = [];

    const result = await completeSelectedTasks({
      tasks,
      rootTaskIds: ["repeat-1", "repeat-2"],
      showNotificationBanner: (message) => {
        notifications.push(message);
      }
    });

    assert.strictEqual(result, false);
    assert.deepStrictEqual(notifications, ["2 repeats skipped"]);
  });

  it("notifies when selected roots are already complete", async () => {
    const tasks = [{ id: "done-only", title: "Done", completed: true }];
    const notifications = [];

    const result = await completeSelectedTasks({
      tasks,
      rootTaskIds: ["done-only"],
      showNotificationBanner: (message) => {
        notifications.push(message);
      }
    });

    assert.strictEqual(result, false);
    assert.deepStrictEqual(notifications, ["Already complete."]);
  });

  it("returns false when no selected roots are available", async () => {
    const result = await completeSelectedTasks({
      tasks: [],
      rootTaskIds: []
    });

    assert.strictEqual(result, false);
  });
});
