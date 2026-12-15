import "fake-indexeddb/auto";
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

  insertBefore(child, before) {
    child.parentNode = this;
    const index = this.children.indexOf(before);
    if (index < 0) {
      this.children.push(child);
    } else {
      this.children.splice(index, 0, child);
    }
    return child;
  }

  remove() {
    if (!this.parentNode) {return;}
    const index = this.parentNode.children.indexOf(this);
    if (index >= 0) {
      this.parentNode.children.splice(index, 1);
    }
    this.parentNode = null;
  }

  querySelector(selector) {
    const testAttrMatch = String(selector || "").match(/^\[data-test-skedpal="([^"]+)"\]$/u);
    if (!testAttrMatch) {return null;}
    return findByDataset(this, "testSkedpal", testAttrMatch[1]);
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
const { setupTaskNotesTitleDeferral } = await import("../src/ui/tasks/task-notes-title-deferral.js");
const {
  previewTaskNotesDraft,
  refreshCalendarViewFromCache,
  setTaskStreakPinned,
  updateTaskChecklistTitleSetting,
  updateTaskDetailField,
  updateTaskNotesDraft
} = await import("../src/ui/tasks/task-detail-updates.js");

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

  it("persists streak pins without changing favorites or completion history", async () => {
    const repeat = { type: "custom", unit: "day" };
    const task = { id: "reading", repeat, streakEnabled: true, favorite: false, completedOccurrences: ["2026-12-13"] };
    const favorite = { id: "walking", repeat, streakEnabled: true, favorite: true, favoriteOrder: 3 };
    state.tasksCache = [task, favorite];
    await Promise.all(state.tasksCache.map((entry) => saveTask(entry)));

    await setTaskStreakPinned(task.id, true);
    await setTaskStreakPinned(favorite.id, true);
    await setTaskStreakPinned(favorite.id, false);
    await setTaskStreakPinned("missing", true);

    assert.deepStrictEqual(await getAllTasks(), [
      { ...task, streakPinned: true },
      { ...favorite, streakPinned: false }
    ]);
    assert.deepStrictEqual(state.tasksCache, await getAllTasks());
  });

  it("saves inline notes drafts without refreshing mounted task views", async () => {
    const task = {
      id: "notes-draft",
      title: "Notes draft",
      notes: ""
    };
    const taskCard = new FakeElement("div");
    taskCard.setAttribute("data-test-skedpal", "task-card");
    taskCard.dataset.taskId = task.id;
    const titleWrap = new FakeElement("h3");
    titleWrap.setAttribute("data-test-skedpal", "task-title-wrap");
    const timeMapIcon = new FakeElement("span");
    timeMapIcon.setAttribute("data-test-skedpal", "task-title-modified-timemap");
    titleWrap.appendChild(timeMapIcon);
    taskCard.appendChild(titleWrap);
    global.document.querySelectorAll = () => [taskCard];
    state.tasksCache = [task];
    state.expandedTaskDetails = new Set([task.id]);
    await saveTask(task);
    let dispatched = "";
    global.window = {
      dispatchEvent: (event) => {
        dispatched = event.type;
      }
    };

    await updateTaskNotesDraft(task, "[ ] Review\nNew inline notes");

    const tasks = await getAllTasks();
    assert.strictEqual(tasks.find((entry) => entry.id === "notes-draft")?.notes, "[ ] Review\nNew inline notes");
    assert.strictEqual(state.tasksCache.find((entry) => entry.id === "notes-draft")?.notes, "[ ] Review\nNew inline notes");
    assert.strictEqual(task.notes, "[ ] Review\nNew inline notes");
    assert.strictEqual(dispatched, TASK_CACHE_UPDATED_EVENT);
    const notesButton = findByDataset(taskCard, "testSkedpal", "task-notes-btn");
    assert.ok(notesButton);
    assert.strictEqual(notesButton.dataset.toggleTaskDetails, task.id);
    assert.strictEqual(notesButton.attributes["aria-label"], "Hide notes");
    assert.strictEqual(notesButton.attributes["aria-pressed"], "true");
    assert.strictEqual(findByDataset(taskCard, "testSkedpal", "task-notes-icon").innerHTML.includes("<svg"), true);
    assert.deepStrictEqual(titleWrap.children, [timeMapIcon, notesButton]);

    await updateTaskNotesDraft(task, "[ ] Review");
    assert.strictEqual(task.notes, "[ ] Review");
    assert.strictEqual(findByDataset(taskCard, "testSkedpal", "task-notes-btn"), null);
    await updateTaskNotesDraft(null, "noop");
  });

  it("updates existing inline notes buttons without duplicating them", async () => {
    const task = {
      id: "notes-existing",
      title: "Notes existing",
      notes: "Old"
    };
    const taskCard = new FakeElement("div");
    taskCard.setAttribute("data-test-skedpal", "task-card");
    taskCard.dataset.taskId = task.id;
    const titleWrap = new FakeElement("h3");
    titleWrap.setAttribute("data-test-skedpal", "task-title-wrap");
    const existingButton = new FakeElement("button");
    existingButton.setAttribute("data-test-skedpal", "task-notes-btn");
    existingButton.setAttribute("aria-label", "Hide notes");
    titleWrap.appendChild(existingButton);
    taskCard.appendChild(titleWrap);
    global.document.querySelectorAll = () => [taskCard];
    state.tasksCache = [task];
    state.expandedTaskDetails = new Set();
    await saveTask(task);

    await updateTaskNotesDraft(task, "Updated notes");

    assert.strictEqual(titleWrap.children.length, 1);
    assert.strictEqual(titleWrap.children[0], existingButton);
    assert.strictEqual(existingButton.attributes["aria-label"], "Show notes");
    assert.strictEqual(existingButton.attributes["aria-pressed"], "false");
  });

  it("defers notes icon changes across rendered cards until an outside click", async () => {
    const task = { id: "notes-icon-deferred", title: "Notes draft", notes: "" };
    const cards = [new FakeElement("div"), new FakeElement("div")];
    for (const card of cards) {
      card.dataset.taskId = task.id;
      const titleWrap = new FakeElement("h3");
      titleWrap.setAttribute("data-test-skedpal", "task-title-wrap");
      card.appendChild(titleWrap);
    }
    let handleClick;
    const [editingCard] = cards;
    editingCard.contains = (target) => target === editingCard;
    editingCard.ownerDocument = {
      addEventListener: (type, handler) => { handleClick = handler; },
      removeEventListener: () => {}
    };
    global.document.querySelectorAll = () => cards;
    state.tasksCache = [task];
    const controller = setupTaskNotesTitleDeferral(task, editingCard);
    const hasIcon = (card) => Boolean(findByDataset(card, "testSkedpal", "task-notes-btn"));
    try {
      previewTaskNotesDraft(task, "Typing notes", { deferTitleUpdates: controller.defer() });
      await updateTaskNotesDraft(task, "Typing notes");
      assert.strictEqual((await getAllTasks()).find((entry) => entry.id === task.id).notes, "Typing notes");
      assert.ok(cards.every((card) => !hasIcon(card)));
      handleClick({ target: editingCard });
      assert.ok(cards.every((card) => !hasIcon(card)));
      handleClick({ target: new FakeElement("div") });
      assert.ok(cards.every(hasIcon));

      handleClick({ target: editingCard });
      previewTaskNotesDraft(task, "", { deferTitleUpdates: controller.defer() });
      await updateTaskNotesDraft(task, "");
      assert.ok(cards.every(hasIcon));
      handleClick({ target: new FakeElement("div") });
      assert.ok(cards.every((card) => !hasIcon(card)));
    } finally {
      controller.cleanup();
    }
  });

  it("enables a first checklist on an older task and persists a later opt-out", async () => {
    const task = { id: "checklist-default", title: "Prep", notes: "Plain notes", checklistTitleEnabled: false };
    const notes = "[ ] Milk";
    state.tasksCache = [{ ...task }];

    previewTaskNotesDraft(task, notes);
    assert.strictEqual(task.checklistTitleEnabled, true);
    assert.strictEqual(state.tasksCache[0].checklistTitleEnabled, true);
    await updateTaskNotesDraft(task, notes);
    assert.strictEqual((await getAllTasks()).find((entry) => entry.id === task.id).checklistTitleEnabled, true);

    await updateTaskChecklistTitleSetting(task, false);
    await updateTaskNotesDraft(task, "");
    const savedTask = (await getAllTasks()).find((entry) => entry.id === task.id);
    await updateTaskNotesDraft(savedTask, notes);
    const reloadedTask = (await getAllTasks()).find((entry) => entry.id === task.id);
    assert.strictEqual(reloadedTask.checklistTitleEnabled, false);
    assert.strictEqual(reloadedTask.checklistTitleOptOut, true);
  });

  it("retains the off setting on an older task with an existing checklist", async () => {
    const task = { id: "checklist-disabled", title: "Prep", notes: "[ ] Milk", checklistTitleEnabled: false };

    await updateTaskNotesDraft(task, "[ ] Milk\n[ ] Bottles");

    assert.strictEqual((await getAllTasks()).find((entry) => entry.id === task.id).checklistTitleEnabled, false);
  });

  it("persists checklist changes while a calendar modal has deferred title updates", async () => {
    const task = { id: "notes-deferred", title: "Prep", notes: "[ ] Milk", checklistTitleEnabled: true };
    const card = new FakeElement("div");
    card.dataset.taskId = task.id;
    const title = new FakeElement("span");
    title.setAttribute("data-test-skedpal", "task-title");
    card.appendChild(title);
    const button = new FakeElement("button");
    button.setAttribute("data-test-skedpal", "task-complete-btn");
    card.appendChild(button);
    button.disabled = true;
    global.document.querySelectorAll = () => [card];
    state.tasksCache = [task];

    await updateTaskNotesDraft(task, "[x] Milk", { shouldDeferTitleUpdates: () => true });

    assert.strictEqual((await getAllTasks()).find((entry) => entry.id === task.id).notes, "[x] Milk");
    assert.strictEqual(button.disabled, false);
    assert.strictEqual(title.children.length, 0);
  });

  it("refreshes the active calendar view after inline notes change", async () => {
    const calendarGrid = new FakeElement("div");
    const appShell = new FakeElement("div");
    appShell.dataset.activeView = "calendar";
    const refs = {
      appShell,
      calendarGrid,
      tasksCalendarSplitWrap: null
    };
    const task = {
      id: "calendar-notes",
      title: "Calendar notes",
      notes: "Updated notes"
    };
    state.tasksCache = [task];
    let renderedTasks = null;

    await refreshCalendarViewFromCache({
      domRefs: refs,
      renderCalendar: async (tasks) => {
        renderedTasks = tasks;
      }
    });

    assert.strictEqual(renderedTasks, state.tasksCache);
  });

  it("handles inline notes button sync when rendered targets are missing", async () => {
    const noTitleTask = { id: "notes-no-title", title: "No title element", notes: "" };
    const appendTask = { id: "notes-append", title: "Append", notes: "" };
    const noTitleCard = new FakeElement("div");
    noTitleCard.setAttribute("data-test-skedpal", "task-card");
    noTitleCard.dataset.taskId = noTitleTask.id;
    const appendCard = new FakeElement("div");
    appendCard.setAttribute("data-test-skedpal", "task-card");
    appendCard.dataset.taskId = appendTask.id;
    const titleWrap = new FakeElement("h3");
    titleWrap.setAttribute("data-test-skedpal", "task-title-wrap");
    appendCard.appendChild(titleWrap);
    global.document.querySelectorAll = () => [noTitleCard, appendCard];
    state.tasksCache = [noTitleTask, appendTask];
    state.expandedTaskDetails = new Set();
    await Promise.all([saveTask(noTitleTask), saveTask(appendTask)]);

    await updateTaskNotesDraft(noTitleTask, "Notes");
    await updateTaskNotesDraft(appendTask, "Notes");

    assert.strictEqual(findByDataset(noTitleCard, "testSkedpal", "task-notes-btn"), null);
    const notesButton = findByDataset(appendCard, "testSkedpal", "task-notes-btn");
    assert.ok(notesButton);
    assert.strictEqual(titleWrap.children[0], notesButton);
    assert.strictEqual(notesButton.attributes["aria-label"], "Show notes");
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

    const timeMapOverrides = {
      "tm-1": {
        contentOnly: true,
        rules: [{ day: 6, startTime: "09:00", endTime: "10:00", linkOverride: "https://range.example" }]
      }
    };
    await updateTaskDetailField(task, { notes: "New note", timeMapOverrides });

    const tasks = await getAllTasks();
    const savedTask = tasks.find((entry) => entry.id === "scheduled-note");
    assert.strictEqual(savedTask.notes, "New note");
    assert.deepStrictEqual(savedTask.timeMapOverrides, timeMapOverrides);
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
