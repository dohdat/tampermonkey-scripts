import assert from "assert";
import { beforeEach, describe, it } from "mocha";

const previousDocument = global.document;
global.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => []
};

const { domRefs } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const {
  setupAutoOpenBulkEditOnTaskSelection,
  shouldAutoOpenBulkEditForSelection
} = await import("../src/ui/tasks/task-selection-auto-bulk-edit.js");

function createModal({ open = false } = {}) {
  return {
    classList: {
      contains: (name) => name === "hidden" && !open
    },
    getAttribute: (name) => (name === "aria-hidden" && !open ? "true" : "false")
  };
}

describe("task selection auto bulk edit", () => {
  beforeEach(() => {
    global.document = previousDocument || global.document;
    state.bulkEditActive = false;
    state.draggingTaskId = "";
    domRefs.globalSearchModal = null;
  });

  it("opens bulk edit only for page multi-selection", () => {
    assert.strictEqual(shouldAutoOpenBulkEditForSelection(["task-1"]), false);
    assert.strictEqual(shouldAutoOpenBulkEditForSelection(["task-1", "task-2"]), true);
    assert.strictEqual(shouldAutoOpenBulkEditForSelection(["task-1", "task-1"]), false);
    assert.strictEqual(shouldAutoOpenBulkEditForSelection(["task-1", "task-2"], { bulkEditActive: true }), false);
    assert.strictEqual(shouldAutoOpenBulkEditForSelection(["task-1", "task-2"], { draggingTaskId: "task-1" }), false);
    assert.strictEqual(shouldAutoOpenBulkEditForSelection(["task-1", "task-2"], { globalSearchModal: createModal({ open: true }) }), false);
    assert.strictEqual(shouldAutoOpenBulkEditForSelection(["task-1", "task-2"], { globalSearchModal: createModal({ open: false }) }), true);
  });

  it("registers a cleanup-backed selection listener", () => {
    let listener = null;
    const calls = [];
    const cleanup = setupAutoOpenBulkEditOnTaskSelection({
      registerTaskSelectionChangeListener: (nextListener) => {
        listener = nextListener;
        return () => {
          listener = null;
        };
      },
      openBulkEditBanner: (fallbackTaskId, options) => {
        calls.push({ fallbackTaskId, options });
      }
    });

    listener(["task-1"]);
    listener(["task-1", "task-2"]);

    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].fallbackTaskId, "");
    assert.deepStrictEqual(calls[0].options.selectionIds, ["task-1", "task-2"]);

    cleanup();
    assert.strictEqual(listener, null);
  });
});
