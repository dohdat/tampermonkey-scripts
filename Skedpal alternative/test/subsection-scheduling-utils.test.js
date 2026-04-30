import assert from "assert";
import { describe, it } from "mocha";

import {
  buildSchedulingDisabledTaskIdSet,
  filterPinnedSchedulingByDisabledTasks
} from "../src/core/scheduler/subsection-scheduling-utils.js";

describe("subsection scheduling utils", () => {
  it("collects tasks from disabled subsections by section name or id", () => {
    const disabledTaskIds = buildSchedulingDisabledTaskIdSet(
      [
        { id: "task-a", section: "section-1", subsection: "child-a" },
        { id: "task-b", section: "Focus", subsection: "child-b" },
        { id: "task-c", section: "Focus", subsection: "open" },
        { id: "missing-subsection", section: "Focus" },
        { section: "Focus", subsection: "child-a" },
        null
      ],
      {
        sections: [{ id: "section-1", name: "Focus" }],
        subsections: {
          Focus: [
            { id: "blocked", schedulingDisabled: true },
            { id: "child-a", parentId: "blocked" },
            { id: "child-b", parentId: "child-a" },
            { id: "open" },
            { schedulingDisabled: true },
            null
          ],
          Other: null
        }
      }
    );

    assert.deepStrictEqual(disabledTaskIds, new Set(["task-a", "task-b"]));
  });

  it("handles missing or invalid settings defensively", () => {
    assert.deepStrictEqual(buildSchedulingDisabledTaskIdSet(null, null), new Set());
    assert.deepStrictEqual(
      buildSchedulingDisabledTaskIdSet([{ id: "task-a", section: "Focus", subsection: "blocked" }], {
        sections: [{ id: "", name: "Focus" }],
        subsections: { Focus: [{ id: "blocked" }] }
      }),
      new Set()
    );
  });

  it("filters pinned scheduling inputs for disabled tasks", () => {
    const disabledTaskIds = new Set(["task-a", "task-b", "task-c"]);

    assert.deepStrictEqual(
      filterPinnedSchedulingByDisabledTasks(
        new Set(["task-a-2026-05-01", "task-d-2026-05-01"]),
        disabledTaskIds
      ),
      ["task-d-2026-05-01"]
    );
    assert.deepStrictEqual(
      filterPinnedSchedulingByDisabledTasks(
        [{ taskId: "task-b" }, { taskId: "task-e" }, { title: "untitled" }],
        disabledTaskIds
      ),
      [{ taskId: "task-e" }, { title: "untitled" }]
    );
    assert.deepStrictEqual(
      filterPinnedSchedulingByDisabledTasks("task-c", disabledTaskIds),
      []
    );
    assert.deepStrictEqual(
      filterPinnedSchedulingByDisabledTasks(null, disabledTaskIds),
      []
    );
  });

  it("returns the original pinned input when no tasks are disabled", () => {
    const pinnedValues = new Set(["task-a"]);
    assert.strictEqual(filterPinnedSchedulingByDisabledTasks(pinnedValues, new Set()), pinnedValues);
  });
});
