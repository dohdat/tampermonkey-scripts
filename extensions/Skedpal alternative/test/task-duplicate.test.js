import assert from "assert";
import { after, beforeEach, describe, it } from "mocha";
import { createSequentialCrypto, restoreTestCrypto, setTestCrypto } from "./test-crypto.js";

setTestCrypto(createSequentialCrypto());

const { buildDuplicateTasks, saveDuplicatedTaskTree } = await import("../src/ui/tasks/task-duplicate.js");
const { getTaskAndDescendants } = await import("../src/ui/utils.js");

function resetUuidCounter() {
  setTestCrypto(createSequentialCrypto());
}

describe("task duplication", () => {
  beforeEach(() => resetUuidCounter());
  after(() => restoreTestCrypto());

  it("returns empty when no originals are provided", () => {
    assert.deepStrictEqual(buildDuplicateTasks(null, []), []);
    assert.deepStrictEqual(buildDuplicateTasks([], []), []);
  });

  it("skips completed children and reparents to the nearest kept ancestor", () => {
    const tasks = [
      { id: "p1", title: "Parent", section: "s1", subsection: "", order: 1, completed: false, streakPinned: true },
      {
        id: "c1",
        title: "Completed child",
        section: "s1",
        subsection: "",
        order: 1.01,
        subtaskParentId: "p1",
        completed: true
      },
      {
        id: "gc1",
        title: "Grandchild",
        section: "s1",
        subsection: "",
        order: 1.02,
        subtaskParentId: "c1",
        completed: false
      },
      {
        id: "c2",
        title: "Active child",
        section: "s1",
        subsection: "",
        order: 1.03,
        subtaskParentId: "p1",
        completed: false
      }
    ];
    const originals = getTaskAndDescendants("p1", tasks);
    const duplicates = buildDuplicateTasks(originals, tasks);
    assert.strictEqual(duplicates.length, 3);
    assert.ok(!duplicates.some((task) => task.title === "Completed child"));
    assert.ok(duplicates.every((task) => task.completed === false));
    const dupParent = duplicates.find((task) => task.title === "Parent");
    const dupGrandchild = duplicates.find((task) => task.title === "Grandchild");
    assert.ok(dupParent);
    assert.strictEqual(dupParent.streakPinned, false);
    assert.ok(dupGrandchild);
    assert.strictEqual(dupGrandchild.subtaskParentId, dupParent.id);
  });

  it("keeps the root parent id when duplicating a nested task", () => {
    const tasks = [
      { id: "parent", section: "s1", subsection: "", order: 1, completed: false },
      {
        id: "root",
        title: "Root",
        section: "s1",
        subsection: "",
        order: 2,
        subtaskParentId: "parent",
        completed: false
      }
    ];
    const duplicates = buildDuplicateTasks([tasks[1]], tasks);
    assert.strictEqual(duplicates.length, 1);
    assert.strictEqual(duplicates[0].subtaskParentId, "parent");
  });

  it("records a fresh creation time for duplicated tasks", () => {
    const tasks = [
      {
        id: "root",
        title: "Root",
        createdAt: "",
        order: 1,
        completed: false
      },
      {
        id: "child",
        title: "Child",
        createdAt: "2026-01-01T08:00:00.000Z",
        order: 1.01,
        subtaskParentId: "root",
        completed: false
      }
    ];
    const before = Date.now();
    const duplicates = buildDuplicateTasks(tasks, tasks);
    const after = Date.now();

    assert.strictEqual(duplicates.length, 2);
    assert.ok(duplicates.every((task) => task.createdAt));
    assert.ok(duplicates.every((task) => task.createdAt === duplicates[0].createdAt));
    assert.notStrictEqual(duplicates[1].createdAt, tasks[1].createdAt);
    const createdTime = Date.parse(duplicates[0].createdAt);
    assert.ok(createdTime >= before);
    assert.ok(createdTime <= after);
  });

  it("falls back to root mapping when parents are missing", () => {
    const tasks = [
      { id: "root", title: "Root", order: 1, completed: false },
      { id: "unrelated", title: "Loose", order: 2, completed: false }
    ];
    const duplicates = buildDuplicateTasks([tasks[0], tasks[1]], null);
    const dupRoot = duplicates.find((task) => task.title === "Root");
    const dupLoose = duplicates.find((task) => task.title === "Loose");
    assert.ok(dupRoot);
    assert.ok(dupLoose);
    assert.strictEqual(dupLoose.subtaskParentId, dupRoot.id);
    assert.strictEqual(dupLoose.section, "");
    assert.strictEqual(dupLoose.subsection, "");
  });

  it("auto sorts the duplicate subsection before reloading tasks", async () => {
    const tasks = [
      {
        id: "task-1",
        title: "Original",
        section: "s1",
        subsection: "sub1",
        order: 1,
        priority: 3,
        completed: false
      }
    ];
    const saved = [];
    const calls = [];

    const duplicates = await saveDuplicatedTaskTree("task-1", tasks, {
      saveTask: async (task) => {
        saved.push(task);
      },
      maybeAutoSortSubsectionOnAdd: async (sectionId, subsectionId) => {
        calls.push(`sort:${sectionId}:${subsectionId}`);
      },
      loadTasks: async () => {
        calls.push("load");
      }
    });

    assert.strictEqual(duplicates.length, 1);
    assert.strictEqual(saved.length, 1);
    assert.deepStrictEqual(calls, ["sort:s1:sub1", "load"]);
  });

  it("does not auto-sort root siblings after duplicating a subtask", async () => {
    const tasks = [
      {
        id: "task-1",
        title: "Nested original",
        section: "s1",
        subsection: "sub1",
        order: 1,
        subtaskParentId: "parent-1",
        completed: false
      }
    ];
    const calls = [];

    const duplicates = await saveDuplicatedTaskTree("task-1", tasks, {
      saveTask: async () => {
        calls.push("save");
      },
      maybeAutoSortSubsectionOnAdd: async () => {
        calls.push("sort");
      },
      loadTasks: async () => {
        calls.push("load");
      }
    });

    assert.strictEqual(duplicates.length, 1);
    assert.strictEqual(duplicates[0].subtaskParentId, "parent-1");
    assert.deepStrictEqual(calls, ["save", "load"]);
  });

  it("skips duplicate work when the task is missing", async () => {
    const calls = [];
    const duplicates = await saveDuplicatedTaskTree("missing", [], {
      saveTask: async () => {
        calls.push("save");
      },
      maybeAutoSortSubsectionOnAdd: async () => {
        calls.push("sort");
      },
      loadTasks: async () => {
        calls.push("load");
      }
    });

    assert.deepStrictEqual(duplicates, []);
    assert.deepStrictEqual(calls, []);
  });

  it("skips duplicate work when save or reload handlers are unavailable", async () => {
    const tasks = [
      { id: "task-1", title: "Original", section: "s1", subsection: "sub1", order: 1, completed: false }
    ];

    const missingSave = await saveDuplicatedTaskTree("task-1", tasks, {
      loadTasks: async () => {}
    });
    const missingLoad = await saveDuplicatedTaskTree("task-1", tasks, {
      saveTask: async () => {}
    });

    assert.deepStrictEqual(missingSave, []);
    assert.deepStrictEqual(missingLoad, []);
  });

  it("reloads duplicates when auto-sort is unavailable", async () => {
    const tasks = [
      { id: "task-1", title: "Original", section: "", subsection: "", order: 1, completed: false }
    ];
    const calls = [];

    const duplicates = await saveDuplicatedTaskTree("task-1", tasks, {
      saveTask: async () => {
        calls.push("save");
      },
      loadTasks: async () => {
        calls.push("load");
      }
    });

    assert.strictEqual(duplicates.length, 1);
    assert.deepStrictEqual(calls, ["save", "load"]);
  });

  it("skips duplicate work when duplicate generation returns nothing", async () => {
    const tasks = [
      { id: "task-1", title: "Original", section: "s1", subsection: "sub1", order: 1, completed: false }
    ];
    const calls = [];

    const duplicates = await saveDuplicatedTaskTree("task-1", tasks, {
      getTaskAndDescendants: () => tasks,
      buildDuplicateTasks: () => [],
      saveTask: async () => {
        calls.push("save");
      },
      loadTasks: async () => {
        calls.push("load");
      }
    });

    assert.deepStrictEqual(duplicates, []);
    assert.deepStrictEqual(calls, []);
  });
});
