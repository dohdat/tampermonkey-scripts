import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import { TASK_SELECTED_CLASS, domRefs } from "../src/ui/constants.js";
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
import {
  isPointerOnTaskDragHandle,
  isPointerOnTaskReorderControl
} from "../src/ui/tasks/task-drag-handle-hit-test.js";
import {
  clearTaskReorderDropPreview,
  getActiveTaskReorderDropTarget,
  isTaskReorderPointerOnDraggedTask,
  updateTaskReorderDropPreview
} from "../src/ui/tasks/task-reorder-drop-preview.js";

class FakeTaskCard {
  constructor(taskId, rect = { top: 0, height: 100, left: 0, width: 200 }) {
    this.dataset = { taskId };
    this.attributes = { "data-test-skedpal": "task-card" };
    this.rect = { top: 0, height: 100, left: 0, width: 200, ...rect };
    const handleRect = rect.dragHandleRect || {
      left: this.rect.left,
      top: this.rect.top,
      width: 32,
      height: this.rect.height
    };
    this.dragHandle = {
      dataset: { taskDragHandle: taskId },
      attributes: { "data-test-skedpal": "task-drag-handle" },
      closest: (selector) => {
        if (selector === '[data-test-skedpal="task-card"]') {return this;}
        if (selector.includes('[data-test-skedpal="task-drag-handle"]') || selector.includes("[data-task-drag-handle]")) {
          return this.dragHandle;
        }
        return null;
      },
      getAttribute: (name) => this.dragHandle.attributes[name] || null,
      getBoundingClientRect: () => ({
        ...handleRect,
        right: Number.isFinite(Number(handleRect.right))
          ? handleRect.right
          : handleRect.left + handleRect.width,
        bottom: Number.isFinite(Number(handleRect.bottom))
          ? handleRect.bottom
        : handleRect.top + handleRect.height
      })
    };
    const completeRect = rect.completeRect || {
      left: this.rect.left + 32,
      top: this.rect.top,
      width: 32,
      height: this.rect.height
    };
    this.completeButton = {
      dataset: { completeTask: taskId },
      attributes: { "data-test-skedpal": "task-complete-btn" },
      closest: (selector) => {
        if (selector === '[data-test-skedpal="task-card"]') {return this;}
        if (selector.includes('[data-test-skedpal="task-complete-btn"]') || selector.includes("[data-complete-task]")) {
          return this.completeButton;
        }
        return null;
      },
      getAttribute: (name) => this.completeButton.attributes[name] || null,
      getBoundingClientRect: () => ({
        ...completeRect,
        right: Number.isFinite(Number(completeRect.right))
          ? completeRect.right
          : completeRect.left + completeRect.width,
        bottom: Number.isFinite(Number(completeRect.bottom))
          ? completeRect.bottom
          : completeRect.top + completeRect.height
      })
    };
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

  querySelector(selector) {
    if (selector.includes('[data-test-skedpal="task-drag-handle"]') || selector.includes("[data-task-drag-handle]")) {
      return this.dragHandle;
    }
    if (selector.includes('[data-test-skedpal="task-complete-btn"]') || selector.includes("[data-complete-task]")) {
      return this.completeButton;
    }
    return null;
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

function createTaskSelectionList(cards) {
  return {
    querySelectorAll: (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {
        return cards;
      }
      if (selector === `.${TASK_SELECTED_CLASS}[data-task-id]`) {
        return cards.filter((card) => card.classList.contains(TASK_SELECTED_CLASS));
      }
      return [];
    }
  };
}

function markSortableSelected(...cards) {
  cards.forEach((card) => card.classList.add(TASK_SELECTED_CLASS));
  domRefs.taskList = createTaskSelectionList(cards);
}

class FakeTaskAction {
  constructor(card, testId) {
    this.card = card;
    this.attributes = { "data-test-skedpal": testId };
    this.dataset = {};
  }

  closest(selector) {
    if (selector === '[data-test-skedpal="task-card"]') {
      return this.card;
    }
    if (selector.includes(`[data-test-skedpal="${this.attributes["data-test-skedpal"]}"]`)) {
      return this;
    }
    return null;
  }

  getAttribute(name) {
    return this.attributes[name] || null;
  }
}

class FakeTaskZone {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.children = [];
    this.attributes = {};
    this.classes = new Set();
    this.classList = {
      add: (className) => this.classes.add(className),
      remove: (className) => this.classes.delete(className),
      contains: (className) => this.classes.has(className)
    };
  }

  closest(selector) {
    return selector === "[data-drop-section]" ? this : null;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }
}

class FakeTaskZoneWrapper {
  constructor(zone) {
    this.zone = zone;
  }

  closest() {
    return null;
  }

  querySelector(selector) {
    return selector === "[data-drop-section]" ? this.zone : null;
  }

  getBoundingClientRect() {
    return { top: 0, bottom: 240, height: 240 };
  }
}

function buildTaskCardClosest(card, zone) {
  return (selector) => {
    if (selector === '[data-test-skedpal="task-card"]') {return card;}
    return selector === "[data-drop-section]" ? zone : null;
  };
}

class FakeAddTaskRow {
  constructor(rect = { top: 124, height: 24 }) {
    this.dataset = { addTaskRow: "true" };
    this.attributes = { "data-test-skedpal": "task-add-row" };
    this.rect = { top: 124, height: 24, ...rect };
    this.classes = new Set();
    this.classList = {
      add: (className) => this.classes.add(className),
      remove: (className) => this.classes.delete(className),
      contains: (className) => this.classes.has(className)
    };
  }

  closest() {
    return null;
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
    return {
      ...this.rect,
      bottom: Number.isFinite(Number(this.rect.bottom))
        ? this.rect.bottom
        : this.rect.top + this.rect.height
    };
  }
}

class FakeFutureStartSeparator {
  constructor(rect = { top: 100 }) {
    this.attributes = { "data-test-skedpal": "task-future-start-separator" };
    this.rect = rect;
  }

  closest(selector) {
    return selector.includes('[data-test-skedpal="task-future-start-separator"]') ? this : null;
  }

  getAttribute(name) {
    return this.attributes[name] || null;
  }

  getBoundingClientRect() {
    return this.rect;
  }
}

const originalTasksCache = state.tasksCache;
const originalSelectionIds = state.taskSelectionIds;
const originalTaskList = domRefs.taskList;

describe("task subtask drop preview", () => {
  beforeEach(() => {
    state.tasksCache = [];
    state.taskSelectionIds = new Set();
    clearTaskSubtaskDropPreview();
  });

  afterEach(() => {
    clearTaskSubtaskDropPreview();
    clearTaskReorderDropPreview();
    state.tasksCache = originalTasksCache;
    state.taskSelectionIds = originalSelectionIds;
    domRefs.taskList = originalTaskList;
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
    assert.strictEqual(isPointerInTaskCardBody(card, 195), false);
    assert.strictEqual(isPointerInTaskCardBody(card, 196), true);
    assert.strictEqual(isPointerInTaskCardBody(card, 300), true);
    assert.strictEqual(isPointerInTaskCardBody(new FakeTaskCard("wide", { left: 100, width: 1200 }), 195), false);
    assert.strictEqual(isPointerInTaskCardBody(new FakeTaskCard("wide", { left: 100, width: 1200 }), 196), true);
    assert.strictEqual(isPointerInTaskCardBody(null, 300), false);
    assert.strictEqual(isPointerInTaskCardBody(new FakeTaskCard("target", { width: 0 }), 300), false);
    assert.strictEqual(isPointerInTaskCardBody(new FakeTaskCard("target"), Number.NaN), false);
  });

  it("treats completion checkbox and drag handle as reorder controls", () => {
    const card = new FakeTaskCard("target", { top: 0, height: 100, left: 100, width: 400 });
    const completeBtn = new FakeTaskAction(card, "task-complete-btn");
    const dragHandle = new FakeTaskAction(card, "task-drag-handle");

    assert.strictEqual(
      isPointerInTaskCardBody(card, 120, { clientX: 120, clientY: 50, target: completeBtn }),
      false
    );
    assert.strictEqual(
      isPointerInTaskCardBody(card, 300, { clientX: 300, clientY: 50, target: dragHandle }),
      false
    );
  });

  it("hit-tests the task drag handle by pointer node and handle bounds", () => {
    const originalDocument = global.document;
    const card = new FakeTaskCard("target", { top: 0, height: 100, left: 100, width: 400 });

    try {
      global.document = { elementsFromPoint: () => [card.dragHandle] };
      assert.strictEqual(
        isPointerOnTaskDragHandle(card, { clientX: 300, clientY: 50 }),
        true
      );

      global.document = { elementsFromPoint: () => [card] };
      assert.strictEqual(
        isPointerOnTaskDragHandle(card, { clientX: 120, clientY: 50 }),
        true
      );
      assert.strictEqual(
        isPointerOnTaskDragHandle(card, { clientX: 150, clientY: 50 }),
        false
      );
      assert.strictEqual(
        isPointerOnTaskReorderControl(card, { clientX: 150, clientY: 50 }),
        true
      );
      assert.strictEqual(
        isPointerOnTaskReorderControl(card, { clientX: 180, clientY: 50 }),
        false
      );
      assert.strictEqual(
        isPointerOnTaskDragHandle(card, { clientX: Number.NaN, clientY: 50 }),
        false
      );
      assert.strictEqual(isPointerOnTaskDragHandle(null, { clientX: 120, clientY: 50 }), false);
    } finally {
      global.document = originalDocument;
    }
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

  it("uses the full task body as the nesting zone", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120, left: 0, width: 400 });

    assert.strictEqual(
      getTaskSubtaskDropPreviewCard({ dragged, related: target }, { clientX: 180, clientY: 4 }),
      target
    );
    assert.strictEqual(
      getTaskSubtaskDropPreviewCard({ dragged, related: target }, { clientX: 180, clientY: 116 }),
      target
    );
  });

  it("does not reuse a stale related card after the pointer leaves below it", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120, left: 0, width: 400 });

    assert.strictEqual(
      getTaskSubtaskDropPreviewCard({ dragged, related: target }, { clientX: 180, clientY: 150 }),
      null
    );
  });

  it("keeps the drag-handle side as a reorder zone without nesting preview", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120, left: 0, width: 400 });
    const result = updateTaskSubtaskDropPreview(
      { dragged, related: target },
      { clientX: 80, clientY: 60 }
    );

    assert.strictEqual(result, false);
    assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
    assert.strictEqual(getActiveTaskSubtaskDropPreviewTargetId(), "");
  });

  it("keeps the completion checkbox as a reorder zone without nesting preview", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120, left: 0, width: 400 });
    const completeBtn = new FakeTaskAction(target, "task-complete-btn");
    const result = updateTaskSubtaskDropPreview(
      { dragged, related: target },
      { clientX: 40, clientY: 60, target: completeBtn }
    );

    assert.strictEqual(result, false);
    assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
    assert.strictEqual(getActiveTaskSubtaskDropPreviewTargetId(), "");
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
      { clientX: 120, clientY: 60, target }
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
        { clientX: 120, clientY: 60, target: nested }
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
      getTaskSubtaskDropPreviewCard({ dragged, related: other }, { clientX: 120, clientY: 60 }),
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
    markSortableSelected(dragged, selectedPeer);

    assert.strictEqual(
      getTaskSubtaskDropPreviewCard({ dragged, related: selectedPeer }, { clientX: 80, clientY: 60 }),
      null
    );
    assert.strictEqual(
      getTaskSubtaskDropPreviewCard({ dragged, related: target }, { clientX: 120, clientY: 60 }),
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

  it("clears the previous card when the pointer moves into the reorder zone", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120 });

    updateTaskSubtaskDropPreview({ dragged, related: target }, { clientX: 80, clientY: 60 });
    updateTaskSubtaskDropPreview({ dragged, related: target }, { clientX: 20, clientY: 60 });

    assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
    assert.strictEqual(target.classList.contains("task-card-shell--subtask-drop-preview"), false);
  });

  it("keeps the active preview during dragover across the full task body", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120 });

    updateTaskSubtaskDropPreview({ dragged, related: target }, { clientX: 80, clientY: 60 });
    handleTaskSubtaskDropPreviewDragOver({ clientX: 80, clientY: 4 });

    assert.strictEqual(target.dataset.subtaskDropPreview, "true");
    assert.strictEqual(target.classList.contains("task-card-shell--subtask-drop-preview"), true);
  });

  it("clears the active preview during dragover after leaving the card bounds", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120 });

    updateTaskSubtaskDropPreview({ dragged, related: target }, { clientX: 80, clientY: 60 });
    handleTaskSubtaskDropPreviewDragOver({ clientX: 80, clientY: 150 });

    assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
    assert.strictEqual(target.classList.contains("task-card-shell--subtask-drop-preview"), false);
  });

  it("clears the active preview during dragover after moving into the reorder zone", () => {
    state.tasksCache = [
      { id: "dragged", title: "Dragged" },
      { id: "target", title: "Target" }
    ];
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 0, height: 120, left: 0, width: 400 });

    updateTaskSubtaskDropPreview({ dragged, related: target }, { clientX: 120, clientY: 60 });
    handleTaskSubtaskDropPreviewDragOver({ clientX: 80, clientY: 60 });

    assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
    assert.strictEqual(target.classList.contains("task-card-shell--subtask-drop-preview"), false);
  });

  it("shows and clears reorder drop line previews", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 20, height: 80, left: 100, width: 400 });
    const next = new FakeTaskCard("next");
    const zone = new FakeTaskZone({
      dropSection: "section-1",
      dropSubsection: "subsection-1",
      dropParent: "parent-1"
    });
    zone.children = [target, next];
    target.nextElementSibling = next;
    target.closest = (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {return target;}
      return selector === "[data-drop-section]" ? zone : null;
    };
    next.closest = buildTaskCardClosest(next, zone);
    state.tasksCache = [
      { id: "dragged" },
      { id: "target" },
      { id: "next" }
    ];

    try {
      global.document = { elementsFromPoint: () => [target] };
      const beforeTarget = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 120, clientY: 40 }
      );

      assert.deepStrictEqual(beforeTarget, {
        dropBeforeId: "target",
        targetOrderIds: ["target", "next"],
        targetSection: "section-1",
        targetSubsection: "subsection-1",
        targetParent: "parent-1"
      });
      assert.strictEqual(target.dataset.reorderDropPreview, "before");
      assert.strictEqual(target.classList.contains("task-card-shell--reorder-drop-before"), true);

      const afterTarget = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 120, clientY: 80 }
      );

      assert.strictEqual(afterTarget.dropBeforeId, "next");
      assert.strictEqual(target.dataset.reorderDropPreview, "after");
      assert.strictEqual(target.classList.contains("task-card-shell--reorder-drop-before"), false);
      assert.strictEqual(target.classList.contains("task-card-shell--reorder-drop-after"), true);

      clearTaskReorderDropPreview();
      assert.strictEqual(getActiveTaskReorderDropTarget(), null);
      assert.strictEqual(target.dataset.reorderDropPreview, undefined);
    } finally {
      global.document = originalDocument;
      state.taskSelectionIds = new Set();
    }
  });

  it("does not show a reorder line from the task card body", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 20, height: 80, left: 100, width: 400 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [target];
    target.closest = (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {return target;}
      return selector === "[data-drop-section]" ? zone : null;
    };
    state.tasksCache = [{ id: "dragged" }, { id: "target" }];

    try {
      global.document = { elementsFromPoint: () => [target] };

      const bodyPreview = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 300, clientY: 40 }
      );

      assert.strictEqual(bodyPreview, null);
      assert.strictEqual(target.dataset.reorderDropPreview, undefined);
      assert.strictEqual(
        target.classList.contains("task-card-shell--reorder-drop-before"),
        false
      );

      const completePreview = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 150, clientY: 40 }
      );

      assert.strictEqual(completePreview.dropBeforeId, "target");
      assert.strictEqual(target.dataset.reorderDropPreview, "before");

      const gapPreview = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 180, clientY: 40 }
      );

      assert.strictEqual(gapPreview, null);
      assert.strictEqual(target.dataset.reorderDropPreview, undefined);

      const handlePreview = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 120, clientY: 40 }
      );

      assert.strictEqual(handlePreview.dropBeforeId, "target");
      assert.strictEqual(target.dataset.reorderDropPreview, "before");
    } finally {
      global.document = originalDocument;
    }
  });

  it("clears reorder preview instead of using stale related card over the dragged task", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged", { top: 20, height: 80 });
    const target = new FakeTaskCard("target", { top: 20, height: 80 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [target];
    target.closest = buildTaskCardClosest(target, zone);
    state.tasksCache = [{ id: "dragged" }, { id: "target" }];

    try {
      global.document = { elementsFromPoint: () => [target] };
      updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 20, clientY: 40 }
      );

      assert.strictEqual(target.dataset.reorderDropPreview, "before");

      global.document = { elementsFromPoint: () => [dragged, target] };
      const preview = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 120, clientY: 60 }
      );

      assert.strictEqual(preview, null);
      assert.strictEqual(isTaskReorderPointerOnDraggedTask(
        { dragged, related: target },
        { clientX: 120, clientY: 60 }
      ), true);
      assert.strictEqual(isTaskReorderPointerOnDraggedTask(
        { dragged, related: target },
        { clientX: 120, clientY: 60, target: dragged }
      ), true);
      assert.strictEqual(isTaskReorderPointerOnDraggedTask(
        { item: dragged, related: target },
        { clientX: 120, clientY: 60 }
      ), true);
      global.document = { elementsFromPoint: () => [{ dataset: null }, target] };
      assert.strictEqual(isTaskReorderPointerOnDraggedTask(
        { dragged, related: target },
        { clientX: 120, clientY: 60 }
      ), false);
      assert.strictEqual(getActiveTaskReorderDropTarget(), null);
      assert.strictEqual(target.dataset.reorderDropPreview, undefined);
      assert.strictEqual(target.classList.contains("task-card-shell--reorder-drop-before"), false);
    } finally {
      global.document = originalDocument;
    }
  });

  it("uses the related first card when the dragged card covers the top drop slot", () => {
    const originalDocument = global.document;
    const first = new FakeTaskCard("first", { top: 20, height: 40, left: 100, width: 400 });
    const dragged = new FakeTaskCard("dragged", { top: 70, height: 40, left: 100, width: 400 });
    const last = new FakeTaskCard("last", { top: 120, height: 40, left: 100, width: 400 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [first, dragged, last];
    first.nextElementSibling = dragged;
    dragged.previousElementSibling = first;
    dragged.nextElementSibling = last;
    last.previousElementSibling = dragged;
    first.closest = buildTaskCardClosest(first, zone);
    dragged.closest = (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {return dragged;}
      return selector === "[data-drop-section]" ? zone : null;
    };
    last.closest = buildTaskCardClosest(last, zone);
    state.tasksCache = [{ id: "first" }, { id: "dragged" }, { id: "last" }];

    try {
      global.document = { elementsFromPoint: () => [dragged] };
      const preview = updateTaskReorderDropPreview(
        { dragged, related: first, to: zone },
        { clientX: 112, clientY: 30, target: dragged }
      );

      assert.deepStrictEqual(preview, {
        dropBeforeId: "first",
        targetOrderIds: ["first", "last"],
        targetSection: "section-1",
        targetSubsection: "",
        targetParent: ""
      });
      assert.strictEqual(first.dataset.reorderDropPreview, "before");
    } finally {
      global.document = originalDocument;
      clearTaskReorderDropPreview();
    }
  });

  it("does not reuse stale related card over invalid space in a populated zone", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged", { top: 140, height: 28 });
    const target = new FakeTaskCard("target", { top: 20, height: 40 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [target];
    target.closest = buildTaskCardClosest(target, zone);
    state.tasksCache = [{ id: "dragged" }, { id: "target" }];

    try {
      global.document = { elementsFromPoint: () => [target] };
      updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 20, clientY: 30 }
      );

      assert.strictEqual(target.dataset.reorderDropPreview, "before");

      global.document = { elementsFromPoint: () => [{ dataset: {}, closest: () => null }] };
      const preview = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 120, clientY: 180 }
      );

      assert.strictEqual(preview, null);
      assert.strictEqual(getActiveTaskReorderDropTarget(), null);
      assert.strictEqual(target.dataset.reorderDropPreview, undefined);
      assert.strictEqual(zone.dataset.reorderDropPreview, undefined);
    } finally {
      global.document = originalDocument;
    }
  });

  it("does not show reorder preview for a drop position that keeps the same order", () => {
    const originalDocument = global.document;
    const first = new FakeTaskCard("first", { top: 20, height: 40 });
    const dragged = new FakeTaskCard("dragged", { top: 70, height: 40 });
    const next = new FakeTaskCard("next", { top: 120, height: 40 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [first, dragged, next];
    first.nextElementSibling = dragged;
    dragged.nextElementSibling = next;
    first.closest = buildTaskCardClosest(first, zone);
    next.closest = buildTaskCardClosest(next, zone);
    state.tasksCache = [{ id: "first" }, { id: "dragged" }, { id: "next" }];

    try {
      global.document = { elementsFromPoint: () => [first] };
      updateTaskReorderDropPreview(
        { dragged, related: first, to: zone },
        { clientX: 20, clientY: 30 }
      );

      assert.strictEqual(first.dataset.reorderDropPreview, "before");

      global.document = { elementsFromPoint: () => [next] };
      const preview = updateTaskReorderDropPreview(
        { dragged, related: next, to: zone },
        { clientX: 20, clientY: 125 }
      );

      assert.strictEqual(preview, null);
      assert.strictEqual(getActiveTaskReorderDropTarget(), null);
      assert.strictEqual(first.dataset.reorderDropPreview, undefined);
      assert.strictEqual(next.dataset.reorderDropPreview, undefined);
    } finally {
      global.document = originalDocument;
    }
  });

  it("does not show append reorder preview when the dragged task is already last", () => {
    const originalDocument = global.document;
    const first = new FakeTaskCard("first", { top: 20, height: 40 });
    const dragged = new FakeTaskCard("dragged", { top: 70, height: 40 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [first, dragged];
    first.nextElementSibling = dragged;
    first.closest = buildTaskCardClosest(first, zone);
    state.tasksCache = [{ id: "first" }, { id: "dragged" }];

    try {
      global.document = { elementsFromPoint: () => [first] };
      updateTaskReorderDropPreview(
        { dragged, related: first, to: zone },
        { clientX: 20, clientY: 30 }
      );

      assert.strictEqual(first.dataset.reorderDropPreview, "before");

      const preview = updateTaskReorderDropPreview(
        { dragged, related: first, to: zone },
        { clientX: 20, clientY: 55 }
      );

      assert.strictEqual(preview, null);
      assert.strictEqual(getActiveTaskReorderDropTarget(), null);
      assert.strictEqual(first.dataset.reorderDropPreview, undefined);
    } finally {
      global.document = originalDocument;
    }
  });

  it("does not show reorder preview for regular tasks over the future-start section", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("future-target", { top: 120, height: 80 });
    const separator = new FakeFutureStartSeparator({ top: 100 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [separator, target];
    target.previousElementSibling = separator;
    target.closest = buildTaskCardClosest(target, zone);
    state.tasksCache = [
      { id: "dragged" },
      { id: "future-target", startFrom: "2999-01-01" }
    ];

    try {
      global.document = { elementsFromPoint: () => [target] };
      const preview = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 20, clientY: 140 }
      );

      assert.strictEqual(preview, null);
      assert.strictEqual(getActiveTaskReorderDropTarget(), null);
      assert.strictEqual(target.dataset.reorderDropPreview, undefined);
      assert.strictEqual(target.classList.contains("task-card-shell--reorder-drop-before"), false);
      assert.strictEqual(target.classList.contains("task-card-shell--reorder-drop-after"), false);
    } finally {
      global.document = originalDocument;
    }
  });

  it("still shows reorder preview for future-start tasks within the future-start section", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("future-dragged");
    const target = new FakeTaskCard("future-target", { top: 120, height: 80 });
    const separator = new FakeFutureStartSeparator({ top: 100 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [separator, target];
    target.previousElementSibling = separator;
    target.closest = buildTaskCardClosest(target, zone);
    state.tasksCache = [
      { id: "future-dragged", startFrom: "2999-01-01" },
      { id: "future-target", startFrom: "2999-01-02" }
    ];

    try {
      global.document = { elementsFromPoint: () => [target] };
      const preview = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 20, clientY: 140 }
      );

      assert.strictEqual(preview.dropBeforeId, "future-target");
      assert.strictEqual(target.dataset.reorderDropPreview, "before");
      assert.strictEqual(target.classList.contains("task-card-shell--reorder-drop-before"), true);
    } finally {
      global.document = originalDocument;
    }
  });

  it("skips selected dragged cards when choosing a reorder line target", () => {
    const originalDocument = global.document;
    const originalTaskList = domRefs.taskList;
    const dragged = new FakeTaskCard("dragged");
    const selectedTarget = new FakeTaskCard("selected-target", { top: 20, height: 80 });
    const next = new FakeTaskCard("next", { top: 120, height: 80 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [selectedTarget, next];
    selectedTarget.closest = buildTaskCardClosest(selectedTarget, zone);
    next.closest = buildTaskCardClosest(next, zone);
    state.tasksCache = [
      { id: "dragged" },
      { id: "selected-target" },
      { id: "next" }
    ];
    state.taskSelectionIds = new Set(["dragged", "selected-target"]);
    markSortableSelected(dragged, selectedTarget);

    try {
      global.document = { elementsFromPoint: () => [selectedTarget, next] };
      const preview = updateTaskReorderDropPreview(
        { dragged, related: selectedTarget, to: zone },
        { clientX: 20, clientY: 140 }
      );

      assert.strictEqual(isTaskReorderPointerOnDraggedTask(
        { dragged, related: selectedTarget },
        { clientX: 120, clientY: 140 }
      ), false);
      assert.strictEqual(preview.dropBeforeId, "next");
      assert.strictEqual(next.dataset.reorderDropPreview, "before");
      assert.strictEqual(selectedTarget.dataset.reorderDropPreview, undefined);
    } finally {
      global.document = originalDocument;
      domRefs.taskList = originalTaskList;
      state.taskSelectionIds = new Set();
    }
  });

  it("falls back to an after-line when reorder card geometry is invalid", () => {
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 20, height: 0 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [target];
    target.closest = buildTaskCardClosest(target, zone);
    state.tasksCache = [{ id: "dragged" }, { id: "target" }];

    const preview = updateTaskReorderDropPreview(
      { dragged, related: target, to: zone },
      { clientX: 20, clientY: 20 }
    );

    assert.strictEqual(preview.dropBeforeId, null);
    assert.strictEqual(target.dataset.reorderDropPreview, "after");
  });

  it("uses the sortable zone when the reorder card has no drop-zone ancestor", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 20, height: 80 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [target];
    state.tasksCache = [{ id: "dragged" }, { id: "target" }];

    try {
      global.document = { elementsFromPoint: () => [target] };
      assert.strictEqual(isTaskReorderPointerOnDraggedTask(
        { dragged, related: target },
        { clientX: 20, clientY: 40 }
      ), false);
      const preview = updateTaskReorderDropPreview(
        { dragged, related: target, to: zone },
        { clientX: 20, clientY: 40 }
      );

      assert.strictEqual(preview.dropBeforeId, "target");
      assert.deepStrictEqual(preview.targetOrderIds, ["target"]);
      assert.strictEqual(target.dataset.reorderDropPreview, "before");
    } finally {
      global.document = originalDocument;
    }
  });

  it("uses the drag event target when elementFromPoint is unavailable", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const target = new FakeTaskCard("target", { top: 20, height: 80 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [target];
    target.closest = buildTaskCardClosest(target, zone);
    state.tasksCache = [{ id: "dragged" }, { id: "target" }];

    try {
      global.document = {};
      const preview = updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 20, clientY: 40, target }
      );

      assert.strictEqual(preview.dropBeforeId, "target");
      assert.strictEqual(target.dataset.reorderDropPreview, "before");
    } finally {
      global.document = originalDocument;
    }
  });

  it("shows an empty-zone reorder drop line", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    state.tasksCache = [{ id: "dragged" }];

    try {
      global.document = { elementsFromPoint: () => [zone] };
      const preview = updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 100, clientY: 20 }
      );

      assert.strictEqual(preview.dropBeforeId, null);
      assert.deepStrictEqual(preview.targetOrderIds, []);
      assert.strictEqual(zone.dataset.reorderDropPreview, "empty");
      assert.strictEqual(zone.classList.contains("task-drop-zone--reorder-drop-empty"), true);
    } finally {
      global.document = originalDocument;
    }
  });

  it("falls back to the sortable zone for empty-zone previews when hit testing is unavailable", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    state.tasksCache = [{ id: "dragged" }];

    try {
      global.document = {};
      const preview = updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 100, clientY: 20 }
      );

      assert.strictEqual(preview.dropBeforeId, null);
      assert.deepStrictEqual(preview.targetOrderIds, []);
      assert.strictEqual(zone.dataset.reorderDropPreview, "empty");
      assert.strictEqual(zone.classList.contains("task-drop-zone--reorder-drop-empty"), true);
    } finally {
      global.document = originalDocument;
    }
  });

  it("shows the bottom boundary reorder line when the pointer leaves below a populated zone", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const first = new FakeTaskCard("first", { top: 20, height: 40 });
    const last = new FakeTaskCard("last", { top: 70, height: 40 });
    const addRow = new FakeAddTaskRow();
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    const outside = { closest: () => null };
    zone.children = [first, last, addRow];
    first.nextElementSibling = last;
    last.nextElementSibling = addRow;
    zone.getBoundingClientRect = () => ({ top: 20, bottom: 120, height: 100 });
    state.tasksCache = [{ id: "dragged" }, { id: "first" }, { id: "last" }];

    try {
      global.document = { elementsFromPoint: () => [outside], querySelectorAll: () => [last] };
      const preview = updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 100, clientY: 160, target: outside }
      );

      assert.strictEqual(preview.dropBeforeId, null);
      assert.deepStrictEqual(preview.targetOrderIds, ["first", "last"]);
      assert.strictEqual(addRow.dataset.reorderDropPreview, "bottom");
      assert.strictEqual(addRow.classList.contains("task-add-row--reorder-drop-before"), true);
      assert.strictEqual(zone.dataset.reorderDropPreview, undefined);
      assert.strictEqual(zone.classList.contains("task-add-row--reorder-drop-before"), false);
      assert.strictEqual(last.dataset.reorderDropPreview, undefined);
      assert.strictEqual(last.classList.contains("task-card-shell--reorder-drop-after"), false);

      clearTaskReorderDropPreview();

      assert.strictEqual(addRow.dataset.reorderDropPreview, undefined);
      assert.strictEqual(addRow.classList.contains("task-add-row--reorder-drop-before"), false);
    } finally {
      global.document = originalDocument;
    }
  });

  it("uses a nested drop zone when Sortable reports a wrapper as the target", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const first = new FakeTaskCard("first", { top: 20, height: 40 });
    const last = new FakeTaskCard("last", { top: 70, height: 40 });
    const addRow = new FakeAddTaskRow();
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    const wrapper = new FakeTaskZoneWrapper(zone);
    const outside = { closest: () => null };
    zone.children = [first, last, addRow];
    first.nextElementSibling = last;
    last.nextElementSibling = addRow;
    zone.getBoundingClientRect = () => ({ top: 20, bottom: 120, height: 100 });
    state.tasksCache = [{ id: "dragged" }, { id: "first" }, { id: "last" }];

    try {
      global.document = { elementsFromPoint: () => [outside], querySelectorAll: () => [addRow] };
      const preview = updateTaskReorderDropPreview(
        { dragged, to: wrapper },
        { clientX: 100, clientY: 160, target: outside }
      );

      assert.strictEqual(preview.dropBeforeId, null);
      assert.deepStrictEqual(preview.targetOrderIds, ["first", "last"]);
      assert.strictEqual(addRow.dataset.reorderDropPreview, "bottom");
      assert.strictEqual(addRow.classList.contains("task-add-row--reorder-drop-before"), true);
      assert.strictEqual(wrapper.dataset, undefined);
    } finally {
      global.document = originalDocument;
    }
  });

  it("shows the bottom add-task reorder line when the pointer is over the add row", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const first = new FakeTaskCard("first", { top: 20, height: 40 });
    const addRow = new FakeAddTaskRow({ top: 72, height: 24 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [first, addRow];
    first.nextElementSibling = addRow;
    zone.getBoundingClientRect = () => ({ top: 20, bottom: 120, height: 100 });
    state.tasksCache = [{ id: "dragged" }, { id: "first" }];

    try {
      global.document = { elementsFromPoint: () => [addRow], querySelectorAll: () => [addRow] };
      const preview = updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 100, clientY: 82, target: addRow }
      );

      assert.strictEqual(preview.dropBeforeId, null);
      assert.deepStrictEqual(preview.targetOrderIds, ["first"]);
      assert.strictEqual(addRow.dataset.reorderDropPreview, "bottom");
      assert.strictEqual(addRow.classList.contains("task-add-row--reorder-drop-before"), true);
    } finally {
      global.document = originalDocument;
    }
  });

  it("shows the bottom add-task reorder line near the add row", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const first = new FakeTaskCard("first", { top: 20, height: 40 });
    const addRow = new FakeAddTaskRow({ top: 82, height: 24 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    const gap = { closest: (selector) => (selector === "[data-drop-section]" ? zone : null) };
    zone.children = [first, addRow];
    first.nextElementSibling = addRow;
    zone.getBoundingClientRect = () => ({ top: 20, bottom: 140, height: 120 });
    state.tasksCache = [{ id: "dragged" }, { id: "first" }];

    try {
      global.document = { elementsFromPoint: () => [gap], querySelectorAll: () => [addRow] };
      const preview = updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 100, clientY: 74, target: gap }
      );

      assert.strictEqual(preview.dropBeforeId, null);
      assert.deepStrictEqual(preview.targetOrderIds, ["first"]);
      assert.strictEqual(addRow.dataset.reorderDropPreview, "bottom");
      assert.strictEqual(addRow.classList.contains("task-add-row--reorder-drop-before"), true);
    } finally {
      global.document = originalDocument;
    }
  });

  it("shows the bottom add-task reorder line near the add row when the dragged card is under the pointer", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const first = new FakeTaskCard("first", { top: 20, height: 40 });
    const addRow = new FakeAddTaskRow({ top: 82, height: 24 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.children = [first, addRow];
    first.nextElementSibling = addRow;
    zone.getBoundingClientRect = () => ({ top: 20, bottom: 140, height: 120 });
    dragged.closest = (selector) => (
      selector === '[data-test-skedpal="task-card"]' ? dragged : null
    );
    state.tasksCache = [{ id: "dragged" }, { id: "first" }];

    try {
      global.document = { elementsFromPoint: () => [dragged], querySelectorAll: () => [addRow] };
      const preview = updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 100, clientY: 74, target: dragged }
      );

      assert.strictEqual(preview.dropBeforeId, null);
      assert.deepStrictEqual(preview.targetOrderIds, ["first"]);
      assert.strictEqual(addRow.dataset.reorderDropPreview, "bottom");
      assert.strictEqual(addRow.classList.contains("task-add-row--reorder-drop-before"), true);
    } finally {
      global.document = originalDocument;
    }
  });

  it("shows the bottom add-task reorder line below a future-start separator", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const first = new FakeTaskCard("first", { top: 20, height: 40 });
    const addRow = new FakeAddTaskRow();
    const separator = new FakeFutureStartSeparator({ top: 120 });
    const future = new FakeTaskCard("future", { top: 150, height: 40 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    const wrapper = new FakeTaskZoneWrapper(zone);
    const outside = { closest: () => null };
    zone.children = [first, addRow, separator, future];
    first.nextElementSibling = addRow;
    addRow.nextElementSibling = separator;
    separator.nextElementSibling = future;
    zone.getBoundingClientRect = () => ({ top: 20, bottom: 200, height: 180 });
    state.tasksCache = [
      { id: "dragged" },
      { id: "first" },
      { id: "future", startFrom: "2099-01-01", completed: false }
    ];

    try {
      global.document = { elementsFromPoint: () => [outside], querySelectorAll: () => [addRow] };
      const preview = updateTaskReorderDropPreview(
        { dragged, to: wrapper },
        { clientX: 100, clientY: 320, target: outside }
      );

      assert.strictEqual(preview.dropBeforeId, null);
      assert.deepStrictEqual(preview.targetOrderIds, ["first", "future"]);
      assert.strictEqual(addRow.dataset.reorderDropPreview, "bottom");
      assert.strictEqual(addRow.classList.contains("task-add-row--reorder-drop-before"), true);
      assert.strictEqual(zone.dataset.reorderDropPreview, undefined);
      assert.strictEqual(future.dataset.reorderDropPreview, undefined);
    } finally {
      global.document = originalDocument;
    }
  });

  it("shows the bottom add-task reorder line when all zone cards are moving", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const child = new FakeTaskCard("child", { top: 70, height: 40 });
    const addRow = new FakeAddTaskRow();
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    const outside = { closest: () => null };
    zone.children = [child, addRow];
    child.nextElementSibling = addRow;
    zone.getBoundingClientRect = () => ({ top: 20, bottom: 120, height: 100 });
    state.tasksCache = [{ id: "dragged" }, { id: "child", subtaskParentId: "dragged" }];

    try {
      global.document = { elementsFromPoint: () => [outside], querySelectorAll: () => [addRow] };
      const preview = updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 100, clientY: 180, target: outside }
      );

      assert.strictEqual(preview.dropBeforeId, null);
      assert.deepStrictEqual(preview.targetOrderIds, []);
      assert.strictEqual(addRow.dataset.reorderDropPreview, "bottom");
      assert.strictEqual(addRow.classList.contains("task-add-row--reorder-drop-before"), true);
      assert.strictEqual(zone.dataset.reorderDropPreview, undefined);
      assert.strictEqual(zone.classList.contains("task-drop-zone--reorder-drop-empty"), false);
    } finally {
      global.document = originalDocument;
    }
  });

  it("shows the top boundary reorder line when the pointer leaves above a populated zone", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const first = new FakeTaskCard("first", { top: 20, height: 40 });
    const last = new FakeTaskCard("last", { top: 70, height: 40 });
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    const outside = { closest: () => null };
    zone.children = [first, last];
    first.nextElementSibling = last;
    zone.getBoundingClientRect = () => ({ top: 20, bottom: 120, height: 100 });
    state.tasksCache = [{ id: "dragged" }, { id: "first" }, { id: "last" }];

    try {
      global.document = { elementsFromPoint: () => [outside], querySelectorAll: () => [first] };
      const preview = updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 100, clientY: 4, target: outside }
      );

      assert.strictEqual(preview.dropBeforeId, "first");
      assert.deepStrictEqual(preview.targetOrderIds, ["first", "last"]);
      assert.strictEqual(first.dataset.reorderDropPreview, "before");
      assert.strictEqual(first.classList.contains("task-card-shell--reorder-drop-before"), true);
    } finally {
      global.document = originalDocument;
    }
  });

  it("keeps the empty-zone reorder line when the pointer leaves below an empty zone", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    const outside = { closest: () => null };
    zone.getBoundingClientRect = () => ({ top: 20, bottom: 120, height: 100 });
    state.tasksCache = [{ id: "dragged" }];

    try {
      global.document = { elementsFromPoint: () => [zone], querySelectorAll: () => [zone] };
      updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 100, clientY: 20 }
      );

      assert.strictEqual(zone.dataset.reorderDropPreview, "empty");
      assert.strictEqual(zone.classList.contains("task-drop-zone--reorder-drop-empty"), true);

      global.document = { elementsFromPoint: () => [outside], querySelectorAll: () => [zone] };
      const preview = updateTaskReorderDropPreview(
        { dragged, to: zone },
        { clientX: 100, clientY: 420, target: outside }
      );

      assert.strictEqual(preview.dropBeforeId, null);
      assert.deepStrictEqual(preview.targetOrderIds, []);
      assert.strictEqual(zone.dataset.reorderDropPreview, "empty");
      assert.strictEqual(zone.classList.contains("task-drop-zone--reorder-drop-empty"), true);
    } finally {
      global.document = originalDocument;
    }
  });

  it("clears orphaned empty-zone reorder markers from the document", () => {
    const originalDocument = global.document;
    const zone = new FakeTaskZone({ dropSection: "section-1" });
    zone.classList.add("task-drop-zone--reorder-drop-empty");
    zone.setAttribute("data-reorder-drop-preview", "empty");

    try {
      global.document = {
        querySelectorAll: (selector) => {
          assert.ok(selector.includes("[data-reorder-drop-preview]"));
          assert.ok(selector.includes(".task-drop-zone--reorder-drop-empty"));
          assert.ok(selector.includes(".task-add-row--reorder-drop-before"));
          return [zone];
        }
      };

      clearTaskReorderDropPreview();

      assert.strictEqual(zone.dataset.reorderDropPreview, undefined);
      assert.strictEqual(zone.attributes["data-reorder-drop-preview"], undefined);
      assert.strictEqual(zone.classList.contains("task-drop-zone--reorder-drop-empty"), false);
    } finally {
      global.document = originalDocument;
    }
  });

  it("skips reorder preview when no drop zone can be resolved", () => {
    const originalDocument = global.document;
    const dragged = new FakeTaskCard("dragged");
    state.tasksCache = [{ id: "dragged" }];

    try {
      global.document = { elementsFromPoint: () => [] };
      const preview = updateTaskReorderDropPreview(
        { dragged },
        { clientX: 100, clientY: 20 }
      );

      assert.strictEqual(preview, null);
      assert.strictEqual(getActiveTaskReorderDropTarget(), null);
    } finally {
      global.document = originalDocument;
    }
  });
});
