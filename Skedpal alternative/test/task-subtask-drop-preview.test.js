import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import { state } from "../src/ui/state/page-state.js";
import {
  clearTaskSubtaskDropPreview,
  getActiveTaskSubtaskDropPreviewTargetId,
  getTaskSubtaskDropPreviewCard,
  handleTaskSubtaskDropPreviewDragOver,
  isPointerInTaskCardBody,
  isPointerInTaskCardMiddleBand,
  updateTaskSubtaskDropPreview
} from "../src/ui/tasks/task-subtask-drop-preview.js";

class FakeTaskCard {
  constructor(taskId, rect = { top: 0, height: 100, left: 0, width: 200 }) {
    this.dataset = { taskId };
    this.attributes = { "data-test-skedpal": "task-card" };
    this.rect = { top: 0, height: 100, left: 0, width: 200, ...rect };
    this.classes = new Set();
    this.classList = {
      add: (className) => this.classes.add(className),
      remove: (className) => this.classes.delete(className),
      contains: (className) => this.classes.has(className)
    };
  }

  closest(selector) {
    return selector === '[data-test-skedpal="task-card"]' ? this : null;
  }

  getAttribute(name) {
    return this.attributes[name] || null;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  getBoundingClientRect() {
    return this.rect;
  }
}

const originalTasksCache = state.tasksCache;
const originalSelectionIds = state.taskSelectionIds;

describe("task subtask drop preview", () => {
  beforeEach(() => {
    state.tasksCache = [];
    state.taskSelectionIds = new Set();
    clearTaskSubtaskDropPreview();
  });

  afterEach(() => {
    clearTaskSubtaskDropPreview();
    state.tasksCache = originalTasksCache;
    state.taskSelectionIds = originalSelectionIds;
  });

  it("detects the middle band of a task card", () => {
    const card = new FakeTaskCard("target", { top: 20, height: 80 });
    assert.strictEqual(isPointerInTaskCardMiddleBand(card, 33), false);
    assert.strictEqual(isPointerInTaskCardMiddleBand(card, 34), true);
    assert.strictEqual(isPointerInTaskCardMiddleBand(card, 60), true);
    assert.strictEqual(isPointerInTaskCardMiddleBand(card, 86), true);
    assert.strictEqual(isPointerInTaskCardMiddleBand(card, 87), false);
  });

  it("rejects cards without measurable middle bands", () => {
    assert.strictEqual(isPointerInTaskCardMiddleBand(null, 40), false);
    assert.strictEqual(isPointerInTaskCardMiddleBand(new FakeTaskCard("target", { top: 0, height: 0 }), 0), false);
    assert.strictEqual(isPointerInTaskCardMiddleBand(new FakeTaskCard("target"), Number.NaN), false);
  });

  it("detects the task body separately from the drag handle edge", () => {
    const card = new FakeTaskCard("target", { top: 0, height: 100, left: 100, width: 400 });
    assert.strictEqual(isPointerInTaskCardBody(card, 199), false);
    assert.strictEqual(isPointerInTaskCardBody(card, 200), true);
    assert.strictEqual(isPointerInTaskCardBody(card, 300), true);
    assert.strictEqual(isPointerInTaskCardBody(null, 300), false);
    assert.strictEqual(isPointerInTaskCardBody(new FakeTaskCard("target", { width: 0 }), 300), false);
    assert.strictEqual(isPointerInTaskCardBody(new FakeTaskCard("target"), Number.NaN), false);
  });

  it("marks and clears the hovered middle card as a subtask drop preview", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120 });

    const didPreview = updateTaskSubtaskDropPreview(
      { dragged, related: target },
      { clientX: 80, clientY: 60 }
    );

    assert.strictEqual(didPreview, true);
    assert.strictEqual(getActiveTaskSubtaskDropPreviewTargetId(), "target");
    assert.strictEqual(target.dataset.subtaskDropPreview, "true");
    assert.strictEqual(target.attributes["data-subtask-drop-preview"], "true");
    assert.strictEqual(target.classList.contains("task-card-shell--subtask-drop-preview"), true);

    clearTaskSubtaskDropPreview();
    assert.strictEqual(getActiveTaskSubtaskDropPreviewTargetId(), "");
    assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
    assert.strictEqual(target.attributes["data-subtask-drop-preview"], undefined);
    assert.strictEqual(target.classList.contains("task-card-shell--subtask-drop-preview"), false);
  });

  it("previews a handle-column middle hover immediately and blocks after a short delay", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const originalPerformance = global.performance;
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120, left: 0, width: 400 });
    let now = 1000;
    global.performance = { now: () => now };

    try {
      const firstResult = updateTaskSubtaskDropPreview(
        { dragged, related: target },
        { clientX: 80, clientY: 60 }
      );
      now += 151;
      const delayedResult = updateTaskSubtaskDropPreview(
        { dragged, related: target },
        { clientX: 80, clientY: 60 }
      );

      assert.strictEqual(firstResult, false);
      assert.strictEqual(delayedResult, true);
      assert.strictEqual(target.dataset.subtaskDropPreview, "true");
    } finally {
      global.performance = originalPerformance;
    }
  });

  it("uses the pointer target before Sortable related metadata", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "related", title: "Related" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const related = new FakeTaskCard("related", { top: 200, height: 120 });
    const target = new FakeTaskCard("target", { top: 0, height: 120 });

    const previewCard = getTaskSubtaskDropPreviewCard(
      { dragged, related },
      { clientX: 50, clientY: 60, target }
    );

    assert.strictEqual(previewCard, target);
  });

  it("uses elements under the pointer when the event target is nested", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120 });
    const nested = { closest: () => null };
    global.document = {
      elementsFromPoint: () => [nested, target]
    };

    try {
      const previewCard = getTaskSubtaskDropPreviewCard(
        { dragged, related: dragged },
        { clientX: 80, clientY: 60, target: nested }
      );

      assert.strictEqual(previewCard, target);
    } finally {
      global.document = originalDocument;
    }
  });

  it("does not preview the dragged task or one of its descendants", () => {
    state.tasksCache = [
      { id: "parent", title: "Parent" },
      { id: "child", title: "Child", subtaskParentId: "parent" },
      { id: "other", title: "Other" }
    ];
    const dragged = new FakeTaskCard("parent");
    const draggedChild = new FakeTaskCard("child", { top: 0, height: 120 });
    const other = new FakeTaskCard("other", { top: 0, height: 120 });

    assert.strictEqual(
      getTaskSubtaskDropPreviewCard({ dragged, related: dragged }, { clientY: 60 }),
      null
    );
    assert.strictEqual(
      getTaskSubtaskDropPreviewCard({ dragged, related: draggedChild }, { clientX: 80, clientY: 60 }),
      null
    );
    assert.strictEqual(
      getTaskSubtaskDropPreviewCard({ dragged, related: other }, { clientX: 80, clientY: 60 }),
      other
    );
  });

  it("treats selected dragged tasks as the moved subtree", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "selected-peer", title: "Selected peer" },
      { id: "target", title: "Target" }
    ];
    state.taskSelectionIds = new Set(["dragged", "selected-peer"]);
    const dragged = new FakeTaskCard("dragged");
    const selectedPeer = new FakeTaskCard("selected-peer", { top: 0, height: 120 });
    const target = new FakeTaskCard("target", { top: 0, height: 120 });

    assert.strictEqual(
      getTaskSubtaskDropPreviewCard({ dragged, related: selectedPeer }, { clientX: 80, clientY: 60 }),
      null
    );
    assert.strictEqual(
      getTaskSubtaskDropPreviewCard({ dragged, related: target }, { clientX: 80, clientY: 60 }),
      target
    );
  });

  it("clears the previous preview card when switching targets", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "first", title: "First" },
      { id: "second", title: "Second" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const first = new FakeTaskCard("first", { top: 0, height: 120 });
    const second = new FakeTaskCard("second", { top: 0, height: 120 });

    updateTaskSubtaskDropPreview({ dragged, related: first }, { clientX: 80, clientY: 60 });
    updateTaskSubtaskDropPreview({ item: dragged, related: second }, { clientX: 80, clientY: 60 });

    assert.strictEqual(first.dataset.subtaskDropPreview, undefined);
    assert.strictEqual(first.classList.contains("task-card-shell--subtask-drop-preview"), false);
    assert.strictEqual(second.dataset.subtaskDropPreview, "true");
    assert.strictEqual(second.classList.contains("task-card-shell--subtask-drop-preview"), true);
  });

  it("clears the previous card when the pointer leaves the middle band", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120 });

    updateTaskSubtaskDropPreview({ dragged, related: target }, { clientX: 80, clientY: 60 });
    updateTaskSubtaskDropPreview({ dragged, related: target }, { clientX: 80, clientY: 10 });

    assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
    assert.strictEqual(target.classList.contains("task-card-shell--subtask-drop-preview"), false);
  });

  it("clears the active preview during dragover after leaving the middle band", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120 });

    updateTaskSubtaskDropPreview({ dragged, related: target }, { clientX: 80, clientY: 60 });
    handleTaskSubtaskDropPreviewDragOver({ clientY: 4 });

    assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
    assert.strictEqual(target.classList.contains("task-card-shell--subtask-drop-preview"), false);
  });
});
