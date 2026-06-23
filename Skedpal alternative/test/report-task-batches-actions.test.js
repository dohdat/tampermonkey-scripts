import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  getElementById: () => null,
  querySelector: () => null
};

const {
  buildReportTaskBatchMoveUpdate,
  buildReportTaskBatchRenameUpdates,
  clearReportTaskBatchDragState,
  handleReportTaskBatchDragEnd,
  handleReportTaskBatchDragLeave,
  handleReportTaskBatchDragOver,
  handleReportTaskBatchDragStart,
  handleReportTaskBatchDrop,
  handleReportTaskBatchNameChange
} = await import("../src/ui/report-task-batches-actions.js");
const { setupReportTaskBatchListeners } = await import("../src/ui/report-task-batches-listeners.js");
const { state } = await import("../src/ui/state/page-state.js");

class FakeList {
  constructor() {
    this.listeners = {};
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }
}

class FakeTarget {
  constructor(matchSelector, dataset = {}) {
    this.matchSelector = matchSelector;
    this.dataset = dataset;
    this.style = {};
  }

  closest(selector) {
    return selector === this.matchSelector ? this : null;
  }

  contains() {
    return false;
  }
}

describe("report task batch actions", () => {
  it("builds a move update for dropping a task into another batch", () => {
    const update = buildReportTaskBatchMoveUpdate(
      {
        id: "task-1",
        title: "Get cash",
        scheduleGroupId: "parents",
        scheduleGroupName: "Parents"
      },
      "errands",
      "Errands"
    );

    assert.strictEqual(update.id, "task-1");
    assert.strictEqual(update.scheduleGroupId, "errands");
    assert.strictEqual(update.scheduleGroupName, "Errands");
    assert.strictEqual(update.scheduleGroupMode, "same-day");
  });

  it("skips moves into the same batch", () => {
    assert.strictEqual(
      buildReportTaskBatchMoveUpdate({ id: "task-1", scheduleGroupId: "parents" }, "parents", "Parents"),
      null
    );
  });

  it("skips invalid move and rename inputs", () => {
    assert.strictEqual(buildReportTaskBatchMoveUpdate(null, "target", "Target"), null);
    assert.strictEqual(buildReportTaskBatchMoveUpdate({ id: "task-1" }, "", "Target"), null);
    assert.strictEqual(
      buildReportTaskBatchMoveUpdate(
        { id: "task-1", scheduleGroupId: "source" },
        "target",
        ""
      ).scheduleGroupName,
      "target"
    );
    assert.deepStrictEqual(buildReportTaskBatchRenameUpdates([], "", "Name"), []);
    assert.deepStrictEqual(buildReportTaskBatchRenameUpdates(null, "target", "Name"), []);
  });

  it("renames every task in a batch and falls back to the id for blank names", () => {
    const updates = buildReportTaskBatchRenameUpdates([
      { id: "a", scheduleGroupId: "parents", scheduleGroupName: "Parents" },
      { id: "b", scheduleGroupId: "parents", scheduleGroupName: "Parents" },
      { id: "c", scheduleGroupId: "other", scheduleGroupName: "Other" }
    ], "parents", "  ");

    assert.deepStrictEqual(
      updates.map((task) => [task.id, task.scheduleGroupName]),
      [["a", "parents"], ["b", "parents"]]
    );
  });

  it("wires and cleans up delegated task batch listeners", () => {
    const list = new FakeList();
    const cleanup = setupReportTaskBatchListeners(list);

    assert.ok(list.listeners.change);
    assert.ok(list.listeners.dragstart);
    list.listeners.change({ target: { closest: () => null } });
    cleanup();

    assert.strictEqual(list.listeners.change, undefined);
    assert.strictEqual(list.listeners.dragstart, undefined);
  });

  it("handles task batch drag hover state", () => {
    state.tasksCache = [{ id: "task-1", scheduleGroupId: "source" }];
    const chip = new FakeTarget("[data-report-task-batch-task]", { taskBatchTaskId: "task-1" });
    const row = new FakeTarget("[data-report-task-batch-group]", {
      scheduleGroupId: "target",
      scheduleGroupName: "Target"
    });
    const dataTransfer = {
      dropEffect: "",
      effectAllowed: "",
      value: "",
      setData(type, value) {
        this.value = `${type}:${value}`;
      }
    };
    let prevented = false;

    assert.strictEqual(handleReportTaskBatchDragStart({ target: chip, dataTransfer }), true);
    assert.strictEqual(dataTransfer.effectAllowed, "move");
    assert.strictEqual(dataTransfer.value, "text/plain:task-1");
    assert.strictEqual(chip.style.opacity, "0.6");
    assert.strictEqual(
      handleReportTaskBatchDragOver({
        target: row,
        dataTransfer,
        preventDefault() { prevented = true; }
      }),
      true
    );
    assert.strictEqual(prevented, true);
    assert.strictEqual(dataTransfer.dropEffect, "move");
    assert.ok(row.style.outline);
    assert.strictEqual(handleReportTaskBatchDragLeave({ target: row, relatedTarget: null }), true);
    assert.strictEqual(row.style.outline, "");
    assert.strictEqual(handleReportTaskBatchDragEnd(), true);
    assert.strictEqual(chip.style.opacity, "");
    clearReportTaskBatchDragState();
  });

  it("handles fallback drag ids and repeated hover targets", () => {
    state.tasksCache = [{ id: "task-2", scheduleGroupId: "source" }];
    const chip = new FakeTarget("[data-report-task-batch-task]");
    chip.dataset = {};
    chip.getAttribute = (name) => (name === "data-report-task-batch-task" ? "task-2" : "");
    const row = new FakeTarget("[data-report-task-batch-group]", {
      scheduleGroupId: "target",
      scheduleGroupName: "Target"
    });
    const relatedTarget = {};
    row.contains = (target) => target === relatedTarget;

    assert.strictEqual(handleReportTaskBatchDragStart({ target: chip }), true);
    assert.strictEqual(
      handleReportTaskBatchDragOver({
        target: row,
        preventDefault() {}
      }),
      true
    );
    assert.strictEqual(
      handleReportTaskBatchDragOver({
        target: row,
        preventDefault() {}
      }),
      true
    );
    assert.ok(row.style.outline);
    assert.strictEqual(handleReportTaskBatchDragLeave({ target: row, relatedTarget }), false);
    assert.ok(row.style.outline);
    assert.strictEqual(handleReportTaskBatchDragEnd(), true);
    assert.strictEqual(row.style.outline, "");
  });

  it("keeps hover state when leaving nested or unrelated targets", () => {
    state.tasksCache = [{ id: "task-3", scheduleGroupId: "source" }];
    const chip = new FakeTarget("[data-report-task-batch-task]", { taskBatchTaskId: "task-3" });
    const row = new FakeTarget("[data-report-task-batch-group]", {
      scheduleGroupId: "target",
      scheduleGroupName: "Target"
    });
    const otherRow = new FakeTarget("[data-report-task-batch-group]", {
      scheduleGroupId: "other",
      scheduleGroupName: "Other"
    });

    assert.strictEqual(handleReportTaskBatchDragStart({ target: chip }), true);
    assert.strictEqual(
      handleReportTaskBatchDragOver({
        target: row,
        preventDefault() {}
      }),
      true
    );
    assert.strictEqual(handleReportTaskBatchDragLeave({ target: otherRow, relatedTarget: null }), false);
    assert.ok(row.style.outline);
    assert.strictEqual(handleReportTaskBatchDragEnd(), true);
  });

  it("ignores unmatched task batch drag and edit events", async () => {
    clearReportTaskBatchDragState();
    const unmatched = { closest: () => null };
    assert.strictEqual(handleReportTaskBatchDragStart({ target: unmatched }), false);
    assert.strictEqual(handleReportTaskBatchDragOver({ target: unmatched }), false);
    assert.strictEqual(handleReportTaskBatchDragLeave({ target: unmatched }), false);
    assert.strictEqual(await handleReportTaskBatchDrop({ target: unmatched }), false);
    assert.strictEqual(handleReportTaskBatchDragEnd(), false);
    assert.strictEqual(await handleReportTaskBatchNameChange({ target: unmatched }), false);
  });

  it("ignores task batch drops onto the source batch", async () => {
    state.tasksCache = [{ id: "task-1", scheduleGroupId: "source" }];
    const chip = new FakeTarget("[data-report-task-batch-task]", { taskBatchTaskId: "task-1" });
    const row = new FakeTarget("[data-report-task-batch-group]", {
      scheduleGroupId: "source",
      scheduleGroupName: "Source"
    });

    assert.strictEqual(handleReportTaskBatchDragStart({ target: chip }), true);
    assert.strictEqual(handleReportTaskBatchDragOver({ target: row }), false);
    assert.strictEqual(await handleReportTaskBatchDrop({ target: row }), false);
    assert.strictEqual(chip.style.opacity, "");
  });
});
