import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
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
    this.children.push(child);
    return child;
  }

  insertBefore(child, referenceNode) {
    const index = this.children.indexOf(referenceNode);
    if (index === -1) {
      return this.appendChild(child);
    }
    this.children.splice(index, 0, child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = value;
    }
  }

  getAttribute(name) {
    return this.attributes[name];
  }
}

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    createDocumentFragment: () => new FakeElement("fragment"),
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null
  };
  if (typeof global.requestAnimationFrame !== "function") {
    global.requestAnimationFrame = (callback) => callback();
  }
}

installDomStubs();

const {
  buildFutureTaskZoneId
} = await import("../src/ui/tasks/task-cards-render.js");

const {
  buildChildSubsectionInput,
  buildSubsectionZone,
  shouldRenderSubsectionTaskZone
} = await import("../src/ui/tasks/task-subsection-zone.js");

const { destroyTaskViewportRows } = await import("../src/ui/tasks/task-viewport-rows.js");

const { state } = await import("../src/ui/state/page-state.js");

function buildContext(tasks) {
  return {
    tasks,
    timeMapById: new Map(),
    collapsedTasks: new Set(),
    expandedTaskDetails: new Set(),
    computeTotalDuration: () => 0,
    getTaskDepthById: () => 0,
    getSectionName: () => "",
    getSubsectionName: () => ""
  };
}

