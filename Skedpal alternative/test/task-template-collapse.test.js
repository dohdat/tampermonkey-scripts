import assert from "assert";
import { describe, it, beforeEach } from "mocha";
import {
  collapseTaskAfterTemplateSubtasks,
  shouldCollapseTaskAfterTemplateSubtasks
} from "../src/ui/tasks/task-template-collapse.js";
import { state } from "../src/ui/state/page-state.js";

describe("task template collapse helpers", () => {
  beforeEach(() => {
    state.collapsedTasks = new Set();
    state.settingsCache = {};
    state.pendingSettingsSave = null;
  });

  it("collapses parent tasks when generated template subtasks belong to them", async () => {
    const savedSettings = [];
    const result = await collapseTaskAfterTemplateSubtasks(
      { id: "parent-1" },
      [{ id: "child-1", subtaskParentId: "parent-1" }],
      {
        saveSettingsFn: async (settings) => {
          savedSettings.push(settings);
        }
      }
    );

    assert.strictEqual(result, true);
    assert.strictEqual(state.collapsedTasks.has("parent-1"), true);
    assert.deepStrictEqual(savedSettings[0].collapsedTasks, ["parent-1"]);
    assert.strictEqual(state.pendingSettingsSave, null);
  });

  it("does not collapse when template subtasks are missing or unrelated", async () => {
    let saved = false;

    assert.strictEqual(shouldCollapseTaskAfterTemplateSubtasks({ id: "parent-1" }, []), false);
    const result = await collapseTaskAfterTemplateSubtasks(
      { id: "parent-1" },
      [{ id: "child-1", subtaskParentId: "other-parent" }],
      {
        saveSettingsFn: async () => {
          saved = true;
        }
      }
    );

    assert.strictEqual(result, false);
    assert.strictEqual(saved, false);
    assert.deepStrictEqual(Array.from(state.collapsedTasks), []);
  });
});
