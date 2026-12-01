import "fake-indexeddb/auto.js";
import assert from "assert";
import { after, beforeEach, describe, it } from "mocha";
import fakeIndexedDbPkg from "fake-indexeddb";
import { getAllTasks } from "../src/data/db.js";
import { computeAdjacentTaskReorderPlan } from "../src/ui/tasks/task-reorder-scoped.js";
import { parseLocalDateInput, sortTasksByHierarchy } from "../src/ui/utils.js";
import { createSequentialCrypto, restoreTestCrypto, setTestCrypto } from "./test-crypto.js";

const { indexedDB: fakeIndexedDB, IDBKeyRange: fakeIDBKeyRange } = fakeIndexedDbPkg;

globalThis.indexedDB ??= fakeIndexedDB;
globalThis.IDBKeyRange ??= fakeIDBKeyRange;

setTestCrypto(createSequentialCrypto());

const {
  computeTaskReorderUpdates,
  computeTaskReorderUpdatesForMultiple,
  computeSubsectionPrioritySortUpdates,
  computeSubsectionTreePrioritySortUpdates,
  ensureTaskIds,
  migrateSectionsAndTasks
} = await import("../src/ui/tasks/tasks.js");

function resetUuidCounter() {
  setTestCrypto(createSequentialCrypto());
}

describe("adjacent task reorder", () => {
  function computeAdjacentTaskReorderUpdates(...args) {
    return computeAdjacentTaskReorderPlan(...args)?.updates || [];
  }

  function orderedIds(tasks, updates) {
    const byId = new Map(updates.map((task) => [task.id, task]));
    return sortTasksByHierarchy(tasks.map((task) => byId.get(task.id) || task)).map(({ id }) => id);
  }

  it("moves parents with their descendants and moves subtasks among siblings", () => {
    const tasks = [
      { id: "first", section: "section", order: 1 },
      { id: "child1", section: "section", order: 1, subtaskParentId: "first" },
      { id: "child2", section: "section", order: 2, subtaskParentId: "first" },
      { id: "second", section: "section", order: 2 }
    ];
    const down = computeAdjacentTaskReorderUpdates(tasks, "first", false);
    assert.deepStrictEqual(orderedIds(tasks, down), ["second", "first", "child1", "child2"]);
    assert.deepStrictEqual(down.map(({ id }) => id), ["second", "first"]);
    const up = computeAdjacentTaskReorderUpdates(tasks, "child2", true);
    assert.deepStrictEqual(orderedIds(tasks, up), ["first", "child2", "child1", "second"]);
    assert.ok(up.every((task) => task.subtaskParentId === "first"));
    assert.deepStrictEqual(computeAdjacentTaskReorderUpdates(tasks, "child2", false), []);
  });

  it("skips completed tasks and respects section, subsection, and future-start boundaries", () => {
    const tasks = [
      { id: "first", section: "s1", subsection: "sub1", order: 1 },
      { id: "done", section: "s1", subsection: "sub1", order: 2, completed: true },
      { id: "second", section: "s1", subsection: "sub1", order: 3 },
      { id: "futureParent", section: "s1", subsection: "sub1", order: 4 },
      { id: "futureChild", section: "s1", subsection: "sub1", order: 1,
        subtaskParentId: "futureParent", startFrom: "2100-01-01T00:00:00.000Z" },
      { id: "futureSibling", section: "s1", subsection: "sub1", order: 5, startFrom: "2100-01-01T00:00:00.000Z" },
      { id: "sub2", section: "s1", subsection: "sub2", order: 1 },
      { id: "s2", section: "s2", subsection: "sub1", order: 1 }
    ];
    assert.deepStrictEqual(computeAdjacentTaskReorderUpdates(tasks, "second", false), []);
    assert.deepStrictEqual(computeAdjacentTaskReorderUpdates(tasks, "futureParent", true), []);
    assert.deepStrictEqual(computeAdjacentTaskReorderUpdates(tasks, "sub2", true), []);
    assert.deepStrictEqual(computeAdjacentTaskReorderUpdates(tasks, "s2", false), []);
    assert.deepStrictEqual(computeAdjacentTaskReorderUpdates(tasks, "done", false), []);
    assert.deepStrictEqual(computeAdjacentTaskReorderUpdates(tasks, "missing", false), []);
    const up = computeAdjacentTaskReorderUpdates(tasks, "second", true);
    assert.deepStrictEqual(up.map(({ id, order }) => [id, order]), [["second", 1], ["first", 2], ["done", 3]]);
    const down = computeAdjacentTaskReorderUpdates(tasks, "futureParent", false);
    assert.deepStrictEqual(down.map(({ id, order }) => [id, order]), [["futureSibling", 4], ["futureParent", 5]]);
    const zoomed = computeAdjacentTaskReorderUpdates(tasks, "futureParent", true, { groupFutureStarts: false });
    assert.deepStrictEqual(zoomed.map(({ id, order }) => [id, order]), [["futureParent", 3], ["second", 4]]);
  });
});

