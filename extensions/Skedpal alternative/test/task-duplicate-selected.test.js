import assert from "assert";
import { describe, it } from "mocha";

import {
  duplicateTaskTrees,
  getSelectedRootIdsFromTaskIds
} from "../src/ui/tasks/task-duplicate-selected.js";

describe("task duplicate selected", () => {
  it("filters out descendants when parent ids are also selected", () => {
    const tasks = [
      { id: "parent", subtaskParentId: "" },
      { id: "child", subtaskParentId: "parent" },
      { id: "solo", subtaskParentId: "" }
    ];

    const rootIds = getSelectedRootIdsFromTaskIds(["parent", "child", "solo", "solo"], tasks);

    assert.deepStrictEqual(rootIds, ["parent", "solo"]);
  });

  it("handles empty selections and missing task collections", () => {
    assert.deepStrictEqual(getSelectedRootIdsFromTaskIds([], null), []);
    assert.deepStrictEqual(getSelectedRootIdsFromTaskIds(["task-1"], null), ["task-1"]);
  });

  it("walks ancestor chains past the immediate parent", () => {
    const tasks = [
      { id: "grand", subtaskParentId: "" },
      { id: "parent", subtaskParentId: "grand" },
      { id: "child", subtaskParentId: "parent" }
    ];

    const rootIds = getSelectedRootIdsFromTaskIds(["grand", "child"], tasks);

    assert.deepStrictEqual(rootIds, ["grand"]);
  });

  it("duplicates each selected root tree and reloads once", async () => {
    const savedIds = [];
    const autoSorted = [];
    let reloads = 0;
    const tasks = [
      { id: "task-1", section: "work", subsection: "now", subtaskParentId: "" },
      { id: "task-2", section: "work", subsection: "later", subtaskParentId: "" }
    ];

    const result = await duplicateTaskTrees(["task-1", "task-2"], tasks, {
      getTaskAndDescendants: (taskId, tasksCache) =>
        tasksCache.filter((task) => task.id === taskId),
      buildDuplicateTasks: (originals) =>
        originals.map((task) => ({
          ...task,
          id: `${task.id}-copy`
        })),
      saveTask: async (task) => {
        savedIds.push(task.id);
      },
      loadTasks: async () => {
        reloads += 1;
      },
      maybeAutoSortSubsectionOnAdd: async (section, subsection) => {
        autoSorted.push(`${section}/${subsection}`);
      }
    });

    assert.deepStrictEqual(result.rootIds, ["task-1", "task-2"]);
    assert.deepStrictEqual(savedIds, ["task-1-copy", "task-2-copy"]);
    assert.deepStrictEqual(autoSorted, ["work/now", "work/later"]);
    assert.strictEqual(reloads, 1);
  });

  it("does not auto-sort root siblings after duplicating selected subtasks", async () => {
    const savedIds = [];
    const autoSorted = [];
    let reloads = 0;
    const tasks = [
      { id: "child-1", section: "work", subsection: "now", subtaskParentId: "parent-1" },
      { id: "child-2", section: "work", subsection: "now", subtaskParentId: "parent-1" }
    ];

    const result = await duplicateTaskTrees(["child-1", "child-2"], tasks, {
      getTaskAndDescendants: (taskId, tasksCache) =>
        tasksCache.filter((task) => task.id === taskId),
      buildDuplicateTasks: (originals) =>
        originals.map((task) => ({
          ...task,
          id: `${task.id}-copy`
        })),
      saveTask: async (task) => {
        savedIds.push(task.id);
      },
      loadTasks: async () => {
        reloads += 1;
      },
      maybeAutoSortSubsectionOnAdd: async (section, subsection) => {
        autoSorted.push(`${section}/${subsection}`);
      }
    });

    assert.deepStrictEqual(result.rootIds, ["child-1", "child-2"]);
    assert.deepStrictEqual(savedIds, ["child-1-copy", "child-2-copy"]);
    assert.deepStrictEqual(autoSorted, []);
    assert.strictEqual(reloads, 1);
  });

  it("returns empty results when required persistence deps are missing", async () => {
    const result = await duplicateTaskTrees(["task-1"], [{ id: "task-1" }], {});

    assert.deepStrictEqual(result, { rootIds: [], duplicates: [] });
  });

  it("returns empty results when no root ids are available", async () => {
    const result = await duplicateTaskTrees([], [{ id: "task-1" }], {
      saveTask: async () => {},
      loadTasks: async () => {}
    });

    assert.deepStrictEqual(result, { rootIds: [], duplicates: [] });
  });

  it("skips roots that do not resolve to duplicate tasks", async () => {
    let reloads = 0;
    const result = await duplicateTaskTrees(["task-1", "task-2"], [{ id: "task-1" }, { id: "task-2" }], {
      getTaskAndDescendants: (taskId) => (taskId === "task-1" ? [] : [{ id: taskId, section: "", subsection: "" }]),
      buildDuplicateTasks: (originals) => (originals[0].id === "task-2" ? [] : originals),
      saveTask: async () => {},
      loadTasks: async () => {
        reloads += 1;
      }
    });

    assert.deepStrictEqual(result, { rootIds: [], duplicates: [] });
    assert.strictEqual(reloads, 0);
  });

  it("handles non-array task caches and blank duplicate containers", async () => {
    let autoSortedArgs = null;

    const result = await duplicateTaskTrees(["task-1"], null, {
      getTaskAndDescendants: () => [{ id: "task-1" }],
      buildDuplicateTasks: () => [{ id: "task-1-copy" }],
      saveTask: async () => {},
      loadTasks: async () => {},
      maybeAutoSortSubsectionOnAdd: async (section, subsection) => {
        autoSortedArgs = [section, subsection];
      }
    });

    assert.deepStrictEqual(result.rootIds, ["task-1"]);
    assert.deepStrictEqual(autoSortedArgs, ["", ""]);
  });
});
