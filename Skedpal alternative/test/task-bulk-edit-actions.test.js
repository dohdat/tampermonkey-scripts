import assert from "assert";
import { beforeEach, describe, it } from "mocha";

import { domRefs } from "../src/ui/constants.js";
import { state } from "../src/ui/state/page-state.js";
import {
  runBulkEditDuplicateAction,
  runBulkEditHoldAction,
  runBulkEditReminderAction
} from "../src/ui/tasks/task-bulk-edit-actions.js";

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  contains(name) {
    return this.values.has(name);
  }

  toggle(name, force) {
    if (force === undefined) {
      if (this.values.has(name)) {
        this.values.delete(name);
        return false;
      }
      this.values.add(name);
      return true;
    }
    if (force) {
      this.values.add(name);
      return true;
    }
    this.values.delete(name);
    return false;
  }
}

class FakeElement {
  constructor() {
    this.classList = new FakeClassList();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.textContent = "";
    this.innerHTML = "";
    this.value = "";
    this.attributes = {};
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  focus() {}

  querySelector() {
    return null;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }
}

describe("task bulk edit actions", () => {
  beforeEach(() => {
    state.tasksCache = [];
    global.document = {
      body: { classList: new FakeClassList() },
      createElement: () => new FakeElement()
    };
    global.window = {};
    global.requestAnimationFrame = (callback) => callback();
    global.setTimeout = (callback) => {
      callback();
      return 0;
    };
  });

  it("resolves default duplicate dependencies when overrides are omitted", async () => {
    let receivedDeps = null;
    const notices = [];
    let confirmationMessage = "";

    const duplicated = await runBulkEditDuplicateAction(["task-1"], {
      confirmDuplicate: (message) => {
        confirmationMessage = message;
        return true;
      },
      duplicateTaskTrees: async (_taskIds, _tasks, deps) => {
        receivedDeps = deps;
        return { rootIds: [], duplicates: [] };
      },
      showNotificationBanner: (message) => {
        notices.push(message);
      }
    });

    assert.strictEqual(duplicated, false);
    assert.strictEqual(confirmationMessage, "Duplicate 1 selected task?");
    assert.strictEqual(typeof receivedDeps.saveTask, "function");
    assert.strictEqual(typeof receivedDeps.loadTasks, "function");
    assert.strictEqual(typeof receivedDeps.maybeAutoSortSubsectionOnAdd, "function");
    assert.deepStrictEqual(notices, ["No duplicates."]);
  });

  it("duplicates successfully without requiring a close callback", async () => {
    const notices = [];

    const duplicated = await runBulkEditDuplicateAction(["task-1"], {
      confirmDuplicate: () => true,
      duplicateTaskTrees: async () => ({
        rootIds: ["task-1"],
        duplicates: [{ id: "task-1-copy" }]
      }),
      showNotificationBanner: (message) => {
        notices.push(message);
      },
      loadTasks: async () => {},
      maybeAutoSortSubsectionOnAdd: async () => {}
    });

    assert.strictEqual(duplicated, true);
    assert.deepStrictEqual(notices, ["1 task duplicated"]);
  });

  it("cancels duplicate when confirmation is declined", async () => {
    let attempted = false;

    const duplicated = await runBulkEditDuplicateAction(["task-1", "task-2"], {
      confirmDuplicate: (message) => {
        assert.strictEqual(message, "Duplicate 2 selected tasks?");
        return false;
      },
      duplicateTaskTrees: async () => {
        attempted = true;
        return { rootIds: ["task-1"], duplicates: [{ id: "copy-1" }] };
      }
    });

    assert.strictEqual(duplicated, false);
    assert.strictEqual(attempted, false);
  });

  it("uses the default confirm prompt when no task ids are available", async () => {
    let confirmationMessage = "";
    global.window.confirm = (message) => {
      confirmationMessage = message;
      return false;
    };

    const duplicated = await runBulkEditDuplicateAction([]);

    assert.strictEqual(duplicated, false);
    assert.strictEqual(confirmationMessage, "Duplicate selected tasks?");
  });

  it("uses the default notification banner when no override is supplied", async () => {
    const notificationBanner = new FakeElement();
    const notificationMessage = new FakeElement();
    const notificationUndoButton = new FakeElement();
    const notificationCloseButton = new FakeElement();
    const notificationToggleButton = new FakeElement();
    const notificationToggleBadge = new FakeElement();
    domRefs.notificationBanner = notificationBanner;
    domRefs.notificationMessage = notificationMessage;
    domRefs.notificationUndoButton = notificationUndoButton;
    domRefs.notificationCloseButton = notificationCloseButton;
    domRefs.notificationToggleButton = notificationToggleButton;
    domRefs.notificationToggleBadge = notificationToggleBadge;
    global.window.setTimeout = (callback) => {
      callback();
      return 0;
    };

    const duplicated = await runBulkEditDuplicateAction(["task-1"], {
      confirmDuplicate: () => true,
      duplicateTaskTrees: async () => ({
        rootIds: [],
        duplicates: []
      })
    });

    assert.strictEqual(duplicated, false);
    assert.strictEqual(notificationMessage.textContent, "No duplicates.");
  });

  it("opens the real bulk reminder modal from the selection action", () => {
    const taskReminderModal = new FakeElement();
    const taskReminderCustomInput = new FakeElement();
    const taskReminderRepeatInput = new FakeElement();
    const taskReminderDays = new FakeElement();
    const taskReminderExistingWrap = new FakeElement();
    const taskReminderExistingList = new FakeElement();
    const taskReminderExistingEmpty = new FakeElement();
    const taskReminderTitle = new FakeElement();
    const taskReminderSubtitle = new FakeElement();
    const taskReminderSaveBtn = new FakeElement();

    taskReminderModal.classList.add("hidden");
    domRefs.taskReminderModal = taskReminderModal;
    domRefs.taskReminderCustomInput = taskReminderCustomInput;
    domRefs.taskReminderRepeatInput = taskReminderRepeatInput;
    domRefs.taskReminderDays = taskReminderDays;
    domRefs.taskReminderExistingWrap = taskReminderExistingWrap;
    domRefs.taskReminderExistingList = taskReminderExistingList;
    domRefs.taskReminderExistingEmpty = taskReminderExistingEmpty;
    domRefs.taskReminderTitle = taskReminderTitle;
    domRefs.taskReminderSubtitle = taskReminderSubtitle;
    domRefs.taskReminderSaveBtn = taskReminderSaveBtn;
    state.tasksCache = [{ id: "task-1", reminders: [] }, { id: "task-2", reminders: [] }];

    const opened = runBulkEditReminderAction(["task-1", "task-2"], {
      clientX: 120,
      clientY: 180
    });

    assert.strictEqual(opened, true);
    assert.strictEqual(taskReminderModal.classList.contains("hidden"), false);
    assert.strictEqual(taskReminderTitle.textContent, "Add reminders");
    assert.strictEqual(taskReminderSaveBtn.textContent, "Add reminders");
  });

  it("puts each selected task on hold and reports the updated count", async () => {
    const updates = [];
    const notices = [];
    let closed = 0;

    const updated = await runBulkEditHoldAction(["task-1", "task-2", "task-1"], "until-release", {
      applyTaskMenuHoldUpdate: async (taskId, holdUntil) => {
        updates.push([taskId, holdUntil]);
        return taskId === "task-1";
      },
      closeBulkEditBanner: () => {
        closed += 1;
      },
      showNotificationBanner: (message) => {
        notices.push(message);
      }
    });

    assert.strictEqual(updated, true);
    assert.deepStrictEqual(updates, [["task-1", "until-release"], ["task-2", "until-release"]]);
    assert.strictEqual(closed, 1);
    assert.deepStrictEqual(notices, ["1 task put on hold"]);
  });
});
