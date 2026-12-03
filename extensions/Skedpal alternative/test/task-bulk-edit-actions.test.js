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

  it("skips confirmation when no tasks are selected", async () => {
    const duplicated = await runBulkEditDuplicateAction([], {
      confirmDuplicate: () => assert.fail("No confirmation is needed")
    });

    assert.strictEqual(duplicated, false);
  });

  it("waits for the in-app duplicate dialog and copies only on confirmation", async () => {
    const title = new FakeElement();
    const listeners = new Map();
    const dialog = {
      hidden: true,
      classList: { toggle() {}, contains: () => dialog.hidden },
      toggleAttribute() {},
      setAttribute() {},
      hasAttribute: () => false,
      querySelector: (selector) => selector === "form" ? form : title,
      addEventListener: (type, handler) => listeners.set(type, handler),
      removeEventListener: (type) => listeners.delete(type)
    };
    const form = {
      querySelector: () => null,
      addEventListener: dialog.addEventListener,
      removeEventListener: dialog.removeEventListener
    };
    const submit = (value) => listeners.get("submit")({ preventDefault() {}, submitter: { value } });
    document.getElementById = (id) => id === "task-bulk-duplicate-dialog" ? dialog : null;
    let copiedIds = null;
    const duplicate = () => runBulkEditDuplicateAction(["task-1", "task-2", "task-1"], {
      duplicateTaskTrees: async (taskIds) => {
        copiedIds = taskIds;
        return { rootIds: taskIds };
      },
      showNotificationBanner() {},
      loadTasks: async () => {},
      maybeAutoSortSubsectionOnAdd: async () => {}
    });

    const cancelled = duplicate();
    assert.strictEqual(title.textContent, "Duplicate 2 selected tasks?");
    assert.strictEqual(dialog.hidden, false);
    assert.strictEqual(await duplicate(), false);
    assert.strictEqual(copiedIds, null);
    submit("cancel");
    assert.strictEqual(await cancelled, false);
    assert.strictEqual(listeners.size, 0);

    const escaped = duplicate();
    listeners.get("keydown")({ key: "Escape", preventDefault() {}, stopPropagation() {} });
    assert.strictEqual(await escaped, false);
    assert.strictEqual(dialog.hidden, true);
    assert.strictEqual(listeners.size, 0);

    const confirmed = duplicate();
    submit("duplicate");
    assert.strictEqual(await confirmed, true);
    assert.deepStrictEqual(copiedIds, ["task-1", "task-2"]);
    assert.strictEqual(listeners.size, 0);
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

  it("saves one shared reminder for the selected task ids", async () => {
    const reminder = { repeatDays: 3, message: "Check for replies" };
    const writes = [];
    const deps = {
      promptForTaskMenuReminder: async () => reminder,
      addQuickTaskReminders: async (...args) => {
        writes.push(args);
        return true;
      }
    };

    assert.strictEqual(await runBulkEditReminderAction(["one", "two", "one"], null, deps), true);
    assert.strictEqual(await runBulkEditReminderAction(["two"], { offsetDays: "0" }, deps), true);
    assert.deepStrictEqual(writes, [[["one", "two"], reminder], [["two"], { offsetDays: "0" }]]);
  });

  it("closes More when opening Custom and writes nothing on cancel", async () => {
    const originalBanner = domRefs.taskBulkEditBanner;
    const morePanel = new FakeElement();
    const moreTrigger = new FakeElement();
    moreTrigger.setAttribute("aria-expanded", "true");
    const menuNodes = {
      '[data-test-skedpal="task-bulk-edit-more-panel"]': morePanel,
      '[data-test-skedpal="task-bulk-edit-more-trigger"]': moreTrigger
    };
    domRefs.taskBulkEditBanner = {
      querySelector: (selector) => menuNodes[selector] || null
    };
    try {
      assert.strictEqual(await runBulkEditReminderAction([], null), false);
      assert.strictEqual(morePanel.classList.contains("hidden"), false);
      const saved = await runBulkEditReminderAction(["task-1", "task-2"], null, {
        promptForTaskMenuReminder: async () => {
          assert.strictEqual(morePanel.classList.contains("hidden"), true);
          assert.strictEqual(moreTrigger.attributes["aria-expanded"], "false");
          return null;
        },
        addQuickTaskReminders: async () => assert.fail("Canceled reminder was saved")
      });
      assert.strictEqual(saved, false);
    } finally {
      domRefs.taskBulkEditBanner = originalBanner;
    }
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
