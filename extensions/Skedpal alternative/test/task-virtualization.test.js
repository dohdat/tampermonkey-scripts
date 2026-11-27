import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div", heightByTaskId = new Map()) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = null;
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
    this.isConnected = true;
    this._listeners = {};
    this._heightByTaskId = heightByTaskId;
    this._rect = {
      top: 0,
      left: 0,
      width: 320,
      height: 40,
      right: 320,
      bottom: 40
    };
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    if (child?.tagName === "FRAGMENT") {
      (child.children || []).forEach((nested) => this.appendChild(nested));
      return child;
    }
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.push(child);
    return child;
  }

  insertBefore(child, referenceNode) {
    if (!referenceNode) {
      return this.appendChild(child);
    }
    const index = this.children.indexOf(referenceNode);
    if (index === -1) {
      return this.appendChild(child);
    }
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.splice(index, 0, child);
    return child;
  }

  replaceChildren(...children) {
    this.children = [];
    children.forEach((child) => this.appendChild(child));
  }

  removeChild(child) {
    this.children = this.children.filter((node) => node !== child);
    if (child.parentElement === this) {
      child.parentElement = null;
    }
    return child;
  }

  remove() {
    this.parentElement?.removeChild(this);
    this.isConnected = false;
  }

  setAttribute(name, value) {
    const normalized = String(value);
    this.attributes[name] = normalized;
    if (name === "class") {
      this.className = normalized;
      this._classSet = new Set(normalized.split(/\s+/).filter(Boolean));
    }
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = normalized;
    }
  }

  querySelector() {
    return null;
  }

  addEventListener(type, handler) {
    this._listeners[type] = this._listeners[type] || [];
    this._listeners[type].push(handler);
  }

  removeEventListener(type, handler) {
    this._listeners[type] = (this._listeners[type] || []).filter((fn) => fn !== handler);
  }

  getBoundingClientRect() {
    const taskHeight = this.dataset.taskId
      ? this._heightByTaskId.get(this.dataset.taskId)
      : null;
    const height = Number.isFinite(taskHeight) ? taskHeight : this._rect.height;
    return {
      ...this._rect,
      height,
      bottom: this._rect.top + height,
      right: this._rect.left + this._rect.width
    };
  }
}

