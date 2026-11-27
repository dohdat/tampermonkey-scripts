import assert from "assert";
import { describe, it } from "mocha";
import { getOccurrenceEntries, getUpcomingOccurrences } from "../src/core/scheduler/occurrences.js";
import {
  buildOrderedRepeatContext,
  filterOrderedRepeatEntries,
  resolveOrderedRepeatAnchor
} from "../src/core/scheduler/ordered-repeat-utils.js";

function buildRepeat() {
  return {
    type: "custom",
    unit: "week",
    interval: 1,
    weeklyDays: [1],
    weeklyMode: "all",
    weeklyAllCount: 1,
    end: { type: "never" },
    repeatSubtasksInOrder: true
  };
}

function buildTask(id, title, order, parentId = null) {
  return {
    id,
    title,
    order,
    subtaskParentId: parentId,
    repeat: buildRepeat(),
    repeatAnchor: "2026-01-05",
    deadline: "2026-01-05",
    durationMin: 30,
    minBlockMin: 30
  };
}

describe("ordered repeat utilities", () => {
  it("cycles parent subtasks by absolute occurrence order", () => {
    const parent = buildTask("parent", "Buy food", 1);
    const first = buildTask("first", "Que Huong", 1, "parent");
    const second = buildTask("second", "Sprouts", 2, "parent");
    const tasks = [parent, second, first];
    const now = new Date(2026, 0, 5, 8, 0, 0, 0);
    const horizonEnd = new Date(2026, 0, 31, 23, 59, 59, 999);
    const parentEntries = getOccurrenceEntries(parent, now, horizonEnd, tasks);
    const context = buildOrderedRepeatContext(tasks, new Map([[parent.id, parentEntries]]));
    const firstEntries = filterOrderedRepeatEntries(
      first,
      getOccurrenceEntries(first, now, horizonEnd),
      context
    );
    const secondEntries = filterOrderedRepeatEntries(
      second,
      getOccurrenceEntries(second, now, horizonEnd),
      context
    );

    assert.deepStrictEqual(
      firstEntries.map((entry) => entry.date.getDate()),
      [5, 19]
    );
    assert.deepStrictEqual(
      secondEntries.map((entry) => entry.date.getDate()),
      [12, 26]
    );

    const upcoming = getUpcomingOccurrences(first, now, 2, 31, tasks);
    assert.deepStrictEqual(upcoming.map((entry) => entry.date.getDate()), [5, 19]);
  });

  it("leaves repeats without ordered subtasks unchanged", () => {
    const task = buildTask("task", "Buy food", 1);
    task.repeat.repeatSubtasksInOrder = false;
    const entries = [{ date: new Date(2026, 0, 5), occurrenceIndex: 0 }];
    const context = buildOrderedRepeatContext([task], new Map());
    assert.strictEqual(filterOrderedRepeatEntries(task, entries, context), entries);
  });

  it("keeps an ordered child unchanged when its parent is not in the task list", () => {
    const child = buildTask("child", "Que Huong", 1, "missing-parent");
    const entries = [{ date: new Date(2026, 0, 5), occurrenceIndex: 0 }];
    const context = buildOrderedRepeatContext([child], new Map());
    assert.deepStrictEqual(filterOrderedRepeatEntries(child, entries, context), entries);
  });

  it("keeps malformed occurrence keys and falls back from an invalid anchor", () => {
    const parent = buildTask("parent", "Buy food", 1);
    const first = buildTask("first", "Que Huong", 1, "parent");
    const second = buildTask("second", "Sprouts", 2, "parent");
    const parentEntries = [{ date: "not-a-date", occurrenceIndex: 0 }];
    const context = buildOrderedRepeatContext(
      [parent, first, second],
      new Map([[parent.id, parentEntries]])
    );
    const entries = [
      { date: new Date(2026, 0, 5), occurrenceIndex: 0 },
      { date: "not-a-date", occurrenceIndex: 1 }
    ];

    assert.deepStrictEqual(
      filterOrderedRepeatEntries(first, entries, context),
      entries
    );
    assert.strictEqual(
      resolveOrderedRepeatAnchor({ repeatAnchor: "not-a-date" }, new Date(2026, 0, 5)).getTime(),
      new Date(2026, 0, 5).getTime()
    );
  });

  it("uses title order when subtask order values are unavailable", () => {
    const parent = buildTask("parent", "Buy food", 1);
    const later = buildTask("later", "B store", 1, "parent");
    const earlier = buildTask("earlier", "A store", 2, "parent");
    later.order = undefined;
    earlier.order = "not-a-number";
    const context = buildOrderedRepeatContext(
      [parent, later, earlier],
      new Map([[parent.id, [{ date: new Date(2026, 0, 5), occurrenceIndex: 0 }]]])
    );
    const entries = [{ date: new Date(2026, 0, 5), occurrenceIndex: 0 }];

    assert.deepStrictEqual(filterOrderedRepeatEntries(earlier, entries, context), entries);
    assert.deepStrictEqual(filterOrderedRepeatEntries(later, entries, context), []);
  });

  it("uses the parent occurrence dates when a child repeat anchor differs", () => {
    const parent = buildTask("parent", "Buy food", 1);
    const first = buildTask("first", "Que Huong", 1, "parent");
    const second = buildTask("second", "Sprouts", 2, "parent");
    first.repeatAnchor = "2026-01-12";
    second.repeatAnchor = "2026-01-19";
    const parentEntries = [
      { date: new Date(2026, 0, 5), occurrenceIndex: 0 },
      { date: new Date(2026, 0, 12), occurrenceIndex: 0 },
      { date: new Date(2026, 0, 19), occurrenceIndex: 0 }
    ];
    const context = buildOrderedRepeatContext(
      [parent, first, second],
      new Map([[parent.id, parentEntries]])
    );

    assert.deepStrictEqual(
      filterOrderedRepeatEntries(first, parentEntries, context).map((entry) => entry.date.getDate()),
      [5, 19]
    );
    assert.deepStrictEqual(
      filterOrderedRepeatEntries(second, parentEntries, context).map((entry) => entry.date.getDate()),
      [12]
    );
  });
});
