import assert from "assert";
import { describe, it } from "mocha";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

global.document = {
  querySelectorAll: () => [],
  querySelector: () => null,
  getElementById: () => null,
  createElement: () => ({}),
  head: { appendChild: () => {} }
};

const { buildInheritedSubtaskUpdate } = await import("../src/ui/utils.js");
const { computeTaskReorderUpdatesForMultiple } = await import("../src/ui/tasks/tasks.js");
const { getDesiredParentIdForDrop } = await import("../src/ui/tasks/task-drop-parent.js");
const { domRefs } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function installTasksSortableDomStubs() {
  global.document = {
    addEventListener: () => {},
    removeEventListener: () => {},
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null,
    createElement: () => ({ style: { cssText: "" } }),
    head: { appendChild: () => {} }
  };
}

class FakeSortableNode {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.attributes = {};
    this.style = {};
    this.nextElementSibling = null;
    this.previousElementSibling = null;
    this.classes = new Set();
    this.classList = {
      add: (className) => this.classes.add(className),
      remove: (className) => this.classes.delete(className),
      contains: (className) => this.classes.has(className)
    };
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      this.dataset[key] = String(value);
    }
  }

  removeAttribute(name) {
    delete this.attributes[name];
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      delete this.dataset[key];
    }
  }
}