function createDocumentStub(heightByTaskId) {
  const body = new FakeElement("body", heightByTaskId);
  const documentStub = {
    body,
    createElement: (tagName) => {
      const element = new FakeElement(tagName, heightByTaskId);
      element.ownerDocument = documentStub;
      return element;
    },
    createDocumentFragment: () => {
      const fragment = new FakeElement("fragment", heightByTaskId);
      fragment.ownerDocument = documentStub;
      return fragment;
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  body.ownerDocument = documentStub;
  return documentStub;
}

function createWindowStub() {
  const handlers = {};
  return {
    innerHeight: 100,
    scrollY: 0,
    _handlers: handlers,
    addEventListener(type, handler) {
      handlers[type] = handlers[type] || [];
      handlers[type].push(handler);
    },
    removeEventListener(type, handler) {
      handlers[type] = (handlers[type] || []).filter((fn) => fn !== handler);
    },
    getComputedStyle: () => ({ rowGap: "8px", gap: "8px" })
  };
}

function createTask(id, order) {
  return {
    id,
    title: `Task ${id}`,
    order,
    section: "section-1",
    subsection: "subsection-1",
    timeMapIds: []
  };
}

function createContext(tasks, state) {
  return {
    tasks,
    timeMapById: new Map(),
    collapsedTasks: new Set(),
    expandedTaskDetails: state.expandedTaskDetails,
    computeTotalDuration: (task) => task.durationMin || 0,
    getTaskDepthById: () => 0,
    firstOccurrenceOutOfRangeByTaskId: new Map(),
    firstOccurrenceUnscheduledByTaskId: new Map()
  };
}

function readRenderedTaskIds(listEl) {
  return (listEl.children || []).map((child) => child.dataset.taskId);
}

describe("task virtualization helpers", () => {
  const originalWindow = global.window;
  const originalDocument = global.document;
  const originalResizeObserver = global.ResizeObserver;
  const originalRequestAnimationFrame = global.requestAnimationFrame;
  const originalCancelAnimationFrame = global.cancelAnimationFrame;

  let heightByTaskId;
  let windowStub;
  let documentStub;
  let resizeObservers;
  let rafQueue;
  let state;
  let virtualization;

  function flushAnimationFrames() {
    while (rafQueue.length) {
      const pending = rafQueue.splice(0, rafQueue.length);
      pending.forEach((entry) => {
        if (typeof entry === "function") {
          entry();
        }
      });
    }
  }

  beforeEach(async () => {
    heightByTaskId = new Map();
    windowStub = createWindowStub();
    documentStub = createDocumentStub(heightByTaskId);
    resizeObservers = [];
    rafQueue = [];

    global.window = windowStub;
    global.document = documentStub;
    global.requestAnimationFrame = (callback) => {
      rafQueue.push(callback);
      return rafQueue.length;
    };
    global.cancelAnimationFrame = (id) => {
      const index = id - 1;
      if (index >= 0 && index < rafQueue.length) {
        rafQueue[index] = null;
      }
    };
    global.ResizeObserver = class {
      constructor(callback) {
        this.callback = callback;
        this.observed = new Set();
        this.disconnected = false;
        resizeObservers.push(this);
      }

      observe(node) {
        this.observed.add(node);
      }

      unobserve(node) {
        this.observed.delete(node);
      }

      disconnect() {
        this.disconnected = true;
        this.observed.clear();
      }
    };

    ({ state } = await import("../src/ui/state/page-state.js"));
    state.draggingTaskId = null;
    state.expandedTaskDetails = new Set();
    state.tasksCalendarSplit = true;

    virtualization = await import(`../src/ui/tasks/task-virtualization.js?test=${Date.now()}`);
  });

  afterEach(() => {
    virtualization?.destroyTaskVirtualizers?.();
    state.draggingTaskId = null;
    state.expandedTaskDetails = new Set();
    global.window = originalWindow;
    global.document = originalDocument;
    global.ResizeObserver = originalResizeObserver;
    global.requestAnimationFrame = originalRequestAnimationFrame;
    global.cancelAnimationFrame = originalCancelAnimationFrame;
  });

  it("builds cumulative offsets with gaps", () => {
    const offsets = virtualization.buildCumulativeOffsets([10, 20, 30], 5);
    assert.deepStrictEqual(offsets, [0, 15, 40, 70]);
  });

  it("returns null when heights are invalid", () => {
    assert.strictEqual(virtualization.buildCumulativeOffsets([10, 0, 20], 4), null);
    assert.strictEqual(virtualization.buildCumulativeOffsets([10, -5, 20], 4), null);
  });

  it("finds start and end indexes from offsets", () => {
    const offsets = virtualization.buildCumulativeOffsets([10, 20, 30], 5);
    assert.strictEqual(virtualization.findStartIndex(offsets, 0), 0);
    assert.strictEqual(virtualization.findStartIndex(offsets, 14), 0);
    assert.strictEqual(virtualization.findStartIndex(offsets, 15), 1);
    assert.strictEqual(virtualization.findEndIndex(offsets, 15), 1);
    assert.strictEqual(virtualization.findEndIndex(offsets, 39), 2);
    assert.strictEqual(virtualization.findEndIndex(offsets, 70), 3);
  });

  it("returns safe defaults for empty offsets and pinned inputs", () => {
    assert.strictEqual(virtualization.findStartIndex([], 25), 0);
    assert.strictEqual(virtualization.findEndIndex([], 25), 0);
    const adjusted = virtualization.adjustRangeForPinned({
      startIndex: 1,
      endIndex: 3,
      pinnedIndices: [],
      itemCount: 5
    });
    assert.deepStrictEqual(adjusted, { startIndex: 1, endIndex: 3 });
  });

  it("expands range to include pinned rows", () => {
    const adjusted = virtualization.adjustRangeForPinned({
      startIndex: 5,
      endIndex: 10,
      pinnedIndices: [2, 12],
      itemCount: 20
    });
    assert.deepStrictEqual(adjusted, { startIndex: 2, endIndex: 13 });
  });

  it("matches the virtualization threshold", () => {
    assert.strictEqual(virtualization.shouldVirtualizeTaskList(12), false);
    assert.strictEqual(virtualization.shouldVirtualizeTaskList(13), true);
  });

  it("prewarms task height measurements for later virtualizer setup", () => {
    const tasks = [createTask("task-1", 1), createTask("task-2", 2)];
    tasks.forEach((task) => heightByTaskId.set(task.id, 40));
    const context = createContext(tasks, state);

    const measured = virtualization.prewarmTaskVirtualizerHeights(
      [{ tasks, context }],
      { listWidth: 320, rowGap: 8 }
    );

    assert.strictEqual(measured, 2);
    assert.strictEqual(documentStub.body.children.length, 0);
    assert.strictEqual(
      virtualization.prewarmTaskVirtualizerHeights([{ tasks, context }], { listWidth: 320 }),
      0
    );
  });

  it("skips virtualizer prewarm when no measurable width is available", () => {
    const tasks = [createTask("task-1", 1)];
    heightByTaskId.set("task-1", 40);

    assert.strictEqual(
      virtualization.prewarmTaskVirtualizerHeights(
        [{ tasks, context: createContext(tasks, state) }],
        { listWidth: 0 }
      ),
      0
    );
    assert.strictEqual(documentStub.body.children.length, 0);
  });

  it("registers and clears virtualizers safely", () => {
    virtualization.registerTaskVirtualizer({
      listEl: { isConnected: true },
      tasks: []
    });
    virtualization.initializeTaskVirtualizers();
    virtualization.destroyTaskVirtualizers();
  });

  it("ignores invalid configs and empty initialization", () => {
    virtualization.registerTaskVirtualizer({ listEl: null, tasks: [] });
    virtualization.initializeTaskVirtualizers();
  });

  it("reuses global listeners and coalesces repeated global updates", () => {
    const buildListEl = () => {
      const listEl = documentStub.createElement("div");
      listEl.isConnected = true;
      listEl._rect = { top: 0, left: 0, width: 320, height: 120, right: 320, bottom: 120 };
      listEl.getBoundingClientRect = () => ({
        ...listEl._rect,
        top: -windowStub.scrollY,
        bottom: listEl._rect.height - windowStub.scrollY
      });
      return listEl;
    };
    const tasksA = [createTask("task-1", 1)];
    const tasksB = [createTask("task-2", 2)];
    heightByTaskId.set("task-1", 40);
    heightByTaskId.set("task-2", 40);

    virtualization.registerTaskVirtualizer({
      listEl: buildListEl(),
      tasks: tasksA,
      context: createContext(tasksA, state)
    });
    virtualization.initializeTaskVirtualizers();
    flushAnimationFrames();

    virtualization.registerTaskVirtualizer({
      listEl: buildListEl(),
      tasks: tasksB,
      context: createContext(tasksB, state)
    });
    virtualization.initializeTaskVirtualizers();
    flushAnimationFrames();

    assert.strictEqual(windowStub._handlers.scroll.length, 1);
    assert.strictEqual(windowStub._handlers.resize.length, 1);

    windowStub._handlers.resize[0]();
    windowStub._handlers.scroll[0]();

    assert.strictEqual(rafQueue.length, 1);

    flushAnimationFrames();
  });

  it("renders a measured viewport range and updates it on scroll", () => {
    const tasks = [
      createTask("task-3", 3),
      createTask("task-1", 1),
      createTask("task-4", 4),
      createTask("task-2", 2)
    ];
    tasks.forEach((task) => heightByTaskId.set(task.id, 40));

    const listEl = documentStub.createElement("div");
    listEl.isConnected = true;
    listEl._rect = { top: 0, left: 0, width: 320, height: 160, right: 320, bottom: 160 };
    listEl.getBoundingClientRect = () => ({
      ...listEl._rect,
      top: -windowStub.scrollY,
      bottom: listEl._rect.height - windowStub.scrollY
    });
    const context = createContext(tasks, state);

    virtualization.registerTaskVirtualizer({ listEl, tasks, context });
    virtualization.initializeTaskVirtualizers();

    assert.deepStrictEqual(readRenderedTaskIds(listEl), ["task-1", "task-2", "task-3"]);
    assert.strictEqual(listEl.style.paddingTop, "0px");
    assert.strictEqual(listEl.style.paddingBottom, "40px");
    assert.strictEqual(documentStub.body.children.length, 0);
    assert.strictEqual(windowStub._handlers.scroll.length, 1);
    assert.strictEqual(windowStub._handlers.resize.length, 1);

    windowStub.scrollY = 120;
    virtualization.scheduleTaskVirtualizationUpdate();
    flushAnimationFrames();

    assert.deepStrictEqual(readRenderedTaskIds(listEl), ["task-2", "task-3", "task-4"]);
    assert.strictEqual(listEl.style.paddingTop, "48px");
    assert.strictEqual(listEl.style.paddingBottom, "0px");
    assert.strictEqual(resizeObservers[0].observed.size, 3);

    virtualization.destroyTaskVirtualizers();

    assert.strictEqual(windowStub._handlers.scroll.length, 0);
    assert.strictEqual(windowStub._handlers.resize.length, 0);
    assert.strictEqual(resizeObservers[0].disconnected, true);
  });

  it("keeps footer rows mounted after virtualized task ranges", () => {
    const tasks = [
      createTask("task-1", 1),
      createTask("task-2", 2),
      createTask("task-3", 3),
      createTask("task-4", 4)
    ];
    tasks.forEach((task) => heightByTaskId.set(task.id, 40));

    const listEl = documentStub.createElement("div");
    listEl.isConnected = true;
    listEl._rect = { top: 0, left: 0, width: 320, height: 160, right: 320, bottom: 160 };
    listEl.getBoundingClientRect = () => ({
      ...listEl._rect,
      top: -windowStub.scrollY,
      bottom: listEl._rect.height - windowStub.scrollY
    });
    const footer = documentStub.createElement("div");
    footer.setAttribute("data-test-skedpal", "task-add-row");
    const context = createContext(tasks, state);

    virtualization.registerTaskVirtualizer({
      listEl,
      tasks,
      context,
      footerElements: [footer]
    });
    virtualization.initializeTaskVirtualizers();

    assert.deepStrictEqual(
      readRenderedTaskIds(listEl),
      ["task-1", "task-2", "task-3", undefined, undefined]
    );
    assert.strictEqual(listEl.children[3].attributes["data-test-skedpal"], "task-virtualization-bottom-spacer");
    assert.strictEqual(listEl.children[3].style.height, "40px");
    assert.strictEqual(listEl.children[4].attributes["data-test-skedpal"], "task-add-row");
    assert.strictEqual(listEl.style.paddingBottom, "0px");

    windowStub.scrollY = 120;
    virtualization.scheduleTaskVirtualizationUpdate();
    flushAnimationFrames();

    assert.deepStrictEqual(readRenderedTaskIds(listEl), ["task-2", "task-3", "task-4", undefined]);
    assert.strictEqual(listEl.children[3].attributes["data-test-skedpal"], "task-add-row");
  });

  it("renders all tasks when measurement falls back", () => {
    const tasks = [createTask("task-1", 1), createTask("task-2", 2)];
    heightByTaskId.set("task-1", 0);
    heightByTaskId.set("task-2", 40);

    const listEl = documentStub.createElement("div");
    listEl.isConnected = true;
    listEl._rect = { top: 0, left: 0, width: 320, height: 120, right: 320, bottom: 120 };
    listEl.getBoundingClientRect = () => ({
      ...listEl._rect,
      top: -windowStub.scrollY,
      bottom: listEl._rect.height - windowStub.scrollY
    });
    const context = createContext(tasks, state);

    virtualization.registerTaskVirtualizer({ listEl, tasks, context });
    virtualization.initializeTaskVirtualizers();

    assert.deepStrictEqual(readRenderedTaskIds(listEl), ["task-1", "task-2"]);
    assert.strictEqual(listEl.style.paddingTop, "0px");
    assert.strictEqual(listEl.style.paddingBottom, "0px");
  });

  it("skips rerendering when the viewport range has not changed", () => {
    const tasks = [
      createTask("task-1", 1),
      createTask("task-2", 2),
      createTask("task-3", 3),
      createTask("task-4", 4)
    ];
    tasks.forEach((task) => heightByTaskId.set(task.id, 40));

    const listEl = documentStub.createElement("div");
    listEl.isConnected = true;
    listEl._rect = { top: 0, left: 0, width: 320, height: 160, right: 320, bottom: 160 };
    listEl.getBoundingClientRect = () => ({
      ...listEl._rect,
      top: -windowStub.scrollY,
      bottom: listEl._rect.height - windowStub.scrollY
    });
    const context = createContext(tasks, state);

    virtualization.registerTaskVirtualizer({ listEl, tasks, context });
    virtualization.initializeTaskVirtualizers();
    const initialChildren = [...listEl.children];

    virtualization.scheduleTaskVirtualizationUpdate();
    flushAnimationFrames();

    assert.deepStrictEqual(readRenderedTaskIds(listEl), ["task-1", "task-2", "task-3"]);
    assert.deepStrictEqual(listEl.children, initialChildren);
  });

  it("keeps pinned tasks visible, suspends drag updates, and refreshes after resize", () => {
    const tasks = [
      createTask("task-1", 1),
      createTask("task-2", 2),
      createTask("task-3", 3),
      createTask("task-4", 4)
    ];
    tasks.forEach((task) => heightByTaskId.set(task.id, 40));

    state.expandedTaskDetails = new Set(["task-4"]);
    const listEl = documentStub.createElement("div");
    listEl.isConnected = true;
    listEl._rect = { top: 0, left: 0, width: 320, height: 120, right: 320, bottom: 120 };
    listEl.getBoundingClientRect = () => ({
      ...listEl._rect,
      top: -windowStub.scrollY,
      bottom: listEl._rect.height - windowStub.scrollY
    });
    const context = createContext(tasks, state);

    virtualization.registerTaskVirtualizer({ listEl, tasks, context });
    virtualization.initializeTaskVirtualizers();

    assert.deepStrictEqual(readRenderedTaskIds(listEl), ["task-1", "task-2", "task-3", "task-4"]);

    state.draggingTaskId = "task-2";
    state.expandedTaskDetails = new Set();
    windowStub.scrollY = 120;
    virtualization.scheduleTaskVirtualizationUpdate();
    flushAnimationFrames();

    assert.deepStrictEqual(readRenderedTaskIds(listEl), ["task-1", "task-2", "task-3", "task-4"]);

    state.draggingTaskId = null;
    heightByTaskId.set("task-1", 60);
    resizeObservers[0].callback([
      {
        target: listEl.children[0],
        contentRect: { height: 60 }
      }
    ]);
    flushAnimationFrames();

    assert.deepStrictEqual(readRenderedTaskIds(listEl), ["task-2", "task-3", "task-4"]);
    assert.strictEqual(listEl.style.paddingTop, "68px");
    assert.strictEqual(listEl.style.paddingBottom, "0px");
  });

  it("suspends destination virtualizer updates during a cross-list drag", () => {
    const tasks = [
      createTask("task-a", 1),
      createTask("task-b", 2),
      createTask("task-c", 3),
      createTask("task-d", 4)
    ];
    tasks.forEach((task) => heightByTaskId.set(task.id, 40));

    const listEl = documentStub.createElement("div");
    listEl.isConnected = true;
    listEl._rect = { top: 0, left: 0, width: 320, height: 160, right: 320, bottom: 160 };
    listEl.getBoundingClientRect = () => ({
      ...listEl._rect,
      top: -windowStub.scrollY,
      bottom: listEl._rect.height - windowStub.scrollY
    });
    const context = createContext(tasks, state);

    virtualization.registerTaskVirtualizer({ listEl, tasks, context });
    virtualization.initializeTaskVirtualizers();

    assert.deepStrictEqual(readRenderedTaskIds(listEl), ["task-a", "task-b", "task-c"]);

    state.draggingTaskId = "task-from-other-list";
    windowStub.scrollY = 120;
    virtualization.scheduleTaskVirtualizationUpdate();
    flushAnimationFrames();

    assert.deepStrictEqual(readRenderedTaskIds(listEl), ["task-a", "task-b", "task-c"]);
  });

  it("schedules virtualization updates without crashing", () => {
    virtualization.scheduleTaskVirtualizationUpdate();
    virtualization.destroyTaskVirtualizers();
  });
});
