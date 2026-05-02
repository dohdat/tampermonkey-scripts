import "fake-indexeddb/auto.js";
import assert from "assert";
import { after, beforeEach, describe, it } from "mocha";
import fakeIndexedDbPkg from "fake-indexeddb";
import { parseLocalDateInput } from "../src/ui/utils.js";
import { createSequentialCrypto, restoreTestCrypto, setTestCrypto } from "./test-crypto.js";

const { indexedDB: fakeIndexedDB, IDBKeyRange: fakeIDBKeyRange } = fakeIndexedDbPkg;

globalThis.indexedDB ??= fakeIndexedDB;
globalThis.IDBKeyRange ??= fakeIDBKeyRange;

setTestCrypto(createSequentialCrypto());

const {
  computeTaskReorderUpdates,
  computeTaskReorderUpdatesForMultiple,
  computeSubsectionPrioritySortUpdates,
  ensureTaskIds,
  migrateSectionsAndTasks
} = await import("../src/ui/tasks/tasks.js");

function resetUuidCounter() {
  setTestCrypto(createSequentialCrypto());
}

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
});