describe("task sortable", () => {
  it("does not add an outer zone ring while task dragging", () => {
    installTasksSortableDomStubs();
    const source = fs.readFileSync(
      path.join(projectRoot, "src", "ui", "tasks", "tasks-sortable.js"),
      "utf8"
    );

    assert.strictEqual(source.includes("ring-1"), false);
    assert.strictEqual(source.includes("ring-lime-400/50"), false);
  });

  it("keeps the add-task footer after a dragged task during Sortable changes", async () => {
    const { handleTaskSortableChange } = await import("../src/ui/tasks/task-sortable-footer.js");
    const task = new FakeSortableNode({ taskId: "task-1" });
    const addRow = new FakeSortableNode();
    const futureStart = new FakeSortableNode();
    addRow.setAttribute("data-test-skedpal", "task-add-row");
    futureStart.setAttribute("data-test-skedpal", "task-future-start-separator");
    const zone = {
      children: [addRow, task, futureStart],
      appendChild(node) {
        this.children = this.children.filter((child) => child !== node);
        this.children.push(node);
      },
      insertBefore(node, reference) {
        this.children = this.children.filter((child) => child !== node);
        this.children.splice(this.children.indexOf(reference), 0, node);
      }
    };

    handleTaskSortableChange({ to: zone });

    assert.deepStrictEqual(zone.children, [task, addRow, futureStart]);
  });

  it("inherits parent fields when becoming a subtask", () => {
    const parent = {
      id: "parent-1",
      section: "section-1",
      subsection: "subsection-1",
      durationMin: 90,
      timeMapIds: ["tm-1"],
      priority: 4,
      minBlockMin: 45,
      deadline: "2026-01-10T00:00:00.000Z",
      startFrom: "2026-01-06T00:00:00.000Z",
      repeat: { type: "daily", interval: 1 },
      subtaskScheduleMode: "sequential"
    };
    const child = {
      id: "child-1",
      title: "Child",
      durationMin: 30,
      timeMapIds: ["tm-2"],
      priority: 1,
      minBlockMin: 15,
      deadline: null,
      startFrom: null,
      subtaskParentId: null,
      scheduleStatus: "scheduled",
      scheduledStart: "2026-01-05T10:00:00.000Z",
      scheduledEnd: "2026-01-05T11:00:00.000Z",
      scheduledTimeMapId: "tm-2",
      scheduledInstances: [{ start: "2026-01-05T10:00:00.000Z" }]
    };

    const updated = buildInheritedSubtaskUpdate(child, parent);

    assert.ok(updated);
    assert.strictEqual(updated.subtaskParentId, "parent-1");
    assert.strictEqual(updated.section, "section-1");
    assert.strictEqual(updated.subsection, "subsection-1");
    assert.strictEqual(updated.durationMin, 90);
    assert.deepStrictEqual(updated.timeMapIds, ["tm-1"]);
    assert.strictEqual(updated.priority, 4);
    assert.strictEqual(updated.minBlockMin, 45);
    assert.strictEqual(updated.deadline, "2026-01-10T00:00:00.000Z");
    assert.strictEqual(updated.startFrom, "2026-01-06T00:00:00.000Z");
    assert.deepStrictEqual(updated.repeat, { type: "daily", interval: 1 });
    assert.strictEqual(updated.subtaskScheduleMode, "sequential");
    assert.strictEqual(updated.scheduleStatus, "unscheduled");
    assert.strictEqual(updated.scheduledStart, null);
    assert.strictEqual(updated.scheduledEnd, null);
    assert.strictEqual(updated.scheduledTimeMapId, null);
    assert.deepStrictEqual(updated.scheduledInstances, []);
  });

  it("builds subtask updates for a middle-card drop target", async () => {
    installTasksSortableDomStubs();
    const { buildTaskSubtaskDropUpdates } = await import("../src/ui/tasks/tasks-sortable.js");
    const originalTasks = state.tasksCache;
    const originalSelection = state.taskSelectionIds;
    const originalTaskList = domRefs.taskList;

    try {
      state.tasksCache = [
        {
          id: "target",
          title: "Target",
          section: "section-2",
          subsection: "subsection-2",
          order: 4,
          durationMin: 90,
          priority: 5,
          timeMapIds: ["tm-target"],
          minBlockMin: 45,
          deadline: "2026-02-01T00:00:00.000Z",
          startFrom: "2026-01-20T00:00:00.000Z",
          repeat: { type: "weekly", interval: 1 },
          subtaskScheduleMode: "parallel"
        },
        {
          id: "target-child",
          title: "Existing child",
          section: "section-2",
          subsection: "subsection-2",
          order: 4.01,
          subtaskParentId: "target"
        },
        {
          id: "moved",
          title: "Moved",
          section: "section-1",
          subsection: "subsection-1",
          order: 1,
          durationMin: 15,
          priority: 1,
          timeMapIds: ["tm-old"],
          minBlockMin: 15,
          scheduleStatus: "scheduled",
          scheduledStart: "2026-01-05T10:00:00.000Z",
          scheduledEnd: "2026-01-05T11:00:00.000Z",
          scheduledTimeMapId: "tm-old",
          scheduledInstances: [{ start: "2026-01-05T10:00:00.000Z" }]
        },
        {
          id: "moved-child",
          title: "Moved child",
          section: "section-1",
          subsection: "subsection-1",
          order: 1.01,
          subtaskParentId: "moved",
          durationMin: 15,
          scheduleStatus: "scheduled",
          scheduledStart: "2026-01-05T12:00:00.000Z",
          scheduledEnd: "2026-01-05T13:00:00.000Z",
          scheduledInstances: [{ start: "2026-01-05T12:00:00.000Z" }]
        }
      ];
      state.taskSelectionIds = new Set();

      const updates = buildTaskSubtaskDropUpdates(
        { item: new FakeSortableNode({ taskId: "moved" }) },
        "target"
      );
      const byId = new Map(updates.map((task) => [task.id, task]));

      assert.strictEqual(updates.length, 2);
      assert.strictEqual(byId.get("moved")?.subtaskParentId, "target");
      assert.strictEqual(byId.get("moved")?.section, "section-2");
      assert.strictEqual(byId.get("moved")?.subsection, "subsection-2");
      assert.ok(byId.get("moved")?.order > 4.01);
      assert.strictEqual(byId.get("moved")?.durationMin, 90);
      assert.strictEqual(byId.get("moved")?.priority, 5);
      assert.deepStrictEqual(byId.get("moved")?.timeMapIds, ["tm-target"]);
      assert.strictEqual(byId.get("moved")?.scheduleStatus, "unscheduled");
      assert.strictEqual(byId.get("moved")?.scheduledStart, null);
      assert.deepStrictEqual(byId.get("moved")?.scheduledInstances, []);
      assert.strictEqual(byId.get("moved-child")?.section, "section-2");
      assert.strictEqual(byId.get("moved-child")?.subsection, "subsection-2");
      assert.strictEqual(byId.get("moved-child")?.subtaskParentId, "moved");
      assert.strictEqual(byId.get("moved-child")?.durationMin, 90);
      assert.strictEqual(byId.get("moved-child")?.scheduleStatus, "unscheduled");
      assert.strictEqual(byId.get("moved-child")?.scheduledStart, null);
      assert.deepStrictEqual(
        buildTaskSubtaskDropUpdates(
          { item: new FakeSortableNode({ taskId: "moved" }) },
          "moved-child"
        ),
        []
      );
      assert.deepStrictEqual(
        buildTaskSubtaskDropUpdates({ item: new FakeSortableNode({}) }, "target"),
        []
      );
      assert.deepStrictEqual(
        buildTaskSubtaskDropUpdates(
          { item: new FakeSortableNode({ taskId: "moved" }) },
          "missing"
        ),
        []
      );
      assert.strictEqual(
        buildTaskSubtaskDropUpdates(
          { dragged: new FakeSortableNode({ taskId: "moved" }) },
          "target"
        ).some((task) => task.id === "moved"),
        true
      );

      state.tasksCache.push({
        id: "moved-2",
        title: "Moved 2",
        section: "section-1",
        subsection: "subsection-1",
        order: 2
      });
      state.taskSelectionIds = new Set(["moved", "moved-child", "moved-2"]);
      const movedNode = new FakeSortableNode({ taskId: "moved" });
      const movedChildNode = new FakeSortableNode({ taskId: "moved-child" });
      const movedSecondNode = new FakeSortableNode({ taskId: "moved-2" });
      [movedNode, movedChildNode, movedSecondNode].forEach((node) => {
        node.classList.add("sortable-selected");
      });
      domRefs.taskList = { querySelectorAll: () => [movedNode, movedChildNode, movedSecondNode] };

      const multiUpdates = buildTaskSubtaskDropUpdates(
        {
          item: movedNode,
          items: [movedNode, movedChildNode, movedSecondNode]
        },
        "target"
      );
      const multiIds = multiUpdates.map((task) => task.id);

      assert.deepStrictEqual(multiIds, ["moved", "moved-child", "moved-2"]);
      assert.strictEqual(multiUpdates.find((task) => task.id === "moved-2")?.subtaskParentId, "target");
    } finally {
      state.tasksCache = originalTasks;
      state.taskSelectionIds = originalSelection;
      domRefs.taskList = originalTaskList;
    }
  });

  it("builds subtask updates with blank target metadata and non-set selection state", async () => {
    installTasksSortableDomStubs();
    const { buildTaskSubtaskDropUpdates } = await import("../src/ui/tasks/tasks-sortable.js");
    const originalTasks = state.tasksCache;
    const originalSelection = state.taskSelectionIds;

    try {
      state.tasksCache = [
        { id: "target", title: "Target", order: 1 },
        { id: "moved", title: "Moved", section: "old", subsection: "old-sub", order: 2 },
        {
          id: "moved-child",
          title: "Moved child",
          section: "old",
          subsection: "old-sub",
          order: 2.01,
          subtaskParentId: "moved"
        }
      ];
      state.taskSelectionIds = null;

      const updates = buildTaskSubtaskDropUpdates(
        { item: new FakeSortableNode({ taskId: "moved" }) },
        "target"
      );
      const byId = new Map(updates.map((task) => [task.id, task]));

      assert.strictEqual(byId.get("moved")?.section, "");
      assert.strictEqual(byId.get("moved")?.subsection, "");
      assert.strictEqual(byId.get("moved")?.subtaskParentId, "target");
      assert.strictEqual(byId.get("moved-child")?.section, "");
      assert.strictEqual(byId.get("moved-child")?.subsection, "");
    } finally {
      state.tasksCache = originalTasks;
      state.taskSelectionIds = originalSelection;
    }
  });

  it("reorders multiple tasks as a block", () => {
    const tasks = [
      { id: "t1", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "t2", section: "s1", subsection: "", order: 2, subtaskParentId: null },
      { id: "t3", section: "s1", subsection: "", order: 3, subtaskParentId: null },
      { id: "t4", section: "s1", subsection: "", order: 4, subtaskParentId: null }
    ];
    const result = computeTaskReorderUpdatesForMultiple(tasks, ["t2", "t3"], "s1", "", null);
    const byId = new Map(result.updates.map((task) => [task.id, task]));
    assert.strictEqual(byId.get("t4")?.order, 2);
    assert.strictEqual(byId.get("t2")?.order, 3);
    assert.strictEqual(byId.get("t3")?.order, 4);
  });

  it("ignores descendant ids when computing multi reorder", () => {
    const tasks = [
      { id: "t1", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "t1-1", section: "s1", subsection: "", order: 1.01, subtaskParentId: "t1" },
      { id: "t2", section: "s1", subsection: "", order: 2, subtaskParentId: null }
    ];
    const resultRootOnly = computeTaskReorderUpdatesForMultiple(
      tasks,
      ["t1"],
      "s1",
      "",
      null
    );
    const resultWithDescendant = computeTaskReorderUpdatesForMultiple(
      tasks,
      ["t1", "t1-1"],
      "s1",
      "",
      null
    );
    const rootOrders = new Map(resultRootOnly.updates.map((task) => [task.id, task.order]));
    const descendantOrders = new Map(
      resultWithDescendant.updates.map((task) => [task.id, task.order])
    );
    assert.deepStrictEqual(descendantOrders, rootOrders);
  });

  it("returns no updates for empty multi reorder input", () => {
    const tasks = [{ id: "t1", section: "s1", subsection: "", order: 1, subtaskParentId: null }];
    const result = computeTaskReorderUpdatesForMultiple(tasks, [], "s1", "", null);
    assert.strictEqual(result.changed, false);
    assert.strictEqual(result.updates.length, 0);
  });

  it("returns no updates when moving tasks across mixed sections", () => {
    const tasks = [
      { id: "t1", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "t2", section: "s2", subsection: "", order: 1, subtaskParentId: null }
    ];
    const result = computeTaskReorderUpdatesForMultiple(tasks, ["t1", "t2"], "s1", "", null);
    assert.strictEqual(result.changed, false);
    assert.strictEqual(result.updates.length, 0);
  });

  it("keeps a subtask attached when dropped directly after its parent", () => {
    const parent = { id: "parent", section: "s1", subsection: "" };
    const child = { id: "child", section: "s1", subsection: "", subtaskParentId: "parent" };
    const byId = new Map([
      [parent.id, parent],
      [child.id, child]
    ]);
    const parentId = getDesiredParentIdForDrop({
      dropBeforeTask: null,
      prevTask: parent,
      movedTask: child,
      movedSubtreeIds: new Set(["child"]),
      targetKey: "s1__",
      findTaskById: (id) => byId.get(id) || null
    });

    assert.strictEqual(parentId, "parent");
  });

  it("does not make a root task a subtask just because it drops after another root", () => {
    const previous = { id: "previous", section: "s1", subsection: "" };
    const moved = { id: "moved", section: "s1", subsection: "", subtaskParentId: null };
    const parentId = getDesiredParentIdForDrop({
      dropBeforeTask: null,
      prevTask: previous,
      movedTask: moved,
      movedSubtreeIds: new Set(["moved"]),
      targetKey: "s1__",
      findTaskById: () => null
    });

    assert.strictEqual(parentId, null);
  });

  it("keeps a root parent task at root when dropped after another parent's child", () => {
    const previousParent = { id: "previous-parent", section: "s1", subsection: "" };
    const previousChild = {
      id: "previous-child",
      section: "s1",
      subsection: "",
      subtaskParentId: "previous-parent"
    };
    const moved = { id: "moved", section: "s1", subsection: "", subtaskParentId: null };
    const movedChild = {
      id: "moved-child",
      section: "s1",
      subsection: "",
      subtaskParentId: "moved"
    };
    const byId = new Map([
      [previousParent.id, previousParent],
      [previousChild.id, previousChild],
      [moved.id, moved],
      [movedChild.id, movedChild]
    ]);

    const parentId = getDesiredParentIdForDrop({
      dropBeforeTask: null,
      prevTask: previousChild,
      movedTask: moved,
      movedSubtreeIds: new Set(["moved", "moved-child"]),
      targetKey: "s1__",
      findTaskById: (id) => byId.get(id) || null
    });

    assert.strictEqual(parentId, null);
  });

  it("keeps a subtask attached when dropped after a sibling child", () => {
    const parent = { id: "parent", section: "s1", subsection: "" };
    const previousSibling = {
      id: "sibling",
      section: "s1",
      subsection: "",
      subtaskParentId: "parent"
    };
    const moved = {
      id: "moved",
      section: "s1",
      subsection: "",
      subtaskParentId: "parent"
    };
    const byId = new Map([
      [parent.id, parent],
      [previousSibling.id, previousSibling],
      [moved.id, moved]
    ]);

    const parentId = getDesiredParentIdForDrop({
      dropBeforeTask: null,
      prevTask: previousSibling,
      movedTask: moved,
      movedSubtreeIds: new Set(["moved"]),
      targetKey: "s1__",
      findTaskById: (id) => byId.get(id) || null
    });

    assert.strictEqual(parentId, "parent");
  });

  it("keeps a subtask attached when dropped before the next root task", () => {
    const parent = { id: "parent", section: "s1", subsection: "" };
    const previousSibling = {
      id: "sibling",
      section: "s1",
      subsection: "",
      subtaskParentId: "parent"
    };
    const nextRoot = { id: "next-root", section: "s1", subsection: "" };
    const moved = {
      id: "moved",
      section: "s1",
      subsection: "",
      subtaskParentId: "parent"
    };
    const byId = new Map([
      [parent.id, parent],
      [previousSibling.id, previousSibling],
      [nextRoot.id, nextRoot],
      [moved.id, moved]
    ]);

    const parentId = getDesiredParentIdForDrop({
      dropBeforeTask: nextRoot,
      prevTask: previousSibling,
      movedTask: moved,
      movedSubtreeIds: new Set(["moved"]),
      targetKey: "s1__",
      findTaskById: (id) => byId.get(id) || null
    });

    assert.strictEqual(parentId, "parent");
  });

  it("lets a selected root task group drop under the previous root task", () => {
    const previous = { id: "previous", section: "s1", subsection: "" };
    const moved = { id: "moved", section: "s1", subsection: "", subtaskParentId: null };
    const parentId = getDesiredParentIdForDrop({
      dropBeforeTask: null,
      prevTask: previous,
      movedTask: moved,
      movedSubtreeIds: new Set(["moved", "sibling"]),
      targetKey: "s1__",
      findTaskById: () => null,
      allowRootParentFromPrevious: true
    });

    assert.strictEqual(parentId, "previous");
  });

  it("uses the drop-before sibling parent when inserting before an existing child", () => {
    const parent = { id: "parent", section: "s1", subsection: "" };
    const sibling = { id: "sibling", section: "s1", subsection: "", subtaskParentId: "parent" };
    const moved = { id: "moved", section: "s1", subsection: "", subtaskParentId: null };
    const byId = new Map([
      [parent.id, parent],
      [sibling.id, sibling],
      [moved.id, moved]
    ]);
    const parentId = getDesiredParentIdForDrop({
      dropBeforeTask: sibling,
      prevTask: null,
      movedTask: moved,
      movedSubtreeIds: new Set(["moved"]),
      targetKey: "s1__",
      findTaskById: (id) => byId.get(id) || null
    });

    assert.strictEqual(parentId, "parent");
  });

  it("falls back to root when a sibling parent is missing or outside the drop container", () => {
    const externalParent = { id: "external-parent", section: "s2", subsection: "" };
    const externalChild = {
      id: "external-child",
      section: "s1",
      subsection: "",
      subtaskParentId: "external-parent"
    };
    const orphanChild = {
      id: "orphan-child",
      section: "s1",
      subsection: "",
      subtaskParentId: "missing-parent"
    };
    const byId = new Map([[externalParent.id, externalParent]]);

    const externalResult = getDesiredParentIdForDrop({
      dropBeforeTask: externalChild,
      prevTask: null,
      movedTask: { id: "moved" },
      movedSubtreeIds: new Set(["moved"]),
      targetKey: "s1__",
      findTaskById: (id) => byId.get(id) || null
    });
    const missingResult = getDesiredParentIdForDrop({
      dropBeforeTask: orphanChild,
      prevTask: null,
      movedTask: { id: "moved" },
      movedSubtreeIds: new Set(["moved"]),
      targetKey: "s1__",
      findTaskById: (id) => byId.get(id) || null
    });

    assert.strictEqual(externalResult, null);
    assert.strictEqual(missingResult, null);
  });

  it("skips moved ancestors when resolving parent from adjacent tasks", () => {
    const grandparent = { id: "grandparent", section: "s1", subsection: "" };
    const parent = {
      id: "parent",
      section: "s1",
      subsection: "",
      subtaskParentId: "grandparent"
    };
    const child = { id: "child", section: "s1", subsection: "", subtaskParentId: "parent" };
    const byId = new Map([
      [grandparent.id, grandparent],
      [parent.id, parent],
      [child.id, child]
    ]);
    const parentId = getDesiredParentIdForDrop({
      dropBeforeTask: child,
      prevTask: null,
      movedTask: parent,
      movedSubtreeIds: new Set(["parent", "child"]),
      targetKey: "s1__",
      findTaskById: (id) => byId.get(id) || null
    });

    assert.strictEqual(parentId, "grandparent");
  });

  it("finds the next task id when a future-start separator sits below the drop point", async () => {
    installTasksSortableDomStubs();
    const { getDropBeforeId } = await import("../src/ui/tasks/tasks-sortable.js");
    const draggedTask = new FakeSortableNode({ taskId: "task-1" });
    const addRow = new FakeSortableNode({ testSkedpal: "task-add-row" });
    const separator = new FakeSortableNode({ testSkedpal: "task-future-start-separator" });
    const futureTask = new FakeSortableNode({ taskId: "task-future-1" });

    draggedTask.nextElementSibling = addRow;
    addRow.nextElementSibling = separator;
    separator.nextElementSibling = futureTask;

    assert.strictEqual(getDropBeforeId(draggedTask), "task-future-1");
  });

  it("skips hidden collapsed descendants when finding the next drop task", async () => {
    installTasksSortableDomStubs();
    const { getDropBeforeId } = await import("../src/ui/tasks/tasks-sortable.js");
    const draggedParent = new FakeSortableNode({ taskId: "parent-1" });
    const hiddenChild = new FakeSortableNode({ taskId: "parent-2-child" });
    const nextParent = new FakeSortableNode({ taskId: "parent-3" });
    hiddenChild.hidden = true;

    draggedParent.nextElementSibling = hiddenChild;
    hiddenChild.nextElementSibling = nextParent;

    assert.strictEqual(getDropBeforeId(draggedParent), "parent-3");
  });

  it("skips temporarily hidden drag descendants when finding adjacent drop tasks", async () => {
    installTasksSortableDomStubs();
    const { TASK_DRAG_HIDDEN_CLASS } = await import("../src/ui/constants.js");
    const { findPreviousTaskId, getDropBeforeId } = await import(
      "../src/ui/tasks/tasks-sortable.js"
    );
    const previousParent = new FakeSortableNode({ taskId: "parent-1" });
    const draggedParent = new FakeSortableNode({ taskId: "parent-2" });
    const hiddenChild = new FakeSortableNode({ taskId: "parent-2-child" });
    const nextParent = new FakeSortableNode({ taskId: "parent-3" });
    hiddenChild.classList.add(TASK_DRAG_HIDDEN_CLASS);

    previousParent.nextElementSibling = draggedParent;
    draggedParent.previousElementSibling = previousParent;
    draggedParent.nextElementSibling = hiddenChild;
    hiddenChild.previousElementSibling = draggedParent;
    hiddenChild.nextElementSibling = nextParent;
    nextParent.previousElementSibling = hiddenChild;

    assert.strictEqual(getDropBeforeId(draggedParent), "parent-3");
    assert.strictEqual(findPreviousTaskId(nextParent), "parent-2");
  });

  it("skips hidden collapsed descendants when finding the previous drop task", async () => {
    installTasksSortableDomStubs();
    const { findPreviousTaskId } = await import("../src/ui/tasks/tasks-sortable.js");
    const previousParent = new FakeSortableNode({ taskId: "parent-1" });
    const hiddenChild = new FakeSortableNode({ taskId: "parent-1-child" });
    const draggedParent = new FakeSortableNode({ taskId: "parent-2" });
    hiddenChild.hidden = true;

    hiddenChild.previousElementSibling = previousParent;
    draggedParent.previousElementSibling = hiddenChild;

    assert.strictEqual(findPreviousTaskId(draggedParent), "parent-1");
  });

  it("ignores stale Sortable multi-drag items when the dragged task is not selected", async () => {
    installTasksSortableDomStubs();
    const { getMovedTaskIdsFromEvent } = await import("../src/ui/tasks/tasks-sortable.js");
    const originalSelection = state.taskSelectionIds;
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const staleSelected = new FakeSortableNode({ taskId: "stale-selected" });

    try {
      state.taskSelectionIds = new Set(["stale-selected"]);

      assert.deepStrictEqual(
        getMovedTaskIdsFromEvent({ item: dragged, items: [staleSelected, dragged] }, "dragged"),
        ["dragged"]
      );
    } finally {
      state.taskSelectionIds = originalSelection;
    }
  });

  it("clears existing task selection when dragging an unselected task", async () => {
    installTasksSortableDomStubs();
    const selectedClass = "sortable-selected";
    const selected = new FakeSortableNode({ taskId: "selected" });
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const originalSelection = state.taskSelectionIds;
    const originalAnchor = state.taskSelectionAnchorId;
    const originalTaskList = domRefs.taskList;

    try {
      state.taskSelectionIds = new Set(["selected"]);
      state.taskSelectionAnchorId = "selected";
      selected.classList.add(selectedClass);
      domRefs.taskList = { querySelectorAll: () => [selected, dragged] };
      const { clearTaskSelectionForUnselectedSortableDrag } = await import(
        "../src/ui/tasks/tasks-sortable.js"
      );

      assert.strictEqual(
        clearTaskSelectionForUnselectedSortableDrag({ item: dragged }),
        true
      );

      assert.deepStrictEqual([...state.taskSelectionIds], []);
      assert.strictEqual(state.taskSelectionAnchorId, "");
      assert.strictEqual(selected.classList.contains(selectedClass), false);
    } finally {
      state.taskSelectionIds = originalSelection;
      state.taskSelectionAnchorId = originalAnchor;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("keeps selection when dragging a selected task", async () => {
    installTasksSortableDomStubs();
    const selectedClass = "sortable-selected";
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const selectedPeer = new FakeSortableNode({ taskId: "selected-peer" });
    const originalSelection = state.taskSelectionIds;
    const originalAnchor = state.taskSelectionAnchorId;
    const originalTaskList = domRefs.taskList;

    try {
      state.taskSelectionIds = new Set(["dragged", "selected-peer"]);
      state.taskSelectionAnchorId = "dragged";
      dragged.classList.add(selectedClass);
      selectedPeer.classList.add(selectedClass);
      domRefs.taskList = { querySelectorAll: () => [dragged, selectedPeer] };
      const { clearTaskSelectionForUnselectedSortableDrag } = await import(
        "../src/ui/tasks/tasks-sortable.js"
      );

      assert.strictEqual(
        clearTaskSelectionForUnselectedSortableDrag({ item: dragged }),
        false
      );

      assert.deepStrictEqual([...state.taskSelectionIds], ["dragged", "selected-peer"]);
      assert.strictEqual(dragged.classList.contains(selectedClass), true);
      assert.strictEqual(selectedPeer.classList.contains(selectedClass), true);
    } finally {
      state.taskSelectionIds = originalSelection;
      state.taskSelectionAnchorId = originalAnchor;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("mirrors Sortable-selected cards on select", async () => {
    const selectedClass = "sortable-selected";
    const staleSelected = new FakeSortableNode({ taskId: "stale-selected" });
    const newlySelected = new FakeSortableNode({ taskId: "newly-selected" });
    const originalSelection = state.taskSelectionIds;
    const originalAnchor = state.taskSelectionAnchorId;
    const originalTaskList = domRefs.taskList;
    staleSelected.classList.add(selectedClass);
    newlySelected.classList.add(selectedClass);

    try {
      global.document = {
        addEventListener: () => {},
        removeEventListener: () => {},
        querySelectorAll: () => [staleSelected, newlySelected],
        querySelector: () => null,
        getElementById: () => null,
        createElement: () => ({ style: { cssText: "" } }),
        head: { appendChild: () => {} },
        activeElement: null
      };
      domRefs.taskList = {
        querySelectorAll: () => [staleSelected, newlySelected],
        focus: () => {}
      };
      state.taskSelectionIds = new Set(["stale-selected"]);
      state.taskSelectionAnchorId = "stale-selected";
      const { handleTaskSortableSelect } = await import("../src/ui/tasks/tasks-sortable.js");

      handleTaskSortableSelect({
        item: newlySelected,
        originalEvent: { shiftKey: false, ctrlKey: false, metaKey: false }
      });

      assert.strictEqual(staleSelected.classList.contains(selectedClass), true);
      assert.strictEqual(newlySelected.classList.contains(selectedClass), true);
      assert.deepStrictEqual([...state.taskSelectionIds], ["stale-selected", "newly-selected"]);
      assert.strictEqual(state.taskSelectionAnchorId, "stale-selected");
    } finally {
      state.taskSelectionIds = originalSelection;
      state.taskSelectionAnchorId = originalAnchor;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("preserves existing multi-selection when Sortable reselects a selected task", async () => {
    const selectedClass = "sortable-selected";
    const first = new FakeSortableNode({ taskId: "first" });
    const second = new FakeSortableNode({ taskId: "second" });
    const originalSelection = state.taskSelectionIds;
    const originalAnchor = state.taskSelectionAnchorId;
    const originalTaskList = domRefs.taskList;
    first.classList.add(selectedClass);
    second.classList.add(selectedClass);

    try {
      global.document = {
        addEventListener: () => {},
        removeEventListener: () => {},
        querySelectorAll: () => [first, second],
        querySelector: () => null,
        getElementById: () => null,
        createElement: () => ({ style: { cssText: "" } }),
        head: { appendChild: () => {} },
        activeElement: null
      };
      domRefs.taskList = {
        querySelectorAll: () => [first, second],
        focus: () => {}
      };
      state.taskSelectionIds = new Set(["first", "second"]);
      state.taskSelectionAnchorId = "first";
      const { handleTaskSortableSelect } = await import("../src/ui/tasks/tasks-sortable.js");

      handleTaskSortableSelect({
        item: second,
        originalEvent: { shiftKey: false, ctrlKey: false, metaKey: false }
      });

      assert.strictEqual(first.classList.contains(selectedClass), true);
      assert.strictEqual(second.classList.contains(selectedClass), true);
      assert.deepStrictEqual([...state.taskSelectionIds], ["first", "second"]);
      assert.strictEqual(state.taskSelectionAnchorId, "first");
    } finally {
      state.taskSelectionIds = originalSelection;
      state.taskSelectionAnchorId = originalAnchor;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("mirrors remaining Sortable-selected cards on deselect", async () => {
    const selectedClass = "sortable-selected";
    const staleSelected = new FakeSortableNode({ taskId: "stale-selected" });
    const clicked = new FakeSortableNode({ taskId: "clicked" });
    const originalSelection = state.taskSelectionIds;
    const originalAnchor = state.taskSelectionAnchorId;
    const originalTaskList = domRefs.taskList;
    clicked.classList.add(selectedClass);

    try {
      global.document = {
        addEventListener: () => {},
        removeEventListener: () => {},
        querySelectorAll: () => [staleSelected, clicked],
        querySelector: () => null,
        getElementById: () => null,
        createElement: () => ({ style: { cssText: "" } }),
        head: { appendChild: () => {} },
        activeElement: null
      };
      domRefs.taskList = {
        querySelectorAll: () => [staleSelected, clicked],
        focus: () => {}
      };
      state.taskSelectionIds = new Set(["stale-selected"]);
      state.taskSelectionAnchorId = "stale-selected";
      const { handleTaskSortableDeselect } = await import("../src/ui/tasks/tasks-sortable.js");

      handleTaskSortableDeselect({
        item: staleSelected,
        originalEvent: { shiftKey: false, ctrlKey: false, metaKey: false }
      });

      assert.strictEqual(staleSelected.classList.contains(selectedClass), false);
      assert.strictEqual(clicked.classList.contains(selectedClass), true);
      assert.deepStrictEqual([...state.taskSelectionIds], ["clicked"]);
      assert.strictEqual(state.taskSelectionAnchorId, "clicked");
    } finally {
      state.taskSelectionIds = originalSelection;
      state.taskSelectionAnchorId = originalAnchor;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("does not restore cards Sortable has already deselected", async () => {
    const selectedClass = "sortable-selected";
    const first = new FakeSortableNode({ taskId: "first" });
    const second = new FakeSortableNode({ taskId: "second" });
    const originalSelection = state.taskSelectionIds;
    const originalAnchor = state.taskSelectionAnchorId;
    const originalTaskList = domRefs.taskList;
    first.classList.add(selectedClass);

    try {
      global.document = {
        addEventListener: () => {},
        removeEventListener: () => {},
        querySelectorAll: () => [first, second],
        querySelector: () => null,
        getElementById: () => null,
        createElement: () => ({ style: { cssText: "" } }),
        head: { appendChild: () => {} },
        activeElement: null
      };
      domRefs.taskList = {
        querySelectorAll: () => [first, second],
        focus: () => {}
      };
      state.taskSelectionIds = new Set(["first", "second"]);
      state.taskSelectionAnchorId = "first";
      const { handleTaskSortableDeselect } = await import("../src/ui/tasks/tasks-sortable.js");

      handleTaskSortableDeselect({
        item: second,
        originalEvent: { shiftKey: false, ctrlKey: false, metaKey: false }
      });

      assert.strictEqual(first.classList.contains(selectedClass), true);
      assert.strictEqual(second.classList.contains(selectedClass), false);
      assert.deepStrictEqual([...state.taskSelectionIds], ["first"]);
      assert.strictEqual(state.taskSelectionAnchorId, "first");
    } finally {
      state.taskSelectionIds = originalSelection;
      state.taskSelectionAnchorId = originalAnchor;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("does not call Sortable deselect while mirroring selected cards", async () => {
    const selectedClass = "sortable-selected";
    const staleSelected = new FakeSortableNode({ taskId: "stale-selected" });
    const newlySelected = new FakeSortableNode({ taskId: "newly-selected" });
    const originalSelection = state.taskSelectionIds;
    const originalTaskList = domRefs.taskList;
    const { default: Sortable } = await import("../vendor/sortable.esm.js");
    const originalDeselect = Sortable.utils.deselect;
    let deselectCalls = 0;
    staleSelected.parentNode = {};
    staleSelected.classList.add(selectedClass);
    newlySelected.classList.add(selectedClass);
    Sortable.utils.deselect = () => {
      deselectCalls += 1;
    };

    try {
      global.document = {
        addEventListener: () => {},
        removeEventListener: () => {},
        querySelectorAll: () => [staleSelected, newlySelected],
        querySelector: () => null,
        getElementById: () => null,
        createElement: () => ({ style: { cssText: "" } }),
        head: { appendChild: () => {} },
        activeElement: null
      };
      domRefs.taskList = { querySelectorAll: () => [staleSelected, newlySelected] };
      state.taskSelectionIds = new Set(["stale-selected"]);
      const { handleTaskSortableSelect } = await import("../src/ui/tasks/tasks-sortable.js");

      handleTaskSortableSelect({
        item: newlySelected,
        originalEvent: { shiftKey: false, ctrlKey: false, metaKey: false }
      });

      assert.strictEqual(deselectCalls, 0);
      assert.strictEqual(staleSelected.classList.contains(selectedClass), true);
    } finally {
      Sortable.utils.deselect = originalDeselect;
      state.taskSelectionIds = originalSelection;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("handles Sortable selection when document querying is unavailable", async () => {
    const selected = new FakeSortableNode({ taskId: "selected" });
    const selectedClass = "sortable-selected";
    const originalDocument = global.document;
    const originalSelection = state.taskSelectionIds;
    const originalTaskList = domRefs.taskList;
    selected.classList.add(selectedClass);

    try {
      global.document = {};
      domRefs.taskList = { querySelectorAll: () => [selected] };
      state.taskSelectionIds = new Set();
      const { handleTaskSortableSelect } = await import("../src/ui/tasks/tasks-sortable.js");

      handleTaskSortableSelect({
        item: selected,
        originalEvent: { shiftKey: false, ctrlKey: false, metaKey: false }
      });

      assert.deepStrictEqual([...state.taskSelectionIds], ["selected"]);
    } finally {
      global.document = originalDocument;
      state.taskSelectionIds = originalSelection;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("selects task ranges for Shift Sortable selection gestures", async () => {
    const selectedClass = "sortable-selected";
    const first = new FakeSortableNode({ taskId: "first" });
    const middle = new FakeSortableNode({ taskId: "middle" });
    const last = new FakeSortableNode({ taskId: "last" });
    const originalSelection = state.taskSelectionIds;
    const originalAnchor = state.taskSelectionAnchorId;
    const originalTaskList = domRefs.taskList;
    first.classList.add(selectedClass);
    middle.classList.add(selectedClass);
    last.classList.add(selectedClass);

    try {
      global.document = {
        addEventListener: () => {},
        removeEventListener: () => {},
        querySelectorAll: () => [first, middle, last],
        querySelector: () => null,
        getElementById: () => null,
        createElement: () => ({ style: { cssText: "" } }),
        head: { appendChild: () => {} },
        activeElement: null
      };
      domRefs.taskList = {
        querySelectorAll: () => [first, middle, last],
        focus: () => {}
      };
      state.taskSelectionIds = new Set(["first"]);
      state.taskSelectionAnchorId = "first";
      const { handleTaskSortableSelect } = await import("../src/ui/tasks/tasks-sortable.js");

      handleTaskSortableSelect({
        item: last,
        originalEvent: { shiftKey: true, ctrlKey: false, metaKey: false }
      });

      assert.deepStrictEqual([...state.taskSelectionIds], ["first", "middle", "last"]);
      assert.strictEqual(first.classList.contains(selectedClass), true);
      assert.strictEqual(middle.classList.contains(selectedClass), true);
      assert.strictEqual(last.classList.contains(selectedClass), true);
    } finally {
      state.taskSelectionIds = originalSelection;
      state.taskSelectionAnchorId = originalAnchor;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("keeps Sortable selections intact for ctrl/meta multi-select gestures", async () => {
    const selectedClass = "sortable-selected";
    const staleSelected = new FakeSortableNode({ taskId: "stale-selected" });
    const newlySelected = new FakeSortableNode({ taskId: "newly-selected" });
    const originalSelection = state.taskSelectionIds;
    const originalTaskList = domRefs.taskList;
    staleSelected.classList.add(selectedClass);
    newlySelected.classList.add(selectedClass);

    try {
      global.document = {
        addEventListener: () => {},
        removeEventListener: () => {},
        querySelectorAll: () => [staleSelected, newlySelected],
        querySelector: () => null,
        getElementById: () => null,
        createElement: () => ({ style: { cssText: "" } }),
        head: { appendChild: () => {} },
        activeElement: null
      };
      domRefs.taskList = { querySelectorAll: () => [staleSelected, newlySelected] };
      state.taskSelectionIds = new Set(["stale-selected"]);
      const { handleTaskSortableSelect } = await import("../src/ui/tasks/tasks-sortable.js");

      handleTaskSortableSelect({
        item: newlySelected,
        originalEvent: { shiftKey: false, ctrlKey: true, metaKey: false }
      });

      assert.strictEqual(staleSelected.classList.contains(selectedClass), true);
      assert.deepStrictEqual([...state.taskSelectionIds], ["stale-selected", "newly-selected"]);
    } finally {
      state.taskSelectionIds = originalSelection;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("mirrors remaining selected task classes after Sortable drag end cleanup", async () => {
    const selectedClass = "sortable-selected";
    const first = new FakeSortableNode({ taskId: "first" });
    const second = new FakeSortableNode({ taskId: "second" });
    const originalSelection = state.taskSelectionIds;
    const originalTaskList = domRefs.taskList;
    const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
    let frameCallback = null;

    try {
      global.document = {
        addEventListener: () => {},
        removeEventListener: () => {},
        querySelectorAll: () => [],
        querySelector: () => null,
        getElementById: () => null,
        createElement: () => ({ style: { cssText: "" } }),
        head: { appendChild: () => {} },
        activeElement: null
      };
      domRefs.taskList = {
        querySelectorAll: () => [first, second],
        focus: () => {}
      };
      globalThis.requestAnimationFrame = (callback) => {
        frameCallback = callback;
        return 1;
      };
      state.taskSelectionIds = new Set(["first", "second"]);
      first.classList.add(selectedClass);
      second.classList.add(selectedClass);
      const { syncTaskSelectionAfterSortableEnd } = await import("../src/ui/tasks/tasks-sortable.js");

      syncTaskSelectionAfterSortableEnd();

      assert.strictEqual(first.classList.contains(selectedClass), true);
      assert.strictEqual(second.classList.contains(selectedClass), true);
      second.classList.remove(selectedClass);
      frameCallback();

      assert.strictEqual(first.classList.contains(selectedClass), true);
      assert.strictEqual(second.classList.contains(selectedClass), false);
      assert.deepStrictEqual([...state.taskSelectionIds], ["first"]);
    } finally {
      globalThis.requestAnimationFrame = originalRequestAnimationFrame;
      state.taskSelectionIds = originalSelection;
      domRefs.taskList = originalTaskList;
      installTasksSortableDomStubs();
    }
  });

  it("ignores Sortable select events without a task id", async () => {
    installTasksSortableDomStubs();
    const originalSelection = state.taskSelectionIds;

    try {
      state.taskSelectionIds = new Set(["existing"]);
      const { handleTaskSortableSelect } = await import("../src/ui/tasks/tasks-sortable.js");

      handleTaskSortableSelect({ item: new FakeSortableNode() });

      assert.deepStrictEqual([...state.taskSelectionIds], ["existing"]);
    } finally {
      state.taskSelectionIds = originalSelection;
    }
  });

  it("keeps intentional multi-drag items when the dragged task is selected", async () => {
    installTasksSortableDomStubs();
    const { getMovedTaskIdsFromEvent } = await import("../src/ui/tasks/tasks-sortable.js");
    const originalSelection = state.taskSelectionIds;
    const originalTaskList = domRefs.taskList;
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const selectedPeer = new FakeSortableNode({ taskId: "selected-peer" });

    try {
      state.taskSelectionIds = new Set(["dragged", "selected-peer"]);
      dragged.classList.add("sortable-selected");
      selectedPeer.classList.add("sortable-selected");
      domRefs.taskList = { querySelectorAll: () => [dragged, selectedPeer] };

      assert.deepStrictEqual(
        getMovedTaskIdsFromEvent({ item: dragged, items: [dragged, selectedPeer] }, "dragged"),
        ["dragged", "selected-peer"]
      );
    } finally {
      state.taskSelectionIds = originalSelection;
      domRefs.taskList = originalTaskList;
    }
  });

  it("closes bulk edit after a successful multi-task drag", async () => {
    installTasksSortableDomStubs();
    const { closeBulkEditAfterMultiTaskSort } = await import("../src/ui/tasks/tasks-sortable.js");
    const originalSelection = state.taskSelectionIds;
    const originalAnchor = state.taskSelectionAnchorId;
    const originalBulkEditActive = state.bulkEditActive;
    const originalBulkEditSelectionIds = state.bulkEditSelectionIds;
    const originalBulkEditCleanup = state.bulkEditCleanup;
    const originalTaskList = domRefs.taskList;
    const originalBulkEditBanner = domRefs.taskBulkEditBanner;
    const originalSelectionBanner = domRefs.taskSelectionBanner;
    const originalSelectionCount = domRefs.taskSelectionCount;
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const selectedPeer = new FakeSortableNode({ taskId: "selected-peer" });
    const cards = [dragged, selectedPeer];
    const banner = new FakeSortableNode();
    let cleanupCalled = false;

    try {
      state.taskSelectionIds = new Set(["dragged", "selected-peer"]);
      state.taskSelectionAnchorId = "selected-peer";
      state.bulkEditActive = true;
      state.bulkEditSelectionIds = ["dragged", "selected-peer"];
      state.bulkEditCleanup = () => {
        cleanupCalled = true;
      };
      dragged.classList.add("sortable-selected");
      selectedPeer.classList.add("sortable-selected");
      domRefs.taskList = {
        querySelectorAll: () => cards,
        focus: () => {}
      };
      domRefs.taskBulkEditBanner = banner;
      domRefs.taskSelectionBanner = null;
      domRefs.taskSelectionCount = null;
      dragged.classList.remove("sortable-selected");
      selectedPeer.classList.remove("sortable-selected");
      state.taskSelectionIds = new Set([]);
      domRefs.taskList.querySelectorAll = () => [];

      await closeBulkEditAfterMultiTaskSort(
        { item: dragged },
        { didMultiTaskSort: true }
      );

      assert.strictEqual(state.bulkEditActive, false);
      assert.deepStrictEqual([...state.taskSelectionIds], []);
      assert.deepStrictEqual(state.bulkEditSelectionIds, []);
      assert.strictEqual(cleanupCalled, true);
      assert.strictEqual(dragged.classList.contains("sortable-selected"), false);
      assert.strictEqual(selectedPeer.classList.contains("sortable-selected"), false);
      assert.strictEqual(banner.classList.contains("hidden"), true);
    } finally {
      state.taskSelectionIds = originalSelection;
      state.taskSelectionAnchorId = originalAnchor;
      state.bulkEditActive = originalBulkEditActive;
      state.bulkEditSelectionIds = originalBulkEditSelectionIds;
      state.bulkEditCleanup = originalBulkEditCleanup;
      domRefs.taskList = originalTaskList;
      domRefs.taskBulkEditBanner = originalBulkEditBanner;
      domRefs.taskSelectionBanner = originalSelectionBanner;
      domRefs.taskSelectionCount = originalSelectionCount;
      installTasksSortableDomStubs();
    }
  });

  it("closes bulk edit after multi-task drag even when the reorder result is stale", async () => {
    installTasksSortableDomStubs();
    const { closeBulkEditAfterMultiTaskSort } = await import("../src/ui/tasks/tasks-sortable.js");
    const originalSelection = state.taskSelectionIds;
    const originalBulkEditActive = state.bulkEditActive;
    const originalBulkEditSelectionIds = state.bulkEditSelectionIds;
    const originalBulkEditCleanup = state.bulkEditCleanup;
    const originalTaskList = domRefs.taskList;
    const originalBulkEditBanner = domRefs.taskBulkEditBanner;
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const banner = new FakeSortableNode();
    let cleanupCalled = false;

    try {
      state.taskSelectionIds = new Set(["dragged", "selected-peer"]);
      state.bulkEditActive = true;
      state.bulkEditSelectionIds = ["dragged", "selected-peer"];
      state.bulkEditCleanup = () => {
        cleanupCalled = true;
      };
      dragged.classList.remove("sortable-selected");
      domRefs.taskList = {
        querySelectorAll: () => [],
        focus: () => {}
      };
      domRefs.taskBulkEditBanner = banner;

      await closeBulkEditAfterMultiTaskSort(
        { item: dragged },
        { didMultiTaskSort: true }
      );

      assert.strictEqual(state.bulkEditActive, false);
      assert.deepStrictEqual([...state.taskSelectionIds], []);
      assert.deepStrictEqual(state.bulkEditSelectionIds, []);
      assert.strictEqual(cleanupCalled, true);
      assert.strictEqual(banner.classList.contains("hidden"), true);
    } finally {
      state.taskSelectionIds = originalSelection;
      state.bulkEditActive = originalBulkEditActive;
      state.bulkEditSelectionIds = originalBulkEditSelectionIds;
      state.bulkEditCleanup = originalBulkEditCleanup;
      domRefs.taskList = originalTaskList;
      domRefs.taskBulkEditBanner = originalBulkEditBanner;
      installTasksSortableDomStubs();
    }
  });

  it("detects task drops that moved the DOM without a persisted reorder", async () => {
    installTasksSortableDomStubs();
    const { didSortableEventMoveDom } = await import("../src/ui/tasks/tasks-sortable.js");
    const source = {};
    const target = {};

    assert.strictEqual(
      didSortableEventMoveDom({ from: source, to: target, oldIndex: 0, newIndex: 0 }),
      true
    );
    assert.strictEqual(
      didSortableEventMoveDom({ from: source, to: source, oldIndex: 0, newIndex: 2 }),
      true
    );
    assert.strictEqual(
      didSortableEventMoveDom({ from: source, to: source, oldIndex: 1, newIndex: 1 }),
      false
    );
  });

  it("skips persisting reorder when the pointer ends over the dragged task", async () => {
    installTasksSortableDomStubs();
    const { handleTaskSortEnd } = await import("../src/ui/tasks/tasks-sortable.js");
    const zone = new FakeSortableNode({ dropSection: "section-1" });
    const dragged = new FakeSortableNode({ taskId: "dragged" });

    assert.strictEqual(
      await handleTaskSortEnd(
        { item: dragged, from: new FakeSortableNode(), to: zone, oldIndex: 0, newIndex: 3 },
        { skipReorder: true }
      ),
      false
    );
  });


  it("scopes same-parent subtask reorders outside task zoom zones", async () => {
    installTasksSortableDomStubs();
    const { resolveScopedReorderParentId } = await import(
      "../src/ui/tasks/task-reorder-scoped.js"
    );
    const tasks = new Map([
      ["parent", { id: "parent", subtaskParentId: null }],
      ["child-a", { id: "child-a", subtaskParentId: "parent" }],
      ["child-b", { id: "child-b", subtaskParentId: "parent" }],
      ["root-p2", { id: "root-p2", subtaskParentId: null }]
    ]);
    const findTaskById = (id) => tasks.get(id) || null;

    assert.strictEqual(
      resolveScopedReorderParentId("", "parent", ["child-b"], findTaskById),
      "parent"
    );
    assert.strictEqual(
      resolveScopedReorderParentId("", "", ["root-p2"], findTaskById),
      undefined
    );
  });

  it("resolves zoom child drop metadata from the active zoom parent", async () => {
    installTasksSortableDomStubs();
    const { resolveTaskDropTargetMeta } = await import(
      "../src/ui/tasks/task-drop-target-meta.js"
    );
    const originalTasks = state.tasksCache;
    const originalZoomFilter = state.zoomFilter;
    const staleZoomZone = new FakeSortableNode({
      dropSection: "old-section",
      dropSubsection: "old-subsection",
      dropParent: "old-parent",
      testSkedpal: "task-zoom-zone"
    });
    const regularZone = new FakeSortableNode({
      dropSection: "old-section",
      dropSubsection: "old-subsection",
      dropParent: "old-parent"
    });

    try {
      state.tasksCache = [
        {
          id: "current-parent",
          section: "current-section",
          subsection: "current-subsection"
        }
      ];
      state.zoomFilter = { type: "task", taskId: "current-parent" };

      assert.deepStrictEqual(resolveTaskDropTargetMeta(staleZoomZone), {
        targetSection: "current-section",
        targetSubsection: "current-subsection",
        targetParent: "current-parent"
      });
      assert.deepStrictEqual(resolveTaskDropTargetMeta(regularZone), {
        targetSection: "old-section",
        targetSubsection: "old-subsection",
        targetParent: "old-parent"
      });
    } finally {
      state.tasksCache = originalTasks;
      state.zoomFilter = originalZoomFilter;
    }
  });

  it("removes only the temporary parent collapse after dragging a task subtree", async () => {
    installTasksSortableDomStubs();
    const { restoreTaskCollapseAfterDrag } = await import("../src/ui/tasks/tasks-sortable.js");
    const originalCollapsedTasks = state.collapsedTasks;
    const dragged = new FakeSortableNode({
      taskId: "parent",
      collapsedOnDrag: "1"
    });
    const untouched = new FakeSortableNode({ taskId: "already-collapsed" });

    try {
      state.collapsedTasks = new Set(["parent", "already-collapsed"]);

      assert.strictEqual(restoreTaskCollapseAfterDrag(dragged), true);
      assert.strictEqual(state.collapsedTasks.has("parent"), false);
      assert.strictEqual(state.collapsedTasks.has("already-collapsed"), true);
      assert.strictEqual(dragged.dataset.collapsedOnDrag, undefined);
      assert.strictEqual(restoreTaskCollapseAfterDrag(untouched), false);
    } finally {
      state.collapsedTasks = originalCollapsedTasks;
    }
  });

  it("suppresses and restores tooltips while dragging task cards", async () => {
    installTasksSortableDomStubs();
    const {
      restoreTaskDragTooltips,
      suppressTaskDragTooltips
    } = await import("../src/ui/tasks/task-drag-tooltips.js");
    const dragged = new FakeSortableNode({ taskId: "task-1" });
    const selected = new FakeSortableNode({ taskId: "task-2" });
    selected.setAttribute("data-skedpal-tooltip-ignore", "existing");

    suppressTaskDragTooltips({ item: dragged, items: [selected] });

    assert.strictEqual(dragged.getAttribute("data-skedpal-tooltip-ignore"), "true");
    assert.strictEqual(selected.getAttribute("data-skedpal-tooltip-ignore"), "true");

    restoreTaskDragTooltips();

    assert.strictEqual(dragged.getAttribute("data-skedpal-tooltip-ignore"), null);
    assert.strictEqual(selected.getAttribute("data-skedpal-tooltip-ignore"), "existing");
  });

  it("rejects unknown task drop zones and mixed-source task selections", async () => {
    installTasksSortableDomStubs();
    const {
      canPutTaskInZone,
      hasCompatibleDraggedTaskSources,
      isKnownTaskDropZone
    } = await import("../src/ui/tasks/tasks-sortable.js");
    const settings = {
      sections: [{ id: "section-1" }],
      subsections: { "section-1": [{ id: "sub-1" }] }
    };
    const validZone = new FakeSortableNode({
      dropSection: "section-1",
      dropSubsection: "sub-1"
    });
    const sectionZone = new FakeSortableNode({
      dropSection: "section-1",
      dropSubsection: ""
    });
    const rootZone = new FakeSortableNode({
      dropSection: "",
      dropSubsection: ""
    });
    const impossibleRootZone = new FakeSortableNode({
      dropSection: "",
      dropSubsection: "sub-1"
    });
    const invalidZone = new FakeSortableNode({
      dropSection: "section-1",
      dropSubsection: "missing-sub"
    });
    const tasks = [
      { id: "t1", section: "section-1", subsection: "sub-1" },
      { id: "t2", section: "section-2", subsection: "" }
    ];
    const originalSettings = state.settingsCache;
    const originalTasks = state.tasksCache;
    const originalSelection = state.taskSelectionIds;
    const originalTaskList = domRefs.taskList;
    const t1Node = new FakeSortableNode({ taskId: "t1" });
    const t2Node = new FakeSortableNode({ taskId: "t2" });

    try {
      state.settingsCache = settings;
      state.tasksCache = tasks;
      state.taskSelectionIds = new Set(["t1", "t2"]);
      t1Node.classList.add("sortable-selected");
      t2Node.classList.add("sortable-selected");
      domRefs.taskList = { querySelectorAll: () => [t1Node, t2Node] };

      assert.strictEqual(isKnownTaskDropZone({ el: validZone }, settings), true);
      assert.strictEqual(isKnownTaskDropZone(sectionZone, settings), true);
      assert.strictEqual(isKnownTaskDropZone(rootZone, settings), true);
      assert.strictEqual(isKnownTaskDropZone(impossibleRootZone, settings), false);
      assert.strictEqual(isKnownTaskDropZone(new FakeSortableNode({}), settings), false);
      assert.strictEqual(isKnownTaskDropZone(invalidZone, settings), false);
      assert.strictEqual(hasCompatibleDraggedTaskSources(["t1", "t2"], tasks), false);
      assert.strictEqual(hasCompatibleDraggedTaskSources([], tasks), true);
      assert.strictEqual(hasCompatibleDraggedTaskSources(["t1"], tasks), true);
      assert.strictEqual(
        canPutTaskInZone({ el: validZone }, null, t1Node),
        false
      );
      state.taskSelectionIds = new Set();
      t1Node.classList.remove("sortable-selected");
      t2Node.classList.remove("sortable-selected");
      assert.strictEqual(
        canPutTaskInZone({ el: validZone }, null, new FakeSortableNode({ taskId: "t1" })),
        true
      );
      assert.strictEqual(
        canPutTaskInZone({ el: invalidZone }, null, new FakeSortableNode({ taskId: "t1" })),
        false
      );
    } finally {
      state.settingsCache = originalSettings;
      state.tasksCache = originalTasks;
      state.taskSelectionIds = originalSelection;
      domRefs.taskList = originalTaskList;
    }
  });

  it("blocks Sortable swaps only while showing the task-body subtask preview", async () => {
    installTasksSortableDomStubs();
    const {
      destroyTaskSortables,
      handleTaskSortableDocumentDragOver,
      handleTaskSortableMove,
      syncTaskReorderDropPreviewForEnd,
      syncTaskSubtaskDropPreviewForEnd
    } = await import("../src/ui/tasks/tasks-sortable.js");
    const { clearTaskReorderDropPreview } = await import("../src/ui/tasks/task-reorder-drop-preview.js");
    const { clearTaskSubtaskDropPreview } = await import("../src/ui/tasks/task-subtask-drop-preview.js");
    const originalTasks = state.tasksCache;
    const originalSelection = state.taskSelectionIds;
    const originalDocument = global.document;
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const target = new FakeSortableNode({ taskId: "target" });
    const dragHandle = new FakeSortableNode({ taskDragHandle: "target" });
    const completeButton = new FakeSortableNode({ completeTask: "target" });
    const zone = new FakeSortableNode({ dropSection: "" });
    zone.children = [target];
    target.closest = (selector) => (selector === "[data-drop-section]" ? zone : null);
    target.setAttribute("data-test-skedpal", "task-card");
    target.getBoundingClientRect = () => ({ top: 20, height: 80, left: 100, width: 400 });
    dragHandle.setAttribute("data-test-skedpal", "task-drag-handle");
    dragHandle.closest = (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {return target;}
      if (selector.includes('[data-test-skedpal="task-drag-handle"]') || selector.includes("[data-task-drag-handle]")) {
        return dragHandle;
      }
      return null;
    };
    dragHandle.getBoundingClientRect = () => ({ top: 20, height: 80, left: 100, width: 32 });
    completeButton.setAttribute("data-test-skedpal", "task-complete-btn");
    completeButton.closest = (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {return target;}
      if (selector.includes('[data-test-skedpal="task-complete-btn"]') || selector.includes("[data-complete-task]")) {
        return completeButton;
      }
      return null;
    };
    completeButton.getBoundingClientRect = () => ({ top: 20, height: 80, left: 132, width: 32 });
    target.querySelector = (selector) => {
      if (
        selector.includes('[data-test-skedpal="task-drag-handle"]') ||
        selector.includes("[data-task-drag-handle]")
      ) {
        return dragHandle;
      }
      if (
        selector.includes('[data-test-skedpal="task-complete-btn"]') ||
        selector.includes("[data-complete-task]")
      ) {
        return completeButton;
      }
      return null;
    };

    try {
      state.tasksCache = [
        { id: "dragged", title: "Dragged" },
        { id: "target", title: "Target" }
      ];
      state.taskSelectionIds = new Set();

      const middleResult = handleTaskSortableMove(
        { dragged, related: target, to: zone },
        { clientX: 300, clientY: 60 }
      );

      assert.strictEqual(middleResult, false);
      assert.strictEqual(target.dataset.subtaskDropPreview, "true");
      assert.strictEqual(
        target.classList.contains("task-card-shell--subtask-drop-preview"),
        true
      );

      const edgeBodyResult = handleTaskSortableMove(
        { dragged, related: target, to: zone },
        { clientX: 300, clientY: 33 }
      );

      assert.strictEqual(edgeBodyResult, false);
      assert.strictEqual(target.dataset.subtaskDropPreview, "true");
      assert.strictEqual(
        target.classList.contains("task-card-shell--subtask-drop-preview"),
        true
      );
      assert.strictEqual(target.dataset.reorderDropPreview, undefined);
      assert.strictEqual(
        target.classList.contains("task-card-shell--reorder-drop-before"),
        false
      );

      const completeColumnResult = handleTaskSortableMove(
        { dragged, related: target, to: zone },
        { clientX: 150, clientY: 60 }
      );

      assert.strictEqual(completeColumnResult, true);
      assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
      assert.strictEqual(target.dataset.reorderDropPreview, undefined);
      assert.strictEqual(
        target.classList.contains("task-card-shell--reorder-drop-after"),
        false
      );

      const leftGapResult = handleTaskSortableMove(
        { dragged, related: target, to: zone },
        { clientX: 180, clientY: 60 }
      );

      assert.strictEqual(leftGapResult, true);
      assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
      assert.strictEqual(target.dataset.reorderDropPreview, undefined);
      assert.strictEqual(
        target.classList.contains("task-card-shell--reorder-drop-after"),
        false
      );

      const handleColumnResult = handleTaskSortableMove(
        { dragged, related: target, to: zone },
        { clientX: 120, clientY: 60 }
      );

      assert.strictEqual(handleColumnResult, true);
      assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
      assert.strictEqual(target.dataset.reorderDropPreview, undefined);
      assert.strictEqual(
        target.classList.contains("task-card-shell--reorder-drop-after"),
        false
      );

      global.document = {
        ...originalDocument,
        elementsFromPoint: () => [target]
      };

      handleTaskSortableDocumentDragOver({ clientX: 300, clientY: 60 });

      assert.strictEqual(target.dataset.subtaskDropPreview, "true");

      clearTaskSubtaskDropPreview();
      handleTaskSortableMove(
        { dragged, related: target, to: zone },
        { clientX: 120, clientY: 60 }
      );

      const syncedForEnd = syncTaskSubtaskDropPreviewForEnd({
        item: dragged,
        related: target,
        originalEvent: { clientX: 300, clientY: 60 }
      });

      assert.strictEqual(syncedForEnd, true);
      assert.strictEqual(target.dataset.subtaskDropPreview, "true");
      assert.strictEqual(syncTaskSubtaskDropPreviewForEnd({ item: dragged }), false);

      clearTaskSubtaskDropPreview();
      const reorderTarget = syncTaskReorderDropPreviewForEnd({
        item: dragged,
        related: target,
        to: zone,
        originalEvent: { clientX: 120, clientY: 33 }
      });

      assert.strictEqual(reorderTarget.dropBeforeId, "target");
      assert.deepStrictEqual(reorderTarget.targetOrderIds, ["target"]);
      assert.strictEqual(target.dataset.reorderDropPreview, "before");

      clearTaskReorderDropPreview();
      clearTaskSubtaskDropPreview();
      destroyTaskSortables();
      handleTaskSortableDocumentDragOver({ clientX: 300, clientY: 60 });
      assert.strictEqual(target.dataset.subtaskDropPreview, undefined);
    } finally {
      global.document = originalDocument;
      clearTaskReorderDropPreview();
      clearTaskSubtaskDropPreview();
      destroyTaskSortables();
      state.tasksCache = originalTasks;
      state.taskSelectionIds = originalSelection;
    }
  });

  it("uses Sortable DOM movement for task reorders instead of custom reorder targets", async () => {
    installTasksSortableDomStubs();
    const {
      destroyTaskSortables,
      handleTaskSortableMove,
      syncTaskDropPreviewsForEnd
    } = await import("../src/ui/tasks/tasks-sortable.js");
    const { clearTaskReorderDropPreview } = await import("../src/ui/tasks/task-reorder-drop-preview.js");
    const { clearTaskSubtaskDropPreview } = await import("../src/ui/tasks/task-subtask-drop-preview.js");
    const originalTasks = state.tasksCache;
    const originalSelection = state.taskSelectionIds;
    const originalDocument = global.document;
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const target = new FakeSortableNode({ taskId: "target" });
    const addRow = new FakeSortableNode({ addTaskRow: "true" });
    const zone = new FakeSortableNode({ dropSection: "section-1" });
    const outside = new FakeSortableNode();
    zone.children = [target, addRow];
    target.nextElementSibling = addRow;
    zone.closest = (selector) => (selector === "[data-drop-section]" ? zone : null);
    zone.getBoundingClientRect = () => ({ top: 20, bottom: 120, height: 100 });
    dragged.setAttribute("data-test-skedpal", "task-card");
    target.setAttribute("data-test-skedpal", "task-card");
    addRow.setAttribute("data-test-skedpal", "task-add-row");
    target.closest = (selector) => (selector === "[data-drop-section]" ? zone : null);
    dragged.closest = (selector) => (
      selector === '[data-test-skedpal="task-card"]' ? dragged : null
    );

    try {
      state.tasksCache = [
        { id: "dragged", title: "Dragged", section: "section-1", order: 1 },
        { id: "target", title: "Target", section: "section-1", order: 2 }
      ];
      state.taskSelectionIds = new Set();
      global.document = {
        ...originalDocument,
        elementsFromPoint: () => [outside],
        querySelectorAll: () => [addRow]
      };

      const moveResult = handleTaskSortableMove(
        { dragged, item: dragged, to: zone },
        { clientX: 100, clientY: 180, target: outside }
      );

      assert.strictEqual(moveResult, true);
      assert.strictEqual(addRow.dataset.reorderDropPreview, undefined);

      global.document = {
        ...originalDocument,
        elementsFromPoint: () => [dragged],
        querySelectorAll: () => [addRow]
      };
      const dropTargets = syncTaskDropPreviewsForEnd({
        item: dragged,
        to: zone,
        from: zone,
        oldIndex: 0,
        newIndex: 0,
        originalEvent: { clientX: 100, clientY: 180, target: dragged }
      });

      assert.strictEqual(dropTargets.skipReorder, true);
      assert.strictEqual(dropTargets.reorderDropTarget, null);
      assert.strictEqual(addRow.dataset.reorderDropPreview, undefined);
    } finally {
      global.document = originalDocument;
      clearTaskReorderDropPreview();
      clearTaskSubtaskDropPreview();
      destroyTaskSortables();
      state.tasksCache = originalTasks;
      state.taskSelectionIds = originalSelection;
    }
  });

  it("uses a before-first reorder target when Sortable reports no DOM movement at the top", async () => {
    installTasksSortableDomStubs();
    const {
      destroyTaskSortables,
      syncTaskDropPreviewsForEnd
    } = await import("../src/ui/tasks/tasks-sortable.js");
    const { clearTaskReorderDropPreview } = await import("../src/ui/tasks/task-reorder-drop-preview.js");
    const { clearTaskSubtaskDropPreview } = await import("../src/ui/tasks/task-subtask-drop-preview.js");
    const originalTasks = state.tasksCache;
    const originalSelection = state.taskSelectionIds;
    const originalDocument = global.document;
    const first = new FakeSortableNode({ taskId: "first" });
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const last = new FakeSortableNode({ taskId: "last" });
    const firstHandle = new FakeSortableNode({ taskDragHandle: "first" });
    const zone = new FakeSortableNode({ dropSection: "section-1" });
    zone.children = [first, dragged, last];
    first.nextElementSibling = dragged;
    dragged.previousElementSibling = first;
    dragged.nextElementSibling = last;
    last.previousElementSibling = dragged;
    first.setAttribute("data-test-skedpal", "task-card");
    dragged.setAttribute("data-test-skedpal", "task-card");
    last.setAttribute("data-test-skedpal", "task-card");
    first.getBoundingClientRect = () => ({ top: 20, height: 40, left: 100, width: 400 });
    firstHandle.getBoundingClientRect = () => ({ top: 20, height: 40, left: 100, width: 32 });
    first.closest = (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {return first;}
      return selector === "[data-drop-section]" ? zone : null;
    };
    dragged.closest = (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {return dragged;}
      return selector === "[data-drop-section]" ? zone : null;
    };
    last.closest = (selector) => {
      if (selector === '[data-test-skedpal="task-card"]') {return last;}
      return selector === "[data-drop-section]" ? zone : null;
    };
    first.querySelector = (selector) => (
      selector.includes('[data-test-skedpal="task-drag-handle"]') ||
      selector.includes("[data-task-drag-handle]")
        ? firstHandle
        : null
    );

    try {
      state.tasksCache = [
        { id: "first", title: "First", section: "section-1", order: 1 },
        { id: "dragged", title: "Dragged", section: "section-1", order: 2 },
        { id: "last", title: "Last", section: "section-1", order: 3 }
      ];
      state.taskSelectionIds = new Set();
      global.document = {
        ...originalDocument,
        elementsFromPoint: () => [dragged],
        querySelectorAll: () => []
      };

      const dropTargets = syncTaskDropPreviewsForEnd({
        item: dragged,
        dragged,
        related: first,
        to: zone,
        from: zone,
        oldIndex: 1,
        newIndex: 1,
        originalEvent: { clientX: 112, clientY: 30, target: dragged }
      });

      assert.strictEqual(dropTargets.skipReorder, false);
      assert.deepStrictEqual(dropTargets.reorderDropTarget, {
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
      clearTaskSubtaskDropPreview();
      destroyTaskSortables();
      state.tasksCache = originalTasks;
      state.taskSelectionIds = originalSelection;
    }
  });

  it("indents the active Sortable preview to the inferred nested drop depth", async () => {
    installTasksSortableDomStubs();
    const {
      destroyTaskSortables,
      handleTaskSortableMove
    } = await import("../src/ui/tasks/tasks-sortable.js");
    const { TASK_CHILD_INDENT_PX } = await import("../src/ui/constants.js");
    const originalTasks = state.tasksCache;
    const originalSelection = state.taskSelectionIds;
    const originalSplit = state.tasksCalendarSplit;
    const parent = new FakeSortableNode({ taskId: "parent" });
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const child = new FakeSortableNode({ taskId: "child" });
    const zone = new FakeSortableNode({ dropSection: "section-1" });
    zone.children = [parent, dragged, child];
    zone.closest = (selector) => (selector === "[data-drop-section]" ? zone : null);
    parent.nextElementSibling = dragged;
    dragged.previousElementSibling = parent;
    dragged.nextElementSibling = child;
    child.previousElementSibling = dragged;

    try {
      state.tasksCache = [
        { id: "parent", title: "Parent", section: "section-1", order: 1 },
        {
          id: "child",
          title: "Child",
          section: "section-1",
          order: 1.01,
          subtaskParentId: "parent"
        },
        { id: "dragged", title: "Dragged", section: "section-1", order: 2 }
      ];
      state.taskSelectionIds = new Set();
      state.tasksCalendarSplit = false;

      const moveResult = handleTaskSortableMove(
        { item: dragged, dragged, related: child, to: zone },
        { clientX: 100, clientY: 120 }
      );

      assert.strictEqual(moveResult, true);
      assert.strictEqual(dragged.style.marginLeft, `${TASK_CHILD_INDENT_PX}px`);

      destroyTaskSortables();

      assert.strictEqual(dragged.style.marginLeft, "");
    } finally {
      destroyTaskSortables();
      state.tasksCache = originalTasks;
      state.taskSelectionIds = originalSelection;
      state.tasksCalendarSplit = originalSplit;
    }
  });

  it("updates and restores Sortable preview indentation from related nested targets", async () => {
    const {
      getSortableEventItem,
      restoreTaskSortablePreviewMargin,
      updateTaskSortableIndentPreview
    } = await import("../src/ui/tasks/task-sortable-indent-preview.js");
    const { TASK_CHILD_SPLIT_INDENT_PX } = await import("../src/ui/constants.js");
    const originalTasks = state.tasksCache;
    const originalSelection = state.taskSelectionIds;
    const originalSplit = state.tasksCalendarSplit;
    const dragged = new FakeSortableNode({ taskId: "dragged" });
    const draggedChild = new FakeSortableNode({ taskId: "dragged-child" });
    const unexpected = new FakeSortableNode({ taskId: "unexpected" });
    const sibling = new FakeSortableNode({ taskId: "sibling" });
    const parent = new FakeSortableNode({ taskId: "parent" });
    const child = new FakeSortableNode({ taskId: "child" });
    const childTwo = new FakeSortableNode({ taskId: "child-two" });
    const orphanChild = new FakeSortableNode({ taskId: "orphan-child" });
    const externalChild = new FakeSortableNode({ taskId: "external-child" });
    const zone = new FakeSortableNode({ dropSection: "section-1" });
    const unknownZone = new FakeSortableNode({});
    zone.children = [parent, child];
    zone.closest = (selector) => (selector === "[data-drop-section]" ? zone : null);
    unknownZone.closest = () => null;
    dragged.style.marginLeft = "20px";

    try {
      state.tasksCache = [
        { id: "parent", title: "Parent", section: "section-1", order: 1 },
        {
          id: "child",
          title: "Child",
          section: "section-1",
          order: 1.01,
          subtaskParentId: "parent"
        },
        {
          id: "child-two",
          title: "Child two",
          section: "section-1",
          order: 1.02,
          subtaskParentId: "parent"
        },
        {
          id: "orphan-child",
          title: "Orphan child",
          section: "section-1",
          order: 1.03,
          subtaskParentId: "missing-parent"
        },
        {
          id: "external-parent",
          title: "External parent",
          section: "section-2",
          order: 1
        },
        {
          id: "external-child",
          title: "External child",
          section: "section-1",
          order: 1.04,
          subtaskParentId: "external-parent"
        },
        { id: "dragged", title: "Dragged", section: "section-1", order: 2 },
        {
          id: "dragged-child",
          title: "Dragged child",
          section: "section-1",
          order: 2.01,
          subtaskParentId: "dragged"
        },
        { id: "sibling", title: "Sibling", section: "section-1", order: 3 },
        { id: "unexpected", title: "Unexpected", section: "section-1", order: 4 }
      ];
      state.taskSelectionIds = new Set();
      state.tasksCalendarSplit = true;

      assert.strictEqual(getSortableEventItem({ dragged }), dragged);
      assert.strictEqual(getSortableEventItem({}), null);
      assert.strictEqual(updateTaskSortableIndentPreview({}), false);
      assert.strictEqual(updateTaskSortableIndentPreview({ item: dragged, to: unknownZone }), false);
      assert.strictEqual(
        updateTaskSortableIndentPreview({ item: dragged, related: child, to: zone }),
        true
      );
      assert.strictEqual(dragged.style.marginLeft, `${TASK_CHILD_SPLIT_INDENT_PX}px`);

      restoreTaskSortablePreviewMargin(dragged);
      restoreTaskSortablePreviewMargin(dragged);

      assert.strictEqual(dragged.style.marginLeft, "20px");

      zone.children = [parent, child, dragged, childTwo];
      parent.nextElementSibling = child;
      child.previousElementSibling = parent;
      child.nextElementSibling = dragged;
      dragged.previousElementSibling = child;
      dragged.nextElementSibling = childTwo;
      childTwo.previousElementSibling = dragged;
      assert.strictEqual(
        updateTaskSortableIndentPreview({
          item: dragged,
          related: childTwo,
          willInsertAfter: true,
          to: zone
        }),
        true
      );
      assert.strictEqual(dragged.style.marginLeft, `${TASK_CHILD_SPLIT_INDENT_PX}px`);

      restoreTaskSortablePreviewMargin(dragged);
      zone.children = [parent, orphanChild, dragged];
      parent.nextElementSibling = orphanChild;
      orphanChild.previousElementSibling = parent;
      orphanChild.nextElementSibling = dragged;
      dragged.previousElementSibling = orphanChild;
      dragged.nextElementSibling = null;
      assert.strictEqual(
        updateTaskSortableIndentPreview({
          item: dragged,
          related: orphanChild,
          to: zone
        }),
        true
      );
      assert.strictEqual(dragged.style.marginLeft, "");

      zone.children = [parent, externalChild, dragged];
      parent.nextElementSibling = externalChild;
      externalChild.previousElementSibling = parent;
      externalChild.nextElementSibling = dragged;
      dragged.previousElementSibling = externalChild;
      assert.strictEqual(
        updateTaskSortableIndentPreview({
          item: dragged,
          related: externalChild,
          to: zone
        }),
        true
      );
      assert.strictEqual(dragged.style.marginLeft, "");

      restoreTaskSortablePreviewMargin(dragged);
      assert.strictEqual(
        updateTaskSortableIndentPreview({
          item: dragged,
          related: parent,
          to: zone
        }),
        true
      );
      assert.strictEqual(dragged.style.marginLeft, "");

      state.taskSelectionIds = new Set(["dragged", "sibling"]);
      zone.children = [parent, dragged, sibling, child];
      parent.nextElementSibling = dragged;
      dragged.previousElementSibling = parent;
      dragged.nextElementSibling = sibling;
      sibling.previousElementSibling = dragged;
      sibling.nextElementSibling = child;
      child.previousElementSibling = sibling;

      assert.strictEqual(
        updateTaskSortableIndentPreview({
          item: dragged,
          items: [dragged, sibling],
          to: zone
        }),
        true
      );
      assert.strictEqual(dragged.style.marginLeft, `${TASK_CHILD_SPLIT_INDENT_PX}px`);

      state.taskSelectionIds = new Set(["dragged", "dragged-child"]);
      assert.strictEqual(
        updateTaskSortableIndentPreview({
          item: dragged,
          items: [dragged, draggedChild],
          to: zone
        }),
        true
      );

      state.taskSelectionIds = new Set();
      zone.children = [parent, unexpected, dragged];
      parent.nextElementSibling = unexpected;
      unexpected.previousElementSibling = parent;
      unexpected.nextElementSibling = dragged;
      dragged.previousElementSibling = unexpected;
      dragged.nextElementSibling = null;
      assert.strictEqual(
        updateTaskSortableIndentPreview({
          item: dragged,
          items: [unexpected],
          to: zone
        }),
        true
      );
    } finally {
      restoreTaskSortablePreviewMargin(dragged);
      state.tasksCache = originalTasks;
      state.taskSelectionIds = originalSelection;
      state.tasksCalendarSplit = originalSplit;
    }
  });

  it("resolves reorder drop context from preview targets or DOM movement", async () => {
    const {
      buildSortContext,
      getSortDropOrderContext
    } = await import("../src/ui/tasks/task-sort-drop-context.js");
    const item = new FakeSortableNode({ taskId: "moved" });
    const zone = new FakeSortableNode({
      dropSection: "section-1",
      dropSubsection: "subsection-1",
      dropParent: "parent-1"
    });
    zone.closest = (selector) => (selector === "[data-drop-section]" ? zone : null);

    assert.deepStrictEqual(
      buildSortContext({ item }, {
        targetSection: "section-2",
        targetSubsection: "subsection-2",
        targetParent: "parent-2"
      }),
      {
        movedTaskId: "moved",
        targetSection: "section-2",
        targetSubsection: "subsection-2",
        targetParent: "parent-2"
      }
    );
    assert.deepStrictEqual(
      buildSortContext({ item, to: zone, from: new FakeSortableNode(), oldIndex: 0, newIndex: 1 }),
      {
        movedTaskId: "moved",
        targetSection: "section-1",
        targetSubsection: "subsection-1",
        targetParent: "parent-1"
      }
    );
    assert.strictEqual(buildSortContext({ item, to: zone, from: zone, oldIndex: 0, newIndex: 0 }), null);
    assert.strictEqual(buildSortContext({ item: new FakeSortableNode(), to: zone }), null);
    assert.strictEqual(buildSortContext({ item, to: new FakeSortableNode() }), null);

    const previewOrder = getSortDropOrderContext({
      evt: { item },
      reorderDropTarget: { targetOrderIds: ["a", "b"], dropBeforeId: "b" },
      excludedDropScanIds: new Set(),
      getDropBeforeId: () => "unused",
      getTargetOrderIds: () => ["unused"],
      findPreviousTaskId: () => "unused"
    });

    assert.deepStrictEqual(previewOrder, {
      targetOrderIds: ["a", "b"],
      dropBeforeId: "b",
      prevTaskId: "a"
    });

    const appendOrder = getSortDropOrderContext({
      evt: { item },
      reorderDropTarget: { targetOrderIds: ["a"], dropBeforeId: null },
      excludedDropScanIds: new Set(),
      getDropBeforeId: () => "unused",
      getTargetOrderIds: () => ["unused"],
      findPreviousTaskId: () => "unused"
    });

    assert.strictEqual(appendOrder.prevTaskId, "a");
    assert.strictEqual(
      getSortDropOrderContext({
        evt: { item },
        reorderDropTarget: { targetOrderIds: [], dropBeforeId: null },
        excludedDropScanIds: new Set(),
        getDropBeforeId: () => "unused",
        getTargetOrderIds: () => ["unused"],
        findPreviousTaskId: () => "unused"
      }).prevTaskId,
      ""
    );
    assert.strictEqual(
      getSortDropOrderContext({
        evt: { item },
        reorderDropTarget: { targetOrderIds: ["b"], dropBeforeId: "b" },
        excludedDropScanIds: new Set(),
        getDropBeforeId: () => "unused",
        getTargetOrderIds: () => ["unused"],
        findPreviousTaskId: () => "unused"
      }).prevTaskId,
      ""
    );
    assert.strictEqual(
      getSortDropOrderContext({
        evt: { item },
        reorderDropTarget: { targetOrderIds: [""], dropBeforeId: null },
        excludedDropScanIds: new Set(),
        getDropBeforeId: () => "unused",
        getTargetOrderIds: () => ["unused"],
        findPreviousTaskId: () => "unused"
      }).prevTaskId,
      ""
    );
    assert.deepStrictEqual(
      getSortDropOrderContext({
        evt: { item },
        excludedDropScanIds: new Set(["x"]),
        getDropBeforeId: () => "c",
        getTargetOrderIds: () => ["a", "c"],
        findPreviousTaskId: () => "a"
      }),
      { targetOrderIds: ["a", "c"], dropBeforeId: "c", prevTaskId: "a" }
    );
  });

  it("restricts dragging to the task drag handle selector", () => {
    const source = fs.readFileSync(
      path.join(projectRoot, "src", "ui", "tasks", "tasks-sortable.js"),
      "utf8"
    );
    const sortableStylesSource = fs.readFileSync(
      path.join(projectRoot, "src", "ui", "sortable-styles.js"),
      "utf8"
    ).replace(/\r\n/g, "\n");

    assert.ok(source.includes('handle: "[data-task-drag-handle]"'));
    assert.ok(
      source.includes("TASK_NOTES_INTERACTION_SELECTOR")
    );
    assert.ok(
      source.includes('filter: `.${TASK_PLACEHOLDER_CLASS}, input, textarea, select, label, ${TASK_NOTES_INTERACTION_SELECTOR}`')
    );
    assert.ok(source.includes("put: canPutTaskInZone"));
    assert.ok(
      sortableStylesSource.includes(`.task-card-shell:focus,
.task-card-shell:focus-visible {
  outline: none;
}`)
    );
    assert.ok(
      sortableStylesSource.includes('border-radius: var(--radius-ui-sm);')
    );
    assert.ok(!sortableStylesSource.includes("TASK_SELECTED_CLASS"));
    const cssSource = fs.readFileSync(
      path.join(projectRoot, "styles", "tailwind.input.css"),
      "utf8"
    );
    const selectedRule = cssSource.match(/\.task-card-shell:is\(\.sortable-selected,[^\n]+:not\([^\n]+\{[^}]+\}/)?.[0] || "";
    assert.ok(selectedRule.includes("--task-card-selected-fill:var(--card-selection-fill)"));
    assert.ok(selectedRule.includes("background-color:var(--task-card-selected-fill)"));
    assert.ok(selectedRule.includes(".sortable-ghost,.sortable-chosen,.sortable-drag,:has(.task-title-row--editing)"));
    assert.doesNotMatch(selectedRule, /(?:border|box-shadow|outline):/);
    const subtaskPreviewRule = cssSource.match(/\.task-card-shell--subtask-drop-preview \[data-test-skedpal="task-card-surface"\]\{[^}]+\}/)?.[0] || "";
    assert.ok(!subtaskPreviewRule.includes("border:"));
    assert.ok(subtaskPreviewRule.includes("inset 0 0 0 var(--size-1px) var(--color-lime-200)"));
    assert.ok(subtaskPreviewRule.includes("inset 0 0 0 var(--size-2px) rgba(var(--color-lime-400-rgb),.86)"));
    assert.ok(!subtaskPreviewRule.includes("--color-lime-200-rgb"));
    assert.ok(!subtaskPreviewRule.includes("--color-lime-300-rgb"));
    assert.ok(!cssSource.includes(".task-card-shell--subtask-drop-preview::after"));
  });

  it("restores temporary drag collapse after reorder computation but before reload", () => {
    const source = fs.readFileSync(
      path.join(projectRoot, "src", "ui", "tasks", "tasks-sortable.js"),
      "utf8"
    );
    const computeIndex = source.indexOf("const { updates, changed } = buildTaskReorderUpdatePlan");
    const saveIndex = source.indexOf("async function saveTaskSortUpdates");
    const restoreIndex = source.indexOf("restoreTaskCollapseAfterDrag(evt.item);", saveIndex);
    const loadIndex = source.indexOf("await loadTasks();", restoreIndex);

    assert.ok(computeIndex >= 0);
    assert.ok(saveIndex >= 0);
    assert.ok(restoreIndex > saveIndex);
    assert.ok(loadIndex > restoreIndex);
    assert.ok(!source.includes("const collapsedOnDrag = restoreTaskCollapseAfterDrag(event.item);"));
    assert.ok(source.includes("await saveTaskSortUpdates(evt, updates, [targetTaskId]);"));
    assert.ok(source.includes("flashTaskDropSettle(movedTaskIds);"));
    assert.ok(source.includes("skipReorder"));
  });
});
