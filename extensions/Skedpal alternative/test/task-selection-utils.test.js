import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { Sortable } from "../vendor/sortable.esm.js";

import { TASK_ZONE_CLASS, domRefs } from "../src/ui/constants.js";
import { state } from "../src/ui/state/page-state.js";
import {
  clearTaskSelection,
  getSelectedRootTaskIds,
  getSelectedTaskCards,
  getSelectedTaskIds,
  handleTaskSelectionDocumentClick,
  handleTaskSelectionClick,
  handleTaskSelectionPointerDown,
  hasTaskSelection,
  registerTaskSelectionChangeListener,
  refreshTaskSelectionUi,
  selectAllVisibleTasks,
  selectSingleTask,
  selectTaskRange,
  setTaskSelectionRoot,
  setupTaskDetailsSelectionFocus,
  syncTaskSelectionToDom,
  toggleTaskSelection
} from "../src/ui/tasks/task-selection-utils.js";
import { handleTaskSelectionKeydown, setupTaskSelectionHoverReset } from "../src/ui/tasks/task-selection-keyboard.js";
import { finishTaskKeyboardReorderAnimations } from "../src/ui/tasks/task-keyboard-reorder-dom.js";
import { queueSelectedTaskReorder, saveTaskPointerOrder } from "../src/ui/tasks/task-selection-reorder.js";

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  toggle(name, force) {
    if (force === undefined) {
      if (this.values.has(name)) {
        this.values.delete(name);
        return false;
      }
      this.values.add(name);
      return true;
    }
    if (force) {
      this.values.add(name);
      return true;
    }
    this.values.delete(name);
    return false;
  }

  contains(name) {
    return this.values.has(name);
  }
}

function createFakeCard(taskId, options = {}) {
  return {
    dataset: { taskId },
    classList: new FakeClassList(),
    hidden: Boolean(options.hidden),
    parentElement: options.parentElement || null,
    style: options.style || {},
    attributes: options.attributes || {},
    getAttribute(name) {
      return this.attributes[name];
    }
  };
}

function createTaskList(cards) {
  return {
    dataset: {},
    focusCalls: 0,
    contains: (card) => cards.includes(card),
    focus() {
      this.focusCalls += 1;
      global.document.activeElement = this;
    },
    querySelectorAll: (selector) => {
      if (selector === "[data-task-id]") {return cards.filter((card) => card.dataset.taskId);}
      if (selector === ".sortable-selected[data-task-id]") {
        return cards.filter((card) => card.dataset.taskId && card.classList.contains("sortable-selected"));
      }
      return [];
    }
  };
}

function createReorderZone(rows) {
  const zone = {
    children: rows,
    classList: new FakeClassList(),
    get firstElementChild() {return rows[0] ?? null;},
    insertBefore(row, reference) {
      const source = row.parentElement.children;
      source.splice(source.indexOf(row), 1);
      rows.splice(reference ? rows.indexOf(reference) : rows.length, 0, row);
      row.parentElement = zone;
    },
    getBoundingClientRect: () => ({ top: 0 })
  };
  zone.classList.add(TASK_ZONE_CLASS);
  rows.forEach((row) => {
    row.parentElement = zone;
    row.dataset.sectionId = "";
    row.dataset.subsectionId = "";
    row.getBoundingClientRect = () => ({ top: rows.indexOf(row) * 20 });
    Object.defineProperty(row, "nextElementSibling", {
      get() {
        const siblings = this.parentElement.children;
        return siblings[siblings.indexOf(this) + 1];
      }
    });
  });
  return zone;
}

function setupTestPointerInput(taskList) {
  const listeners = new Map();
  const target = {
    addEventListener(type, handler, capture) {
      assert.strictEqual(capture, true);
      listeners.set(type, handler);
    },
    removeEventListener(type, handler, capture) {
      assert.strictEqual(capture, true);
      assert.strictEqual(listeners.get(type), handler);
      listeners.delete(type);
    }
  };
  return { listeners, cleanup: setupTaskSelectionHoverReset(taskList, target) };
}

function setupTestTaskDetailsFocus() {
  let onFocus;
  const cleanup = setupTaskDetailsSelectionFocus({
    addEventListener(eventName, handler, capture) {
      assert.strictEqual(eventName, "focusin");
      assert.strictEqual(capture, true);
      onFocus = handler;
    },
    removeEventListener(eventName, handler, capture) {
      assert.strictEqual(eventName, "focusin");
      assert.strictEqual(handler, onFocus);
      assert.strictEqual(capture, true);
      onFocus = null;
    }
  });
  return { focus: (event) => onFocus?.(event), cleanup };
}

function createTarget({
  card = null,
  interactive = false,
  actionSelector = "",
  completeButton = false,
  taskDetails = false,
  notesEditor = false,
  notesPopover = false,
  selectionBanner = false,
  bulkEditBanner = false
} = {}) {
  return {
    closest: (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {return card;}
      if (selector === '[data-test-skedpal="task-details"]') {return taskDetails ? {} : null;}
      if (selector === '[data-test-skedpal="task-selection-banner"]') {
        return selectionBanner ? {} : null;
      }
      if (selector === '[data-test-skedpal="task-bulk-edit-banner"]') {
        return bulkEditBanner ? {} : null;
      }
      if (selector === '[data-test-skedpal="task-complete-btn"], [data-complete-task]') {
        return completeButton ? {} : null;
      }
      if (
        selector.includes('[data-test-skedpal="task-notes-editorjs"]') ||
        selector.includes(".ce-popover")
      ) {
        return notesEditor || notesPopover ? {} : null;
      }
      if (selector === "button, a, input, textarea, select, label") {
        return interactive || actionSelector || completeButton ? {} : null;
      }
      return actionSelector && selector.split(", ").includes(actionSelector) ? {} : null;
    }
  };
}

global.document = {
  activeElement: null
};

