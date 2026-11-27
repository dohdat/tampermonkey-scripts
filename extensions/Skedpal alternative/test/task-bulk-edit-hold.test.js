import assert from "assert";
import { describe, it } from "mocha";
import { openBulkEditHoldPicker } from "../src/ui/tasks/task-bulk-edit-hold.js";

describe("task bulk edit hold", () => {
  it("prompts for an until-release hold and applies it to the selected tasks", async () => {
    let promptOptions = null;
    let receivedAction = null;
    const closeBulkEditBanner = () => {};

    const applied = await openBulkEditHoldPicker(["task-1", "task-2"], {
      promptForSchedulingHoldUntil: async (currentValue, options) => {
        assert.strictEqual(currentValue, "");
        promptOptions = options;
        return "until-release";
      },
      runBulkEditHoldAction: async (taskIds, holdUntil, options) => {
        receivedAction = { taskIds, holdUntil, options };
        return true;
      },
      closeBulkEditBanner
    });

    assert.strictEqual(applied, true);
    assert.strictEqual(promptOptions.ariaLabel, "Put selected tasks on hold until");
    assert.strictEqual(promptOptions.testId, "bulk-task-hold-date-input");
    assert.deepStrictEqual(receivedAction.taskIds, ["task-1", "task-2"]);
    assert.strictEqual(receivedAction.holdUntil, "until-release");
    assert.strictEqual(receivedAction.options.closeBulkEditBanner, closeBulkEditBanner);
  });

  it("keeps the bulk edit open when the hold picker is cancelled", async () => {
    let applied = false;

    const result = await openBulkEditHoldPicker(["task-1"], {
      promptForSchedulingHoldUntil: async () => null,
      runBulkEditHoldAction: async () => {
        applied = true;
      }
    });

    assert.strictEqual(result, false);
    assert.strictEqual(applied, false);
  });
});
