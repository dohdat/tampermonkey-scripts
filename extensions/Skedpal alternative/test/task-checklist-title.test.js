import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => []
};

const {
  appendTaskChecklistTitleSuffix,
  getTaskChecklistCompletionState,
  getTaskChecklistTitleItems,
  getTaskChecklistTitleText,
  hasIncompleteTaskChecklistItems,
  isTaskChecklistCompletionBlocked,
  renderTaskChecklistTitle,
  shouldShowTaskChecklistTitle,
  syncTaskChecklistTitleSuffix
} = await import("../src/ui/tasks/task-checklist-title.js");
const { buildEventTitle, syncCalendarEventChecklistTitle } = await import("../src/ui/calendar-event-title.js");
const { previewTaskNotesDraft } = await import("../src/ui/tasks/task-detail-updates.js");
const {
  clearActiveCalendarEventModalState,
  deferCalendarEventChecklistTitle,
  setActiveTaskCalendarEventModalState
} = await import("../src/ui/calendar-event-modal-state.js");

class FakeTitleNode {
  constructor() {
    this.attributes = {};
    this.children = [];
    this.listeners = {};
    this.classList = { add: () => {}, toggle: (name, enabled) => { if (enabled) {this.className = name;} } };
  }

  appendChild(node) {
    node.parentNode = this;
    this.children.push(node);
    return node;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  querySelector(selector) {
    const testId = selector.match(/"(.+)"/u)?.[1] || "";
    return this.children.find((child) => child.attributes?.["data-test-skedpal"] === testId) || null;
  }

  removeChild(node) {
    this.children = this.children.filter((child) => child !== node);
  }

  remove() {
    this.parentNode?.removeChild(this);
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type) {
    delete this.listeners[type];
  }
}

describe("task checklist title", () => {
  it("derives ordered checklist items and completion state from Notes", () => {
    const items = getTaskChecklistTitleItems("<ul><li>[ ] Milk</li><li>[x] Prune juice</li><li>Solid food</li></ul>");

    assert.deepStrictEqual(items, [
      { checked: false, text: "Milk" },
      { checked: true, text: "Prune juice" }
    ]);
  });

  it("shows checked and total counts by default and respects an off setting", () => {
    const task = {
      title: "Prep",
      notes: "<ul><li>[ ] Milk</li><li>[x] Prune juice</li></ul>"
    };

    assert.strictEqual(shouldShowTaskChecklistTitle(task), true);
    assert.strictEqual(getTaskChecklistTitleText(task), "Prep (1/2)");
    assert.strictEqual(getTaskChecklistTitleText({
      ...task,
      notes: "[ ] Milk\n[ ] Bottles\n[ ] Sleep sack\n[ ] Food\n[ ] Water"
    }), "Prep (0/5)");
    task.checklistTitleEnabled = false;
    assert.strictEqual(shouldShowTaskChecklistTitle(task), false);
    assert.strictEqual(getTaskChecklistTitleText(task), "Prep");
  });

  it("requires every checklist item to be checked before completing a task", () => {
    assert.strictEqual(hasIncompleteTaskChecklistItems({ notes: "[x] Milk\n[ ] Prune juice" }), true);
    assert.strictEqual(hasIncompleteTaskChecklistItems({ notes: "[x] Milk\n[x] Prune juice" }), false);
    assert.strictEqual(hasIncompleteTaskChecklistItems({ notes: "Plain notes" }), false);
    assert.strictEqual(isTaskChecklistCompletionBlocked({ completed: false, notes: "[ ] Milk" }), true);
    assert.strictEqual(isTaskChecklistCompletionBlocked({ completed: true, notes: "[ ] Milk" }), false);
  });

  it("enables completion as soon as every checklist item is checked", () => {
    assert.deepStrictEqual(
      getTaskChecklistCompletionState({ notes: "[ ] Milk" }),
      { disabled: true, tooltip: "Complete every checklist item first" }
    );
    assert.deepStrictEqual(
      getTaskChecklistCompletionState({ notes: "[x] Milk" }),
      { disabled: false, tooltip: "Mark completed" }
    );
  });

  it("allows a task to close once every checklist item has a recorded result", () => {
    const notes = "[x] Milk\n[-] Prune juice";
    assert.deepStrictEqual(getTaskChecklistTitleItems(notes)[1], { checked: false, failed: true, text: "Prune juice" });
    assert.strictEqual(isTaskChecklistCompletionBlocked({ notes }), false);
    assert.strictEqual(isTaskChecklistCompletionBlocked({ notes: notes + "\n[ ] Water" }), true);
    assert.strictEqual(getTaskChecklistTitleText({ title: "Prep", notes: notes + "\n[ ] Water" }), "Prep (1/3) × Prune juice");
  });

  it("updates every visible task completion control during the Notes preview", () => {
    const completeButton = {
      attributes: {},
      disabled: true,
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      }
    };
    const title = {
      attributes: {},
      querySelector: () => null,
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      }
    };
    const taskCard = {
      dataset: { taskId: "task-preview" },
      querySelector: (selector) => selector.includes("task-complete-btn") ? completeButton : title
    };
    const previousQuerySelectorAll = global.document.querySelectorAll;
    global.document.querySelectorAll = () => [taskCard, taskCard];
    const task = { id: "task-preview", notes: "[ ] Milk" };

    previewTaskNotesDraft(task, "[x] Milk", { deferTitleUpdates: true });

    assert.strictEqual(completeButton.disabled, false);
    assert.strictEqual(completeButton.attributes["aria-disabled"], "false");
    assert.strictEqual(completeButton.attributes["data-skedpal-tooltip"], "Mark completed");
    assert.deepStrictEqual(title.attributes, {});
    global.document.querySelectorAll = previousQuerySelectorAll;
  });

