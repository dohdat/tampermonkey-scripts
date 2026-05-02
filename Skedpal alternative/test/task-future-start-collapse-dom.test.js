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

  toggle(value, force) {
    if (force === undefined) {
      if (this.values.has(value)) {this.values.delete(value);}
      else {this.values.add(value);}
      return;
    }
    if (force) {this.values.add(value);}
    else {this.values.delete(value);}
  }

  contains(value) {
    return this.values.has(value);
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

  insertBefore(child, reference) {
    child.parentElement = this;
    const index = this.children.indexOf(reference);
    if (index < 0) {
      this.children.push(child);
    } else {
      this.children.splice(index, 0, child);
    }
    return child;
  }

  remove() {
    const siblings = this.parentElement?.children || [];
    const index = siblings.indexOf(this);
    if (index >= 0) {
      siblings.splice(index, 1);
    }
    this.parentElement = null;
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

  querySelector(selector) {
    const match = selector.match(/^\[data-test-skedpal='([^']+)'\]$/);
    if (!match) {return null;}
    return findByTestId(this, match[1]);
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
  separator.dataset.futureTaskCount = String(futureTaskCount);
  const pill = new FakeElement("task-future-start-separator-pill");
  const icon = new FakeElement("task-future-start-separator-icon");
  pill.appendChild(icon);
  separator.appendChild(pill);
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
    list.appendChild(todayCard);
    list.appendChild(separator);
    list.appendChild(futureA);
    list.appendChild(futureB);
    global.document = {
      createElement: () => new FakeElement(),
      querySelectorAll: () => [separator]
    };

    applyFutureStartCollapseDomState({
      collapsedFutureTaskZones: new Set([zoneId]),
      collapsedTasks: new Set(),
      tasksCache: [{ id: "today" }, { id: "future-a" }, { id: "future-b" }],
      tasksTimeMapsCache: []
    }, zoneId);

    assert.strictEqual(separator.attributes["aria-expanded"], "false");
    assert.strictEqual(separator.classList.contains("task-future-start-separator--collapsed"), true);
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
    assert.strictEqual(separator.classList.contains("task-future-start-separator--collapsed"), false);
    assert.strictEqual(findByTestId(separator, "task-future-start-separator-summary"), null);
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
      createElement: () => new FakeElement(),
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
    separator.dataset.futureTaskCount = "1";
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
