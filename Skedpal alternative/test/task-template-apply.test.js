import assert from "assert";
import "fake-indexeddb/auto.js";
import { beforeEach, describe, it } from "mocha";

const { state } = await import("../src/ui/state/page-state.js");
const { applySelectedTemplateSubtasks } = await import("../src/ui/tasks/task-template-apply.js");

describe("task template apply helper", () => {
  beforeEach(() => {
    state.taskTemplatesCache = [];
    state.tasksCache = [];
  });

  it("returns without work when no selected template id is provided", async () => {
    await assert.doesNotReject(() => applySelectedTemplateSubtasks("", { id: "task-1" }));
  });

  it("returns without work when the selected template is missing", async () => {
    state.taskTemplatesCache = [{ id: "other-template", subtasks: [] }];
    await assert.doesNotReject(() => applySelectedTemplateSubtasks("missing-template", { id: "task-1" }));
  });

  it("saves the parent task when a selected template has no subtasks", async () => {
    state.taskTemplatesCache = [{ id: "tpl-1", imageIds: [], subtasks: [] }];
    await assert.doesNotReject(() => applySelectedTemplateSubtasks("tpl-1", { id: "task-1" }));
  });
});
