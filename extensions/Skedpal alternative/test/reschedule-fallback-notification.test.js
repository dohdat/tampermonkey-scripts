import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import {
  buildRescheduleFallbackNoticeMessage,
  buildRescheduleFallbackNotificationItem,
  getActiveRescheduleFallbackRootTasks,
  resolveRescheduleFallbackRootTaskIds
} from "../src/ui/reschedule-fallback-notification.js";
import { state } from "../src/ui/state/page-state.js";

describe("reschedule fallback notification helper", () => {
  beforeEach(() => {
    state.tasksCache = [];
    state.rescheduleFallbackNoticeActive = false;
    state.rescheduleFallbackNoticeCount = 0;
    state.rescheduleFallbackNoticeMessage = "";
    state.rescheduleFallbackNoticeTaskIds = [];
  });

  it("resolves root parent task ids and preserves unknown ids", () => {
    const tasks = [
      { id: "parent-a" },
      { id: "child-a", subtaskParentId: "parent-a" },
      { id: "child-b", subtaskParentId: "child-a" },
      { id: "orphan-child", subtaskParentId: "missing-parent" }
    ];

    const result = resolveRescheduleFallbackRootTaskIds(
      ["child-b", "", "parent-a", "orphan-child", "missing-task", "child-b"],
      tasks
    );

    assert.deepStrictEqual(result, ["parent-a", "orphan-child", "missing-task"]);
  });

  it("handles null inputs and cyclic parent chains", () => {
    assert.deepStrictEqual(resolveRescheduleFallbackRootTaskIds(null, null), []);

    const cyclicTasks = [
      { id: "task-a", subtaskParentId: "task-b" },
      { id: "task-b", subtaskParentId: "task-a" }
    ];

    assert.deepStrictEqual(
      resolveRescheduleFallbackRootTaskIds(["task-a"], cyclicTasks),
      ["task-a"]
    );
  });

  it("builds singular and plural parent-task messages", () => {
    assert.strictEqual(
      buildRescheduleFallbackNoticeMessage(1),
      "Fallback TimeMap windows were used for 1 task."
    );
    assert.strictEqual(
      buildRescheduleFallbackNoticeMessage(3),
      "Fallback TimeMap windows were used for 3 tasks."
    );
  });

  it("returns active root task metadata and skips missing tasks", () => {
    state.rescheduleFallbackNoticeTaskIds = ["parent-a", "missing"];

    const result = getActiveRescheduleFallbackRootTasks([
      { id: "parent-a", title: "", section: "", subsection: "" }
    ]);

    assert.deepStrictEqual(result, [
      {
        id: "parent-a",
        title: "Untitled task",
        sectionId: "",
        subsectionId: ""
      }
    ]);

    state.rescheduleFallbackNoticeTaskIds = "bad";
    assert.deepStrictEqual(getActiveRescheduleFallbackRootTasks([]), []);

    state.rescheduleFallbackNoticeTaskIds = ["parent-a"];
    assert.deepStrictEqual(getActiveRescheduleFallbackRootTasks(null), []);
  });

  it("builds a notification item only for active fallback notices", () => {
    assert.strictEqual(buildRescheduleFallbackNotificationItem([]), null);

    state.rescheduleFallbackNoticeActive = true;
    state.rescheduleFallbackNoticeCount = "bad";
    state.rescheduleFallbackNoticeMessage = "Fallback TimeMap windows were used for 2 tasks.";
    state.rescheduleFallbackNoticeTaskIds = ["parent-a", "parent-b"];

    const item = buildRescheduleFallbackNotificationItem([
      { id: "parent-a", title: "Parent A", section: "sec-1", subsection: "sub-1" },
      { id: "parent-b", title: "Parent B", section: "sec-2", subsection: "" }
    ]);

    assert.strictEqual(item.id, "reschedule-fallback");
    assert.strictEqual(item.count, 0);
    assert.strictEqual(item.dismissible, false);
    assert.strictEqual(item.variant, "fallback");
    assert.deepStrictEqual(item.affectedTasks, [
      {
        id: "parent-a",
        title: "Parent A",
        sectionId: "sec-1",
        subsectionId: "sub-1"
      },
      {
        id: "parent-b",
        title: "Parent B",
        sectionId: "sec-2",
        subsectionId: ""
      }
    ]);

    state.rescheduleFallbackNoticeMessage = "";
    assert.strictEqual(buildRescheduleFallbackNotificationItem([]), null);
  });
});