describe("task subsection zone", () => {
  beforeEach(() => {
    installDomStubs();
    state.collapsedFutureTaskZones.clear();
  });

  it("renders the quick add row inside the task drop zone when no separator is present", () => {
    const tasks = [
      {
        id: "task-1",
        title: "Task",
        subsection: "sub-1",
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: []
      }
    ];

    const zone = buildSubsectionZone(
      { id: "sub-1", name: "Subsection" },
      "section-1",
      false,
      tasks,
      buildContext(tasks),
      false,
      1,
      {
        enableVirtualization: false,
        isCollapsed: false,
        shouldCancel: null,
        showAddTaskRow: true
      }
    );

    assert.strictEqual(zone.children.length, 1);
    assert.strictEqual(zone.children[0].attributes["data-test-skedpal"], "subsection-task-zone");
    assert.strictEqual(zone.children[0].children[0].dataset.taskId, "task-1");
    assert.strictEqual(zone.children[0].children[1].attributes["data-test-skedpal"], "task-add-row");
  });

  it("keeps flat task groups in order as lightweight viewport rows", () => {
    const originalObserver = global.IntersectionObserver;
    const observed = [];
    global.IntersectionObserver = class {
      observe(node) {observed.push(node);}
      disconnect() {}
    };
    const tasks = Array.from({ length: 14 }, (_, index) => ({
      id: `flat-${index + 1}`, title: "Task", order: index, subsection: "sub-1"
    })).reverse();
    try {
      const zone = buildSubsectionZone(
        { id: "sub-1", name: "Subsection" }, "section-1", false, tasks,
        { ...buildContext(tasks), viewportTaskCount: tasks.length }, false, 1,
        { enableVirtualization: true, isCollapsed: false, showAddTaskRow: true }
      );
      const rows = zone.children[0].children;
      assert.deepStrictEqual(observed, rows.slice(0, -1));
      assert.deepStrictEqual(observed.map((row) => row.dataset.taskId), [...tasks].reverse().map((task) => task.id));
      assert.ok(observed.every((row) => row.dataset.taskViewportPlaceholder === "true" && row.children.length === 1));
      assert.strictEqual(rows.at(-1).attributes["data-test-skedpal"], "task-add-row");
    } finally {
      destroyTaskViewportRows();
      global.IntersectionObserver = originalObserver;
    }
  });

  it("renders the quick add row above the future-start separator", () => {
    const OriginalDate = global.Date;
    const fixedNow = new OriginalDate("2026-04-14T12:00:00.000Z");
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }

      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const tasks = [
        {
          id: "task-1",
          title: "Today task",
          order: 1,
          subsection: "sub-1",
          startFrom: "2026-04-14T00:00:00.000Z",
          durationMin: 30,
          minBlockMin: 15,
          timeMapIds: []
        },
        {
          id: "task-2",
          title: "Future task",
          order: 2,
          subsection: "sub-1",
          startFrom: "2026-04-28T00:00:00.000Z",
          durationMin: 30,
          minBlockMin: 15,
          timeMapIds: []
        }
      ];

      const zone = buildSubsectionZone(
        { id: "sub-1", name: "Subsection" },
        "section-1",
        false,
        tasks,
        buildContext(tasks),
        false,
        1,
        {
          enableVirtualization: false,
          isCollapsed: false,
          shouldCancel: null,
          showAddTaskRow: true
        }
      );

      assert.strictEqual(zone.children.length, 1);
      assert.strictEqual(zone.children[0].attributes["data-test-skedpal"], "subsection-task-zone");
      assert.strictEqual(zone.children[0].children[0].dataset.taskId, "task-1");
      assert.strictEqual(zone.children[0].children[1].attributes["data-test-skedpal"], "task-add-row");
      assert.strictEqual(
        zone.children[0].children[2].attributes["data-test-skedpal"],
        "task-future-start-separator"
      );
      assert.strictEqual(zone.children[0].children[2].attributes["aria-expanded"], "true");
      assert.strictEqual(zone.children[0].children[3].dataset.taskId, "task-2");
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("keeps the quick add row above collapsed batched future-start tasks", () => {
    const OriginalDate = global.Date;
    const fixedNow = new OriginalDate("2026-04-14T12:00:00.000Z");
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }

      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const tasks = [
        {
          id: "task-today",
          title: "Today task",
          order: 1,
          subsection: "sub-1",
          startFrom: "2026-04-14T00:00:00.000Z",
          durationMin: 30,
          minBlockMin: 15,
          timeMapIds: []
        },
        ...Array.from({ length: 31 }, (_, index) => ({
          id: `task-future-${index + 1}`,
          title: `Future task ${index + 1}`,
          order: index + 2,
          subsection: "sub-1",
          startFrom: "2026-04-28T00:00:00.000Z",
          durationMin: 30,
          minBlockMin: 15,
          timeMapIds: []
        }))
      ];
      const futureZoneId = buildFutureTaskZoneId("section-1", "sub-1");
      state.collapsedFutureTaskZones.add(futureZoneId);

      const zone = buildSubsectionZone(
        { id: "sub-1", name: "Subsection" },
        "section-1",
        false,
        tasks,
        buildContext(tasks),
        false,
        1,
        {
          enableVirtualization: true,
          isCollapsed: false,
          shouldCancel: null,
          showAddTaskRow: true
        }
      );

      const rows = zone.children[0].children;
      const addRowIndex = rows.findIndex(
        (row) => row.attributes?.["data-test-skedpal"] === "task-add-row"
      );
      const separatorIndex = rows.findIndex(
        (row) => row.attributes?.["data-test-skedpal"] === "task-future-start-separator"
      );
      assert.ok(addRowIndex > 0);
      assert.ok(separatorIndex > addRowIndex);
      assert.strictEqual(rows[separatorIndex].attributes["aria-expanded"], "false");
      assert.strictEqual(rows[separatorIndex + 1].hidden, true);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("renders the quick add row for empty leaf subsections", () => {
    const zone = buildSubsectionZone(
      { id: "sub-1", name: "Subsection" },
      "section-1",
      false,
      [],
      buildContext([]),
      false,
      1,
      {
        enableVirtualization: false,
        isCollapsed: false,
        shouldCancel: null,
        showAddTaskRow: true
      }
    );

    assert.strictEqual(zone.children[0].children.length, 1);
    assert.strictEqual(zone.children[0].children[0].attributes["data-test-skedpal"], "task-add-row");
  });

  it("keeps the quick add row after batched hierarchical task rendering", () => {
    const tasks = Array.from({ length: 31 }, (_, index) => ({
      id: `task-${index + 1}`,
      title: `Task ${index + 1}`,
      order: index + 1,
      subsection: "sub-1",
      subtaskParentId: index === 0 ? "" : "task-1",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: []
    }));

    const zone = buildSubsectionZone(
      { id: "sub-1", name: "Subsection" },
      "section-1",
      false,
      tasks,
      buildContext(tasks),
      false,
      1,
      {
        enableVirtualization: true,
        isCollapsed: false,
        shouldCancel: null,
        showAddTaskRow: true
      }
    );

    assert.strictEqual(zone.children[0].children.length, 32);
    assert.strictEqual(zone.children[0].children[30].dataset.taskId, "task-31");
    assert.strictEqual(zone.children[0].children[31].attributes["data-test-skedpal"], "task-add-row");
  });

  it("builds child subsection inputs with no-section parent metadata", () => {
    const wrap = buildChildSubsectionInput({ id: "sub-1" }, "section-1", true);

    assert.strictEqual(wrap.attributes["data-test-skedpal"], "subsection-child-input-wrap");
    assert.strictEqual(wrap.children[0].dataset.childSubsectionInput, "sub-1");
    assert.strictEqual(wrap.children[1].dataset.submitChildSubsection, "sub-1");
    assert.strictEqual(wrap.children[1].dataset.parentSection, "");
  });

  it("uses virtualization and omits the add row when disabled", () => {
    const tasks = Array.from({ length: 13 }, (_, index) => ({
      id: `task-${index + 1}`,
      title: `Task ${index + 1}`,
      order: index + 1,
      subsection: "sub-1",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: []
    }));

    const zone = buildSubsectionZone(
      { id: "sub-1", name: "Subsection" },
      "section-1",
      false,
      tasks,
      buildContext(tasks),
      false,
      1,
      {
        enableVirtualization: true,
        isCollapsed: false,
        shouldCancel: null,
        showAddTaskRow: false
      }
    );

    assert.strictEqual(zone.children.length, 1);
    assert.strictEqual(zone.children[0].attributes["data-test-skedpal"], "subsection-task-zone");
    assert.strictEqual(zone.children[0].children.length, 0);
  });

  it("keeps hierarchical task lists mounted so collapse toggles can update locally", () => {
    const tasks = Array.from({ length: 13 }, (_, index) => ({
      id: `task-${index + 1}`,
      title: `Task ${index + 1}`,
      order: index + 1,
      subsection: "sub-1",
      subtaskParentId: index === 0 ? "" : "task-1",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: []
    }));

    const zone = buildSubsectionZone(
      { id: "sub-1", name: "Subsection" },
      "section-1",
      false,
      tasks,
      buildContext(tasks),
      false,
      1,
      {
        enableVirtualization: true,
        isCollapsed: false,
        shouldCancel: null,
        showAddTaskRow: false
      }
    );

    assert.strictEqual(zone.children.length, 1);
    assert.strictEqual(zone.children[0].attributes["data-test-skedpal"], "subsection-task-zone");
    assert.strictEqual(zone.children[0].children.length, 13);
  });

  it("renders empty task drop zones for subsection drag targets", () => {
    const zone = buildSubsectionZone(
      { id: "sub-1", name: "Parent subsection" },
      "section-1",
      false,
      [],
      buildContext([]),
      false,
      1,
      {
        enableVirtualization: false,
        isCollapsed: false,
        shouldCancel: null,
        showAddTaskRow: false
      }
    );

    assert.ok(zone);
    assert.strictEqual(zone.children[0].attributes["data-test-skedpal"], "subsection-task-zone");
    assert.strictEqual(zone.children[0].classList.contains("min-h-8"), true);
    assert.strictEqual(shouldRenderSubsectionTaskZone([], false), false);
    assert.strictEqual(shouldRenderSubsectionTaskZone([], true), true);
    assert.strictEqual(shouldRenderSubsectionTaskZone([{ id: "task-1" }], false), true);
  });

  it("can still omit empty task drop zones when explicitly disabled", () => {
    const zone = buildSubsectionZone(
      { id: "sub-1", name: "Parent subsection" },
      "section-1",
      false,
      [],
      buildContext([]),
      false,
      1,
      {
        allowEmptyDropZone: false,
        enableVirtualization: false,
        isCollapsed: false,
        shouldCancel: null,
        showAddTaskRow: false
      }
    );

    assert.strictEqual(zone, null);
  });
});
