import assert from "assert";
import {
  buildSequentialSingleNextChildMap,
  isSequentialSingleBlocked
} from "../src/ui/report-sequential.js";

describe("report sequential helpers", () => {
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
});
