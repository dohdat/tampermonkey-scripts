import assert from "assert";
import { describe, it, beforeEach } from "mocha";

import { domRefs } from "../src/ui/constants.js";
import { state } from "../src/ui/state/page-state.js";
import { openTaskCompletionModal } from "../src/ui/tasks/task-completion-modal-action.js";

class FakeElement {
  constructor() {
    this.children = [];
    this.dataset = {};
    this._className = "";
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        const shouldAdd = force === undefined ? !this._classSet.has(name) : Boolean(force);
        if (shouldAdd) {
          this._classSet.add(name);
        } else {
          this._classSet.delete(name);
        }
        return shouldAdd;
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  get className() {
    return this._className;
  }

  set className(value) {
    this._className = String(value || "");
    this._classSet = new Set(this._className.split(/\s+/).filter(Boolean));
  }

  set innerHTML(value) {
    this.children = [];
    this._innerHTML = String(value || "");
  }

  get innerHTML() {
    return this._innerHTML || "";
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this[name] = String(value);
  }

  querySelector() {
    return null;
  }
}

describe("task completion modal action", () => {
  beforeEach(() => {
    state.tasksCache = [];
    domRefs.repeatCompleteModal = null;
    domRefs.repeatCompleteList = null;
    domRefs.repeatCompleteEmpty = null;
    domRefs.repeatCompleteConfirmBtn = null;
  });

  it("opens the completion modal for a task by id", () => {
    const opened = [];
    state.tasksCache = [
      {
        id: "task-completion-modal",
        title: "Track completions",
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: []
      }
    ];

    const handled = openTaskCompletionModal("task-completion-modal", {
      openRepeatCompleteModalFn: (task, options) => {
        opened.push([task.id, options]);
      }
    });

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(opened, [
      ["task-completion-modal", { expandCompleted: true }]
    ]);
  });

  it("skips missing task ids", () => {
    assert.strictEqual(
      openTaskCompletionModal("missing-task", {
        openRepeatCompleteModalFn: () => {
          throw new Error("should not open");
        }
      }),
      false
    );
    assert.strictEqual(openTaskCompletionModal(""), false);
  });

  it("uses explicit task lists and the default completion modal opener", () => {
    const originalDocument = global.document;
    const body = new FakeElement();
    domRefs.repeatCompleteModal = new FakeElement();
    domRefs.repeatCompleteModal.classList.add("hidden");
    domRefs.repeatCompleteList = new FakeElement();
    domRefs.repeatCompleteEmpty = new FakeElement();
    domRefs.repeatCompleteConfirmBtn = { disabled: false, textContent: "" };
    global.document = {
      ...originalDocument,
      body,
      createElement: () => new FakeElement(),
      getElementById: () => null
    };

    try {
      const handled = openTaskCompletionModal("task-from-options", {
        tasks: [{ id: "task-from-options", title: "From options" }]
      });

      assert.strictEqual(handled, true);
      assert.strictEqual(
        domRefs.repeatCompleteModal.dataset.repeatCompleteTaskId,
        "task-from-options"
      );
      assert.strictEqual(domRefs.repeatCompleteModal.classList.contains("hidden"), false);
      assert.strictEqual(body.classList.contains("modal-open"), true);
    } finally {
      global.document = originalDocument;
    }
  });
});
