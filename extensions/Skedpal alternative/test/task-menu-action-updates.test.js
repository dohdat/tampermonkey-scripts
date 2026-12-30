import "fake-indexeddb/auto";
import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

function installDomStubs() {
  const fakeElement = () => {
    const classes = new Set();
    return {
      appendChild: () => {},
      classList: {
        add: (value) => classes.add(value),
        remove: (value) => classes.delete(value),
        contains: (value) => classes.has(value),
        toggle: () => {}
      },
      dataset: {},
      setAttribute: () => {},
      style: {}
    };
  };
  global.document = {
    createElement: fakeElement,
    addEventListener: () => {},
    removeEventListener: () => {},
    querySelectorAll: () => [],
    getElementById: () => null,
    querySelector: () => null
  };
}

function installGrammarNotificationStubs() {
  const nodes = new Map([
    ["notification-banner", document.createElement("div")],
    ["notification-message", document.createElement("span")],
    ["notification-undo", document.createElement("button")]
  ]);
  document.getElementById = (id) => nodes.get(id) || null;
  globalThis.window = { setTimeout: () => 1 };
  return nodes;
}

installDomStubs();

const originalChrome = globalThis.chrome;

const { DB_NAME, SUBSECTION_HOLD_UNTIL_RELEASE } = await import("../src/constants.js");
const { getAllTasks, saveTask } = await import("../src/data/db.js");
const { state } = await import("../src/ui/state/page-state.js");
const { hideNotificationBanner } = await import("../src/ui/notifications.js");
const {
  applyTaskMenuDeadlineUpdate,
  applyTaskMenuDurationUpdate,
  applyTaskMenuGrammarFix,
  applyTaskMenuHoldUpdate,
  applyTaskMenuMinBlockUpdate,
  applyTaskMenuMoveUpdate,
  applyTaskMenuPriorityUpdate,
  applyTaskMenuStartFromUpdate
} = await import("../src/ui/tasks/task-menu-action-updates.js");

