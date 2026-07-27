import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { Sortable } from "../vendor/sortable.esm.js";

import { domRefs } from "../src/ui/constants.js";
import { state } from "../src/ui/state/page-state.js";
import {
  clearTaskSelection,
  getSelectedRootTaskIds,
  getSelectedTaskCards,
  handleTaskSelectionDocumentClick,
  handleTaskSelectionClick,
  registerTaskSelectionChangeListener,
  refreshTaskSelectionUi,
  selectAllVisibleTasks,
  selectSingleTask,
  selectTaskRange,
  setTaskSelectionRoot,
  syncTaskSelectionToDom,
  toggleTaskSelection
} from "../src/ui/tasks/task-selection-utils.js";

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
    focusCalls: 0,
    focus() {
      this.focusCalls += 1;
      global.document.activeElement = this;
    },
    querySelectorAll: (selector) => {
      if (selector === "[data-task-id]") {return cards;}
      if (selector === ".sortable-selected[data-task-id]") {
        return cards.filter((card) => card.classList.contains("sortable-selected"));
      }
      return [];
    }
  };
}

function createTarget({
  card = null,
  interactive = false,
  selectionBanner = false,
  bulkEditBanner = false
} = {}) {
  return {
    closest: (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {return card;}
      if (selector === '[data-test-skedpal="task-selection-banner"]') {
        return selectionBanner ? {} : null;
      }
      if (selector === '[data-test-skedpal="task-bulk-edit-banner"]') {
        return bulkEditBanner ? {} : null;
      }
      if (selector === "button, a, input, textarea, select, label") {
        return interactive ? {} : null;
      }
      return null;
    }
  };
}

global.document = {
  activeElement: null
};

describe("task selection utils", () => {
  const originalWindow = global.window;

  beforeEach(() => {
    global.window = {};
    domRefs.taskList = null;
    domRefs.taskSelectionBanner = { classList: new FakeClassList() };
    domRefs.taskSelectionCount = { textContent: "" };
    domRefs.taskBulkEditBanner = { contains: () => false };
    state.taskSelectionIds = new Set();
    state.taskSelectionAnchorId = "";
    state.bulkEditActive = false;
    state.draggingTaskId = null;
    global.document.activeElement = null;
    setTaskSelectionRoot(null);
  });

  afterEach(() => {
    global.window = originalWindow;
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

  it("ignores default-prevented selection clicks", () => {
    const card = createFakeCard("t1");
    domRefs.taskList = createTaskList([card]);

    const handled = handleTaskSelectionClick({
      target: createTarget({ card }),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      defaultPrevented: true
    });

    assert.strictEqual(handled, false);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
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