  it("updates a visible calendar title from its own repeat occurrence", () => {
    const priorDocument = global.document;
    global.document = {
      createElement: () => new FakeTitleNode(),
      createTextNode: (textContent) => ({ textContent })
    };
    const title = new FakeTitleNode();
    const block = {
      attributes: {},
      dataset: {
        eventTaskId: "task-preview",
        eventStart: "2026-11-22T20:00:00.000Z",
        eventTitleOverride: ""
      },
      querySelector: () => title,
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      }
    };
    const task = {
      id: "task-preview",
      title: "Prep",
      checklistTitleEnabled: true,
      notes: "[ ] Milk",
      repeat: { unit: "day", dayMode: "completion" },
      checklistNotesByOccurrence: { "2026-11-22": "[x] Milk" }
    };

    assert.strictEqual(syncCalendarEventChecklistTitle(block, task), true);
    assert.strictEqual(block.attributes["data-skedpal-tooltip"], "Prep (1/1)");
    global.document = priorDocument;
  });

  it("holds the calendar block count during Notes edits and updates it after close", () => {
    const priorDocument = global.document;
    global.document = {
      createElement: () => new FakeTitleNode(),
      createTextNode: (textContent) => ({ textContent })
    };
    try {
      const task = {
        id: "title-deferral",
        title: "Prep",
        checklistTitleEnabled: true,
        notes: "[ ] Milk\n[ ] Bottles\n[ ] Sleep sack\n[ ] Food"
      };
      const title = new FakeTitleNode();
      const block = {
        dataset: { eventTaskId: task.id, eventStart: "2026-11-22T20:00:00.000Z" },
        querySelector: () => title,
        setAttribute() {}
      };
      const start = new Date(block.dataset.eventStart);
      deferCalendarEventChecklistTitle(task);
      setActiveTaskCalendarEventModalState(task, { taskId: task.id });
      deferCalendarEventChecklistTitle(task);
      task.notes = "[x] Milk\n[ ] Bottles\n[-] Sleep sack\n[ ] Food";
      deferCalendarEventChecklistTitle(task);
      const rebuilt = buildEventTitle({ event: { ...task, taskId: task.id, start } });
      const checklistSuffix = '[data-test-skedpal="task-checklist-title-suffix"]';
      assert.strictEqual(rebuilt.children[0].children[0].querySelector(checklistSuffix).textContent, " (0/4)");
      syncCalendarEventChecklistTitle(block, task);
      assert.strictEqual(title.children.at(-1).textContent, " (0/4)");
      assert.deepStrictEqual(title.children.at(-1).children, []);
      clearActiveCalendarEventModalState();
      syncCalendarEventChecklistTitle(block, task);
      assert.strictEqual(title.children.at(-1).textContent, " (1/4)");
      const [, mark, failed] = title.children.at(-1).children;
      assert.strictEqual(mark.attributes["aria-label"], "Failed");
      assert.strictEqual(failed.textContent, "Sleep sack");
      assert.strictEqual(getTaskChecklistTitleText(task), "Prep (1/4) × Sleep sack");
      assert.deepStrictEqual(getTaskChecklistTitleItems(task.notes).map((item) => item.text),
        ["Milk", "Bottles", "Sleep sack", "Food"]);
    } finally {
      clearActiveCalendarEventModalState();
      global.document = priorDocument;
    }
  });

  it("keeps the original title when Notes do not contain checklist items", () => {
    assert.strictEqual(
      getTaskChecklistTitleText({ title: "Prep", checklistTitleEnabled: true, notes: "Milk" }),
      "Prep"
    );
  });

  it("uses the fallback title when a checklist title has no base task title", () => {
    assert.strictEqual(
      getTaskChecklistTitleText({ title: " ", notes: "[ ] Done" }, "Untitled task"),
      "Untitled task (0/1)"
    );
    assert.deepStrictEqual(getTaskChecklistTitleItems("[ ]   \n[x] Done"), [
      { checked: true, text: "Done" }
    ]);
  });

  it("renders and replaces the checklist count without changing the base title", () => {
    const priorDocument = global.document;
    global.document = {
      createElement: () => new FakeTitleNode(),
      createTextNode: (textContent) => ({ textContent })
    };
    const task = {
      title: "Prep",
      checklistTitleEnabled: true,
      notes: "<ul><li>[ ] Milk</li><li>[x] Prune juice</li></ul>"
    };
    const title = new FakeTitleNode();

    assert.strictEqual(renderTaskChecklistTitle(title, task), true);
    assert.strictEqual(title.textContent, "Prep");
    assert.strictEqual(title.children[0].attributes["data-test-skedpal"], "task-checklist-title-suffix");
    assert.strictEqual(title.children[0].textContent, " (1/2)");
    assert.strictEqual(syncTaskChecklistTitleSuffix(title, { ...task, notes: "[x] Milk\n[x] Prune juice" }), true);
    assert.deepStrictEqual(title.children.map((child) => child.textContent), [" (2/2)"]);
    assert.strictEqual(syncTaskChecklistTitleSuffix(title, { ...task, checklistTitleEnabled: false }), false);
    assert.deepStrictEqual(title.children, []);
    assert.strictEqual(title.textContent, "Prep");
    global.document = priorDocument;
  });

  it("handles missing title containers safely", () => {
    assert.strictEqual(appendTaskChecklistTitleSuffix(null, {}), false);
    assert.strictEqual(renderTaskChecklistTitle(null, {}), false);
  });

  it("names failed items in order and marks each failure accessibly", () => {
    const priorDocument = global.document;
    global.document = {
      createElement: () => new FakeTitleNode(),
      createTextNode: (textContent) => ({ textContent })
    };
    try {
      const task = { title: "Prep", notes: "[x] Milk\n[-] Water\n[-] Food" };
      const title = new FakeTitleNode();
      renderTaskChecklistTitle(title, task);
      const [suffix] = title.children;
      assert.strictEqual(suffix.textContent, " (1/3)");
      assert.deepStrictEqual(suffix.children.map((part) => part.textContent), [" ", "×\u00a0", "Water", ", ", "×\u00a0", "Food"]);
      const marks = suffix.children.filter((part) => part.attributes?.["data-test-skedpal"] === "task-checklist-title-failed-mark");
      assert.deepStrictEqual(marks.map((mark) => mark.attributes["aria-label"]), ["Failed", "Failed"]);
      assert.strictEqual(getTaskChecklistTitleText(task), "Prep (1/3) × Water, × Food");
    } finally {
      global.document = priorDocument;
    }
  });
});
