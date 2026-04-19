import assert from "assert";
import { afterEach, describe, it } from "mocha";

import { state } from "../src/ui/state/page-state.js";
import {
  buildTaskViewRenderSignature,
  markTasksViewNeedsRender,
  syncRenderedTasksViewSignature
} from "../src/ui/tasks/task-view-signature.js";

function resetTaskViewState() {
  state.tasksCache = [];
  state.tasksTimeMapsCache = [];
  state.settingsCache = {
    sections: [],
    subsections: {}
  };
  state.zoomFilter = null;
  state.collapsedSections = new Set();
  state.collapsedSubsections = new Set();
  state.collapsedTasks = new Set();
  state.expandedTaskDetails = new Set();
  state.tasksCalendarSplit = true;
  state.tasksViewNeedsRender = false;
  state.tasksViewRenderSignature = "";
  state.tasksViewPendingSignature = "";
}

describe("task view signature", () => {
  afterEach(() => {
    resetTaskViewState();
  });

  it("does not mark the task view dirty when the signature is unchanged", () => {
    state.tasksCache = [{ id: "task-1" }];
    state.tasksTimeMapsCache = [{ id: "tm-1" }];
    state.settingsCache = {
      sections: [{ id: "section-1", name: "Work" }],
      subsections: { "section-1": [{ id: "sub-1", name: "Bugs" }] }
    };
    const currentSignature = buildTaskViewRenderSignature();
    state.tasksViewRenderSignature = currentSignature;

    const pendingSignature = markTasksViewNeedsRender();

    assert.strictEqual(pendingSignature, currentSignature);
    assert.strictEqual(state.tasksViewNeedsRender, false);
    assert.strictEqual(state.tasksViewPendingSignature, currentSignature);
  });

  it("marks the task view dirty when task surface inputs change", () => {
    state.tasksCache = [{ id: "task-1" }];
    state.tasksTimeMapsCache = [{ id: "tm-1" }];
    state.tasksViewRenderSignature = buildTaskViewRenderSignature();
    state.tasksTimeMapsCache = [{ id: "tm-1" }, { id: "tm-2" }];

    const pendingSignature = markTasksViewNeedsRender();

    assert.notStrictEqual(pendingSignature, state.tasksViewRenderSignature);
    assert.strictEqual(state.tasksViewNeedsRender, true);
    assert.strictEqual(state.tasksViewPendingSignature, pendingSignature);
  });

  it("tracks split mode and expanded details in the signature", () => {
    state.tasksCache = [{ id: "task-1" }];
    const stackedSignature = buildTaskViewRenderSignature();
    state.expandedTaskDetails = new Set(["task-1"]);
    const expandedSignature = buildTaskViewRenderSignature();
    state.tasksCalendarSplit = false;
    const standaloneSignature = buildTaskViewRenderSignature();

    assert.notStrictEqual(expandedSignature, stackedSignature);
    assert.notStrictEqual(standaloneSignature, expandedSignature);
  });

  it("serializes zoom and collapsed state inputs that affect visible rows", () => {
    state.tasksCache = [{ id: "task-1" }];
    state.settingsCache = null;
    state.zoomFilter = {
      type: "section",
      sectionId: "section-1"
    };
    state.collapsedSections = new Set(["section-1"]);
    state.collapsedSubsections = new Set(["sub-1"]);
    state.collapsedTasks = new Set(["task-1"]);
    state.expandedTaskDetails = new Set(["task-1"]);

    const signature = buildTaskViewRenderSignature("custom-tasks", null);

    assert.ok(signature.includes("custom-tasks"));
    assert.ok(signature.includes("section|section-1||"));
    assert.ok(signature.includes("1:section-1"));
    assert.ok(signature.includes("1:sub-1"));
    assert.ok(signature.includes("1:task-1"));
  });

  it("syncs the rendered signature and clears the pending dirty flag", () => {
    state.tasksCache = [{ id: "task-1" }];
    state.tasksTimeMapsCache = [{ id: "tm-1" }];
    state.tasksViewNeedsRender = true;
    state.tasksViewPendingSignature = "stale";

    const renderSignature = syncRenderedTasksViewSignature();

    assert.strictEqual(state.tasksViewRenderSignature, renderSignature);
    assert.strictEqual(state.tasksViewPendingSignature, renderSignature);
    assert.strictEqual(state.tasksViewNeedsRender, false);
  });
});
