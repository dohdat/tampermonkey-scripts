import assert from "assert";
import { afterEach, describe, it } from "mocha";
import { applyCollapsedTaskDomState } from "../src/ui/tasks/task-collapse-dom.js";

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

  contains(value) {
    return this.values.has(value);
  }
}

class FakeButton {
  constructor(taskId) {
    this.dataset = { toggleTaskCollapse: taskId };
    this.attributes = {};
    this.innerHTML = "";
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getAttribute(name) {
    return this.attributes[name];
  }
}

class FakeTaskCard {
  constructor(taskId, button = null) {
    this.dataset = { taskId };
    this.attributes = {};
    this.classList = new FakeClassList();
    this.hidden = false;
    this.button = button;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  querySelector(selector) {
    return selector === "[data-toggle-task-collapse]" ? this.button : null;
  }
}

describe("task collapse DOM sync", () => {
  const originalDocument = global.document;

  afterEach(() => {
    global.document = originalDocument;
  });

  it("hides collapsed descendants without replacing task cards", () => {
    const parentButton = new FakeButton("parent");
    const parent = new FakeTaskCard("parent", parentButton);
    const child = new FakeTaskCard("child");
    const grandchildButton = new FakeButton("grandchild");
    const grandchild = new FakeTaskCard("grandchild", grandchildButton);
    const cards = [parent, child, grandchild];
    global.document = {
      querySelectorAll: () => cards
    };

    applyCollapsedTaskDomState({
      collapsedTasks: new Set(["parent"]),
      tasksCache: [
        { id: "parent" },
        { id: "child", subtaskParentId: "parent" },
        { id: "grandchild", subtaskParentId: "child" }
      ],
      tasksTimeMapsCache: []
    });

    assert.strictEqual(parent.hidden, false);
    assert.strictEqual(child.hidden, true);
    assert.strictEqual(grandchild.hidden, true);
    assert.strictEqual(child.attributes["aria-hidden"], "true");
    assert.strictEqual(child.classList.contains("hidden"), true);
    assert.strictEqual(child.dataset.taskCollapsedHidden, "true");
    assert.strictEqual(parentButton.attributes["aria-expanded"], "false");
    assert.strictEqual(grandchildButton.attributes["aria-expanded"], "true");

    applyCollapsedTaskDomState({
      collapsedTasks: new Set(),
      tasksCache: [
        { id: "parent" },
        { id: "child", subtaskParentId: "parent" },
        { id: "grandchild", subtaskParentId: "child" }
      ],
      tasksTimeMapsCache: []
    });

    assert.strictEqual(child.hidden, false);
    assert.strictEqual(grandchild.hidden, false);
    assert.strictEqual(child.attributes["aria-hidden"], undefined);
    assert.strictEqual(child.classList.contains("hidden"), false);
    assert.strictEqual(child.dataset.taskCollapsedHidden, undefined);
    assert.strictEqual(parentButton.attributes["aria-expanded"], "true");

    const parentButtonMarkup = parentButton.innerHTML;
    applyCollapsedTaskDomState({
      collapsedTasks: new Set(),
      tasksCache: [
        { id: "parent" },
        { id: "child", subtaskParentId: "parent" },
        { id: "grandchild", subtaskParentId: "child" }
      ],
      tasksTimeMapsCache: []
    });

    assert.strictEqual(parentButton.innerHTML, parentButtonMarkup);
  });

  it("does not take ownership of cards hidden by another collapse source", () => {
    const hiddenChild = new FakeTaskCard("child");
    hiddenChild.hidden = true;
    const cards = [new FakeTaskCard("parent"), hiddenChild];
    global.document = {
      querySelectorAll: () => cards
    };

    applyCollapsedTaskDomState({
      collapsedTasks: new Set(["parent"]),
      tasksCache: [
        { id: "parent" },
        { id: "child", subtaskParentId: "parent" }
      ],
      tasksTimeMapsCache: []
    });

    assert.strictEqual(hiddenChild.hidden, true);
    assert.strictEqual(hiddenChild.dataset.taskCollapsedHidden, undefined);
  });

  it("handles missing task card DOM", () => {
    global.document = undefined;

    assert.doesNotThrow(() =>
      applyCollapsedTaskDomState({
        collapsedTasks: new Set(),
        tasksCache: [],
        tasksTimeMapsCache: []
      })
    );
  });
});
