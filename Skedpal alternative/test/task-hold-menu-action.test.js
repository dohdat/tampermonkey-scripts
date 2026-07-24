import assert from "assert";
import { describe, it } from "mocha";

const { handleTaskHoldMenuAction } = await import(
  "../src/ui/tasks/subsection-hold-date-picker.js"
);

describe("task hold menu action", () => {
  it("releases an active task hold directly", async () => {
    const updates = [];

    await handleTaskHoldMenuAction(
      {
        setTaskHoldId: "task-hold",
        taskHoldActive: "true"
      },
      {
        applyTaskMenuHoldUpdateFn: async (taskId, value) => {
          updates.push([taskId, value]);
        }
      }
    );

    assert.deepStrictEqual(updates, [["task-hold", ""]]);
  });

  it("applies a selected task hold date and ignores cancelled prompts", async () => {
    const updates = [];

    await handleTaskHoldMenuAction(
      {
        setTaskHoldId: "task-hold",
        taskHoldActive: "false",
        taskHoldUntil: "2026-05-01T07:00:00.000Z"
      },
      {
        applyTaskMenuHoldUpdateFn: async (taskId, value) => {
          updates.push([taskId, value]);
        },
        promptForSchedulingHoldUntilFn: async (currentValue, options) => {
          assert.strictEqual(currentValue, "2026-05-01T07:00:00.000Z");
          assert.strictEqual(options.testId, "task-hold-date-input");
          return "2026-05-08";
        }
      }
    );

    await handleTaskHoldMenuAction(
      {
        setTaskHoldId: "task-hold",
        taskHoldActive: "false"
      },
      {
        applyTaskMenuHoldUpdateFn: async (taskId, value) => {
          updates.push([taskId, value]);
        },
        promptForSchedulingHoldUntilFn: async () => null
      }
    );

    assert.deepStrictEqual(updates, [["task-hold", "2026-05-08"]]);
  });
});
