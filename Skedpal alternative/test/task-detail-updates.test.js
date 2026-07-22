import "fake-indexeddb/auto.js";
import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

const OriginalEvent = global.Event;

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this._innerHTML = "";
    this.textContent = "";
    this.style = {};
    this.hidden = false;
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

  get innerHTML() {
    return this._innerHTML;
  }

  set innerHTML(value) {
    this._innerHTML = String(value);
    this.children = [];
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (!name.startsWith("data-")) {return;}
    const key = name
      .slice(5)
      .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    this.dataset[key] = String(value);
  }
}

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    querySelectorAll: () => [],
    getElementById: () => null,
    querySelector: () => null,
    documentElement: new FakeElement("html")
  };
  global.Event = class {
    constructor(type) {
      this.type = type;
    }
  };
}

installDomStubs();

const { DB_NAME } = await import("../src/constants.js");
const { domRefs, TASK_CACHE_UPDATED_EVENT } = await import("../src/ui/constants.js");
const { getAllTasks, saveTask } = await import("../src/data/db.js");
const { state } = await import("../src/ui/state/page-state.js");
const { updateTaskDetailField } = await import("../src/ui/tasks/task-detail-updates.js");

function findByDataset(root, key, value) {
  if (!root) {return null;}
  if (root.dataset?.[key] === value) {return root;}
  for (const child of root.children || []) {
    const found = findByDataset(child, key, value);
    if (found) {return found;}
  }
  return null;
}

