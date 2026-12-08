import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import {
  collectTaskBatches,
  initTaskBatchesSettings,
  normalizeTaskBatches,
  renderTaskBatches
} from "../src/ui/task-batches.js";
import { TASK_CACHE_UPDATED_EVENT } from "../src/ui/constants.js";
import { state } from "../src/ui/state/page-state.js";

class FakeClassList {
  constructor(initial = "") {
    this.values = new Set(String(initial).split(/\s+/).filter(Boolean));
  }

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  contains(name) {
    return this.values.has(name);
  }

  toggle(name, force) {
    const shouldAdd = force === undefined ? !this.contains(name) : Boolean(force);
    if (shouldAdd) {
      this.add(name);
    } else {
      this.values.delete(name);
    }
    return shouldAdd;
  }
}

class FakeElement {
  constructor(tagName = "div", id = "") {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.children = [];
    this.listeners = {};
    this.attributes = {};
    this.dataset = {};
    this.value = "";
    this.textContent = "";
    this.focused = false;
    this.hidden = false;
    this.parentNode = null;
    this.className = "";
    this.classList = new FakeClassList();
    this.closeButtons = [];
    this.type = "";
  }

  set innerHTML(value) {
    this._innerHTML = String(value || "");
    this.children = [];
  }

  get innerHTML() {
    return this._innerHTML || "";
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  querySelectorAll(selector) {
    return selector === "[data-task-batch-modal-close]" ? this.closeButtons : [];
  }

  focus() {
    this.focused = true;
  }
}

class FakeDocument {
  constructor() {
    this.elements = new Map();
    this.body = new FakeElement("body");
    this.listeners = {};
  }

  createElement(tagName) {
    return new FakeElement(tagName);
  }

  create(id, tagName = "div") {
    const element = new FakeElement(tagName, id);
    this.elements.set(id, element);
    return element;
  }