function clearDb() {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

describe("task menu action updates", () => {
  let originalWindow;
  beforeEach(async () => {
    await clearDb();
    installDomStubs();
    originalWindow = globalThis.window;
    globalThis.window = { ...originalWindow, addEventListener: () => {}, removeEventListener: () => {} };
    globalThis.chrome = undefined;
    state.tasksCache = [];
  });

  afterEach(async () => {
    globalThis.window = originalWindow;
    globalThis.chrome = originalChrome;
    await clearDb();
  });

  it("handles the menu click, saves just the title with the configured prompt, and offers Undo", async () => {
    const { handleTaskListClick } = await import("../src/ui/tasks/task-list-actions.js");
    const task = {
      id: "task-menu-grammar",
      title: "Teh report",
      notes: "Existing notes",
      scheduledStart: "2026-11-25T15:00:00.000Z",
      repeat: { type: "weekly", interval: 1 },
      durationMin: 30
    };
    const previous = { settings: state.settingsCache, fetch: globalThis.fetch, window: globalThis.window };
    const notificationNodes = installGrammarNotificationStubs();
    state.settingsCache = { ...previous.settings, fixGrammarEnabled: true, fixGrammarPrompt: "Use sentence case.", groqApiKey: "test" };
    globalThis.fetch = async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      assert.match(messages[0].content, /^Use sentence case\./);
      assert.deepEqual(JSON.parse(messages[1].content), { title: task.title, notes: task.notes });
      return { ok: true, json: async () => ({ choices: [{ message: { content: "The report" } }] }) };
    };
    state.tasksCache = [task];
    try {
      await saveTask(task);
      let closed = false;
      state.taskMenuOpenId = task.id;
      state.taskMenuCleanup = () => { closed = true; };
      const button = { dataset: { fixTaskGrammar: task.id }, getAttribute: () => null };
      const event = { target: { closest: (selector) => selector === "button" ? button : null } };
      assert.strictEqual(await handleTaskListClick(event), true);
      assert.strictEqual(closed, true);
      assert.deepStrictEqual((await getAllTasks()).find((entry) => entry.id === task.id), { ...task, title: "The report" });
      assert.equal(notificationNodes.get("notification-message").textContent, "Grammar fixed.");

      const withNewNotes = { ...state.tasksCache[0], notes: "Edited while the Undo banner was visible" };
      state.tasksCache = [withNewNotes];
      await saveTask(withNewNotes);
      await notificationNodes.get("notification-undo").onclick();
      assert.deepStrictEqual((await getAllTasks()).find((entry) => entry.id === task.id), { ...withNewNotes, title: task.title });
    } finally {
      hideNotificationBanner();
      state.notificationRestoreHandler = null;
      state.settingsCache = previous.settings;
      globalThis.fetch = previous.fetch;
      globalThis.window = previous.window;
    }
  });

  it("ignores duplicate clicks and the result of a request superseded by a title edit", async () => {
    const previousSettings = state.settingsCache;
    const previousFetch = globalThis.fetch;
    const previousWindow = globalThis.window;
    const task = { id: "task-menu-grammar-stale", title: "Teh original" };
    state.tasksCache = [task];
    state.settingsCache = { ...previousSettings, fixGrammarEnabled: false, groqApiKey: "test" };
    globalThis.window = { setTimeout: () => 1 };
    let respond;
    let requests = 0;
    globalThis.fetch = () => {
      requests += 1;
      return new Promise((resolve) => { respond = resolve; });
    };
    try {
      assert.strictEqual(await applyTaskMenuGrammarFix(task.id), false);
      assert.equal(requests, 0);
      state.settingsCache.fixGrammarEnabled = true;
      const pending = applyTaskMenuGrammarFix(task.id);
      assert.strictEqual(await applyTaskMenuGrammarFix(task.id), false);
      assert.equal(requests, 1);
      const editedTask = { ...task, title: "Manual edit" };
      state.tasksCache = [editedTask];
      await saveTask(editedTask);
      respond({ ok: true, json: async () => ({ choices: [{ message: { content: "The original" } }] }) });
      assert.strictEqual(await pending, false);
      assert.equal(state.tasksCache[0].title, editedTask.title);
      assert.equal((await getAllTasks()).find((entry) => entry.id === task.id).title, editedTask.title);
    } finally {
      hideNotificationBanner();
      state.notificationRestoreHandler = null;
      state.settingsCache = previousSettings;
      globalThis.fetch = previousFetch;
      globalThis.window = previousWindow;
    }
  });

  it("fixes selected titles together and undoes the batch without overwriting newer edits", async () => {
    const { applyBulkEditGrammarFix } = await import("../src/ui/tasks/task-bulk-edit.js");
    const previous = { settings: state.settingsCache, selection: state.bulkEditSelectionIds, fetch: globalThis.fetch, window: globalThis.window };
    const notifications = installGrammarNotificationStubs();
    const first = { id: "first", title: "Teh report", notes: "Notes", scheduledStart: "2026-11-25T15:00:00.000Z" };
    const second = { id: "second", title: "Teh meeting" };
    const third = { id: "third", title: "Teh plan" };
    const child = { id: "child", title: "Teh subtask", subtaskParentId: first.id };
    state.tasksCache = [first, second, third, child];
    state.settingsCache = { ...previous.settings, fixGrammarEnabled: true, groqApiKey: "test" };
    state.bulkEditSelectionIds = [first.id, second.id, third.id, first.id];
    let respond;
    globalThis.fetch = (_url, options) => {
      const { messages } = JSON.parse(options.body);
      assert.deepStrictEqual(JSON.parse(messages[1].content), {
        0: { title: first.title, notes: first.notes }, 1: second.title, 2: third.title
      });
      return new Promise((resolve) => { respond = resolve; });
    };
    const readTasksById = async () => new Map((await getAllTasks()).map((task) => [task.id, task]));
    try {
      await Promise.all(state.tasksCache.map(saveTask));
      const request = applyBulkEditGrammarFix();
      assert.equal(await applyTaskMenuGrammarFix(first.id), false);
      const manualPlan = { ...third, title: "New plan" };
      state.tasksCache = [first, second, manualPlan, child];
      state.bulkEditSelectionIds = [child.id];
      await saveTask(manualPlan);
      respond({ ok: true, json: async () => ({ choices: [{ message: { content: '{"0":"The report","1":"The meeting","2":"The plan"}' } }] }) });
      assert.equal(await request, true);
      const fixed = await readTasksById();
      assert.deepStrictEqual(fixed.get(first.id), { ...first, title: "The report" });
      assert.deepStrictEqual(fixed.get(second.id), { ...second, title: "The meeting" });
      assert.deepStrictEqual(fixed.get(third.id), manualPlan);
      assert.deepStrictEqual(fixed.get(child.id), child);
      assert.equal(notifications.get("notification-message").textContent, "Grammar fixed for 2 tasks");

      const renamedMeeting = { ...second, title: "My meeting" };
      state.tasksCache = [fixed.get(first.id), renamedMeeting, manualPlan, child];
      await saveTask(renamedMeeting);
      await notifications.get("notification-undo").onclick();
      const undone = await readTasksById();
      assert.deepStrictEqual(undone.get(first.id), first);
      assert.deepStrictEqual(undone.get(second.id), renamedMeeting);
    } finally {
      hideNotificationBanner();
      state.notificationRestoreHandler = null;
      state.settingsCache = previous.settings;
      state.bulkEditSelectionIds = previous.selection;
      globalThis.fetch = previous.fetch;
      globalThis.window = previous.window;
    }
  });

  it("updates task priority, duration, and min block directly from the menu", async () => {
    const task = {
      id: "task-menu-update",
      title: "Menu update",
      priority: 2,
      durationMin: 30,
      minBlockMin: 15,
      section: "section-a",
      subsection: ""
    };
    state.tasksCache = [task];
    await saveTask(task);

    assert.strictEqual(await applyTaskMenuPriorityUpdate(task.id, "5"), true);
    assert.strictEqual(await applyTaskMenuDurationUpdate(task.id, "90"), true);
    const { handleTaskListClick } = await import("../src/ui/tasks/task-list-actions.js");
    const button = { dataset: { setTaskMinBlock: task.id, minBlockValue: "45" }, getAttribute: () => null };
    const event = { target: { closest: (selector) => selector === "button" ? button : null } };
    assert.strictEqual(await handleTaskListClick(event), true);

    const saved = await getAllTasks();
    const updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.priority, 5);
    assert.strictEqual(updated?.durationMin, 90);
    assert.strictEqual(updated?.minBlockMin, 45);
    assert.strictEqual(state.tasksCache.find((entry) => entry.id === task.id)?.priority, 5);
  });

  it("keeps min block linked when the menu changes a linked duration", async () => {
    const task = {
      id: "task-menu-linked-duration",
      title: "Linked duration",
      priority: 2,
      durationMin: 30,
      minBlockMin: 30,
      section: "section-a",
      subsection: ""
    };
    state.tasksCache = [task];
    await saveTask(task);

    assert.strictEqual(await applyTaskMenuDurationUpdate(task.id, "60"), true);

    const saved = await getAllTasks();
    const updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.durationMin, 60);
    assert.strictEqual(updated?.minBlockMin, 60);
  });

  it("keeps duration linked when the menu changes a linked min block", async () => {
    const task = {
      id: "task-menu-linked-min-block",
      title: "Linked min block",
      priority: 2,
      durationMin: 30,
      minBlockMin: 30,
      section: "section-a",
      subsection: ""
    };
    state.tasksCache = [task];
    await saveTask(task);

    assert.strictEqual(await applyTaskMenuMinBlockUpdate(task.id, "60"), true);

    const saved = await getAllTasks();
    const updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.durationMin, 60);
    assert.strictEqual(updated?.minBlockMin, 60);
  });

  it("clamps min block when the menu lowers task duration", async () => {
    const task = {
      id: "task-menu-duration-clamp",
      title: "Menu duration clamp",
      priority: 2,
      durationMin: 45,
      minBlockMin: 30,
      section: "section-a",
      subsection: ""
    };
    state.tasksCache = [task];
    await saveTask(task);

    assert.strictEqual(await applyTaskMenuDurationUpdate(task.id, "15"), true);

    const saved = await getAllTasks();
    const updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.durationMin, 15);
    assert.strictEqual(updated?.minBlockMin, 15);
  });

  it("updates start-from and due dates directly from the menu", async () => {
    const task = {
      id: "task-menu-dates",
      title: "Menu dates",
      priority: 2,
      durationMin: 30,
      section: "section-a",
      subsection: ""
    };
    state.tasksCache = [task];
    await saveTask(task);

    assert.strictEqual(
      await applyTaskMenuStartFromUpdate(task.id, "2026-05-02T07:00:00.000Z"),
      true
    );
    assert.strictEqual(
      await applyTaskMenuDeadlineUpdate(task.id, "2026-05-04T07:00:00.000Z"),
      true
    );

    const saved = await getAllTasks();
    const updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.startFrom, "2026-05-02T07:00:00.000Z");
    assert.strictEqual(updated?.deadline, "2026-05-04T07:00:00.000Z");
  });

  it("sorts Starts later by priority when the start-date preset moves a task there", async () => {
    const now = new Date();
    const futureDate = (offset) => new Date(
      now.getFullYear(), now.getMonth(), now.getDate() + offset
    ).toISOString();
    const startFrom = futureDate(3);
    const futureStart = futureDate(1);
    const tasks = [
      { id: "move-to-later", order: 1, priority: 3 },
      { id: "active-low", order: 2, priority: 1 },
      { id: "future-low", order: 3, priority: 2, startFrom: futureStart },
      { id: "future-peer", order: 4, priority: 3, startFrom: futureStart },
      { id: "active-high", order: 5, priority: 5 },
      { id: "future-parent", order: 6, priority: 4 },
      { id: "future-child", order: 6.1, priority: 4, startFrom: futureStart, subtaskParentId: "future-parent" }
    ].map((task) => ({ ...task, title: task.id, durationMin: 30, section: "section-a", subsection: "sub-a" }));
    const otherTask = { ...tasks[2], id: "other-subsection", subsection: "sub-b" };
    state.tasksCache = [...tasks, otherTask];
    await Promise.all(state.tasksCache.map(saveTask));

    assert.strictEqual(await applyTaskMenuStartFromUpdate("move-to-later", startFrom), true);

    for (const list of [state.tasksCache, await getAllTasks()]) {
      const saved = new Map(list.map((task) => [task.id, task]));
      const futureRoots = ["move-to-later", "future-low", "future-peer", "future-parent"]
        .sort((left, right) => saved.get(left).order - saved.get(right).order);
      assert.deepStrictEqual(futureRoots, ["future-parent", "move-to-later", "future-peer", "future-low"]);
      assert.strictEqual(saved.get("move-to-later").startFrom, startFrom);
      assert.strictEqual(saved.get("active-low").order, 2);
      assert.strictEqual(saved.get("active-high").order, 5);
      assert.strictEqual(saved.get("future-child").subtaskParentId, "future-parent");
      assert.strictEqual(saved.get("future-child").order, 6.1);
      assert.strictEqual(saved.get("other-subsection").order, 3);
    }
  });

  it("sets and releases task scheduling holds from the menu", async () => {
    const task = {
      id: "task-menu-hold",
      title: "Menu hold",
      priority: 2,
      durationMin: 30,
      section: "section-a",
      subsection: ""
    };
    state.tasksCache = [task];
    await saveTask(task);

    assert.strictEqual(await applyTaskMenuHoldUpdate(task.id, "2026-05-02"), true);
    let saved = await getAllTasks();
    let updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.schedulingHoldUntil, "2026-05-02");

    assert.strictEqual(await applyTaskMenuHoldUpdate(task.id, ""), true);
    saved = await getAllTasks();
    updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.schedulingHoldUntil, null);
  });

  it("clears active scheduled task and descendant placements when a task hold is set", async () => {
    const messages = [];
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (message, callback) => {
          messages.push(message);
          callback({ ok: true });
        }
      }
    };
    const parent = {
      id: "task-menu-hold-parent",
      title: "Hold parent",
      priority: 2,
      durationMin: 30,
      section: "section-a",
      subsection: "",
      scheduleStatus: "scheduled",
      scheduledStart: "2026-05-02T16:00:00.000Z",
      scheduledEnd: "2026-05-02T17:00:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [
        { start: "2026-05-02T16:00:00.000Z", end: "2026-05-02T17:00:00.000Z" }
      ]
    };
    const child = {
      id: "task-menu-hold-child",
      title: "Hold child",
      subtaskParentId: parent.id,
      priority: 2,
      durationMin: 30,
      section: "section-a",
      subsection: "",
      scheduleStatus: "scheduled",
      scheduledStart: "2026-05-02T17:00:00.000Z",
      scheduledEnd: "2026-05-02T18:00:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [
        { start: "2026-05-02T17:00:00.000Z", end: "2026-05-02T18:00:00.000Z" }
      ]
    };
    state.tasksCache = [parent, child];
    await Promise.all([saveTask(parent), saveTask(child)]);

    assert.strictEqual(
      await applyTaskMenuHoldUpdate(parent.id, SUBSECTION_HOLD_UNTIL_RELEASE),
      true
    );

    const saved = await getAllTasks();
    const updatedParent = saved.find((entry) => entry.id === parent.id);
    const updatedChild = saved.find((entry) => entry.id === child.id);
    assert.strictEqual(updatedParent?.schedulingHoldUntil, SUBSECTION_HOLD_UNTIL_RELEASE);
    assert.strictEqual(updatedParent?.scheduleStatus, "unscheduled");
    assert.strictEqual(updatedParent?.scheduledStart, null);
    assert.deepStrictEqual(updatedParent?.scheduledInstances, []);
    assert.strictEqual(updatedChild?.scheduleStatus, "unscheduled");
    assert.strictEqual(updatedChild?.scheduledStart, null);
    assert.deepStrictEqual(updatedChild?.scheduledInstances, []);
    assert.deepStrictEqual(messages, [{ type: "calendar-sync-start" }]);
  });

  it("keeps menu date ranges valid when one side crosses the other", async () => {
    const task = {
      id: "task-menu-date-range",
      title: "Menu date range",
      priority: 2,
      durationMin: 30,
      section: "section-a",
      subsection: "",
      startFrom: "2026-05-10T07:00:00.000Z",
      deadline: "2026-05-12T07:00:00.000Z"
    };
    state.tasksCache = [task];
    await saveTask(task);

    assert.strictEqual(
      await applyTaskMenuDeadlineUpdate(task.id, "2026-05-08T07:00:00.000Z"),
      true
    );
    let saved = await getAllTasks();
    let updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.startFrom, null);
    assert.strictEqual(updated?.deadline, "2026-05-08T07:00:00.000Z");

    assert.strictEqual(
      await applyTaskMenuStartFromUpdate(task.id, "2026-05-14T07:00:00.000Z"),
      true
    );
    saved = await getAllTasks();
    updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.startFrom, "2026-05-14T07:00:00.000Z");
    assert.strictEqual(updated?.deadline, null);
  });

  it("moves a task to a new section and subsection from the menu", async () => {
    const task = {
      id: "task-menu-move",
      title: "Move me",
      priority: 3,
      durationMin: 45,
      section: "section-a",
      subsection: ""
    };
    state.tasksCache = [task];
    await saveTask(task);

    const moved = await applyTaskMenuMoveUpdate(task.id, JSON.stringify(["section-b", "sub-2"]));

    assert.strictEqual(moved, true);
    const saved = await getAllTasks();
    const updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.section, "section-b");
    assert.strictEqual(updated?.subsection, "sub-2");
  });

  it("shows an undo banner for menu moves and restores the previous destination", async () => {
    const task = {
      id: "task-menu-move-undo",
      title: "Undo move",
      priority: 3,
      durationMin: 45,
      section: "section-a",
      subsection: "sub-1"
    };
    state.tasksCache = [task];
    await saveTask(task);
    let undoMessage = "";
    let undoHandler = null;

    const moved = await applyTaskMenuMoveUpdate(
      task.id,
      JSON.stringify(["section-b", "sub-2"]),
      {
        showUndoBannerFn: (message, handler) => {
          undoMessage = message;
          undoHandler = handler;
        },
        loadTasksFn: async () => {
          state.tasksCache = await getAllTasks();
        }
      }
    );

    assert.strictEqual(moved, true);
    assert.strictEqual(undoMessage, "1 task moved");
    assert.strictEqual(typeof undoHandler, "function");
    let saved = await getAllTasks();
    assert.strictEqual(saved.find((entry) => entry.id === task.id)?.section, "section-b");

    await undoHandler();

    saved = await getAllTasks();
    const restored = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(restored?.section, "section-a");
    assert.strictEqual(restored?.subsection, "sub-1");
    assert.strictEqual(state.tasksCache.find((entry) => entry.id === task.id)?.section, "section-a");
  });

  it("does not show an undo banner when the menu move keeps the same destination", async () => {
    const task = {
      id: "task-menu-move-same",
      title: "Same destination",
      priority: 3,
      durationMin: 45,
      section: "section-a",
      subsection: "sub-1"
    };
    state.tasksCache = [task];
    await saveTask(task);
    let undoShown = false;

    const moved = await applyTaskMenuMoveUpdate(
      task.id,
      JSON.stringify(["section-a", "sub-1"]),
      {
        showUndoBannerFn: () => {
          undoShown = true;
        }
      }
    );

    assert.strictEqual(moved, false);
    assert.strictEqual(undoShown, false);
  });

  it("detaches a moved subtask root and keeps its descendants attached", async () => {
    const parent = {
      id: "task-menu-parent",
      title: "Parent",
      priority: 2,
      durationMin: 30,
      minBlockMin: 15,
      section: "section-a",
      subsection: "",
      timeMapIds: ["tm-1"]
    };
    const child = {
      id: "task-menu-child",
      title: "Child",
      priority: 1,
      durationMin: 15,
      minBlockMin: 15,
      section: "section-a",
      subsection: "",
      subtaskParentId: parent.id,
      timeMapIds: ["tm-2"]
    };
    const grandchild = {
      id: "task-menu-grandchild",
      title: "Grandchild",
      priority: 1,
      durationMin: 10,
      minBlockMin: 10,
      section: "section-a",
      subsection: "",
      subtaskParentId: child.id,
      timeMapIds: ["tm-3"]
    };
    state.tasksCache = [parent, child, grandchild];
    await Promise.all([saveTask(parent), saveTask(child), saveTask(grandchild)]);

    const moved = await applyTaskMenuMoveUpdate(child.id, JSON.stringify(["section-b", "sub-2"]));

    assert.strictEqual(moved, true);
    const saved = await getAllTasks();
    const updatedChild = saved.find((entry) => entry.id === child.id);
    const updatedGrandchild = saved.find((entry) => entry.id === grandchild.id);
    assert.strictEqual(updatedChild?.section, "section-b");
    assert.strictEqual(updatedChild?.subsection, "sub-2");
    assert.strictEqual(updatedChild?.subtaskParentId, null);
    assert.strictEqual(updatedGrandchild?.section, "section-b");
    assert.strictEqual(updatedGrandchild?.subsection, "sub-2");
    assert.strictEqual(updatedGrandchild?.subtaskParentId, child.id);
  });

  it("rejects moves without a section and empty task ids", async () => {
    const task = {
      id: "task-menu-no-section",
      title: "Clear move",
      priority: 3,
      durationMin: 30,
      section: "section-a",
      subsection: "sub-1"
    };
    state.tasksCache = [task];
    await saveTask(task);

    assert.strictEqual(await applyTaskMenuPriorityUpdate("", "5"), false);
    assert.strictEqual(
      await applyTaskMenuMoveUpdate(task.id, JSON.stringify(["", "ignored"])),
      false
    );

    const saved = await getAllTasks();
    const updated = saved.find((entry) => entry.id === task.id);
    assert.strictEqual(updated?.section, "section-a");
    assert.strictEqual(updated?.subsection, "sub-1");
  });

  it("returns false for invalid menu update payloads", async () => {
    const task = {
      id: "task-menu-invalid",
      title: "Invalid",
      priority: 1,
      durationMin: 15,
      section: "",
      subsection: ""
    };
    state.tasksCache = [task];
    await saveTask(task);

    assert.strictEqual(await applyTaskMenuPriorityUpdate(task.id, "bad"), false);
    assert.strictEqual(await applyTaskMenuDurationUpdate("missing", "30"), false);
    assert.strictEqual(await applyTaskMenuMinBlockUpdate(task.id, "bad"), false);
    assert.strictEqual(await applyTaskMenuMoveUpdate(task.id, "not-json"), false);
    assert.strictEqual(await applyTaskMenuHoldUpdate(task.id, "bad-date"), false);
  });
});