describe("task selection utils", () => {
  const originalWindow = global.window;
  const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
  const originalSetTimeout = globalThis.setTimeout;

  beforeEach(() => {
    global.window = {};
    delete globalThis.requestAnimationFrame;
    domRefs.taskList = null;
    domRefs.taskSelectionBanner = { classList: new FakeClassList() };
    domRefs.taskSelectionCount = { textContent: "" };
    domRefs.taskBulkEditBanner = { contains: () => false };
    domRefs.appShell = null;
    domRefs.globalSearchModal = null;
    state.taskSelectionIds = new Set();
    state.taskSelectionAnchorId = "";
    state.bulkEditActive = false;
    state.draggingTaskId = null;
    global.document.activeElement = null;
    delete global.document.querySelectorAll;
    setTaskSelectionRoot(null);
  });

  afterEach(() => {
    global.window = originalWindow;
    globalThis.requestAnimationFrame = originalRequestAnimationFrame;
    globalThis.setTimeout = originalSetTimeout;
  });

  it("returns empty selections when the task list is missing", () => {
    assert.deepStrictEqual(getSelectedTaskCards(), []);
  });

  it("normalizes legacy array selection state during sync", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = ["t1"];

    syncTaskSelectionToDom();

    assert.strictEqual(state.taskSelectionIds instanceof Set, true);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1"]);
  });

  it("returns selected task cards from selection state", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t2"]);
    assert.deepStrictEqual(getSelectedTaskCards(), [cards[1]]);
  });

  it("falls back to DOM-selected cards when selection state is empty", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    cards[0].classList.add("sortable-selected");
    domRefs.taskList = createTaskList(cards);

    assert.deepStrictEqual(getSelectedTaskCards(), [cards[0]]);
  });

  it("clears empty single-task selections without crashing", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);
    assert.deepStrictEqual(selectSingleTask(""), []);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
  });

  it("selects a range from the current anchor", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2"), createFakeCard("t3")];
    domRefs.taskList = createTaskList(cards);

    toggleTaskSelection("t1");
    selectTaskRange("t3");

    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2", "t3"]);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
    assert.strictEqual(domRefs.taskSelectionCount.textContent, "3 selected");
    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), false);
  });

  it("appends range selections when requested", () => {
    const cards = [
      createFakeCard("t1"),
      createFakeCard("t2"),
      createFakeCard("t3"),
      createFakeCard("t4")
    ];
    domRefs.taskList = createTaskList(cards);

    toggleTaskSelection("t1");
    toggleTaskSelection("t4");
    state.taskSelectionAnchorId = "t1";
    selectTaskRange("t3", { append: true });

    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t4", "t2", "t3"]);
  });

  it("toggles an existing selection off and resets the anchor", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);

    toggleTaskSelection("t1");
    toggleTaskSelection("t1");

    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(state.taskSelectionAnchorId, "");
  });

  it("falls back to single selection when the range anchor is missing", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionAnchorId = "missing-task";

    selectTaskRange("t2");

    assert.deepStrictEqual([...state.taskSelectionIds], ["t2"]);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
  });

  it("syncs selection to the rendered task list and prunes hidden ids", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t1", "t2"]);
    state.taskSelectionAnchorId = "t2";

    syncTaskSelectionToDom();

    assert.deepStrictEqual([...state.taskSelectionIds], ["t1"]);
    assert.strictEqual(state.taskSelectionAnchorId, "t1");
  });

  it("does not count selected task cards hidden by collapse state", () => {
    const cards = [
      createFakeCard("t1"),
      createFakeCard("t2", { hidden: true }),
      createFakeCard("t3", { attributes: { "aria-hidden": "true" } }),
      createFakeCard("t4")
    ];
    cards[2].classList.add("sortable-selected");
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t1", "t2", "t3", "t4"]);
    state.taskSelectionAnchorId = "t3";

    syncTaskSelectionToDom();

    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t4"]);
    assert.strictEqual(state.taskSelectionAnchorId, "t4");
    assert.strictEqual(domRefs.taskSelectionCount.textContent, "2 selected");
    assert.deepStrictEqual(getSelectedTaskCards(), [cards[0], cards[3]]);
  });

  it("does not count selected task cards inside hidden containers", () => {
    const collapsedBody = { style: { display: "none" }, parentElement: null };
    const invisibleBody = { style: { visibility: "hidden" }, parentElement: null };
    const cards = [
      createFakeCard("t1"),
      createFakeCard("t2", { parentElement: collapsedBody }),
      createFakeCard("t3", { parentElement: invisibleBody })
    ];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t1", "t2", "t3"]);

    refreshTaskSelectionUi();

    assert.deepStrictEqual([...state.taskSelectionIds], ["t1"]);
    assert.strictEqual(domRefs.taskSelectionCount.textContent, "1 selected");
  });

  it("checks for task selection without pruning stale selectable scopes", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t1"]);
    cards[0].classList.add("sortable-selected");
    setTaskSelectionRoot(createTaskList([]), { selectableTaskIds: [] });

    assert.strictEqual(hasTaskSelection(), true);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1"]);
  });

  it("selects all visible task cards on the page", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2"), createFakeCard("t3")];
    domRefs.taskList = createTaskList(cards);

    selectAllVisibleTasks();

    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2", "t3"]);
    assert.strictEqual(state.taskSelectionAnchorId, "t1");
    assert.strictEqual(domRefs.taskSelectionCount.textContent, "3 selected");
  });

  it("returns an empty selection when selecting all with no visible tasks", () => {
    domRefs.taskList = createTaskList([]);

    selectAllVisibleTasks();

    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(state.taskSelectionAnchorId, "");
  });

  it("selects and syncs cards from an alternate task selection root", () => {
    const mainCards = [createFakeCard("main-task")];
    const searchCards = [createFakeCard("search-task-1"), createFakeCard("search-task-2")];
    domRefs.taskList = createTaskList(mainCards);
    const searchRoot = createTaskList(searchCards);
    setTaskSelectionRoot(searchRoot);

    toggleTaskSelection("search-task-2");

    assert.deepStrictEqual(getSelectedTaskCards(), [searchCards[1]]);
    assert.strictEqual(searchCards[1].classList.contains("sortable-selected"), true);
    assert.strictEqual(mainCards[0].classList.contains("sortable-selected"), false);
  });

  it("suppresses the page selection banner for alternate search roots", () => {
    const searchCards = [createFakeCard("search-task-1"), createFakeCard("search-task-2")];
    setTaskSelectionRoot(createTaskList(searchCards), { suppressBanner: true });

    selectAllVisibleTasks();

    assert.deepStrictEqual([...state.taskSelectionIds], ["search-task-1", "search-task-2"]);
    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.taskSelectionCount.textContent, "2 selected");

    clearTaskSelection();
    domRefs.taskList = createTaskList([createFakeCard("t1"), createFakeCard("t2")]);
    selectAllVisibleTasks();

    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), false);
  });

  it("uses the Sortable selection API when it is available", () => {
    const cards = [createFakeCard("t1")];
    cards[0].parentNode = {};
    domRefs.taskList = createTaskList(cards);

    const originalSelect = Sortable.utils.select;
    const originalDeselect = Sortable.utils.deselect;
    let selectCalls = 0;
    let deselectCalls = 0;
    Sortable.utils.select = () => {
      selectCalls += 1;
    };
    Sortable.utils.deselect = () => {
      deselectCalls += 1;
    };

    try {
      toggleTaskSelection("t1");
      toggleTaskSelection("t1");
    } finally {
      Sortable.utils.select = originalSelect;
      Sortable.utils.deselect = originalDeselect;
    }

    assert.strictEqual(selectCalls > 0, true);
    assert.strictEqual(deselectCalls > 0, true);
  });

  it("does not reselect already selected Sortable task cards during select all", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    cards.forEach((card) => { card.parentNode = {}; });
    domRefs.taskList = createTaskList(cards);

    const originalSelect = Sortable.utils.select;
    const originalDeselect = Sortable.utils.deselect;
    let selectCalls = 0;
    let deselectCalls = 0;
    Sortable.utils.select = () => {
      selectCalls += 1;
    };
    Sortable.utils.deselect = () => {
      deselectCalls += 1;
    };

    try {
      selectAllVisibleTasks();
      selectAllVisibleTasks();
    } finally {
      Sortable.utils.select = originalSelect;
      Sortable.utils.deselect = originalDeselect;
    }

    assert.strictEqual(selectCalls, 2);
    assert.strictEqual(deselectCalls, 0);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
  });

  it("selects all tasks from the keyboard shortcut and resyncs selection classes", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    let prevented = false;
    let stopped = 0;
    let stoppedImmediate = 0;
    globalThis.requestAnimationFrame = (callback) => {
      callback();
      return 1;
    };

    handleTaskSelectionKeydown({
      key: "a",
      ctrlKey: true,
      target: createTarget(),
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped += 1; },
      stopImmediatePropagation: () => { stoppedImmediate += 1; }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, 1);
    assert.strictEqual(stoppedImmediate, 1);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
  });

  it("moves existing rows immediately on Shift+arrow while an earlier move is saving", async () => {
    const previousTasks = state.tasksCache;
    const previousZoom = state.zoomFilter;
    const previousRenderNeeded = state.tasksViewNeedsRender;
    const [parent, selected, collapsedChild, sibling, last] = ["mr", "t1", "child", "t2", "t3"].map((id) => createFakeCard(id));
    collapsedChild.hidden = true;
    const footer = { dataset: {} };
    const rows = [parent, selected, collapsedChild, sibling, last, footer];
    const zone = createReorderZone(rows);
    const movedRows = [];
    const insertBefore = zone.insertBefore;
    zone.insertBefore = (row, before) => { movedRows.push(row); insertBefore(row, before); };
    const saved = [];
    const queued = [];
    const scrollCalls = [];
    const animations = [];
    selected.animate = (keyframes) => {
      const completion = Promise.withResolvers();
      const animation = {
        keyframes,
        finished: completion.promise,
        canceled: false,
        cancel() { this.canceled = true; completion.resolve(); }
      };
      animations.push(animation);
      return animation;
    };
    selected.scrollIntoView = (options) => scrollCalls.push(options);
    domRefs.taskList = createTaskList(rows);
    const pointer = setupTestPointerInput(domRefs.taskList);
    domRefs.appShell = { dataset: { activeView: "tasks" } };
    state.tasksViewNeedsRender = false;
    state.zoomFilter = null;
    state.tasksCache = [
      { id: "mr", title: "MR Tasks", subtaskScheduleMode: "sequential" },
      { id: "t1", order: 1, subtaskParentId: "mr" },
      { id: "t2", order: 2, subtaskParentId: "mr" },
      { id: "t3", order: 3, subtaskParentId: "mr" },
      { id: "child", order: 1, subtaskParentId: "t1" }
    ];
    handleTaskSelectionClick({ target: createTarget({ card: selected }) });
    const firstWrite = Promise.withResolvers();
    const options = {
      queueSelectedTaskReorder(moveUp) {
        const promise = queueSelectedTaskReorder(moveUp, {
          async save(updates) {
            saved.push(Object.fromEntries(updates.map(({ id, order }) => [id, order])));
            if (saved.length === 1) {await firstWrite.promise;}
          }
        });
        queued.push(promise);
        return promise;
      }
    };
    let prevented = 0;
    const press = (key) => handleTaskSelectionKeydown({
      key, shiftKey: true, preventDefault: () => { prevented += 1; }
    }, options);

    try {
      press("ArrowDown");
      assert.deepStrictEqual(rows, [parent, sibling, selected, collapsedChild, last, footer]);
      assert.strictEqual(domRefs.taskList.dataset.taskHoverSuppressed, "true");
      assert.deepStrictEqual(saved, []);
      await Promise.resolve();
      press("ArrowDown");
      assert.deepStrictEqual(rows, [parent, sibling, last, selected, collapsedChild, footer]);
      press("ArrowDown");
      press("ArrowUp");
      assert.strictEqual(prevented, 4);
      assert.deepStrictEqual(rows, [parent, sibling, selected, collapsedChild, last, footer]);
      assert.deepStrictEqual(movedRows, [sibling, last, last]);
      assert.strictEqual(state.tasksViewNeedsRender, false);
      assert.strictEqual(state.tasksCache.find((task) => task.id === "t1").subtaskParentId, "mr");
      assert.deepStrictEqual(saved, [{ t2: 1, t1: 2 }]);
      assert.deepStrictEqual(getSelectedTaskIds(), ["t1"]);
      assert.strictEqual(collapsedChild.hidden, true);
      assert.deepStrictEqual(scrollCalls, Array(3).fill({ block: "nearest" }));
      assert.strictEqual(animations.length, 3);
      assert.ok(animations[0].canceled && animations[1].canceled);
      pointer.listeners.get("pointerdown")();
      assert.strictEqual(animations[2].canceled, false);
      finishTaskKeyboardReorderAnimations();
      assert.strictEqual(animations[2].canceled, true);
    } finally {
      pointer.cleanup();
      finishTaskKeyboardReorderAnimations();
      firstWrite.resolve();
      await Promise.all(queued);
      state.tasksCache = previousTasks;
      state.zoomFilter = previousZoom;
      state.tasksViewNeedsRender = previousRenderNeeded;
    }
    assert.deepStrictEqual(saved, [{ t2: 1, t1: 2 }, { t1: 2, t3: 3 }]);
  });

  it("moves a selected branch through an empty sibling subsection and saves its final placement", async () => {
    const previousTasks = state.tasksCache;
    const previousZoom = state.zoomFilter;
    const previousRenderNeeded = state.tasksViewNeedsRender;
    const previousPendingSignature = state.tasksViewPendingSignature;
    const previousSetTimeout = globalThis.setTimeout;
    const selected = createFakeCard("selected");
    selected.scrollIntoView = () => {};
    const child = createFakeCard("child");
    const reviewTask = createFakeCard("review-task");
    const allCards = [selected, child, reviewTask];
    const subsections = [
      { id: "todo", rows: [selected, child] },
      { id: "progress", rows: [] },
      { id: "review", rows: [reviewTask] }
    ].map(({ id, rows }) => {
      const addRow = createFakeCard("");
      const zone = createReorderZone([...rows, addRow]);
      zone.dataset = { dropSubsection: id };
      for (const row of rows) {
        row.dataset.sectionId = "work";
        row.dataset.subsectionId = id;
      }
      const body = { style: {}, querySelector: () => zone };
      const subsection = { dataset: { sectionId: "work", subsectionCard: id }, querySelector: () => body };
      zone.closest = () => subsection;
      return { zone, addRow, body, subsection };
    });
    subsections.forEach(({ subsection }, index) => {
      subsection.previousElementSibling = subsections[index - 1]?.subsection;
      subsection.nextElementSibling = subsections[index + 1]?.subsection;
    });
    const [todo, progress, review] = subsections;
    domRefs.taskList = createTaskList(allCards);
    domRefs.appShell = { dataset: { activeView: "tasks" } };
    state.zoomFilter = { type: "subsection", sectionId: "work", subsectionId: "stories" };
    state.tasksViewNeedsRender = false;
    state.tasksCache = [
      { id: "selected", section: "work", subsection: "todo", order: 1 },
      { id: "child", section: "work", subsection: "todo", order: 4, subtaskParentId: "selected" },
      { id: "review-task", section: "work", subsection: "review", order: 1 }
    ];
    selectSingleTask("selected");
    const saved = [];
    let render;
    globalThis.setTimeout = (callback) => { render = callback; };
    const press = (up) => queueSelectedTaskReorder(up, { save: async (updates) => saved.push(updates) });
    try {
      progress.body.style.display = "none";
      await press(false);
      assert.deepStrictEqual(todo.zone.children, [selected, child, todo.addRow]);
      progress.body.style.display = "";
      const save = press(false);
      assert.deepStrictEqual(progress.zone.children, [selected, child, progress.addRow]);
      press(false);
      assert.deepStrictEqual(review.zone.children, [selected, child, reviewTask, review.addRow]);
      press(true);
      assert.deepStrictEqual(progress.zone.children, [selected, child, progress.addRow]);
      assert.deepStrictEqual(todo.zone.children, [todo.addRow]);
      assert.deepStrictEqual(getSelectedTaskIds(), ["selected"]);
      assert.strictEqual(child.dataset.subsectionId, "progress");
      assert.strictEqual(state.tasksCache.find((task) => task.id === "child").order, 4);
      await save;
      assert.strictEqual(saved.length, 1);
      for (const id of ["selected", "child"]) {
        const update = saved[0].find((task) => task.id === id);
        assert.strictEqual(update.previousSubsection, "todo");
        assert.strictEqual(update.subsection, "progress");
      }
      assert.strictEqual(saved[0].find((task) => task.id === "child").subtaskParentId, "selected");
    } finally {
      state.tasksViewNeedsRender = false;
      render?.();
      globalThis.setTimeout = previousSetTimeout;
      state.tasksCache = previousTasks;
      state.zoomFilter = previousZoom;
      state.tasksViewNeedsRender = previousRenderNeeded;
      state.tasksViewPendingSignature = previousPendingSignature;
    }
  });

  it("restores task hover only on pointer input and cleans up the listeners", () => {
    const list = domRefs.taskList = createTaskList([]);
    const { listeners, cleanup } = setupTestPointerInput(list);
    const pressArrow = (handled = true) => handleTaskSelectionKeydown({ key: "ArrowUp", shiftKey: true }, {
      queueSelectedTaskReorder: () => handled
    });
    pressArrow(false);
    assert.strictEqual(list.dataset.taskHoverSuppressed, undefined);
    pressArrow();
    assert.strictEqual(listeners.has("pointerover"), false);
    listeners.get("pointermove")({ movementX: 0, movementY: 0 });
    assert.strictEqual(list.dataset.taskHoverSuppressed, "true");
    listeners.get("pointermove")({ movementY: 1 });
    assert.strictEqual(list.dataset.taskHoverSuppressed, undefined);
    pressArrow();
    listeners.get("pointerdown")();
    assert.strictEqual(list.dataset.taskHoverSuppressed, undefined);
    pressArrow();
    cleanup();
    assert.strictEqual(list.dataset.taskHoverSuppressed, undefined);
    assert.strictEqual(listeners.size, 0);
  });

  it("defers a sequential future-blocker refresh while Sortable owns a task row", async () => {
    const previousTasks = state.tasksCache;
    const previousZoom = state.zoomFilter;
    const previousRenderNeeded = state.tasksViewNeedsRender;
    const previousPendingSignature = state.tasksViewPendingSignature;
    const previousDragged = Sortable.dragged;
    const previousSetTimeout = globalThis.setTimeout;
    const timers = [];
    const selected = createFakeCard("first");
    selected.scrollIntoView = () => {};
    const rows = [createFakeCard("mr"), selected, createFakeCard("second")];
    createReorderZone(rows);
    domRefs.taskList = createTaskList(rows);
    domRefs.appShell = { dataset: { activeView: "tasks" } };
    state.zoomFilter = null;
    state.tasksViewNeedsRender = false;
    state.tasksCache = [
      { id: "mr", subtaskScheduleMode: "sequential" },
      { id: "first", order: 1, subtaskParentId: "mr" },
      { id: "second", order: 2, subtaskParentId: "mr", startFrom: "2100-01-01T00:00:00Z" }
    ];
    selectSingleTask("first");
    globalThis.setTimeout = (callback) => timers.push(callback);
    try {
      await queueSelectedTaskReorder(false, { save: async () => {} });
      assert.strictEqual(timers.length, 1);
      Sortable.dragged = selected;
      timers.shift()();
      assert.strictEqual(timers.length, 1);
      assert.strictEqual(rows[2], selected);
      Sortable.dragged = null;
      state.tasksViewNeedsRender = false;
      timers.shift()();
      assert.strictEqual(timers.length, 0);
    } finally {
      globalThis.setTimeout = previousSetTimeout;
      state.tasksCache = previousTasks;
      state.zoomFilter = previousZoom;
      state.tasksViewNeedsRender = previousRenderNeeded;
      state.tasksViewPendingSignature = previousPendingSignature;
      Sortable.dragged = previousDragged;
    }
  });

  it("finishes queued keyboard writes before saving the mouse drop", async () => {
    const previousTasks = state.tasksCache;
    const previousZoom = state.zoomFilter;
    const previousRenderNeeded = state.tasksViewNeedsRender;
    const rows = ["first", "second", "third"].map((id) => createFakeCard(id));
    rows[0].scrollIntoView = () => {};
    createReorderZone(rows);
    domRefs.taskList = createTaskList(rows);
    domRefs.appShell = { dataset: { activeView: "tasks" } };
    state.zoomFilter = null;
    state.tasksViewNeedsRender = false;
    state.tasksCache = rows.map((row, index) => ({ id: row.dataset.taskId, order: index + 1 }));
    selectSingleTask("first");
    const write = Promise.withResolvers();
    const dropStarted = Promise.withResolvers();
    const drop = Promise.withResolvers();
    const saves = [];
    const press = () => queueSelectedTaskReorder(false, { async save(updates) {
      saves.push(updates.find(({ id }) => id === "first").order);
      await write.promise;
    } });
    const keyboardSave = press();
    await Promise.resolve();
    press();
    const pointerSave = saveTaskPointerOrder(async () => {
      saves.push("drop");
      dropStarted.resolve();
      await drop.promise;
    });
    try {
      assert.deepStrictEqual(saves, [2]);
      assert.strictEqual(queueSelectedTaskReorder(true), null);
      write.resolve();
      await dropStarted.promise;
      assert.deepStrictEqual(saves, [2, 3, "drop"]);
      assert.strictEqual(queueSelectedTaskReorder(true), null);
    } finally {
      write.resolve();
      drop.resolve();
      await Promise.all([keyboardSave, pointerSave]);
      state.tasksCache = previousTasks;
      state.zoomFilter = previousZoom;
      state.tasksViewNeedsRender = previousRenderNeeded;
    }
  });

  it("leaves arrow shortcuts to text editing, modals, and other modifier combinations", () => {
    const previousQuerySelector = global.document.querySelector;
    const previousMenu = state.taskMenuOpenId;
    const options = { queueSelectedTaskReorder: () => assert.fail("Unexpected reorder") };
    const press = (overrides = {}) => handleTaskSelectionKeydown({
      key: "ArrowUp", shiftKey: true, preventDefault: () => assert.fail("Unexpected cancellation"), ...overrides
    }, options);
    try {
      press({ shiftKey: false });
      press({ ctrlKey: true });
      press({ metaKey: true });
      press({ altKey: true });
      press({ defaultPrevented: true });
      press({ target: { tagName: "TEXTAREA" } });
      press({ target: { isContentEditable: true } });
      press({ target: createTarget({ notesPopover: true }) });
      state.bulkEditActive = true;
      press();
      state.bulkEditActive = false;
      state.taskMenuOpenId = "t1";
      press();
      state.taskMenuOpenId = "";
      domRefs.appShell = { dataset: { globalSearchOpen: "true" } };
      press();
      domRefs.appShell = null;
      global.document.querySelector = () => ({});
      press();
    } finally {
      global.document.querySelector = previousQuerySelector;
      state.taskMenuOpenId = previousMenu;
    }
  });

  it("requires a single selected task in the Tasks list and skips the zoom anchor", () => {
    const previousZoom = state.zoomFilter;
    const previousDragged = Sortable.dragged;
    const cards = [createFakeCard("parent"), createFakeCard("child")];
    domRefs.taskList = createTaskList(cards);
    domRefs.appShell = { dataset: { activeView: "calendar" } };
    try {
      selectSingleTask("parent");
      assert.strictEqual(queueSelectedTaskReorder(true), null);
      domRefs.appShell.dataset.activeView = "tasks";
      Sortable.dragged = cards[0];
      assert.strictEqual(queueSelectedTaskReorder(true), null);
      Sortable.dragged = null;
      state.draggingTaskId = "parent";
      assert.strictEqual(queueSelectedTaskReorder(true), null);
      state.draggingTaskId = null;
      state.zoomFilter = { type: "task", taskId: "parent" };
      assert.strictEqual(queueSelectedTaskReorder(true), null);
      state.zoomFilter = null;
      toggleTaskSelection("child");
      assert.strictEqual(queueSelectedTaskReorder(true), null);
      const otherCard = createFakeCard("other");
      setTaskSelectionRoot(createTaskList([otherCard]));
      selectSingleTask("other");
      assert.strictEqual(queueSelectedTaskReorder(true), null);
    } finally {
      state.zoomFilter = previousZoom;
      Sortable.dragged = previousDragged;
    }
  });

  it("does not select tasks from Ctrl+A inside the notes editor", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    let prevented = false;
    let stopped = 0;
    let stoppedImmediate = 0;

    handleTaskSelectionKeydown({
      key: "a",
      ctrlKey: true,
      target: createTarget({ notesEditor: true }),
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped += 1; },
      stopImmediatePropagation: () => { stoppedImmediate += 1; }
    });

    assert.strictEqual(prevented, false);
    assert.strictEqual(stopped, 0);
    assert.strictEqual(stoppedImmediate, 0);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), false);
  });

  it("does not select tasks from Ctrl+A inside detached Editor.js UI", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    let prevented = false;

    handleTaskSelectionKeydown({
      key: "a",
      ctrlKey: true,
      target: createTarget({ notesPopover: true }),
      preventDefault: () => { prevented = true; }
    });

    assert.strictEqual(prevented, false);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), false);
  });

  it("selects all visible tasks when select all is pressed again during bulk edit", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t1"]);
    state.bulkEditActive = true;
    cards[0].classList.add("sortable-selected");
    setTaskSelectionRoot(createTaskList([]), { selectableTaskIds: [] });
    let prevented = false;
    let stopped = 0;
    let stoppedImmediate = 0;
    globalThis.requestAnimationFrame = (callback) => {
      callback();
      return 1;
    };

    handleTaskSelectionKeydown({
      key: "a",
      ctrlKey: true,
      target: createTarget(),
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped += 1; },
      stopImmediatePropagation: () => { stoppedImmediate += 1; }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, 1);
    assert.strictEqual(stoppedImmediate, 1);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
  });

  it("selects all visible tasks when the scoped root is stale and empty", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    setTaskSelectionRoot(createTaskList([]), {
      suppressBanner: true,
      selectableTaskIds: []
    });
    let prevented = false;
    let stopped = 0;
    let stoppedImmediate = 0;
    globalThis.requestAnimationFrame = (callback) => {
      callback();
      return 1;
    };

    handleTaskSelectionKeydown({
      key: "a",
      ctrlKey: true,
      target: createTarget(),
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped += 1; },
      stopImmediatePropagation: () => { stoppedImmediate += 1; }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, 1);
    assert.strictEqual(stoppedImmediate, 1);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
  });

  it("does not select background tasks from Ctrl+A while global search is open", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    domRefs.globalSearchModal = {
      classList: new FakeClassList(),
      getAttribute: (name) => name === "aria-hidden" ? "false" : null
    };
    let prevented = false;
    let stopped = 0;
    let stoppedImmediate = 0;

    handleTaskSelectionKeydown({
      key: "a",
      ctrlKey: true,
      target: createTarget(),
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped += 1; },
      stopImmediatePropagation: () => { stoppedImmediate += 1; }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, 1);
    assert.strictEqual(stoppedImmediate, 1);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), false);
  });

  it("does not select background tasks when app shell marks global search open", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);
    domRefs.appShell = { dataset: { globalSearchOpen: "true" } };
    let prevented = false;

    handleTaskSelectionKeydown({
      key: "A",
      metaKey: true,
      target: createTarget(),
      preventDefault: () => { prevented = true; },
      stopPropagation: () => {},
      stopImmediatePropagation: () => {}
    });

    assert.strictEqual(prevented, true);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
  });

  it("returns selected task-list ids when paste reads after a stale empty scope", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t1"]);
    state.taskSelectionAnchorId = "t1";
    cards[0].classList.add("sortable-selected");
    setTaskSelectionRoot(createTaskList([]), {
      suppressBanner: true,
      selectableTaskIds: []
    });

    assert.deepStrictEqual(getSelectedTaskIds(), ["t1"]);
    assert.deepStrictEqual(getSelectedTaskCards(), [cards[0]]);
  });

  it("ignores non-select-all keyboard shortcuts", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);
    let prevented = false;

    handleTaskSelectionKeydown(null);
    handleTaskSelectionKeydown({ key: "a", ctrlKey: true, altKey: true, preventDefault: () => { prevented = true; } });
    handleTaskSelectionKeydown({ key: "a", preventDefault: () => { prevented = true; } });
    handleTaskSelectionKeydown({ key: "Enter", preventDefault: () => { prevented = true; } });

    assert.strictEqual(prevented, false);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
  });

  it("resyncs task selection when select all lands inside the bulk edit panel", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t1", "t2"]);
    state.bulkEditActive = true;
    let prevented = false;
    globalThis.requestAnimationFrame = (callback) => {
      callback();
      return 1;
    };

    handleTaskSelectionKeydown({
      key: "a",
      ctrlKey: true,
      target: { tagName: "INPUT" },
      preventDefault: () => { prevented = true; }
    });

    assert.strictEqual(prevented, false);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
  });

  it("does not resync select all inside bulk edit when no tasks are selected", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);
    state.bulkEditActive = true;

    handleTaskSelectionKeydown({
      key: "a",
      ctrlKey: true,
      target: { tagName: "INPUT" }
    });

    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
  });

  it("uses timeout fallback when resyncing selection after select all", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t1"]);
    state.bulkEditActive = true;
    globalThis.setTimeout = (callback) => {
      callback();
      return 1;
    };

    handleTaskSelectionKeydown({
      key: "a",
      ctrlKey: true,
      target: { tagName: "INPUT" }
    });

    assert.strictEqual(cards[0].classList.contains("sortable-selected"), true);
  });

  it("resyncs selection immediately when no scheduling API is available", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t1"]);
    state.bulkEditActive = true;
    delete globalThis.requestAnimationFrame;
    delete globalThis.setTimeout;

    handleTaskSelectionKeydown({
      key: "a",
      ctrlKey: true,
      target: { tagName: "INPUT" }
    });

    assert.strictEqual(cards[0].classList.contains("sortable-selected"), true);
  });

  it("closes bulk edit from Escape", () => {
    state.bulkEditActive = true;
    let prevented = false;
    let closeOptions = null;

    handleTaskSelectionKeydown({
      key: "Escape",
      preventDefault: () => { prevented = true; }
    }, {
      closeBulkEditBanner: (options) => { closeOptions = options; }
    });

    assert.strictEqual(prevented, true);
    assert.deepStrictEqual(closeOptions, { restoreFocus: true, clearSelection: true });
  });

  it("keeps bulk edit open when Escape belongs to the hold picker", () => {
    state.bulkEditActive = true;
    const originalQuerySelector = document.querySelector;
    const options = {
      closeBulkEditBanner() { assert.fail("Escape should only dismiss the hold picker"); }
    };
    try {
      document.querySelector = (selector) =>
        selector === '[data-test-skedpal="bulk-task-hold-date-input"]' ? {} : null;
      handleTaskSelectionKeydown({ key: "Escape" }, options);

      document.querySelector = () => null;
      handleTaskSelectionKeydown({ key: "Escape", defaultPrevented: true }, options);
    } finally {
      document.querySelector = originalQuerySelector;
    }
  });

  it("clears task selection from Escape", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t1"]);
    cards[0].classList.add("sortable-selected");
    let prevented = false;

    handleTaskSelectionKeydown({
      key: "Escape",
      preventDefault: () => { prevented = true; }
    });

    assert.strictEqual(prevented, true);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
  });

  it("ignores Escape when no selection is active", () => {
    let prevented = false;

    handleTaskSelectionKeydown({
      key: "Escape",
      preventDefault: () => { prevented = true; }
    });

    assert.strictEqual(prevented, false);
  });

  it("shows the selection banner for multi-select while bulk edit is closed", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);

    toggleTaskSelection("t1");
    toggleTaskSelection("t2");
    refreshTaskSelectionUi();

    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.taskSelectionCount.textContent, "2 selected");
  });

  it("hides the selection banner while bulk edit is active", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    state.bulkEditActive = true;

    toggleTaskSelection("t1");
    toggleTaskSelection("t2");
    refreshTaskSelectionUi();

    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.taskSelectionCount.textContent, "2 selected");
  });

  it("notifies selection listeners before rendering the multi-select banner", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    let listenerSelection = [];
    const cleanup = registerTaskSelectionChangeListener((selectedIds) => {
      listenerSelection = selectedIds;
      if (selectedIds.length >= 2) {
        state.bulkEditActive = true;
      }
    });

    try {
      toggleTaskSelection("t1");
      toggleTaskSelection("t2");
    } finally {
      cleanup();
    }

    assert.deepStrictEqual(listenerSelection, ["t1", "t2"]);
    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.taskSelectionCount.textContent, "2 selected");
  });

  it("hides the selection banner while a task drag is active", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    state.draggingTaskId = "t1";

    toggleTaskSelection("t1");
    toggleTaskSelection("t2");
    refreshTaskSelectionUi();

    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.taskSelectionCount.textContent, "2 selected");

    state.draggingTaskId = null;
    refreshTaskSelectionUi();

    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), false);
  });

  it("returns the current count when the selection banner is missing", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    domRefs.taskSelectionBanner = null;

    toggleTaskSelection("t1");
    const count = refreshTaskSelectionUi();

    assert.strictEqual(count, 1);
  });

  it("ignores interactive click targets when selecting", () => {
    const card = createFakeCard("t1");
    domRefs.taskList = createTaskList([card]);
    const handled = handleTaskSelectionClick({
      target: createTarget({ card, interactive: true }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
  });

  for (const actionSelector of ['[data-test-skedpal="task-details-toggle"]', "[data-toggle-task-collapse]", "[data-task-menu-toggle]"]) {
    it(`selects the task on ${actionSelector} without consuming the click`, () => {
      const cards = [createFakeCard("t1"), createFakeCard("t2")];
      domRefs.taskList = createTaskList(cards);
      selectSingleTask("t1");

      const handled = handleTaskSelectionClick({
        target: createTarget({ card: cards[1], actionSelector }),
        preventDefault: () => assert.fail("The task action must receive the click")
      }, { selectActionTask: true });

      assert.strictEqual(handled, false);
      assert.deepStrictEqual(getSelectedTaskIds(), ["t2"]);
      assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
      assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
    });
  }

  it("preserves bulk selection when a task action is clicked", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2"), createFakeCard("t3")];
    domRefs.taskList = createTaskList(cards);
    selectSingleTask("t1");
    toggleTaskSelection("t2");
    state.bulkEditActive = true;

    const target = createTarget({ card: cards[2], actionSelector: "[data-task-menu-toggle]" });
    const options = {
      selectActionTask: true,
      closeBulkEditBanner: () => assert.fail("Task actions must preserve the bulk editor")
    };
    assert.strictEqual(handleTaskSelectionClick({ target }, options), false);
    assert.strictEqual(handleTaskSelectionClick({ target, shiftKey: true }, options), false);
    assert.deepStrictEqual(getSelectedTaskIds(), ["t1", "t2"]);
  });

  it("exits bulk edit and keeps only the clicked task on a plain row click", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    selectSingleTask("t1");
    toggleTaskSelection("t2");
    state.bulkEditActive = true;

    let closed = 0;
    const clickFirstRow = { target: createTarget({ card: cards[0] }) };
    const options = {
      closeBulkEditBanner: () => {
        closed += 1;
        state.bulkEditActive = false;
      }
    };
    assert.strictEqual(handleTaskSelectionClick(clickFirstRow, options), true);
    assert.deepStrictEqual(getSelectedTaskIds(), ["t1"]);
    assert.strictEqual(state.taskSelectionAnchorId, "t1");
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), false);
    assert.strictEqual(closed, 1);

    state.bulkEditActive = true;
    assert.strictEqual(handleTaskSelectionClick(clickFirstRow, options), false);
    assert.strictEqual(closed, 1);
  });

  it("transfers selection when another task's detail control gains focus", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    selectSingleTask("t1");
    global.window.getSelection = () => ({
      removeAllRanges: () => assert.fail("Focusing a task detail must preserve text selection")
    });
    const event = {
      target: createTarget({ card: cards[1], interactive: true, taskDetails: true }),
      preventDefault: () => assert.fail("Focusing a task detail must allow the control to open")
    };

    const { focus, cleanup } = setupTestTaskDetailsFocus();
    focus(event);
    cleanup();

    assert.deepStrictEqual(getSelectedTaskIds(), ["t2"]);
    assert.strictEqual(state.taskSelectionAnchorId, "t2");
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
  });

  it("keeps the current selection on header focus and during bulk edit", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2"), createFakeCard("t3")];
    domRefs.taskList = createTaskList(cards);
    selectSingleTask("t1");

    const { focus, cleanup } = setupTestTaskDetailsFocus();
    focus({ target: createTarget({ card: cards[1], interactive: true }) });
    assert.deepStrictEqual(getSelectedTaskIds(), ["t1"]);

    toggleTaskSelection("t2");
    state.bulkEditActive = true;
    focus({ target: createTarget({ card: cards[2], taskDetails: true }) });
    cleanup();
    assert.deepStrictEqual(getSelectedTaskIds(), ["t1", "t2"]);
  });

  it("ignores notes editor click targets when selecting", () => {
    const card = createFakeCard("t1");
    domRefs.taskList = createTaskList([card]);
    const handled = handleTaskSelectionClick({
      target: createTarget({ card, notesEditor: true }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
  });

  it("keeps the complete button action available when selection is inactive", () => {
    const card = createFakeCard("t1");
    domRefs.taskList = createTaskList([card]);
    const handled = handleTaskSelectionClick({
      target: createTarget({ card, completeButton: true }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
  });

  it("keeps the selected complete button action available while task selection is active", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    selectSingleTask("t1");

    const handled = handleTaskSelectionClick({
      target: createTarget({ card: cards[0], completeButton: true }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1"]);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), false);
  });

  it("handles default-prevented task card clicks from Sortable", () => {
    const card = createFakeCard("t1");
    domRefs.taskList = createTaskList([card]);

    const handled = handleTaskSelectionClick({
      target: createTarget({ card }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: true
    });

    assert.strictEqual(handled, true);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1"]);
    assert.strictEqual(card.classList.contains("sortable-selected"), true);
  });

  it("uses a DOM-selected card as the Shift range anchor before Sortable handles mousedown", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2"), createFakeCard("t3")];
    domRefs.taskList = createTaskList(cards);
    cards[0].classList.add("sortable-selected");
    let prevented = 0;
    let stopped = 0;
    let stoppedImmediate = 0;

    const handled = handleTaskSelectionPointerDown({
      target: createTarget({ card: cards[2] }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: true,
      preventDefault() {
        prevented += 1;
      },
      stopPropagation() {
        stopped += 1;
      },
      stopImmediatePropagation() {
        stoppedImmediate += 1;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, 1);
    assert.strictEqual(stopped, 1);
    assert.strictEqual(stoppedImmediate, 1);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2", "t3"]);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[2].classList.contains("sortable-selected"), true);
  });

  it("keeps Shift range selection working while bulk edit is active", () => {
    const cards = [
      createFakeCard("t1"),
      createFakeCard("t2"),
      createFakeCard("t3"),
      createFakeCard("t4")
    ];
    domRefs.taskList = createTaskList(cards);
    state.taskSelectionIds = new Set(["t3", "t4"]);
    state.taskSelectionAnchorId = "t4";
    state.bulkEditActive = true;
    cards[2].classList.add("sortable-selected");
    cards[3].classList.add("sortable-selected");
    let prevented = 0;
    let stopped = 0;
    let stoppedImmediate = 0;

    const handled = handleTaskSelectionPointerDown({
      target: createTarget({ card: cards[1] }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: true,
      preventDefault() {
        prevented += 1;
      },
      stopPropagation() {
        stopped += 1;
      },
      stopImmediatePropagation() {
        stoppedImmediate += 1;
      }
    });
    handleTaskSelectionClick({
      target: createTarget({ card: cards[1] }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: true,
      preventDefault() {
        prevented += 1;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, 2);
    assert.strictEqual(stopped, 1);
    assert.strictEqual(stoppedImmediate, 1);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t2", "t3", "t4"]);
    assert.strictEqual(state.taskSelectionAnchorId, "t4");
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[2].classList.contains("sortable-selected"), true);
    assert.strictEqual(cards[3].classList.contains("sortable-selected"), true);
  });

  it("handles task card clicks and clears selection on empty-space clicks", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);

    handleTaskSelectionClick({
      target: createTarget({ card: cards[0] }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1"]);

    handleTaskSelectionClick({
      target: createTarget(),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });
    assert.deepStrictEqual([...state.taskSelectionIds], []);
  });

  it("moves the selected task highlight on normal task card clicks", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);

    handleTaskSelectionClick({
      target: createTarget({ card: cards[0] }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });
    handleTaskSelectionClick({
      target: createTarget({ card: cards[1] }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });

    assert.deepStrictEqual([...state.taskSelectionIds], ["t2"]);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
  });

  it("resets a stale alternate selection root before selecting task-list cards", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    const searchCards = [createFakeCard("search-task")];
    domRefs.taskList = createTaskList(cards);
    setTaskSelectionRoot(createTaskList(searchCards), {
      suppressBanner: true,
      selectableTaskIds: ["search-task"]
    });

    handleTaskSelectionClick({
      target: createTarget({ card: cards[0] }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });
    handleTaskSelectionClick({
      target: createTarget({ card: cards[1] }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });

    assert.deepStrictEqual([...state.taskSelectionIds], ["t2"]);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), true);
    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), true);
  });

  it("handles modifier-based task card clicks", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2"), createFakeCard("t3")];
    domRefs.taskList = createTaskList(cards);
    let prevented = 0;
    let clearedRanges = 0;
    global.window.getSelection = () => ({
      removeAllRanges() {
        clearedRanges += 1;
      }
    });

    handleTaskSelectionClick({
      target: createTarget({ card: cards[0] }),
      ctrlKey: true,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false,
      preventDefault() {
        prevented += 1;
      }
    });
    handleTaskSelectionClick({
      target: createTarget({ card: cards[2] }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: true,
      defaultPrevented: false,
      preventDefault() {
        prevented += 1;
      }
    });

    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2", "t3"]);
    assert.strictEqual(prevented, 2);
    assert.strictEqual(clearedRanges, 2);
  });

  it("clears native text selection when selecting all visible tasks", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    let clearedRanges = 0;
    global.window.getSelection = () => ({
      removeAllRanges() {
        clearedRanges += 1;
      }
    });

    selectAllVisibleTasks();

    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
    assert.strictEqual(clearedRanges, 1);
  });

  it("keeps select-all state atomic when Sortable callbacks fire during DOM sync", async () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2"), createFakeCard("t3")];
    cards.forEach((card) => {
      card.parentNode = {};
    });
    domRefs.taskList = createTaskList(cards);
    const originalSelect = Sortable.utils.select;
    const originalDeselect = Sortable.utils.deselect;
    const { handleTaskSortableSelect, handleTaskSortableDeselect } = await import("../src/ui/tasks/task-sortable-selection.js");
    Sortable.utils.select = (card) => {
      card.classList.add("sortable-selected");
      handleTaskSortableSelect({ item: card });
    };
    Sortable.utils.deselect = (card) => {
      card.classList.remove("sortable-selected");
      handleTaskSortableDeselect({ item: card });
    };

    try {
      selectAllVisibleTasks();

      assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2", "t3"]);
      assert.deepStrictEqual(
        cards.filter((card) => card.classList.contains("sortable-selected")).map((card) => card.dataset.taskId),
        ["t1", "t2", "t3"]
      );
    } finally {
      Sortable.utils.select = originalSelect;
      Sortable.utils.deselect = originalDeselect;
    }
  });

  it("clears selection when clicking away from tasks and selection controls", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    toggleTaskSelection("t1");
    toggleTaskSelection("t2");

    const handled = handleTaskSelectionDocumentClick({
      target: createTarget()
    });

    assert.strictEqual(handled, true);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
  });

  it("clears DOM-only selected task highlights when clicking away", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    cards[0].classList.add("sortable-selected");

    const handled = handleTaskSelectionDocumentClick({
      target: createTarget()
    });

    assert.strictEqual(handled, true);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
  });

  it("hides the floating selection banner before rendering an empty dismiss count", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    global.document.documentElement = { dataset: {} };
    global.window.requestAnimationFrame = (callback) => {
      callback();
      return 1;
    };
    toggleTaskSelection("t1");
    toggleTaskSelection("t2");
    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), false);

    const handled = handleTaskSelectionDocumentClick({
      target: createTarget()
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.taskSelectionCount.textContent, "0 selected");
  });

  it("does nothing on document clicks when no tasks are selected", () => {
    const cards = [createFakeCard("t1")];
    domRefs.taskList = createTaskList(cards);

    const handled = handleTaskSelectionDocumentClick({
      target: createTarget()
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
  });

  it("keeps selection when the document click lands on a task card", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    toggleTaskSelection("t1");
    toggleTaskSelection("t2");

    const handled = handleTaskSelectionDocumentClick({
      target: createTarget({ card: cards[0] })
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
  });

  it("keeps selection when clicking within the floating selection bar", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    toggleTaskSelection("t1");
    toggleTaskSelection("t2");

    const handled = handleTaskSelectionDocumentClick({
      target: createTarget({ selectionBanner: true })
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
  });

  it("keeps selection when clicking inside the bulk edit panel", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    toggleTaskSelection("t1");
    toggleTaskSelection("t2");

    const handled = handleTaskSelectionDocumentClick({
      target: createTarget({ bulkEditBanner: true })
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
  });

  it("keeps selection on outside document clicks while bulk edit is active", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    toggleTaskSelection("t1");
    toggleTaskSelection("t2");
    state.bulkEditActive = true;

    const handled = handleTaskSelectionDocumentClick({
      target: createTarget()
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
  });

  it("keeps selection on task-list empty clicks while bulk edit is active", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);
    toggleTaskSelection("t1");
    toggleTaskSelection("t2");
    state.bulkEditActive = true;

    const handled = handleTaskSelectionClick({
      target: createTarget(),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: false
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], ["t1", "t2"]);
  });

  it("filters out selected descendants when parents are selected", () => {
    const parentCard = { dataset: { taskId: "p1" } };
    const childCard = { dataset: { taskId: "c1" } };
    const tasks = [
      { id: "p1" },
      { id: "c1", subtaskParentId: "p1" }
    ];
    const roots = getSelectedRootTaskIds([parentCard, childCard], tasks);
    assert.deepStrictEqual(roots, ["p1"]);
  });

  it("keeps selected descendants when no selected ancestors are present", () => {
    const childCard = { dataset: { taskId: "c1" } };
    const tasks = [
      { id: "gp1" },
      { id: "p1", subtaskParentId: "gp1" },
      { id: "c1", subtaskParentId: "p1" }
    ];

    const roots = getSelectedRootTaskIds([childCard], tasks);

    assert.deepStrictEqual(roots, ["c1"]);
  });

  it("clears all selection state and classes", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    domRefs.taskList = createTaskList(cards);

    toggleTaskSelection("t1");
    toggleTaskSelection("t2");
    clearTaskSelection();

    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(cards[0].classList.contains("sortable-selected"), false);
    assert.strictEqual(cards[1].classList.contains("sortable-selected"), false);
  });

  it("clears stale selected classes from the task list when the selection root changed", () => {
    const taskListCards = [createFakeCard("t1"), createFakeCard("t2")];
    const searchCards = [createFakeCard("search-1")];
    domRefs.taskList = createTaskList(taskListCards);
    setTaskSelectionRoot(createTaskList(searchCards), { suppressBanner: true });
    taskListCards.forEach((card) => card.classList.add("sortable-selected"));
    state.taskSelectionIds = new Set(["t1", "t2"]);

    clearTaskSelection();

    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(taskListCards[0].classList.contains("sortable-selected"), false);
    assert.strictEqual(taskListCards[1].classList.contains("sortable-selected"), false);
  });

  it("restores focus to the task list when clearing from floating controls", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    const taskList = createTaskList(cards);
    const selectionBanner = {
      classList: new FakeClassList(),
      contains: (node) => node === selectionBanner
    };
    domRefs.taskList = taskList;
    domRefs.taskSelectionBanner = selectionBanner;

    toggleTaskSelection("t1");
    toggleTaskSelection("t2");
    global.document.activeElement = selectionBanner;

    clearTaskSelection();

    assert.strictEqual(taskList.focusCalls, 1);
    assert.strictEqual(global.document.activeElement, taskList);
  });

  it("restores focus to the task list when clearing from the bulk edit banner", () => {
    const cards = [createFakeCard("t1"), createFakeCard("t2")];
    const taskList = createTaskList(cards);
    const bulkEditBanner = {
      contains: (node) => node === bulkEditBanner
    };
    domRefs.taskList = taskList;
    domRefs.taskBulkEditBanner = bulkEditBanner;

    toggleTaskSelection("t1");
    toggleTaskSelection("t2");
    global.document.activeElement = bulkEditBanner;

    clearTaskSelection();

    assert.strictEqual(taskList.focusCalls, 1);
    assert.strictEqual(global.document.activeElement, taskList);
  });
});