function clearDb() {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

describe("task detail updates", () => {
  beforeEach(async () => {
    await clearDb();
    installDomStubs();
    state.tasksCache = [];
    domRefs.sidebarFavorites = null;
  });

  afterEach(async () => {
    domRefs.sidebarFavorites = null;
    delete global.window;
    if (OriginalEvent === undefined) {
      delete global.Event;
    } else {
      global.Event = OriginalEvent;
    }
    await clearDb();
  });

  it("returns early when task is missing", async () => {
    await updateTaskDetailField(null, { title: "noop" });
  });

  it("propagates inherited fields to descendants and announces the refreshed cache", async () => {
    const parent = {
      id: "parent",
      title: "Parent task",
      section: "s1",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      priority: 3,
      minBlockMin: 45
    };
    const child = {
      id: "child",
      subtaskParentId: "parent",
      title: "Child task",
      section: "old",
      durationMin: 15,
      timeMapIds: ["tm-old"],
      priority: 1,
      minBlockMin: 15
    };
    state.tasksCache = [parent, child];
    await saveTask(parent);
    await saveTask(child);
    let dispatched = "";
    global.window = {
      dispatchEvent: (event) => {
        dispatched = event.type;
      }
    };

    await updateTaskDetailField(parent, { section: "s2", durationMin: 60, priority: 5 });

    const tasks = await getAllTasks();
    const savedParent = tasks.find((task) => task.id === "parent");
    const savedChild = tasks.find((task) => task.id === "child");
    assert.strictEqual(savedParent.section, "s2");
    assert.strictEqual(savedChild.section, "s2");
    assert.strictEqual(savedChild.durationMin, 60);
    assert.strictEqual(savedChild.priority, 5);
    assert.strictEqual(dispatched, TASK_CACHE_UPDATED_EVENT);
    assert.strictEqual(state.tasksCache.find((entry) => entry.id === "parent")?.section, "s2");
    assert.strictEqual(state.tasksCache.find((entry) => entry.id === "child")?.durationMin, 60);
    assert.strictEqual(state.tasksCache.find((entry) => entry.id === "child")?.priority, 5);
  });

  it("auto sorts the task subsection when priority changes", async () => {
    const low = {
      id: "low",
      title: "Low",
      section: "s1",
      subsection: "sub1",
      order: 2,
      priority: 2
    };
    const high = {
      id: "high",
      title: "High",
      section: "s1",
      subsection: "sub1",
      order: 1,
      priority: 4
    };
    state.tasksCache = [low, high];
    await saveTask(low);
    await saveTask(high);

    await updateTaskDetailField(low, { priority: 5 });

    const tasks = await getAllTasks();
    const savedLow = tasks.find((task) => task.id === "low");
    const savedHigh = tasks.find((task) => task.id === "high");
    assert.strictEqual(savedLow.order, 1);
    assert.strictEqual(savedHigh.order, 2);
  });

  it("preserves scheduled calendar placement for neutral detail edits", async () => {
    const task = {
      id: "scheduled-note",
      title: "Scheduled note",
      notes: "Old note",
      scheduleStatus: "scheduled",
      scheduledStart: "2026-05-02T16:00:00.000Z",
      scheduledEnd: "2026-05-02T17:00:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [
        {
          start: "2026-05-02T16:00:00.000Z",
          end: "2026-05-02T17:00:00.000Z",
          timeMapId: "tm-1"
        }
      ]
    };
    state.tasksCache = [task];
    await saveTask(task);

    await updateTaskDetailField(task, { notes: "New note" });

    const tasks = await getAllTasks();
    const savedTask = tasks.find((entry) => entry.id === "scheduled-note");
    assert.strictEqual(savedTask.notes, "New note");
    assert.strictEqual(savedTask.scheduleStatus, "scheduled");
    assert.strictEqual(savedTask.scheduledStart, task.scheduledStart);
    assert.strictEqual(savedTask.scheduledEnd, task.scheduledEnd);
    assert.strictEqual(savedTask.scheduledTimeMapId, task.scheduledTimeMapId);
    assert.deepStrictEqual(savedTask.scheduledInstances, task.scheduledInstances);
  });

  it("preserves descendant calendar placement when a parent title changes", async () => {
    const parent = {
      id: "scheduled-parent",
      title: "Old parent title",
      section: "s1",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      priority: 3,
      minBlockMin: 30,
      scheduleStatus: "scheduled",
      scheduledStart: "2026-05-03T15:00:00.000Z",
      scheduledEnd: "2026-05-03T15:30:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [
        { start: "2026-05-03T15:00:00.000Z", end: "2026-05-03T15:30:00.000Z" }
      ]
    };
    const child = {
      id: "scheduled-child",
      subtaskParentId: "scheduled-parent",
      title: "Child task",
      section: "s1",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      priority: 3,
      minBlockMin: 30,
      scheduleStatus: "scheduled",
      scheduledStart: "2026-05-03T16:00:00.000Z",
      scheduledEnd: "2026-05-03T16:30:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [
        { start: "2026-05-03T16:00:00.000Z", end: "2026-05-03T16:30:00.000Z" }
      ]
    };
    state.tasksCache = [parent, child];
    await saveTask(parent);
    await saveTask(child);

    await updateTaskDetailField(parent, { title: "New parent title" });

    const tasks = await getAllTasks();
    const savedParent = tasks.find((entry) => entry.id === "scheduled-parent");
    const savedChild = tasks.find((entry) => entry.id === "scheduled-child");
    assert.strictEqual(savedParent.title, "New parent title");
    assert.strictEqual(savedParent.scheduleStatus, "scheduled");
    assert.strictEqual(savedParent.scheduledStart, parent.scheduledStart);
    assert.strictEqual(savedChild.scheduleStatus, "scheduled");
    assert.strictEqual(savedChild.scheduledStart, child.scheduledStart);
    assert.deepStrictEqual(savedChild.scheduledInstances, child.scheduledInstances);
  });

  it("keeps min block no larger than duration on detail updates", async () => {
    const task = {
      id: "duration-parent",
      title: "Duration parent",
      section: "s1",
      subsection: "sub1",
      durationMin: 45,
      minBlockMin: 30
    };
    state.tasksCache = [task];
    await saveTask(task);

    await updateTaskDetailField(task, { durationMin: 15 });

    const tasks = await getAllTasks();
    const savedTask = tasks.find((entry) => entry.id === "duration-parent");
    assert.strictEqual(savedTask.durationMin, 15);
    assert.strictEqual(savedTask.minBlockMin, 15);
    assert.strictEqual(savedTask.scheduleStatus, "unscheduled");
  });

  it("refreshes favorite shortcuts after direct task moves", async () => {
    const sidebarFavorites = new FakeElement("ul");
    domRefs.sidebarFavorites = sidebarFavorites;
    state.settingsCache = {
      ...state.settingsCache,
      sections: [
        { id: "s1", name: "Waiting", favorite: true, favoriteOrder: 1 },
        { id: "s2", name: "Responded", favorite: true, favoriteOrder: 2 }
      ],
      subsections: {}
    };
    const task = {
      id: "task-menu-moved-favorite",
      title: "Customer ticket",
      section: "s1",
      subsection: "",
      completed: false,
      scheduleStatus: "unscheduled"
    };
    state.tasksCache = [task];
    await saveTask(task);

    await updateTaskDetailField(task, { section: "s2", subsection: "" });

    assert.strictEqual(findByDataset(sidebarFavorites, "favKey", "section:s1"), null);
    assert.ok(findByDataset(sidebarFavorites, "favKey", "section:s2"));
  });
});
