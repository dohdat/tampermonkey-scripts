import assert from "assert";
import { describe, it } from "mocha";

import {
  SUBSECTION_HOLD_UNTIL_RELEASE
} from "../src/constants.js";
import {
  buildSubsectionSequenceContext,
  buildSchedulingOnHoldSubsectionInfoMap,
  buildSchedulingOnHoldTaskInfoMap,
  buildSchedulingDisabledTaskIdSet,
  isSubsectionSchedulingOnHold,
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

  it("collects tasks from held subsections and descendants until the hold date passes", () => {
    const tasks = [
      { id: "task-a", section: "section-1", subsection: "held" },
      { id: "task-b", section: "section-1", subsection: "child" },
      { id: "task-c", section: "section-1", subsection: "expired" },
      { id: "task-d", section: "section-1", subsection: "open" }
    ];
    const settings = {
      sections: [{ id: "section-1", name: "Focus" }],
      subsections: {
        "section-1": [
          { id: "held", schedulingHoldUntil: "2026-04-11" },
          { id: "child", parentId: "held" },
          { id: "expired", schedulingHoldUntil: "2026-04-09" },
          { id: "open" }
        ]
      }
    };

    const disabledTaskIds = buildSchedulingDisabledTaskIdSet(
      tasks,
      settings,
      new Date(2026, 3, 10, 12, 0, 0, 0)
    );

    assert.deepStrictEqual(disabledTaskIds, new Set(["task-a", "task-b"]));

    const onHoldInfo = buildSchedulingOnHoldTaskInfoMap(
      tasks,
      settings,
      new Date(2026, 3, 10, 12, 0, 0, 0)
    );
    assert.strictEqual(onHoldInfo.get("task-a").holdUntil, "2026-04-11");
    assert.strictEqual(onHoldInfo.get("task-b").holdUntil, "2026-04-11");
    assert.strictEqual(onHoldInfo.has("task-c"), false);
  });

  it("collects individually held tasks and ignores expired task holds", () => {
    const tasks = [
      { id: "task-held", schedulingHoldUntil: "2026-04-11" },
      { id: "task-held-child", subtaskParentId: "task-held" },
      { id: "task-expired", schedulingHoldUntil: "2026-04-09" },
      { id: "task-subsection", section: "section-1", subsection: "held" }
    ];
    const settings = {
      sections: [{ id: "section-1", name: "Focus" }],
      subsections: {
        "section-1": [{ id: "held", schedulingHoldUntil: "2026-04-12" }]
      }
    };
    const now = new Date(2026, 3, 10, 12, 0, 0, 0);

    assert.deepStrictEqual(
      buildSchedulingDisabledTaskIdSet(tasks, settings, now),
      new Set(["task-held", "task-held-child", "task-subsection"])
    );
    const onHoldInfo = buildSchedulingOnHoldTaskInfoMap(tasks, settings, now);
    assert.deepStrictEqual(onHoldInfo.get("task-held"), {
      holdUntil: "2026-04-11",
      sourceTaskId: "task-held"
    });
    assert.strictEqual(onHoldInfo.has("task-expired"), false);
    assert.deepStrictEqual(onHoldInfo.get("task-held-child"), {
      holdUntil: "2026-04-11",
      sourceTaskId: "task-held"
    });
    assert.deepStrictEqual(onHoldInfo.get("task-subsection"), {
      holdUntil: "2026-04-12",
      sourceSubsectionId: "held",
      sourceSectionId: "section-1"
    });
  });

  it("keeps indefinite subsection holds active until release", () => {
    const tasks = [
      { id: "task-a", section: "section-1", subsection: "held" },
      { id: "task-b", section: "section-1", subsection: "child" }
    ];
    const settings = {
      sections: [{ id: "section-1", name: "Focus" }],
      subsections: {
        "section-1": [
          { id: "held", schedulingHoldUntil: SUBSECTION_HOLD_UNTIL_RELEASE },
          { id: "child", parentId: "held" }
        ]
      }
    };

    assert.deepStrictEqual(
      buildSchedulingDisabledTaskIdSet(tasks, settings, new Date(2099, 0, 1)),
      new Set(["task-a", "task-b"])
    );
    const onHoldInfo = buildSchedulingOnHoldTaskInfoMap(tasks, settings, new Date(2099, 0, 1));
    assert.deepStrictEqual(onHoldInfo.get("task-a"), {
      holdUntil: SUBSECTION_HOLD_UNTIL_RELEASE,
      sourceSubsectionId: "held",
      sourceSectionId: "section-1"
    });
    assert.deepStrictEqual(onHoldInfo.get("task-b"), {
      holdUntil: SUBSECTION_HOLD_UNTIL_RELEASE,
      sourceSubsectionId: "held",
      sourceSectionId: "section-1"
    });
  });

  it("builds held task info when subsection settings are keyed by section name", () => {
    const onHoldInfo = buildSchedulingOnHoldTaskInfoMap(
      [{ id: "task-a", section: "section-1", subsection: "held" }],
      {
        sections: [{ id: "section-1", name: "Focus" }],
        subsections: {
          Focus: [{ id: "held", schedulingHoldUntil: "2026-04-11" }]
        }
      },
      new Date(2026, 3, 10, 12, 0, 0, 0)
    );

    assert.deepStrictEqual(onHoldInfo.get("task-a"), {
      holdUntil: "2026-04-11",
      sourceSubsectionId: "held",
      sourceSectionId: "Focus"
    });
  });

  it("builds held subsection info for descendants", () => {
    const onHoldInfo = buildSchedulingOnHoldSubsectionInfoMap(
      [
        { id: "held", schedulingHoldUntil: "2026-04-11" },
        { id: "child", parentId: "held" },
        { id: "expired", schedulingHoldUntil: "2026-04-09" }
      ],
      new Date(2026, 3, 10, 12, 0, 0, 0)
    );

    assert.deepStrictEqual(onHoldInfo.get("held"), {
      holdUntil: "2026-04-11",
      sourceSubsectionId: "held"
    });
    assert.deepStrictEqual(onHoldInfo.get("child"), {
      holdUntil: "2026-04-11",
      sourceSubsectionId: "held"
    });
    assert.strictEqual(onHoldInfo.has("expired"), false);
  });

  it("lets a child subsection opt out of an inherited parent hold", () => {
    const tasks = [
      { id: "task-parent", section: "section-1", subsection: "held" },
      { id: "task-child", section: "section-1", subsection: "released-child" },
      { id: "task-grandchild", section: "section-1", subsection: "grandchild" },
      { id: "task-explicit", section: "section-1", subsection: "explicit-held" }
    ];
    const settings = {
      sections: [{ id: "section-1", name: "Focus" }],
      subsections: {
        "section-1": [
          { id: "held", schedulingHoldUntil: "2026-04-11" },
          { id: "released-child", parentId: "held", schedulingHoldInheritanceReleased: true },
          { id: "grandchild", parentId: "released-child" },
          { id: "explicit-held", parentId: "released-child", schedulingHoldUntil: "2026-04-12" }
        ]
      }
    };

    const onHoldInfo = buildSchedulingOnHoldTaskInfoMap(
      tasks,
      settings,
      new Date(2026, 3, 10, 12, 0, 0, 0)
    );

    assert.deepStrictEqual(onHoldInfo.get("task-parent"), {
      holdUntil: "2026-04-11",
      sourceSubsectionId: "held",
      sourceSectionId: "section-1"
    });
    assert.strictEqual(onHoldInfo.has("task-child"), false);
    assert.strictEqual(onHoldInfo.has("task-grandchild"), false);
    assert.deepStrictEqual(onHoldInfo.get("task-explicit"), {
      holdUntil: "2026-04-12",
      sourceSubsectionId: "explicit-held",
      sourceSectionId: "section-1"
    });
    assert.deepStrictEqual(
      buildSchedulingDisabledTaskIdSet(tasks, settings, new Date(2026, 3, 10, 12, 0, 0, 0)),
      new Set(["task-parent", "task-explicit"])
    );
  });

  it("detects active subsection scheduling holds defensively", () => {
    const now = new Date(2026, 3, 10, 12, 0, 0, 0);

    assert.strictEqual(isSubsectionSchedulingOnHold({ schedulingHoldUntil: "2026-04-10" }, now), true);
    assert.strictEqual(
      isSubsectionSchedulingOnHold({ schedulingHoldUntil: SUBSECTION_HOLD_UNTIL_RELEASE }, now),
      true
    );
    assert.strictEqual(isSubsectionSchedulingOnHold({ schedulingHoldUntil: "2026-04-09" }, now), false);
    assert.strictEqual(isSubsectionSchedulingOnHold({ schedulingHoldUntil: "2026-4-10" }, now), false);
    assert.strictEqual(
      isSubsectionSchedulingOnHold({ schedulingHoldUntil: new Date(2026, 3, 10, 13, 0, 0, 0).toISOString() }, now),
      true
    );
    assert.strictEqual(
      isSubsectionSchedulingOnHold({ schedulingHoldUntil: new Date(2026, 3, 10, 11, 0, 0, 0).toISOString() }, now),
      false
    );
    assert.strictEqual(isSubsectionSchedulingOnHold({ schedulingPausedUntil: "2026-04-10" }, now), true);
    assert.strictEqual(isSubsectionSchedulingOnHold(null, now), false);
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