  getElementById(id) {
    return this.elements.get(id) || null;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }
}

const originalDocument = global.document;
const originalWindow = global.window;
const originalSettings = state.settingsCache;
const originalTasks = state.tasksCache;

function buildRefs() {
  const root = new FakeDocument();
  root.create("task-batch-list");
  const modal = root.create("task-batch-modal");
  modal.classList.add("hidden");
  root.create("task-batch-form", "form");
  root.create("task-batch-modal-title");
  root.create("task-batch-id", "input");
  root.create("task-batch-name", "input");
  root.create("task-batch-save", "button");
  root.create("task-batch-new", "button");
  const closeButton = root.create("task-batch-cancel", "button");
  modal.closeButtons = [closeButton];
  return root;
}

async function flushAsyncHandlers() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe("task batch settings modal", () => {
  beforeEach(() => {
    global.document = buildRefs();
    global.window = { confirm: () => true };
    state.settingsCache = { taskBatches: [] };
    state.tasksCache = [];
  });

  afterEach(() => {
    global.document = originalDocument;
    global.window = originalWindow;
    state.settingsCache = originalSettings;
    state.tasksCache = originalTasks;
  });

  it("normalizes and combines saved and assigned task batches", () => {
    assert.deepStrictEqual(normalizeTaskBatches(null), []);
    assert.deepStrictEqual(normalizeTaskBatches([
      { id: " saved ", name: " Saved " },
      { id: "", name: "Missing id" },
      { id: "missing-name", name: "" }
    ]), [{ id: "saved", name: "Saved" }]);

    const batches = collectTaskBatches(
      [
        { scheduleGroupId: "assigned", scheduleGroupName: "Assigned", id: "task-1" },
        { scheduleGroupId: "saved", scheduleGroupName: "Old saved name", id: "task-2" }
      ],
      { taskBatches: [{ id: "saved", name: "Saved" }] }
    );

    assert.deepStrictEqual(batches.map((batch) => ({
      id: batch.id,
      name: batch.name,
      taskCount: batch.taskCount,
      saved: batch.saved
    })), [
      { id: "assigned", name: "Assigned", taskCount: 1, saved: false },
      { id: "saved", name: "Saved", taskCount: 1, saved: true }
    ]);
  });

  it("handles missing DOM refs and renders the empty state", () => {
    const root = global.document;
    global.document = new FakeDocument();
    assert.strictEqual(typeof initTaskBatchesSettings(), "function");
    renderTaskBatches();

    global.document = root;
    renderTaskBatches();
    assert.strictEqual(root.getElementById("task-batch-list").children.length, 1);
    assert.strictEqual(root.getElementById("task-batch-list").children[0].textContent, "No task batches yet.");
  });

  it("refreshes existing assigned batches when the task cache loads", () => {
    const root = global.document;
    const windowListeners = {};
    global.window = {
      confirm: () => true,
      addEventListener(type, handler) {
        windowListeners[type] = handler;
      },
      removeEventListener(type, handler) {
        if (windowListeners[type] === handler) {
          delete windowListeners[type];
        }
      }
    };
    const cleanup = initTaskBatchesSettings(
      () => Promise.resolve(),
      { saveTasksFn: () => Promise.resolve(), loadTasksFn: () => Promise.resolve() }
    );
    const list = root.getElementById("task-batch-list");
    assert.strictEqual(list.children.length, 1);
    assert.strictEqual(list.children[0].dataset.testSkedpal, "task-batch-empty");

    state.tasksCache = [
      {
        id: "task-1",
        scheduleGroupId: "batch-kitchen",
        scheduleGroupName: "Kitchen",
        scheduleGroupMode: "same-day"
      }
    ];
    windowListeners[TASK_CACHE_UPDATED_EVENT]();

    assert.strictEqual(list.children.length, 1);
    const [row] = list.children;
    assert.strictEqual(row.tagName, "LI");
    assert.strictEqual(row.dataset.testSkedpal, "task-batch-card");
    const [name, count, edit, remove] = row.children;
    assert.strictEqual(name.textContent, "Kitchen");
    assert.strictEqual(count.textContent, "1 task");
    assert.strictEqual(edit.dataset.batchEdit, "batch-kitchen");
    assert.strictEqual(edit.attributes["aria-label"], "Edit batch Kitchen");
    assert.strictEqual(remove.dataset.batchDelete, "batch-kitchen");
    assert.strictEqual(remove.attributes["aria-label"], "Delete batch Kitchen");

    cleanup();
    assert.strictEqual(windowListeners[TASK_CACHE_UPDATED_EVENT], undefined);
  });

  it("opens add flow and saves a new task batch", async () => {
    const root = global.document;
    const savedPartials = [];
    const cleanup = initTaskBatchesSettings(
      (partial) => {
        savedPartials.push(partial);
        return Promise.resolve();
      },
      { saveTasksFn: () => Promise.resolve(), loadTasksFn: () => Promise.resolve() }
    );

    root.getElementById("task-batch-new").listeners.click();
    assert.strictEqual(root.getElementById("task-batch-modal").classList.contains("hidden"), false);
    assert.strictEqual(root.getElementById("task-batch-modal").attributes["aria-hidden"], "false");
    assert.strictEqual(root.getElementById("task-batch-modal-title").textContent, "Add task batch");
    assert.strictEqual(root.getElementById("task-batch-save").textContent, "Create batch");
    assert.strictEqual(root.getElementById("task-batch-name").focused, true);
    assert.strictEqual(root.body.classList.contains("modal-open"), true);

    root.getElementById("task-batch-name").value = "Errands";
    root.getElementById("task-batch-form").listeners.submit({ preventDefault() {} });
    await flushAsyncHandlers();

    assert.strictEqual(savedPartials.length, 1);
    assert.strictEqual(savedPartials[0].taskBatches[0].name, "Errands");
    assert.ok(savedPartials[0].taskBatches[0].id.startsWith("schedule-group-"));
    assert.strictEqual(root.getElementById("task-batch-modal").classList.contains("hidden"), true);
    assert.strictEqual(root.getElementById("task-batch-name").value, "Errands");
    assert.strictEqual(root.getElementById("task-batch-list").children[0].children[1].textContent, "0 tasks");

    cleanup();
    assert.strictEqual(root.getElementById("task-batch-form").listeners.submit, undefined);
    assert.strictEqual(root.listeners.keydown, undefined);
  });

  it("keeps add flow open on backdrop clicks and closes through explicit controls", () => {
    const root = global.document;
    initTaskBatchesSettings(
      () => Promise.resolve(),
      { saveTasksFn: () => Promise.resolve(), loadTasksFn: () => Promise.resolve() }
    );

    root.getElementById("task-batch-new").listeners.click();
    root.getElementById("task-batch-name").value = "Draft";
    root.getElementById("task-batch-cancel").listeners.click();
    assert.strictEqual(root.getElementById("task-batch-modal").classList.contains("hidden"), true);
    assert.strictEqual(root.getElementById("task-batch-name").value, "Draft");

    root.getElementById("task-batch-new").listeners.click();
    assert.strictEqual(root.getElementById("task-batch-name").value, "");
    assert.strictEqual(root.getElementById("task-batch-modal").listeners.click, undefined);
    assert.strictEqual(root.getElementById("task-batch-modal").classList.contains("hidden"), false);

    root.getElementById("task-batch-new").listeners.click();
    root.listeners.keydown({ key: "Escape", preventDefault() {}, stopPropagation() {} });
    assert.strictEqual(root.getElementById("task-batch-modal").classList.contains("hidden"), true);

    root.getElementById("task-batch-new").listeners.click();
    root.getElementById("task-batch-name").focused = false;
    root.getElementById("task-batch-form").listeners.submit({ preventDefault() {} });
    assert.strictEqual(root.getElementById("task-batch-name").focused, true);
  });

  it("edits and deletes assigned task batches from settings", async () => {
    const root = global.document;
    const savedTaskUpdates = [];
    const savedPartials = [];
    state.settingsCache = {
      taskBatches: [{ id: "batch-house", name: "House work" }]
    };
    state.tasksCache = [
      {
        id: "task-1",
        title: "Clean",
        scheduleGroupId: "batch-house",
        scheduleGroupName: "House work",
        scheduleGroupMode: "same-day"
      }
    ];
    initTaskBatchesSettings(
      (partial) => {
        savedPartials.push(partial);
        return Promise.resolve();
      },
      {
        saveTasksFn: (updates) => {
          savedTaskUpdates.push(updates);
          return Promise.resolve();
        },
        loadTasksFn: () => Promise.resolve()
      }
    );

    root.getElementById("task-batch-list").listeners.click({
      target: { closest: () => ({ dataset: { batchEdit: "batch-house" } }) }
    });
    assert.strictEqual(root.getElementById("task-batch-modal-title").textContent, "Edit task batch");
    assert.strictEqual(root.getElementById("task-batch-save").textContent, "Save changes");
    assert.strictEqual(root.getElementById("task-batch-id").value, "batch-house");
    assert.strictEqual(root.getElementById("task-batch-name").value, "House work");

    root.getElementById("task-batch-name").value = "Home chores";
    root.getElementById("task-batch-form").listeners.submit({ preventDefault() {} });
    await flushAsyncHandlers();
    assert.strictEqual(savedPartials.at(-1).taskBatches[0].name, "Home chores");
    assert.strictEqual(savedTaskUpdates.at(-1)[0].scheduleGroupName, "Home chores");

    root.getElementById("task-batch-list").listeners.click({
      target: { closest: () => ({ dataset: { batchDelete: "batch-house" } }) }
    });
    await flushAsyncHandlers();
    assert.deepStrictEqual(savedPartials.at(-1).taskBatches, []);
    assert.strictEqual(savedTaskUpdates.at(-1)[0].scheduleGroupId, "");
    assert.strictEqual(savedTaskUpdates.at(-1)[0].scheduleGroupName, "");
  });

  it("ignores unmatched task batch clicks and canceled deletes", async () => {
    const root = global.document;
    const savedPartials = [];
    global.window = { confirm: () => false };
    state.settingsCache = {
      taskBatches: [{ id: "batch-house", name: "House work" }]
    };
    state.tasksCache = [
      { id: "task-1", scheduleGroupId: "batch-house", scheduleGroupName: "House work" }
    ];
    initTaskBatchesSettings(
      (partial) => {
        savedPartials.push(partial);
        return Promise.resolve();
      },
      { saveTasksFn: () => Promise.resolve(), loadTasksFn: () => Promise.resolve() }
    );

    root.getElementById("task-batch-list").listeners.click({
      target: { closest: () => null }
    });
    root.getElementById("task-batch-list").listeners.click({
      target: { closest: () => ({ dataset: { batchEdit: "missing" } }) }
    });
    root.getElementById("task-batch-list").listeners.click({
      target: { closest: () => ({ dataset: { batchDelete: "batch-house" } }) }
    });
    await flushAsyncHandlers();

    assert.deepStrictEqual(savedPartials, []);
    assert.strictEqual(root.getElementById("task-batch-modal").classList.contains("hidden"), true);
  });
});