describe("task reorder", () => {
  beforeEach(() => resetUuidCounter());
  after(() => restoreTestCrypto());
  it("reorders tasks across sections with subtasks", () => {
    const tasks = [
      { id: "p1", title: "Parent", section: "s1", subsection: "", order: 1 },
      { id: "c1", title: "Child", section: "s1", subsection: "", order: 1.01, subtaskParentId: "p1" },
      { id: "t2", title: "Other", section: "s1", subsection: "", order: 2 },
      { id: "t3", title: "Dest", section: "s2", subsection: "", order: 1 }
    ];

    const result = computeTaskReorderUpdates(tasks, "p1", "s2", "", "t3");
    assert.strictEqual(result.changed, true);
    const byId = new Map(result.updates.map((t) => [t.id, t]));
    assert.strictEqual(byId.get("t2").order, 1);
    assert.strictEqual(byId.get("p1").section, "s2");
    assert.strictEqual(byId.get("p1").order, 1);
    assert.strictEqual(byId.get("c1").order, 2);
    assert.strictEqual(byId.get("t3").order, 3);
  });

  it("reorders tasks within the same container", () => {
    const tasks = [
      { id: "t1", title: "First", section: "s1", subsection: "", order: 1 },
      { id: "t2", title: "Second", section: "s1", subsection: "", order: 2 },
      { id: "t3", title: "Third", section: "s1", subsection: "", order: 3 }
    ];

    const result = computeTaskReorderUpdates(tasks, "t3", "s1", "", "t1");
    const byId = new Map(result.updates.map((t) => [t.id, t]));
    assert.strictEqual(result.changed, true);
    assert.strictEqual(byId.get("t3").order, 1);
    assert.strictEqual(byId.get("t1").order, 2);
    assert.strictEqual(byId.get("t2").order, 3);
  });

  it("uses rendered DOM order for existing tasks when reordering after a stale cache order", () => {
    const tasks = [
      { id: "a", title: "A", section: "s1", subsection: "", order: 1 },
      { id: "b", title: "B", section: "s1", subsection: "", order: 2 },
      { id: "moved", title: "Moved", section: "s1", subsection: "", order: 3 }
    ];

    const result = computeTaskReorderUpdates(tasks, "moved", "s1", "", null, {
      targetOrderIds: ["b", "a", "moved"]
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(result.changed, true);
    assert.strictEqual(byId.get("b")?.order, 1);
    assert.strictEqual(byId.get("a")?.order, 2);
    assert.strictEqual(byId.has("moved"), false);
  });

  it("uses rendered target order when moving into another section", () => {
    const tasks = [
      { id: "moved", title: "Moved", section: "s1", subsection: "", order: 1 },
      { id: "a", title: "A", section: "s2", subsection: "", order: 1 },
      { id: "b", title: "B", section: "s2", subsection: "", order: 2 }
    ];

    const result = computeTaskReorderUpdates(tasks, "moved", "s2", "", null, {
      targetOrderIds: ["b", "a", "missing", "b", "moved"]
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(result.changed, true);
    assert.strictEqual(byId.get("b")?.order, 1);
    assert.strictEqual(byId.get("a")?.order, 2);
    assert.strictEqual(byId.get("moved")?.order, 3);
    assert.strictEqual(byId.get("moved")?.section, "s2");
  });

  it("scopes zoomed parent child reorders away from same-section root tasks", () => {
    const tasks = [
      { id: "above", title: "Above", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "parent", title: "Parent", section: "s1", subsection: "", order: 2, subtaskParentId: null },
      { id: "child-a", title: "Child A", section: "s1", subsection: "", order: 1, subtaskParentId: "parent" },
      { id: "child-b", title: "Child B", section: "s1", subsection: "", order: 2, subtaskParentId: "parent" },
      { id: "below", title: "Below", section: "s1", subsection: "", order: 3, subtaskParentId: null }
    ];

    const result = computeTaskReorderUpdates(tasks, "child-b", "s1", "", "child-a", {
      reorderParentId: "parent",
      targetOrderIds: ["parent", "child-b", "child-a"]
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(result.changed, true);
    assert.strictEqual(byId.has("above"), false);
    assert.strictEqual(byId.has("parent"), false);
    assert.strictEqual(byId.has("below"), false);
    assert.strictEqual(byId.get("child-b")?.order, 1);
    assert.strictEqual(byId.get("child-a")?.order, 2);
  });

  it("scopes zoomed parent multi-child reorders away from same-section root tasks", () => {
    const tasks = [
      { id: "above", title: "Above", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "parent", title: "Parent", section: "s1", subsection: "", order: 2, subtaskParentId: null },
      { id: "child-a", title: "Child A", section: "s1", subsection: "", order: 1, subtaskParentId: "parent" },
      { id: "child-b", title: "Child B", section: "s1", subsection: "", order: 2, subtaskParentId: "parent" },
      { id: "child-c", title: "Child C", section: "s1", subsection: "", order: 3, subtaskParentId: "parent" },
      { id: "below", title: "Below", section: "s1", subsection: "", order: 3, subtaskParentId: null }
    ];

    const result = computeTaskReorderUpdatesForMultiple(
      tasks,
      ["child-b", "child-c"],
      "s1",
      "",
      "child-a",
      {
        reorderParentId: "parent",
        targetOrderIds: ["parent", "child-b", "child-c", "child-a"]
      }
    );
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(result.changed, true);
    assert.strictEqual(byId.has("above"), false);
    assert.strictEqual(byId.has("parent"), false);
    assert.strictEqual(byId.has("below"), false);
    assert.strictEqual(byId.get("child-b")?.order, 1);
    assert.strictEqual(byId.get("child-c")?.order, 2);
    assert.strictEqual(byId.get("child-a")?.order, 3);
  });

  it("updates source and destination sibling orders for scoped parent changes", () => {
    const tasks = [
      { id: "parent-a", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "parent-b", section: "s1", subsection: "", order: 2, subtaskParentId: null },
      { id: "move", section: "s1", subsection: "", order: 1, subtaskParentId: "parent-a" },
      { id: "stay", section: "s1", subsection: "", order: 2, subtaskParentId: "parent-a" },
      { id: "dest", section: "s1", subsection: "", order: 1, subtaskParentId: "parent-b" }
    ];

    const result = computeTaskReorderUpdates(tasks, "move", "s1", "", "dest", {
      reorderParentId: "parent-b",
      targetOrderIds: ["parent-b", "move", "dest"]
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(byId.get("stay")?.order, 1);
    assert.strictEqual(byId.get("stay")?.subtaskParentId, "parent-a");
    assert.strictEqual(byId.get("move")?.order, 1);
    assert.strictEqual(byId.get("move")?.subtaskParentId, "parent-b");
    assert.strictEqual(byId.get("dest")?.order, 2);
  });

  it("appends scoped child reorders when there is no drop-before task", () => {
    const tasks = [
      { id: "parent", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "child-a", section: "s1", subsection: "", order: 1, subtaskParentId: "parent" },
      { id: "child-b", section: "s1", subsection: "", order: 2, subtaskParentId: "parent" }
    ];

    const result = computeTaskReorderUpdates(tasks, "child-a", "s1", "", null, {
      reorderParentId: "parent"
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(byId.get("child-b")?.order, 1);
    assert.strictEqual(byId.get("child-a")?.order, 2);
  });

  it("keeps the parent root order unchanged when appending a child before the next root", () => {
    const tasks = [
      { id: "above", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "parent", section: "s1", subsection: "", order: 2, subtaskParentId: null },
      { id: "child-a", section: "s1", subsection: "", order: 1, subtaskParentId: "parent" },
      { id: "child-b", section: "s1", subsection: "", order: 2, subtaskParentId: "parent" },
      { id: "next-root", section: "s1", subsection: "", order: 3, subtaskParentId: null }
    ];

    const result = computeTaskReorderUpdates(tasks, "child-a", "s1", "", null, {
      reorderParentId: "parent",
      targetOrderIds: ["parent", "child-b", "child-a", "next-root"]
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(result.changed, true);
    assert.strictEqual(byId.has("above"), false);
    assert.strictEqual(byId.has("parent"), false);
    assert.strictEqual(byId.has("next-root"), false);
    assert.strictEqual(byId.get("child-b")?.order, 1);
    assert.strictEqual(byId.get("child-a")?.order, 2);
  });

  it("ignores partial scoped DOM order from batched or virtualized child zones", () => {
    const tasks = [
      { id: "parent", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "child-a", section: "s1", subsection: "", order: 1, subtaskParentId: "parent" },
      { id: "child-b", section: "s1", subsection: "", order: 2, subtaskParentId: "parent" },
      { id: "child-c", section: "s1", subsection: "", order: 3, subtaskParentId: "parent" },
      { id: "child-d", section: "s1", subsection: "", order: 4, subtaskParentId: "parent" },
      { id: "below", section: "s1", subsection: "", order: 2, subtaskParentId: null }
    ];

    const result = computeTaskReorderUpdates(tasks, "child-d", "s1", "", "child-b", {
      reorderParentId: "parent",
      targetOrderIds: ["child-d", "child-b"]
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(result.changed, true);
    assert.strictEqual(byId.has("parent"), false);
    assert.strictEqual(byId.has("below"), false);
    assert.strictEqual(byId.get("child-a")?.order, undefined);
    assert.strictEqual(byId.get("child-d")?.order, 2);
    assert.strictEqual(byId.get("child-b")?.order, 3);
    assert.strictEqual(byId.get("child-c")?.order, 4);
  });

  it("supports scoped root reorders when parent id is empty", () => {
    const tasks = [
      { id: "a", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "b", section: "s1", subsection: "", order: 2, subtaskParentId: null }
    ];

    const result = computeTaskReorderUpdates(tasks, "b", "s1", "", "a", {
      reorderParentId: "",
      targetOrderIds: ["b", "a"]
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(byId.get("b")?.order, 1);
    assert.strictEqual(byId.get("b")?.subtaskParentId, null);
    assert.strictEqual(byId.get("a")?.order, 2);
  });

  it("returns unchanged when a scoped single moved id is missing", () => {
    const result = computeTaskReorderUpdates([], "missing", "s1", "", null, {
      reorderParentId: "parent"
    });
    assert.deepStrictEqual(result, { updates: [], changed: false });
  });

  it("ignores drop targets within moved subtree", () => {
    const tasks = [
      { id: "p1", title: "Parent", section: "s1", subsection: "", order: 1 },
      { id: "c1", title: "Child", section: "s1", subsection: "", order: 1.01, subtaskParentId: "p1" },
      { id: "t2", title: "Other", section: "s2", subsection: "", order: 1 }
    ];

    const result = computeTaskReorderUpdates(tasks, "p1", "s2", "", "c1");
    const byId = new Map(result.updates.map((t) => [t.id, t]));
    assert.strictEqual(byId.get("p1").order, 2);
    assert.strictEqual(byId.get("c1").order, 3);
  });

  it("ignores invalid moved task ids", () => {
    const tasks = [{ id: "t1", section: "s1", subsection: "", order: 1 }];
    const result = computeTaskReorderUpdates(tasks, "missing", "s1", "", null);
    assert.deepStrictEqual(result, { updates: [], changed: false });
  });

  it("appends moved block when drop target is invalid", () => {
    const tasks = [
      { id: "t1", title: "First", section: "s1", subsection: "", order: 1 },
      { id: "t2", title: "Second", section: "s1", subsection: "", order: 2 },
      { id: "t3", title: "Third", section: "s2", subsection: "", order: 1 }
    ];
    const result = computeTaskReorderUpdates(tasks, "t1", "s2", "", "missing");
    const byId = new Map(result.updates.map((task) => [task.id, task]));
    assert.strictEqual(byId.get("t2").order, 1);
    assert.strictEqual(byId.has("t3"), false);
    assert.strictEqual(byId.get("t1").order, 2);
  });

  it("ignores a self drop-before id when reordering one task", () => {
    const tasks = [
      { id: "t1", title: "First", section: "s1", subsection: "", order: 1 },
      { id: "t2", title: "Second", section: "s1", subsection: "", order: 2 }
    ];
    const result = computeTaskReorderUpdates(tasks, "t1", "s1", "", "t1");
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(byId.get("t2").order, 1);
    assert.strictEqual(byId.get("t1").order, 2);
  });

  it("ignores partial root DOM order from virtualized task zones", () => {
    const tasks = [
      { id: "a", title: "First", section: "s1", subsection: "", order: 1 },
      { id: "b", title: "Second", section: "s1", subsection: "", order: 2 },
      { id: "c", title: "Third", section: "s1", subsection: "", order: 3 },
      { id: "d", title: "Fourth", section: "s1", subsection: "", order: 4 }
    ];
    const result = computeTaskReorderUpdates(tasks, "d", "s1", "", "b", {
      targetOrderIds: ["d", "b"]
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(byId.has("a"), false);
    assert.strictEqual(byId.get("d")?.order, 2);
    assert.strictEqual(byId.get("b")?.order, 3);
    assert.strictEqual(byId.get("c")?.order, 4);
  });

  it("reorders multiple roots across sections", () => {
    const tasks = [
      { id: "root-a", title: "Root A", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "root-b", title: "Root B", section: "s1", subsection: "", order: 2, subtaskParentId: null },
      { id: "dest", title: "Destination", section: "s2", subsection: "", order: 1, subtaskParentId: null }
    ];

    const result = computeTaskReorderUpdatesForMultiple(tasks, ["root-a", "root-b"], "s2", "", "dest");
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(result.changed, true);
    assert.strictEqual(byId.get("root-a").section, "s2");
    assert.strictEqual(byId.get("root-a").order, 1);
    assert.strictEqual(byId.get("root-b").section, "s2");
    assert.strictEqual(byId.get("root-b").order, 2);
    assert.strictEqual(byId.get("dest").order, 3);
  });

  it("filters missing ids and selected descendants in multi-root reorders", () => {
    const tasks = [
      { id: "parent", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "child", section: "s1", subsection: "", order: 1, subtaskParentId: "parent" },
      { id: "other", section: "s1", subsection: "", order: 2, subtaskParentId: null }
    ];
    const result = computeTaskReorderUpdatesForMultiple(
      tasks,
      ["parent", "child", "missing"],
      "s1",
      "",
      null
    );
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(byId.get("other").order, 1);
    assert.strictEqual(byId.get("parent").order, 2);
    assert.strictEqual(byId.get("child").order, 3);
  });
});

describe("subsection priority sort", () => {
  it("sorts root tasks by priority without touching subtasks", () => {
    const tasks = [
      { id: "p1", title: "Parent", section: "s1", subsection: "sub1", order: 1, priority: 3 },
      {
        id: "c1",
        title: "Child",
        section: "s1",
        subsection: "sub1",
        order: 1.01,
        subtaskParentId: "p1",
        priority: 1
      },
      { id: "t2", title: "High", section: "s1", subsection: "sub1", order: 2, priority: 1 },
      { id: "t3", title: "Low", section: "s1", subsection: "sub1", order: 3, priority: 5 },
      { id: "t4", title: "Other", section: "s1", subsection: "sub2", order: 1, priority: 1 }
    ];

    const result = computeSubsectionPrioritySortUpdates(tasks, "s1", "sub1");
    const byId = new Map(result.updates.map((task) => [task.id, task]));
    assert.strictEqual(result.changed, true);
    assert.strictEqual(byId.get("t3").order, 1);
    assert.strictEqual(byId.get("p1").order, 2);
    assert.strictEqual(byId.get("t2").order, 3);
    assert.strictEqual(byId.has("c1"), false);
  });

  it("pushes tasks with startFrom not today to the bottom", () => {
    const formatLocalInput = (date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate()
      ).padStart(2, "0")}`;
    const today = new Date();
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const todayIso = parseLocalDateInput(formatLocalInput(today));
    const tomorrowIso = parseLocalDateInput(formatLocalInput(tomorrow));
    const tasks = [
      { id: "t1", title: "High", section: "s1", subsection: "sub1", order: 3, priority: 5 },
      {
        id: "t2",
        title: "Future",
        section: "s1",
        subsection: "sub1",
        order: 2,
        priority: 9,
        startFrom: tomorrowIso
      },
      {
        id: "t3",
        title: "Today",
        section: "s1",
        subsection: "sub1",
        order: 1,
        priority: 1,
        startFrom: todayIso
      }
    ];

    const result = computeSubsectionPrioritySortUpdates(tasks, "s1", "sub1");
    const byId = new Map(result.updates.map((task) => [task.id, task]));
    assert.strictEqual(byId.get("t1").order, 1);
    assert.strictEqual(byId.get("t3").order, 2);
    assert.strictEqual(byId.get("t2").order, 3);
  });

  it("does not push past startFrom tasks to the bottom", () => {
    const formatLocalInput = (date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate()
      ).padStart(2, "0")}`;
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const yesterdayIso = parseLocalDateInput(formatLocalInput(yesterday));
    const tasks = [
      {
        id: "t1",
        title: "High Past",
        section: "s1",
        subsection: "sub1",
        order: 2,
        priority: 5,
        startFrom: yesterdayIso
      },
      { id: "t2", title: "Low", section: "s1", subsection: "sub1", order: 1, priority: 1 }
    ];

    const result = computeSubsectionPrioritySortUpdates(tasks, "s1", "sub1");
    const byId = new Map(result.updates.map((task) => [task.id, task]));
    assert.strictEqual(byId.get("t1").order, 1);
    assert.strictEqual(byId.get("t2").order, 2);
  });

  it("supports strict priority sort when future startFrom bucketing is disabled", () => {
    const formatLocalInput = (date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate()
      ).padStart(2, "0")}`;
    const today = new Date();
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const tomorrowIso = parseLocalDateInput(formatLocalInput(tomorrow));
    const tasks = [
      {
        id: "t1",
        title: "High Future",
        section: "s1",
        subsection: "sub1",
        order: 2,
        priority: 5,
        startFrom: tomorrowIso
      },
      { id: "t2", title: "Low", section: "s1", subsection: "sub1", order: 1, priority: 1 }
    ];

    const result = computeSubsectionPrioritySortUpdates(tasks, "s1", "sub1", {
      deprioritizeFutureStartFrom: false
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));
    assert.strictEqual(byId.get("t1").order, 1);
    assert.strictEqual(byId.get("t2").order, 2);
  });

  it("returns unchanged when there are not enough root tasks", () => {
    const rows = computeSubsectionPrioritySortUpdates(
      [{ id: "single", section: "s1", subsection: "sub1", order: 1, priority: 1 }],
      "s1",
      "sub1"
    );
    assert.deepStrictEqual(rows, { updates: [], changed: false });
  });

  it("uses normalized priority, order, and title tie-breakers during subsection sorting", () => {
    const result = computeSubsectionPrioritySortUpdates(
      [
        {
          id: "beta",
          title: "Beta",
          section: "s1",
          subsection: "sub1",
          order: "bad",
          priority: "bad"
        },
        {
          id: "alpha",
          title: "Alpha",
          section: "s1",
          subsection: "sub1",
          order: "bad",
          priority: "bad"
        },
        {
          id: "gamma",
          title: "Gamma",
          section: "s1",
          subsection: "sub1",
          order: 1,
          priority: 1
        }
      ],
      "s1",
      "sub1",
      { deprioritizeFutureStartFrom: false }
    );
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(byId.get("alpha").order, 1);
    assert.strictEqual(byId.get("beta").order, 2);
    assert.strictEqual(byId.get("gamma").order, 3);
  });

  it("sorts a parent subsection and descendant subsections independently", () => {
    const subsections = [
      { id: "parent" },
      { id: "child-a", parentId: "parent" },
      { id: "child-b", parentId: "child-a" },
      { id: "sibling" }
    ];
    const tasks = [
      {
        id: "parent-low",
        title: "Parent low",
        section: "s1",
        subsection: "parent",
        order: 1,
        priority: 1
      },
      {
        id: "parent-high",
        title: "Parent high",
        section: "s1",
        subsection: "parent",
        order: 2,
        priority: 5
      },
      {
        id: "child-low",
        title: "Child low",
        section: "s1",
        subsection: "child-a",
        order: 1,
        priority: 1
      },
      {
        id: "child-high",
        title: "Child high",
        section: "s1",
        subsection: "child-a",
        order: 2,
        priority: 5
      },
      {
        id: "deep-low",
        title: "Deep low",
        section: "s1",
        subsection: "child-b",
        order: 1,
        priority: 1
      },
      {
        id: "deep-high",
        title: "Deep high",
        section: "s1",
        subsection: "child-b",
        order: 2,
        priority: 5
      },
      {
        id: "sibling-high",
        title: "Sibling high",
        section: "s1",
        subsection: "sibling",
        order: 2,
        priority: 5
      }
    ];

    const result = computeSubsectionTreePrioritySortUpdates(tasks, "s1", "parent", subsections);
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(result.changed, true);
    assert.strictEqual(byId.get("parent-high").order, 1);
    assert.strictEqual(byId.get("parent-low").order, 2);
    assert.strictEqual(byId.get("child-high").order, 1);
    assert.strictEqual(byId.get("child-low").order, 2);
    assert.strictEqual(byId.get("deep-high").order, 1);
    assert.strictEqual(byId.get("deep-low").order, 2);
    assert.strictEqual(byId.has("sibling-high"), false);
  });
});

describe("task defaults", () => {
  beforeEach(() => resetUuidCounter());
  it("assigns ids and default fields when missing", async () => {
    const tasks = [
      { title: "Untitled", section: "s1", subsection: "" },
      { id: "keep", title: "Has id", section: "s1", subsection: "", order: "2" }
    ];
    const normalized = await ensureTaskIds(tasks);
    assert.strictEqual(normalized[0].id, "uuid-1");
    assert.strictEqual(normalized[0].minBlockMin, 15);
    assert.strictEqual(normalized[0].subtaskParentId, null);
    assert.strictEqual(normalized[0].startFrom, null);
    assert.strictEqual(normalized[0].streakEnabled, false);
    assert.strictEqual(normalized[0].completed, false);
    assert.strictEqual(normalized[0].completedAt, null);
    assert.deepStrictEqual(normalized[0].completedOccurrences, []);
    assert.deepStrictEqual(normalized[0].repeat, { type: "none" });
    assert.strictEqual(normalized[0].scheduleStatus, "unscheduled");
    assert.strictEqual(normalized[0].order, 1);
    assert.strictEqual(normalized[1].order, 2);
  });

  it("assigns order when existing value is not numeric", async () => {
    const tasks = [
      { id: "bad-order", title: "Bad order", section: "s1", subsection: "", order: "abc" }
    ];
    const normalized = await ensureTaskIds(tasks);
    assert.strictEqual(normalized[0].order, 1);
  });

  it("normalizes root and child task orders in separate parent scopes", async () => {
    const tasks = [
      { id: "parent", title: "Parent", section: "s1", subsection: "sub1", order: 1 },
      {
        id: "child",
        title: "Child",
        section: "s1",
        subsection: "sub1",
        subtaskParentId: "parent",
        order: 1
      },
      { id: "next-root", title: "Next root", section: "s1", subsection: "sub1" },
      {
        id: "next-child",
        title: "Next child",
        section: "s1",
        subsection: "sub1",
        subtaskParentId: "parent"
      }
    ];

    const normalized = await ensureTaskIds(tasks);

    assert.strictEqual(normalized[0].order, 1);
    assert.strictEqual(normalized[1].order, 1);
    assert.strictEqual(normalized[2].order, 2);
    assert.strictEqual(normalized[3].order, 2);
  });

  it("preserves valid arrays and repeat objects while normalizing order numbers", async () => {
    const tasks = [
      {
        id: "keep-1",
        title: "Keep arrays",
        section: "s1",
        subsection: "",
        order: "3",
        reminders: [{ id: "r1", days: 1 }],
        completedOccurrences: ["2026-01-01"],
        streakEnabled: true,
        repeat: { type: "custom", unit: "week" },
        scheduleStatus: "scheduled"
      }
    ];
    const normalized = await ensureTaskIds(tasks);
    assert.strictEqual(normalized[0].order, 3);
    assert.deepStrictEqual(normalized[0].reminders, [{ id: "r1", days: 1 }]);
    assert.deepStrictEqual(normalized[0].completedOccurrences, ["2026-01-01"]);
    assert.strictEqual(normalized[0].streakEnabled, true);
    assert.deepStrictEqual(normalized[0].repeat, { type: "custom", unit: "week" });
    assert.strictEqual(normalized[0].scheduleStatus, "scheduled");
  });

  it("leaves already-normalized tasks unchanged", async () => {
    const tasks = [
      {
        id: "normalized-1",
        title: "Normalized",
        section: "s1",
        subsection: "",
        order: 1,
        minBlockMin: 15,
        subtaskParentId: null,
        startFrom: null,
        streakEnabled: false,
        completed: false,
        completedAt: null,
        completedOccurrences: [],
        reminders: [],
        repeat: { type: "none" },
        scheduleStatus: "unscheduled"
      }
    ];

    const normalized = await ensureTaskIds(tasks);

    assert.deepStrictEqual(normalized, tasks);
  });
});

describe("task migrations", () => {
  beforeEach(() => resetUuidCounter());
  it("migrates section and subsection names to ids", async () => {
    const tasks = [{ id: "t1", title: "Task", section: "Focus", subsection: "Deep" }];
    const settings = {
      sections: ["Focus"],
      subsections: { Focus: ["Deep"] }
    };
    const result = await migrateSectionsAndTasks(tasks, settings);
    const sectionId = result.settings.sections[0].id;
    const subsectionId = result.settings.subsections[sectionId][0].id;
    assert.strictEqual(result.tasks[0].section, sectionId);
    assert.strictEqual(result.tasks[0].subsection, subsectionId);
  });

  it("adds missing sections when task references unknown section", async () => {
    const tasks = [{ id: "t2", title: "Task", section: "NewSec", subsection: "" }];
    const settings = { sections: [], subsections: {} };
    const result = await migrateSectionsAndTasks(tasks, settings);
    const names = result.settings.sections.map((s) => s.name);
    assert.ok(names.includes("NewSec"));
  });

  it("assigns unsectioned tasks to the first configured section", async () => {
    const tasks = [{ id: "unsectioned-task", title: "Task", notes: "Keep my notes", section: "", subsection: "stale" }];
    const settings = { sections: [{ id: "s1", name: "Work" }, { id: "s2", name: "Personal" }] };
    const result = await migrateSectionsAndTasks(tasks, settings);
    const reassigned = { ...tasks[0], section: "s1", subsection: "" };
    assert.deepStrictEqual(result.tasks[0], reassigned);
    assert.deepStrictEqual((await getAllTasks()).find((task) => task.id === reassigned.id), reassigned);
  });

  it("keeps existing section and subsection ids", async () => {
    const tasks = [{ id: "t3", title: "Task", section: "s1", subsection: "sub1" }];
    const settings = {
      sections: [{ id: "s1", name: "Focus", favorite: true, favoriteOrder: 2 }],
      subsections: {
        s1: [{ id: "sub1", name: "Deep", favorite: true, favoriteOrder: 1, parentId: "" }]
      }
    };
    const result = await migrateSectionsAndTasks(tasks, settings);
    assert.strictEqual(result.tasks[0].section, "s1");
    assert.strictEqual(result.tasks[0].subsection, "sub1");
    assert.strictEqual(result.settings.sections[0].favoriteOrder, 2);
    assert.strictEqual(result.settings.subsections.s1[0].favoriteOrder, 1);
  });

  it("creates subsection ids from subsection names referenced by tasks", async () => {
    const tasks = [{ id: "t4", title: "Task", section: "s1", subsection: "Inbox" }];
    const settings = {
      sections: [{ id: "s1", name: "Work" }],
      subsections: { s1: [] }
    };
    const result = await migrateSectionsAndTasks(tasks, settings);
    assert.strictEqual(result.tasks[0].section, "s1");
    assert.ok(result.tasks[0].subsection);
    assert.strictEqual(result.settings.subsections.s1.length, 1);
    assert.strictEqual(result.settings.subsections.s1[0].name, "Inbox");
  });

  it("normalizes subsection entries from mixed raw subsection formats", async () => {
    const tasks = [{ id: "t6", title: "Task", section: "s1", subsection: "" }];
    const settings = {
      sections: [{ id: "s1", name: "Work" }],
      subsections: {
        s1: [
          { id: "sub1", name: "Named", favoriteOrder: "bad", template: { title: "Template" } },
          "String subsection",
          {}
        ]
      }
    };
    const result = await migrateSectionsAndTasks(tasks, settings);
    const list = result.settings.subsections.s1;
    assert.ok(list.find((sub) => sub.id === "sub1"));
    assert.ok(list.find((sub) => sub.name === "String subsection"));
    assert.ok(list.find((sub) => sub.name === "Untitled subsection"));
    const first = list.find((sub) => sub.id === "sub1");
    assert.strictEqual(first.favoriteOrder, null);
    assert.deepStrictEqual(first.template, { title: "Template" });
  });

  it("deduplicates repeated section and subsection ids during migration", async () => {
    const settings = {
      sections: [
        { id: "s1", name: "", favoriteOrder: "bad" },
        { id: "s1", name: "Duplicate" }
      ],
      subsections: {
        s1: [
          { id: "sub1", name: "First" },
          { id: "sub1", name: "Duplicate" }
        ],
        MissingSection: [{ id: "skip-me", name: "Skip me" }]
      }
    };

    const result = await migrateSectionsAndTasks([], settings);

    assert.strictEqual(result.settings.sections.length, 1);
    assert.strictEqual(result.settings.sections[0].name, "Untitled section");
    assert.strictEqual(result.settings.sections[0].favoriteOrder, null);
    assert.strictEqual(result.settings.subsections.s1.length, 1);
    assert.strictEqual(result.settings.subsections.s1[0].id, "sub1");
  });
});

describe("multi reorder", () => {
  it("ignores moved drop-before ids for multi-move operations", () => {
    const tasks = [
      { id: "t1", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "t2", section: "s1", subsection: "", order: 2, subtaskParentId: null },
      { id: "t3", section: "s1", subsection: "", order: 3, subtaskParentId: null },
      { id: "t4", section: "s1", subsection: "", order: 4, subtaskParentId: null }
    ];
    const result = computeTaskReorderUpdatesForMultiple(tasks, ["t2", "t3"], "s1", "", "t2");
    const byId = new Map(result.updates.map((task) => [task.id, task]));
    assert.strictEqual(byId.get("t4").order, 2);
    assert.strictEqual(byId.get("t2").order, 3);
    assert.strictEqual(byId.get("t3").order, 4);
  });

  it("returns unchanged when all moved ids are missing in multi-move", () => {
    const tasks = [{ id: "t1", section: "s1", subsection: "", order: 1, subtaskParentId: null }];
    const result = computeTaskReorderUpdatesForMultiple(tasks, ["missing"], "s1", "", null);
    assert.deepStrictEqual(result, { updates: [], changed: false });
  });

  it("returns unchanged when all scoped multi-move ids are missing", () => {
    const tasks = [{ id: "t1", section: "s1", subsection: "", order: 1, subtaskParentId: null }];
    const result = computeTaskReorderUpdatesForMultiple(tasks, ["missing"], "s1", "", null, {
      reorderParentId: "parent"
    });
    assert.deepStrictEqual(result, { updates: [], changed: false });
  });

  it("returns unchanged for empty scoped multi-move input", () => {
    const tasks = [{ id: "t1", section: "s1", subsection: "", order: 1, subtaskParentId: null }];
    const result = computeTaskReorderUpdatesForMultiple(tasks, [], "s1", "", null, {
      reorderParentId: "parent"
    });
    assert.deepStrictEqual(result, { updates: [], changed: false });
  });

  it("returns unchanged for mixed-source scoped multi-move roots", () => {
    const tasks = [
      { id: "a", section: "s1", subsection: "", order: 1, subtaskParentId: "parent" },
      { id: "b", section: "s2", subsection: "", order: 1, subtaskParentId: "parent" }
    ];
    const result = computeTaskReorderUpdatesForMultiple(tasks, ["a", "b"], "s1", "", null, {
      reorderParentId: "parent"
    });
    assert.deepStrictEqual(result, { updates: [], changed: false });
  });

  it("ignores selected descendants during scoped multi-move root detection", () => {
    const tasks = [
      { id: "parent", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "child-a", section: "s1", subsection: "", order: 1, subtaskParentId: "parent" },
      { id: "grandchild", section: "s1", subsection: "", order: 1, subtaskParentId: "child-a" },
      { id: "child-b", section: "s1", subsection: "", order: 2, subtaskParentId: "parent" }
    ];

    const result = computeTaskReorderUpdatesForMultiple(
      tasks,
      ["child-a", "grandchild"],
      "s1",
      "",
      null,
      { reorderParentId: "parent" }
    );
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(byId.get("child-b")?.order, 1);
    assert.strictEqual(byId.get("child-a")?.order, 2);
    assert.strictEqual(byId.has("grandchild"), false);
  });

  it("supports scoped root multi-reorders when parent id is empty", () => {
    const tasks = [
      { id: "a", section: "s1", subsection: "", order: 1, subtaskParentId: null },
      { id: "b", section: "s1", subsection: "", order: 2, subtaskParentId: null },
      { id: "c", section: "s1", subsection: "", order: 3, subtaskParentId: null }
    ];

    const result = computeTaskReorderUpdatesForMultiple(tasks, ["b", "c"], "s1", "", "a", {
      reorderParentId: "",
      targetOrderIds: ["b", "c", "a"]
    });
    const byId = new Map(result.updates.map((task) => [task.id, task]));

    assert.strictEqual(byId.get("b")?.order, 1);
    assert.strictEqual(byId.get("c")?.order, 2);
    assert.strictEqual(byId.get("a")?.order, 3);
  });
});
