import assert from "assert";
import { before, beforeEach, describe, it } from "mocha";

let getFavoriteGroups;
let getTaskCountForFavorite;
let normalizeFavoriteOrder;
let sortFavoriteItems;
let state;

function task(partial = {}) {
  return {
    id: "task",
    title: "Task",
    section: "s1",
    subsection: "",
    completed: false,
    ...partial
  };
}

describe("sections favorite groups", () => {
  before(async () => {
    global.document = {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    };
    ({
      getFavoriteGroups,
      getTaskCountForFavorite,
      normalizeFavoriteOrder,
      sortFavoriteItems
    } = await import("../src/ui/sections-favorite-groups.js"));
    ({ state } = await import("../src/ui/state/page-state.js"));
  });

  beforeEach(() => {
    state.settingsCache = {
      sections: [],
      subsections: {}
    };
    state.tasksCache = [];
  });

  it("returns no groups when no favorites are configured", () => {
    assert.deepStrictEqual(getFavoriteGroups(), []);
  });

  it("groups favorite tasks and ignores completed favorite tasks", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.tasksCache = [
      task({ id: "task-1", title: "Open", favorite: true, favoriteOrder: 2 }),
      task({ id: "task-2", title: "Done", favorite: true, completed: true })
    ];

    const groups = getFavoriteGroups();

    assert.strictEqual(groups.length, 1);
    assert.strictEqual(groups[0].label, "Work");
    assert.deepStrictEqual(groups[0].items.map((item) => item.taskId), ["task-1"]);
  });

  it("falls back to the no-section group for unsectioned favorite tasks", () => {
    state.tasksCache = [
      task({ id: "loose", title: "Loose", section: "", favorite: true, favoriteOrder: 1 })
    ];

    const groups = getFavoriteGroups();

    assert.strictEqual(groups[0].sectionId, "");
    assert.strictEqual(groups[0].label, "No section");
  });

  it("counts task, section, and subsection favorite tasks", () => {
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Parent" },
        { id: "sub2", name: "Child", parentId: "sub1" }
      ]
    };
    const tasks = [
      task({ id: "parent", subsection: "sub1" }),
      task({ id: "child", subsection: "sub2" }),
      task({ id: "subtask", subsection: "sub2", subtaskParentId: "child" })
    ];

    assert.strictEqual(getTaskCountForFavorite(null, tasks), 0);
    assert.strictEqual(getTaskCountForFavorite({ type: "task", taskId: "child" }, tasks), 1);
    assert.strictEqual(getTaskCountForFavorite({ type: "section", sectionId: "s1" }, tasks), 2);
    assert.strictEqual(
      getTaskCountForFavorite({ type: "subsection", sectionId: "s1", subsectionId: "sub1" }, tasks),
      2
    );
    assert.strictEqual(
      getTaskCountForFavorite({ type: "subsection", sectionId: "s1", subsectionId: "" }, tasks),
      0
    );
    assert.strictEqual(getTaskCountForFavorite({ type: "section", sectionId: "s1" }, null), 0);
  });

  it("filters favorite sections with only future-start tasks", () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    state.settingsCache.sections = [
      { id: "s1", name: "Future", favorite: true, favoriteOrder: 1 },
      { id: "s2", name: "Current", favorite: true, favoriteOrder: 2 }
    ];
    state.tasksCache = [
      task({ id: "future", section: "s1", startFrom: tomorrow.toISOString() }),
      task({ id: "current", section: "s2" })
    ];

    const groups = getFavoriteGroups();

    assert.deepStrictEqual(groups.map((group) => group.sectionId), ["s2"]);
  });

  it("sorts favorite items by order then label", () => {
    assert.strictEqual(normalizeFavoriteOrder(null), Number.MAX_SAFE_INTEGER);
    assert.deepStrictEqual(
      sortFavoriteItems([
        { label: "Beta", favoriteOrder: 2 },
        { label: "Alpha", favoriteOrder: 2 },
        { label: "First", favoriteOrder: 1 }
      ]).map((item) => item.label),
      ["First", "Alpha", "Beta"]
    );
  });

  it("keeps empty subsection favorites and untitled task favorites visible", () => {
    state.settingsCache.sections = [
      { id: "alpha", name: "Alpha" },
      { id: "beta", name: "Beta" }
    ];
    state.settingsCache.subsections = {
      alpha: null,
      beta: [{ id: "", favorite: true, showWhenEmptyInFavorites: true, favoriteOrder: 1 }]
    };
    state.tasksCache = [
      task({ id: "untitled", title: "", section: "alpha", favorite: true, favoriteOrder: 1 })
    ];

    const groups = getFavoriteGroups();

    assert.deepStrictEqual(groups.map((group) => group.label), ["Alpha", "Beta"]);
    assert.strictEqual(groups[0].items[0].label, "Untitled task");
    assert.strictEqual(groups[1].items[0].label, "Untitled subsection");
  });
});
