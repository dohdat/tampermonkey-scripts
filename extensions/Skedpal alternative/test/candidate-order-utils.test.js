import assert from "assert";
import { describe, it } from "mocha";
import {
  applyCandidateHierarchyRank,
  buildCandidateHierarchyRank,
  compareCandidateOrder,
  sortCandidates
} from "../src/core/scheduler/candidate-order-utils.js";

function candidate(overrides = {}) {
  const baseDate = new Date(2026, 0, 5, 23, 59);
  return {
    id: "task",
    title: "Task",
    priority: 1,
    deadline: baseDate,
    startFrom: baseDate,
    section: "section-a",
    subsection: "sub-a",
    order: 1,
    repeat: { type: "none" },
    ...overrides
  };
}

describe("candidate order utils", () => {
  it("builds hierarchy ranks and applies them to candidates", () => {
    const hierarchyRank = buildCandidateHierarchyRank({
      sections: [{ id: "section-a" }],
      subsections: {
        "section-a": [
          { id: "parent", parentId: "" },
          { id: "sub-a", parentId: "parent" },
          { id: "sub-b", parentId: "parent" }
        ]
      }
    });

    assert.deepStrictEqual(
      applyCandidateHierarchyRank(candidate({ subsection: "sub-b" }), hierarchyRank),
      {
        ...candidate({ subsection: "sub-b" }),
        sectionOrderRank: 0,
        subsectionOrderRank: 2
      }
    );
    assert.strictEqual(applyCandidateHierarchyRank(null, hierarchyRank), null);
  });

  it("returns zero for identical candidate order inputs", () => {
    const task = candidate();
    assert.strictEqual(compareCandidateOrder(task, { ...task }), 0);
  });

  it("falls back to candidate ordering when sequential group indexes tie", () => {
    const cycle = new Date(2026, 0, 5);
    const sorted = sortCandidates(
      [
        candidate({ id: "b", title: "B", occurrenceCycleStart: cycle }),
        candidate({ id: "a", title: "A", occurrenceCycleStart: cycle })
      ],
      new Map([
        ["a", { groupId: "group", flatIndex: 1 }],
        ["b", { groupId: "group", flatIndex: 1 }]
      ])
    );

    assert.deepStrictEqual(sorted.map((entry) => entry.id), ["a", "b"]);
  });

  it("keeps every planned batch member adjacent across constrained work", () => {
    const plannedKeyByCandidateKey = new Map([
      ["batch-first-occurrence", "batch-plan"],
      ["batch-second-occurrence", "batch-plan"]
    ]);
    const constrainedOverride = { rules: [{ startTime: "09:00", endTime: "10:00" }] };
    const sorted = sortCandidates([
      candidate({
        id: "batch-first",
        occurrenceId: "batch-first-occurrence",
        priority: 5,
        scheduleGroupId: "batch",
        scheduleGroupMode: "same-day",
        timeMapOverrides: { "tm-1": constrainedOverride }
      }),
      candidate({
        id: "constrained-work",
        priority: 4,
        timeMapOverrides: { "tm-1": constrainedOverride }
      }),
      candidate({
        id: "batch-second",
        occurrenceId: "batch-second-occurrence",
        priority: 3,
        scheduleGroupId: "batch",
        scheduleGroupMode: "same-day"
      })
    ], new Map(), { scheduleGroupPlanKeyByCandidateKey: plannedKeyByCandidateKey });

    assert.deepStrictEqual(sorted.map((entry) => entry.id), [
      "batch-first",
      "batch-second",
      "constrained-work"
    ]);
  });
});
