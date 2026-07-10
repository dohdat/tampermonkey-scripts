import assert from "assert";
import { describe, it } from "mocha";

import {
  buildSubsectionSequenceContext,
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

  it("builds sequence parents for root tasks in sequential subsections", () => {
    const context = buildSubsectionSequenceContext(
      [
        { id: "task-a", section: "section-1", subsection: "qualifications" },
        { id: "task-b", section: "Work", subsection: "qualifications" },
        { id: "task-c", section: "section-1", subsection: "parallel-subsection" },
        { id: "task-d", section: "section-1", subsection: "qualifications", subtaskParentId: "task-a" }
      ],
      {
        sections: [{ id: "section-1", name: "Work" }],
        subsections: {
          Work: [
            {
              id: "qualifications",
              template: { subtaskScheduleMode: "sequential" }
            },
            {
              id: "parallel-subsection",
              template: { subtaskScheduleMode: "parallel" }
            }
          ]
        }
      }
    );

    assert.strictEqual(context.parentIdByTaskId.size, 2);
    assert.strictEqual(
      context.parentIdByTaskId.get("task-a"),
      "subsection-sequence:section-1:qualifications"
    );
    assert.strictEqual(
      context.parentIdByTaskId.get("task-b"),
      "subsection-sequence:section-1:qualifications"
    );
    assert.strictEqual(
      context.parentModeById.get("subsection-sequence:section-1:qualifications"),
      "sequential"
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
