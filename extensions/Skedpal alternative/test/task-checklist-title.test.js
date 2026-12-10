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
  shouldShowTaskChecklistTitle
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

  it("shows checklist items by default and respects an off setting", () => {
    const task = {
      title: "Prep",
      notes: "<ul><li>[ ] Milk</li><li>[x] Prune juice</li></ul>"
    };

    assert.strictEqual(shouldShowTaskChecklistTitle(task), true);
    assert.strictEqual(getTaskChecklistTitleText(task), "Prep: Milk, Prune juice");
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
    assert.strictEqual(getTaskChecklistTitleText({ title: "Prep", notes: notes + "\n[ ] Water" }), "Prep: Water, Milk, × Prune juice");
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
      notes: "[x] Milk",
      repeat: { unit: "day", dayMode: "completion" }
    };

    assert.strictEqual(syncCalendarEventChecklistTitle(block, task), true);
    assert.strictEqual(block.attributes["data-skedpal-tooltip"], "Prep: Milk");
    global.document = priorDocument;
  });

  it("keeps calendar title items unstruck during Notes edits and applies the changes after close", () => {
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
      task.notes = "[x] Milk\n[ ] Bottles\n[x] Sleep sack\n[ ] Food";
      deferCalendarEventChecklistTitle(task);
      const rebuilt = buildEventTitle({ event: { ...task, taskId: task.id, start } });
      assert.strictEqual(rebuilt.children[0].children[0].children[0].children.at(-1).className, "task-checklist-title-item");
      syncCalendarEventChecklistTitle(block, task);
      assert.strictEqual(title.children.at(-1).children.at(-1).className, "task-checklist-title-item");
      const getRenderedOrder = () => title.children.at(-1).children
        .filter((node) => node.attributes?.["data-test-skedpal"] === "task-checklist-title-item")
        .map((node) => node.textContent);
      assert.deepStrictEqual(getRenderedOrder(), ["Milk", "Bottles", "Sleep sack", "Food"]);
      clearActiveCalendarEventModalState();
      syncCalendarEventChecklistTitle(block, task);
      assert.strictEqual(title.children.at(-1).children.at(-1).className, "task-checklist-title-item--checked");
      assert.deepStrictEqual(getRenderedOrder(), ["Bottles", "Food", "Milk", "Sleep sack"]);
      assert.strictEqual(getTaskChecklistTitleText(task), "Prep: Bottles, Food, Milk, Sleep sack");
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
      getTaskChecklistTitleText({}, "Untitled task"),
      "Untitled task"
    );
    assert.deepStrictEqual(getTaskChecklistTitleItems("[ ]   \n[x] Done"), [
      { checked: true, text: "Done" }
    ]);
  });

  it("renders and refreshes title fragments for checked checklist items", () => {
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

    assert.strictEqual(appendTaskChecklistTitleSuffix(title, task), true);
    assert.strictEqual(title.children[0].attributes["data-test-skedpal"], "task-checklist-title-suffix");
    assert.strictEqual(renderTaskChecklistTitle(title, task), true);
    assert.strictEqual(title.textContent, "Prep");
    global.document = priorDocument;
  });

  it("handles missing title containers safely", () => {
    assert.strictEqual(appendTaskChecklistTitleSuffix(null, {}), false);
    assert.strictEqual(renderTaskChecklistTitle(null, {}), false);
  });

  it("renders an accessible failure mark immediately before each failed title phrase", () => {
    const priorDocument = global.document;
    global.document = {
      createElement: () => new FakeTitleNode(),
      createTextNode: (textContent) => ({ textContent })
    };
    try {
      const title = new FakeTitleNode();
      renderTaskChecklistTitle(title, { title: "Prep", notes: "[ ] Water\n[x] Milk\n[-] Prune juice" });
      const [suffix] = title.children;
      const marks = suffix.children.filter((node) =>
        node.attributes?.["data-test-skedpal"] === "task-checklist-title-failed-mark"
      );
      assert.strictEqual(marks.length, 1);
      assert.strictEqual(marks[0].textContent, "×\u00a0");
      assert.strictEqual(marks[0].attributes["aria-label"], "Failed");
      const phrase = suffix.children[suffix.children.indexOf(marks[0]) + 1];
      assert.strictEqual(phrase.className, "task-checklist-title-item--failed");
      assert.strictEqual(phrase.textContent, "Prune juice");
    } finally {
      global.document = priorDocument;
    }
  });
});
