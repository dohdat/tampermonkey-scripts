import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import {
  handleTaskSelectionShortcutKeydown,
  initTaskSelectionShortcut
} from "../src/ui/tasks/task-selection-shortcut.js";
import { domRefs } from "../src/ui/constants.js";
import { state } from "../src/ui/state/page-state.js";
import { clearActiveCalendarEventModalState, setActiveTaskCalendarEventModalState } from "../src/ui/calendar-event-modal-state.js";

class FakeClassList {
  constructor(initial = []) {
    this.values = new Set(initial);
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
}

function createFakeActionButton() {
  return {
    clickCount: 0,
    click() {
      this.clickCount += 1;
    }
  };
}

function createFakeCard(taskId, testAttrs = []) {
  const buttons = new Map(
    testAttrs.map((testAttr) => [testAttr, createFakeActionButton()])
  );
  const menu = { dataset: { taskMenu: taskId } };
  const toggle = {};

  return {
    dataset: { taskId },
    querySelector(selector) {
      const attrMatch = selector.match(/^\[data-test-skedpal="([^"]+)"\]$/);
      if (attrMatch) {
        return buttons.get(attrMatch[1]) || null;
      }
      if (selector === `[data-task-menu="${taskId}"]`) {return menu;}
      if (selector === `[data-task-menu-toggle="${taskId}"]`) {return toggle;}
      return null;
    },
    buttons
  };
}

function createKeyboardEvent(key, target = {}) {
  return {
    key,
    target,
    preventDefaultCalled: false,
    stopPropagationCalled: false,
    preventDefault() {
      this.preventDefaultCalled = true;
    },
    stopPropagation() {
      this.stopPropagationCalled = true;
    }
  };
}

describe("task selection shortcut", () => {
  let listeners;
  let originalDocument;

  beforeEach(() => {
    listeners = new Map();
    originalDocument = global.document;
    global.document = {
      addEventListener(type, handler) {
        listeners.set(type, handler);
      },
      removeEventListener(type, handler) {
        if (listeners.get(type) === handler) {
          listeners.delete(type);
        }
      }
    };
    domRefs.taskFormWrap = null;
    state.bulkEditActive = false;
    state.taskMenuOpenId = "";
  });

  afterEach(() => {
    global.document = originalDocument;
    domRefs.taskFormWrap = null;
    state.bulkEditActive = false;
    state.taskMenuOpenId = "";
  });

  it("reuses the selected card menu actions for single-task shortcuts", async () => {
    const selectedCard = createFakeCard("task-1");
    let openedMenuTaskId = "";

    const event = createKeyboardEvent("e");
    const handled = await handleTaskSelectionShortcutKeydown(event, {
      getSelectedTaskCards: () => [selectedCard],
      openTaskActionMenu: (taskId) => {
        openedMenuTaskId = taskId;
        selectedCard.buttons.set("task-menu-edit", createFakeActionButton());
        return true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(openedMenuTaskId, "task-1");
    assert.strictEqual(selectedCard.buttons.get("task-menu-edit").clickCount, 1);
    assert.strictEqual(event.preventDefaultCalled, true);
    assert.strictEqual(event.stopPropagationCalled, true);
  });

  it("leaves G to the open calendar task popup even when another task is selected", async () => {
    setActiveTaskCalendarEventModalState({ id: "calendar-task" }, {});
    const event = createKeyboardEvent("g");
    try {
      assert.equal(await handleTaskSelectionShortcutKeydown(event, {
        getSelectedTaskCards: () => assert.fail("G must stay with the calendar task")
      }), false);
      assert.equal(event.preventDefaultCalled, false);
    } finally {
      clearActiveCalendarEventModalState();
    }
  });

  it("opens focused bulk edit fields for multi-selection shortcuts", async () => {
    const event = createKeyboardEvent("u");
    const openings = [];

    const handled = await handleTaskSelectionShortcutKeydown(event, {
      getSelectedTaskCards: () => [createFakeCard("task-1"), createFakeCard("task-2")],
      getSelectedTaskIds: () => ["task-1", "task-2"],
      openBulkEditBanner: (fallbackTaskId, options) => {
        openings.push({ fallbackTaskId, options });
      }
    });

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(openings, [{
      fallbackTaskId: "",
      options: { focusField: "duration" }
    }]);
    assert.strictEqual(event.preventDefaultCalled, true);
  });

  it("routes multi-selection duplicate, reminder, and delete shortcuts through bulk actions", async () => {
    const duplicateEvent = createKeyboardEvent("d");
    const reminderEvent = createKeyboardEvent("r");
    const deleteEvent = createKeyboardEvent("x");
    const calls = [];
    const selectedCards = [createFakeCard("task-1"), createFakeCard("task-2")];

    const duplicateHandled = await handleTaskSelectionShortcutKeydown(duplicateEvent, {
      getSelectedTaskCards: () => selectedCards,
      getSelectedTaskIds: () => ["task-1", "task-2"],
      runBulkEditDuplicateAction: async (taskIds) => {
        calls.push({ type: "duplicate", taskIds });
        return true;
      }
    });
    const reminderHandled = await handleTaskSelectionShortcutKeydown(reminderEvent, {
      getSelectedTaskCards: () => selectedCards,
      getSelectedTaskIds: () => ["task-1", "task-2"],
      runBulkEditReminderAction: (taskIds) => {
        calls.push({ type: "reminder", taskIds });
        return true;
      }
    });
    const deleteHandled = await handleTaskSelectionShortcutKeydown(deleteEvent, {
      getSelectedTaskCards: () => selectedCards,
      getSelectedTaskIds: () => ["task-1", "task-2"],
      deleteSelectedTasks: async () => {
        calls.push({ type: "delete" });
        return true;
      }
    });

    assert.strictEqual(duplicateHandled, true);
    assert.strictEqual(reminderHandled, true);
    assert.strictEqual(deleteHandled, true);
    assert.deepStrictEqual(calls, [
      { type: "duplicate", taskIds: ["task-1", "task-2"] },
      { type: "reminder", taskIds: ["task-1", "task-2"] },
      { type: "delete" }
    ]);
  });

  it("ignores shortcuts while focus is inside an input or interactive control", async () => {
    const inputEvent = createKeyboardEvent("e", { tagName: "INPUT" });
    const buttonEvent = createKeyboardEvent("e", {
      closest(selector) {
        if (selector === "button, a, input, textarea, select, label") {
          return {};
        }
        return null;
      }
    });
    const notesEditorEvent = createKeyboardEvent("/", {
      closest(selector) {
        if (selector.includes('[data-test-skedpal="task-notes-editorjs"]')) {
          return {};
        }
        return null;
      }
    });
    const notesPopoverEvent = createKeyboardEvent("u", {
      closest(selector) {
        if (selector.includes(".ce-popover")) {
          return {};
        }
        return null;
      }
    });
    const selectedCard = createFakeCard("task-1", ["task-menu-edit"]);

    const inputHandled = await handleTaskSelectionShortcutKeydown(inputEvent, {
      getSelectedTaskCards: () => [selectedCard]
    });
    const buttonHandled = await handleTaskSelectionShortcutKeydown(buttonEvent, {
      getSelectedTaskCards: () => [selectedCard]
    });
    const notesEditorHandled = await handleTaskSelectionShortcutKeydown(notesEditorEvent, {
      getSelectedTaskCards: () => [selectedCard]
    });
    const notesPopoverHandled = await handleTaskSelectionShortcutKeydown(notesPopoverEvent, {
      getSelectedTaskCards: () => [selectedCard]
    });

    assert.strictEqual(inputHandled, false);
    assert.strictEqual(buttonHandled, false);
    assert.strictEqual(notesEditorHandled, false);
    assert.strictEqual(notesPopoverHandled, false);
    assert.strictEqual(selectedCard.buttons.get("task-menu-edit").clickCount, 0);
  });

  it("ignores shortcut events with missing keys or modifier keys", async () => {
    const selectedCard = createFakeCard("task-1", ["task-menu-edit"]);

    const missingKeyHandled = await handleTaskSelectionShortcutKeydown({}, {
      getSelectedTaskCards: () => [selectedCard]
    });
    const modifiedHandled = await handleTaskSelectionShortcutKeydown({
      key: "e",
      ctrlKey: true
    }, {
      getSelectedTaskCards: () => [selectedCard]
    });

    assert.strictEqual(missingKeyHandled, false);
    assert.strictEqual(modifiedHandled, false);
    assert.strictEqual(selectedCard.buttons.get("task-menu-edit").clickCount, 0);
  });

  it("ignores shortcuts when the task form, task menu, or bulk edit is active", async () => {
    const selectedCard = createFakeCard("task-1", ["task-menu-edit"]);
    domRefs.taskFormWrap = { classList: new FakeClassList() };

    const formHandled = await handleTaskSelectionShortcutKeydown(createKeyboardEvent("e"), {
      getSelectedTaskCards: () => [selectedCard]
    });

    domRefs.taskFormWrap = null;
    state.taskMenuOpenId = "task-1";
    const menuHandled = await handleTaskSelectionShortcutKeydown(createKeyboardEvent("e"), {
      getSelectedTaskCards: () => [selectedCard]
    });

    state.taskMenuOpenId = "";
    state.bulkEditActive = true;
    const bulkHandled = await handleTaskSelectionShortcutKeydown(createKeyboardEvent("e"), {
      getSelectedTaskCards: () => [selectedCard]
    });

    assert.strictEqual(formHandled, false);
    assert.strictEqual(menuHandled, false);
    assert.strictEqual(bulkHandled, false);
    assert.strictEqual(selectedCard.buttons.get("task-menu-edit").clickCount, 0);
  });

  it("returns false for unsupported multi-selection shortcuts", async () => {
    const handled = await handleTaskSelectionShortcutKeydown(createKeyboardEvent("q"), {
      getSelectedTaskCards: () => [createFakeCard("task-1"), createFakeCard("task-2")],
      getSelectedTaskIds: () => ["task-1", "task-2"]
    });

    assert.strictEqual(handled, false);
  });

  it("registers and removes the document listener", () => {
    const cleanup = initTaskSelectionShortcut();

    assert.strictEqual(typeof listeners.get("keydown"), "function");

    cleanup();

    assert.strictEqual(listeners.has("keydown"), false);
  });

  it("routes registered listener events through the shortcut handler", async () => {
    const selectedCard = createFakeCard("task-1", ["task-menu-edit"]);
    let openedMenuTaskId = "";
    const cleanup = initTaskSelectionShortcut({
      getSelectedTaskCards: () => [selectedCard],
      openTaskActionMenu: (taskId) => {
        openedMenuTaskId = taskId;
        return true;
      }
    });

    await listeners.get("keydown")(createKeyboardEvent("e"));

    assert.strictEqual(openedMenuTaskId, "task-1");
    assert.strictEqual(selectedCard.buttons.get("task-menu-edit").clickCount, 1);

    cleanup();
  });
});
