import assert from "assert";
import {
  buildSequentialFutureBlockedReasonMap,
  buildSequentialSingleFutureBlockedTaskMap,
  buildSequentialSingleNextChildMap,
  isSequentialSingleBlocked
} from "../src/ui/report-sequential.js";

describe("report sequential helpers", () => {
  it("handles missing task lists without marking sequential blockers", () => {
    const nextChildByParent = buildSequentialSingleNextChildMap(null);
    const reasonById = buildSequentialFutureBlockedReasonMap(null);
    const legacyBlockedById = buildSequentialSingleFutureBlockedTaskMap(null);

    assert.strictEqual(nextChildByParent.size, 0);
    assert.strictEqual(reasonById.size, 0);
    assert.strictEqual(legacyBlockedById.size, 0);
    assert.strictEqual(isSequentialSingleBlocked(null, null), false);
  });

  it("falls back to sibling order when a repeating child has no valid next occurrence", () => {
    const now = new Date(2026, 3, 11, 12, 0, 0, 0);
    const tasks = [
      {
        id: "parent",
        subtaskScheduleMode: "sequential-single"
      },
      {
        id: "child-repeat-ended",
        subtaskParentId: "parent",
        order: 1,
        repeatAnchor: new Date(2026, 3, 1, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 1,
          end: { type: "on", date: "2026-04-05T00:00:00.000Z" }
        }
      },
      {
        id: "child-later",
        subtaskParentId: "parent",
        order: 2
      }
    ];

    const nextChildByParent = buildSequentialSingleNextChildMap(tasks, now);

    assert.strictEqual(nextChildByParent.get("parent"), "child-repeat-ended");
    assert.strictEqual(
      isSequentialSingleBlocked(tasks[2], nextChildByParent),
      true
    );
  });

  it("falls back to source index when sibling order and next occurrence are tied", () => {
    const nextChildByParent = buildSequentialSingleNextChildMap([
      { id: "parent", subtaskScheduleMode: "sequential-single" },
      { id: "child-b", subtaskParentId: "parent" },
      { id: "child-a", subtaskParentId: "parent" }
    ]);

    assert.strictEqual(nextChildByParent.get("parent"), "child-b");
    assert.strictEqual(
      isSequentialSingleBlocked({ id: "child-a", subtaskParentId: "parent" }, nextChildByParent),
      true
    );
  });

  it("marks descendants waiting behind a future-start sequential-single child", () => {
    const tasks = [
      { id: "interview-parent", subtaskScheduleMode: "sequential-single" },
      {
        id: "check-date",
        subtaskParentId: "interview-parent",
        scheduleStatus: "scheduled",
        scheduledStart: "2026-05-05T14:00:00.000Z",
        startFrom: "2026-05-05T00:00:00.000Z",
        order: 1
      },
      {
        id: "prep-parent",
        subtaskParentId: "interview-parent",
        scheduleStatus: "unscheduled",
        order: 2
      },
      {
        id: "prep-child",
        subtaskParentId: "prep-parent",
        scheduleStatus: "unscheduled",
        order: 1
      }
    ];

    const blockedById = buildSequentialSingleFutureBlockedTaskMap(
      tasks,
      new Date("2026-04-29T12:00:00.000Z")
    );

    assert.strictEqual(blockedById.get("check-date"), undefined);
    assert.strictEqual(blockedById.get("prep-parent"), true);
    assert.strictEqual(blockedById.get("prep-child"), true);
  });

  it("does not mark descendants behind an available sequential-single child", () => {
    const tasks = [
      { id: "interview-parent", subtaskScheduleMode: "sequential-single" },
      {
        id: "check-date",
        subtaskParentId: "interview-parent",
        scheduleStatus: "unscheduled",
        order: 1
      },
      {
        id: "prep-parent",
        subtaskParentId: "interview-parent",
        scheduleStatus: "unscheduled",
        order: 2
      }
    ];

    const blockedById = buildSequentialSingleFutureBlockedTaskMap(
      tasks,
      new Date("2026-04-29T12:00:00.000Z")
    );

    assert.strictEqual(blockedById.get("prep-parent"), undefined);
  });

  it("marks regular sequential siblings behind an earlier future-start sibling", () => {
    const tasks = [
      { id: "interview-parent", subtaskScheduleMode: "sequential" },
      {
        id: "check-date",
        title: "Check with Sofi to confirm interview date",
        subtaskParentId: "interview-parent",
        startFrom: "2026-05-05T00:00:00.000Z",
        order: 1
      },
      {
        id: "prep-parent",
        title: "Prep for Sofi interview",
        subtaskParentId: "interview-parent",
        order: 2
      },
      {
        id: "prep-child",
        title: "System Design",
        subtaskParentId: "prep-parent",
        order: 1
      }
    ];

    const reasonById = buildSequentialFutureBlockedReasonMap(
      tasks,
      new Date("2026-04-29T12:00:00.000Z")
    );

    assert.strictEqual(reasonById.has("check-date"), false);
    assert.strictEqual(
      reasonById.get("prep-parent"),
      "Waiting for earlier sequential task: Check with Sofi to confirm interview date starts in the future"
    );
    assert.strictEqual(
      reasonById.get("prep-child"),
      "Waiting for earlier sequential task: Check with Sofi to confirm interview date starts in the future"
    );
  });

  it("does not mark regular sequential siblings when the earlier sibling is available", () => {
    const tasks = [
      { id: "interview-parent", subtaskScheduleMode: "sequential" },
      {
        id: "check-date",
        title: "Check with Sofi to confirm interview date",
        subtaskParentId: "interview-parent",
        order: 1
      },
      {
        id: "prep-parent",
        title: "Prep for Sofi interview",
        subtaskParentId: "interview-parent",
        order: 2
      }
    ];

    const reasonById = buildSequentialFutureBlockedReasonMap(
      tasks,
      new Date("2026-04-29T12:00:00.000Z")
    );

    assert.strictEqual(reasonById.has("prep-parent"), false);
  });

  it("uses sibling title and source order when finding regular sequential blockers", () => {
    const tasks = [
      { id: "interview-parent", subtaskScheduleMode: "sequential" },
      {
        id: "same-title-available",
        title: "Alpha",
        subtaskParentId: "interview-parent",
        order: 1
      },
      {
        id: "same-title-future",
        title: "Alpha",
        subtaskParentId: "interview-parent",
        startFrom: "2026-05-05T00:00:00.000Z",
        order: 1
      },
      {
        id: "later-title",
        title: "Beta",
        subtaskParentId: "interview-parent",
        startFrom: "2026-05-06T00:00:00.000Z",
        order: 1
      },
      {
        id: "prep-parent",
        title: "Prep for Sofi interview",
        subtaskParentId: "interview-parent",
        order: 2
      }
    ];

    const reasonById = buildSequentialFutureBlockedReasonMap(
      tasks,
      new Date("2026-04-29T12:00:00.000Z")
    );

    assert.strictEqual(
      reasonById.get("prep-parent"),
      "Waiting for earlier sequential task: Alpha starts in the future"
    );
  });

  it("finds a future-start blocker inside an earlier regular sequential branch", () => {
    const tasks = [
      { id: "interview-parent", subtaskScheduleMode: "sequential" },
      {
        id: "check-branch",
        title: "Check branch",
        subtaskParentId: "interview-parent",
        order: 1
      },
      {
        id: "available-child",
        title: "Available child",
        subtaskParentId: "check-branch",
        order: 1
      },
      {
        id: "future-child",
        title: "Future child",
        subtaskParentId: "check-branch",
        startFrom: "2026-05-05T00:00:00.000Z",
        order: 2
      },
      {
        id: "prep-parent",
        title: "Prep for Sofi interview",
        subtaskParentId: "interview-parent",
        order: 2
      }
    ];

    const reasonById = buildSequentialFutureBlockedReasonMap(
      tasks,
      new Date("2026-04-29T12:00:00.000Z")
    );

    assert.strictEqual(
      reasonById.get("prep-parent"),
      "Waiting for earlier sequential task: Future child starts in the future"
    );
  });
});
