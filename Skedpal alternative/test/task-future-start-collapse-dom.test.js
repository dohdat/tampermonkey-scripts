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
}

function findByTestId(root, testId) {
  if (root?.dataset?.testSkedpal === testId) {return root;}
  for (const child of root?.children || []) {
    const match = findByTestId(child, testId);
    if (match) {return match;}
  }
  return null;
}

function buildSeparator(zoneId, futureTaskCount = 2) {
  const separator = new FakeElement("task-future-start-separator");
  separator.dataset.toggleFutureStartCollapse = zoneId;
  const label = new FakeElement("task-future-start-separator-label");
  label.textContent = "Starts later";
  const summary = new FakeElement("task-future-start-separator-summary");
  summary.textContent = futureTaskCount === 1 ? "1 task" : "2 tasks";
  separator.appendChild(label);
  separator.appendChild(summary);
  return separator;
}

function buildTaskCard(taskId) {
  const card = new FakeElement("task-card");
  card.dataset.taskId = taskId;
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
    const separator = buildSeparator(zoneId, 2);
    const futureA = buildTaskCard("future-a");
    const futureB = buildTaskCard("future-b");
    const headerContent = [...separator.children];
    list.appendChild(todayCard);
    list.appendChild(separator);
    list.appendChild(futureA);
    list.appendChild(futureB);
    global.document = {
      querySelectorAll: () => [separator]
    };

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set([zoneId]),
      collapsedTasks: new Set(),
      tasksCache: [{ id: "today" }, { id: "future-a" }, { id: "future-b" }],
      tasksTimeMapsCache: []
    }, zoneId);

    assert.strictEqual(separator.attributes["aria-expanded"], "false");
    assert.strictEqual(findByTestId(separator, "task-future-start-separator-summary").textContent, "2 tasks");
    assert.strictEqual(futureA.hidden, true);
    assert.strictEqual(futureA.dataset.taskFutureStartHidden, "true");
    assert.strictEqual(futureB.hidden, true);
    assert.strictEqual(todayCard.hidden, false);

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set(),
      collapsedTasks: new Set(),
      tasksCache: [{ id: "today" }, { id: "future-a" }, { id: "future-b" }],
      tasksTimeMapsCache: []
    }, zoneId);

    assert.strictEqual(separator.attributes["aria-expanded"], "true");
    assert.deepStrictEqual(separator.children, headerContent);
    assert.strictEqual(futureA.hidden, false);
    assert.strictEqual(futureA.dataset.taskFutureStartHidden, undefined);
    assert.strictEqual(futureB.hidden, false);
  });

  it("keeps collapsed descendants hidden when expanding the future-start zone", () => {
    const zoneId = "section:one|subsection:two";
    const list = new FakeElement("subsection-task-zone");
    const separator = buildSeparator(zoneId, 1);
    const child = buildTaskCard("child");
    child.hidden = true;
    child.dataset.taskFutureStartHidden = "true";
    list.appendChild(separator);
    list.appendChild(child);
    global.document = {
      querySelectorAll: () => [separator]
    };

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set(),
      collapsedTasks: new Set(["parent"]),
      tasksCache: [{ id: "parent" }, { id: "child", subtaskParentId: "parent" }],
      tasksTimeMapsCache: []
    }, zoneId);

    assert.strictEqual(child.hidden, true);
    assert.strictEqual(child.dataset.taskFutureStartHidden, undefined);
    assert.strictEqual(child.dataset.taskCollapsedHidden, "true");
  });

  it("handles separators without task-card siblings", () => {
    const zoneId = "section:one|subsection:two";
    const separator = buildSeparator(zoneId, 1);
    global.document = {
      querySelectorAll: () => [separator]
    };

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set([zoneId]),
      collapsedTasks: new Set(),
      tasksCache: [],
      tasksTimeMapsCache: []
    }, zoneId);

    assert.strictEqual(separator.attributes["aria-expanded"], "false");
    assert.strictEqual(findByTestId(separator, "task-future-start-separator-summary").textContent, "1 task");
  });

  it("skips malformed separators without replacing content", () => {
    const zoneId = "section:one|subsection:two";
    const separator = new FakeElement("task-future-start-separator");
    separator.dataset.toggleFutureStartCollapse = zoneId;
    global.document = {
      querySelectorAll: () => [separator]
    };

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set([zoneId]),
      collapsedTasks: new Set(),
      tasksCache: [],
      tasksTimeMapsCache: []
    }, zoneId);

    assert.strictEqual(separator.attributes["aria-expanded"], "false");
    assert.strictEqual(separator.children.length, 0);
  });

  it("handles missing task list DOM", () => {
    global.document = undefined;

    assert.doesNotThrow(() =>
      applyFutureStartCollapseDomState({
        collapsedFutureTaskZones: new Set(),
        collapsedTasks: new Set(),
        tasksCache: [],
        tasksTimeMapsCache: []
      }, "missing")
    );
  });
});
