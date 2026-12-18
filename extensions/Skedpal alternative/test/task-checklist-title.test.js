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
  hasTaskNonChecklistNotes,
  isTaskChecklistCompletionBlocked,
  renderTaskChecklistTitle,
  shouldShowTaskChecklistTitle,
  syncTaskChecklistTitleIndicator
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

  get childNodes() {
    return this.children;
  }

  append(...nodes) {
    nodes.forEach((node) => {
      node.remove();
      this.appendChild(node);
    });
  }

  replaceChildren(...nodes) {
    this.textContent = "";
    nodes.forEach((node) => this.appendChild(node));
  }

  set textContent(value) {
    this._textContent = value;
    this.children = [];
  }

  get textContent() {
    return this._textContent;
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

  it("distinguishes additional notes from checklist items in legacy and editor content", () => {
    assert.strictEqual(hasTaskNonChecklistNotes("[ ] Milk\n[x] Food\n[-] Water\n[ ]"), false);
    assert.strictEqual(hasTaskNonChecklistNotes("<ul><li>[ ] Milk</li></ul><p>Bring a bag.</p>"), true);
    const checklist = { type: "list", data: { style: "checklist", items: ["Milk"] } };
    const notes = { type: "paragraph", data: { text: "Bring a bag." } };
    assert.strictEqual(hasTaskNonChecklistNotes(JSON.stringify({ blocks: [checklist] })), false);
    assert.strictEqual(hasTaskNonChecklistNotes(JSON.stringify({ blocks: [checklist, notes] })), true);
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
        eventEnd: "2026-11-22T20:15:00.000Z",
        eventTitleOverride: ""
      },
      querySelector: (selector) => selector.includes('"calendar-event-title"') ? null : title,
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
    assert.strictEqual(block.attributes["data-skedpal-tooltip"], "Prep · Checklist complete: 1 of 1 checked");
    assert.match(block.attributes["aria-label"], /Prep · Checklist complete: 1 of 1 checked\./u);
    const indicator = title.children[1];
    assert.strictEqual(indicator.attributes["data-checklist-status"], "done");
    assert.strictEqual(indicator.attributes["aria-label"], "Checklist complete: 1 of 1 checked");
    assert.strictEqual(indicator.children[0].textContent, "1");
    assert.strictEqual(indicator.children[0].children[0].textContent, "/1");
    global.document = priorDocument;
  });

  it("holds the calendar checklist count and next item during Notes edits and updates both after close", () => {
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
      task.notes = "[x] Milk\n[-] Bottles\n[ ] Sleep sack\n[ ] Food";
      deferCalendarEventChecklistTitle(task);
      const rebuilt = buildEventTitle({ event: { ...task, taskId: task.id, start } });
      const checklistSelector = '[data-test-skedpal="calendar-event-checklist"]';
      const nextItemSelector = '[data-test-skedpal="calendar-event-checklist-next"]';
      const getCount = (node) => {
        const count = node.querySelector(checklistSelector).children[0];
        return count.textContent + count.children[0].textContent;
      };
      assert.strictEqual(getCount(rebuilt.children[0].children[0]), "0/4");
      assert.strictEqual(rebuilt.children[0].children[0].querySelector(nextItemSelector).textContent, "\u00a0-\u00a0Milk");
      syncCalendarEventChecklistTitle(block, task);
      assert.strictEqual(getCount(title), "0/4");
      assert.strictEqual(title.querySelector(checklistSelector).attributes["data-checklist-status"], "open");
      assert.strictEqual(title.querySelector(nextItemSelector).textContent, "\u00a0-\u00a0Milk");
      clearActiveCalendarEventModalState();
      syncCalendarEventChecklistTitle(block, task);
      assert.strictEqual(getCount(title), "1/4");
      const indicator = title.querySelector(checklistSelector);
      assert.strictEqual(indicator.attributes["data-checklist-status"], "failed");
      assert.strictEqual(indicator.attributes["aria-label"], "Checklist: 1 of 4 checked. Failed: Bottles");
      assert.strictEqual(indicator.children.length, 1);
      assert.strictEqual(title.querySelector(nextItemSelector).textContent, "\u00a0-\u00a0Sleep sack");
      assert.strictEqual(getTaskChecklistTitleText(task), "Prep (1/4) × Bottles");
      assert.deepStrictEqual(getTaskChecklistTitleItems(task.notes).map((item) => item.text),
        ["Milk", "Bottles", "Sleep sack", "Food"]);
    } finally {
      clearActiveCalendarEventModalState();
      global.document = priorDocument;
    }
  });

  it("keeps the failed icon and total after every item has a result and respects title overrides and opt-outs", () => {
    const priorDocument = global.document;
    global.document = { createElement: () => new FakeTitleNode() };
    try {
      const event = { title: "Prep (1/2)", originalTaskTitle: "Prep", notes: "[x] Milk\n[-] Water" };
      const title = buildEventTitle({ event }).children[0].children[0];
      const icon = title.children[1];
      assert.strictEqual(title.querySelector('[data-test-skedpal="calendar-event-checklist-next"]'), null);
      assert.strictEqual(icon.attributes["data-checklist-status"], "failed");
      assert.strictEqual(icon.attributes["aria-label"], "Checklist: 1 of 2 checked. Failed: Water");
      assert.strictEqual(icon.children[0].textContent, "1");
      assert.strictEqual(icon.children[0].children[0].textContent, "/2");
      assert.match(icon.innerHTML, /M2 1\.5l3 3m0-3-3 3/u);

      const optedOut = buildEventTitle({ event: { ...event, checklistTitleEnabled: false, title: "Prep" } });
      assert.strictEqual(optedOut.textContent, "Prep");
      assert.strictEqual(optedOut.children.length, 0);
      const overridden = buildEventTitle({ event: { ...event, titleOverride: "Custom title", title: "Custom title" } });
      assert.strictEqual(overridden.children[0].children[0].textContent, "Custom title");
      assert.strictEqual(overridden.children[0].children[0].children.length, 0);
    } finally {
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

  it("renders the checklist suffix in the calendar event modal title", () => {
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
    global.document = priorDocument;
  });

  it("uses the calendar indicator in task rows and updates it without rebuilding the title link", () => {
    const priorDocument = global.document;
    global.document = { createElement: () => new FakeTitleNode() };
    try {
      const title = new FakeTitleNode();
      const link = title.appendChild(new FakeTitleNode());
      const task = { title: "Prep", notes: "[x] Milk\n[ ] Water" };
      const calendarTitle = buildEventTitle({ event: task });
      const calendarIndicator = calendarTitle.children[0].children[0].querySelector('[data-test-skedpal="calendar-event-checklist"]');

      assert.strictEqual(syncTaskChecklistTitleIndicator(title, task), true);
      const [label, indicator] = title.children;
      assert.deepStrictEqual(label.children, [link]);
      assert.strictEqual(indicator.className, calendarIndicator.className);
      assert.strictEqual(indicator.innerHTML.replaceAll("task-title-checklist", "calendar-event-checklist"), calendarIndicator.innerHTML);
      assert.strictEqual(indicator.attributes["aria-label"], "Checklist: 1 of 2 checked");
      assert.strictEqual(indicator.children[0].children[0].textContent, "/2");

      assert.strictEqual(syncTaskChecklistTitleIndicator(title, { ...task, notes: "[x] Milk\n[-] Water" }), true);
      assert.deepStrictEqual(title.children[0].children, [link]);
      assert.strictEqual(title.children.length, 2);
      assert.strictEqual(title.children[1].attributes["data-checklist-status"], "failed");
      assert.strictEqual(title.children[1].attributes["aria-label"], "Checklist: 1 of 2 checked. Failed: Water");
      title.dataset = { inlineEditing: "true" };
      assert.strictEqual(syncTaskChecklistTitleIndicator(title, task), false);
      delete title.dataset.inlineEditing;
      assert.strictEqual(syncTaskChecklistTitleIndicator(title, { ...task, checklistTitleEnabled: false }), false);
      assert.deepStrictEqual(title.children, [label]);
    } finally {
      global.document = priorDocument;
    }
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
