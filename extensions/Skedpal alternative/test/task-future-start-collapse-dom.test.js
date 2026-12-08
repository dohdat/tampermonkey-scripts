import assert from "assert";
import { afterEach, describe, it } from "mocha";
import { applyFutureStartCollapseDomState } from "../src/ui/tasks/task-future-start-collapse-dom.js";

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(value) {
    this.values.add(value);
  }

  remove(value) {
    this.values.delete(value);
  }
}

class FakeElement {
  constructor(testId = "") {
    this.dataset = {};
    this.attributes = {};
    this.children = [];
    this.parentElement = null;
    this.classList = new FakeClassList();
    this.className = "";
    this.hidden = false;
    this.innerHTML = "";
    this.textContent = "";
    if (testId) {
      this.setAttribute("data-test-skedpal", testId);
    }
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  getAttribute(name) {
    return this.attributes[name];
  }
}

function buildToggle(zoneId, list) {
  const toggle = new FakeElement("task-future-start-toggle");
  toggle.dataset.toggleFutureStartCollapse = zoneId;
  toggle.setAttribute("aria-controls", "subsection-list");
  toggle.ownerDocument = { getElementById: (id) => id === "subsection-list" ? list : null };
  return toggle;
}

function buildTaskCard(taskId, startsLater = false) {
  const card = new FakeElement("task-card");
  card.dataset.taskId = taskId;
  if (startsLater) {card.dataset.taskFutureStartGroup = "true";}
  return card;
}

describe("future-start collapse DOM sync", () => {
  const originalDocument = global.document;

  afterEach(() => {
    global.document = originalDocument;
  });

  it("hides and restores future-start cards without replacing the task list", () => {
    const zoneId = "section:one|subsection:two";
    const list = new FakeElement("subsection-task-zone");
    const todayCard = buildTaskCard("today");
    const toggle = buildToggle(zoneId, list);
    const futureA = buildTaskCard("future-a", true);
    const futureB = buildTaskCard("future-b", true);
    const addRow = new FakeElement("task-add-row");
    list.appendChild(todayCard);
    list.appendChild(futureA);
    list.appendChild(futureB);
    list.appendChild(addRow);

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set([zoneId]),
      collapsedTasks: new Set(),
      tasksCache: [{ id: "today" }, { id: "future-a" }, { id: "future-b" }],
      tasksTimeMapsCache: []
    }, toggle);

    assert.strictEqual(toggle.attributes["aria-expanded"], "false");
    assert.strictEqual(futureA.hidden, true);
    assert.strictEqual(futureA.dataset.taskFutureStartHidden, "true");
    assert.strictEqual(futureB.hidden, true);
    assert.strictEqual(todayCard.hidden, false);
    assert.strictEqual(addRow.hidden, false);

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set(),
      collapsedTasks: new Set(),
      tasksCache: [{ id: "today" }, { id: "future-a" }, { id: "future-b" }],
      tasksTimeMapsCache: []
    }, toggle);

    assert.strictEqual(toggle.attributes["aria-expanded"], "true");
    assert.deepStrictEqual(list.children, [todayCard, futureA, futureB, addRow]);
    assert.strictEqual(futureA.hidden, false);
    assert.strictEqual(futureA.dataset.taskFutureStartHidden, undefined);
    assert.strictEqual(futureB.hidden, false);
  });

  it("keeps collapsed descendants hidden when expanding the future-start zone", () => {
    const zoneId = "section:one|subsection:two";
    const list = new FakeElement("subsection-task-zone");
    const toggle = buildToggle(zoneId, list);
    const child = buildTaskCard("child", true);
    child.hidden = true;
    child.dataset.taskFutureStartHidden = "true";
    list.appendChild(child);

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set(),
      collapsedTasks: new Set(["parent"]),
      tasksCache: [{ id: "parent" }, { id: "child", subtaskParentId: "parent" }],
      tasksTimeMapsCache: []
    }, toggle);

    assert.strictEqual(child.hidden, true);
    assert.strictEqual(child.dataset.taskFutureStartHidden, undefined);
    assert.strictEqual(child.dataset.taskCollapsedHidden, "true");
  });

  it("updates the header state if the controlled list is missing", () => {
    const zoneId = "section:one|subsection:two";
    const toggle = buildToggle(zoneId, null);

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set([zoneId]),
      collapsedTasks: new Set(),
      tasksCache: [],
      tasksTimeMapsCache: []
    }, toggle);

    assert.strictEqual(toggle.attributes["aria-expanded"], "false");
  });

  it("handles a toggle without a controlled list ID", () => {
    const zoneId = "section:one|subsection:two";
    const toggle = new FakeElement("task-future-start-toggle");
    toggle.dataset.toggleFutureStartCollapse = zoneId;

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set([zoneId]),
      collapsedTasks: new Set(),
      tasksCache: [],
      tasksTimeMapsCache: []
    }, toggle);

    assert.strictEqual(toggle.attributes["aria-expanded"], "false");
  });

  it("handles missing task list DOM", () => {
    global.document = undefined;

    assert.doesNotThrow(() =>
      applyFutureStartCollapseDomState({
        collapsedFutureTaskZones: new Set(),
        collapsedTasks: new Set(),
        tasksCache: [],
        tasksTimeMapsCache: []
      }, null)
    );
  });
});
