import "fake-indexeddb/auto.js";
import assert from "assert";
import { describe, it, beforeEach } from "mocha";
import FDBFactory from "fake-indexeddb/build/FDBFactory.js";
import FDBKeyRange from "fake-indexeddb/build/FDBKeyRange.js";

globalThis.indexedDB ??= new FDBFactory.default();
globalThis.IDBKeyRange ??= FDBKeyRange.default;

const {
  buildReportZoneMoveUpdate,
  clearReportZoneDragState,
  handleReportZoneDragEnd,
  handleReportZoneDragLeave,
  handleReportZoneDragOver,
  handleReportZoneDragStart,
  handleReportZoneDrop
} = await import("../src/ui/report-zones-actions.js");
const { setupReportZoneListeners } = await import("../src/ui/report-zones-listeners.js");
const { domRefs } = await import("../src/ui/constants.js");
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

function withDocumentStub(callback) {
  const previousDocument = global.document;
  const previousSidebarFavorites = domRefs.sidebarFavorites;
  global.document = {
    querySelectorAll: () => [],
    getElementById: () => null,
    querySelector: () => null
  };
  domRefs.sidebarFavorites = null;
  return Promise.resolve(callback()).finally(() => {
    domRefs.sidebarFavorites = previousSidebarFavorites;
    global.document = previousDocument;
  });
}

describe("report zone actions", () => {
  beforeEach(() => {
    clearReportZoneDragState();
    state.tasksCache = [];
  });

  it("builds zone move updates and skips no-op moves", () => {
    assert.deepStrictEqual(
      buildReportZoneMoveUpdate({ id: "task-1", zoneId: "deep" }, "admin"),
      { zoneId: "admin" }
    );
    assert.deepStrictEqual(
      buildReportZoneMoveUpdate({ id: "task-1", zoneId: "deep" }, ""),
      { zoneId: "" }
    );
    assert.strictEqual(buildReportZoneMoveUpdate({ id: "task-1", zoneId: "deep" }, "deep"), null);
    assert.strictEqual(buildReportZoneMoveUpdate(null, "deep"), null);
  });

  it("wires and cleans up delegated zone listeners", () => {
    const list = new FakeList();
    const cleanup = setupReportZoneListeners(list);

    assert.ok(list.listeners.dragstart);
    assert.ok(list.listeners.drop);
    cleanup();

    assert.strictEqual(list.listeners.dragstart, undefined);
    assert.strictEqual(list.listeners.drop, undefined);
  });

  it("handles zone drag hover state", () => {
    state.tasksCache = [{ id: "task-1", zoneId: "source" }];
    const chip = new FakeTarget("[data-report-zone-task]", { zoneTaskId: "task-1" });
    const row = new FakeTarget("[data-report-zone-drop]", { reportZoneId: "target" });
    const dataTransfer = {
      dropEffect: "",
      effectAllowed: "",
      value: "",
      setData(type, value) {
        this.value = `${type}:${value}`;
      }
    };
    let prevented = false;

    assert.strictEqual(handleReportZoneDragStart({ target: chip, dataTransfer }), true);
    assert.strictEqual(dataTransfer.effectAllowed, "move");
    assert.strictEqual(dataTransfer.value, "text/plain:task-1");
    assert.strictEqual(chip.style.opacity, "0.6");
    assert.strictEqual(
      handleReportZoneDragOver({
        target: row,
        dataTransfer,
        preventDefault() { prevented = true; }
      }),
      true
    );
    assert.strictEqual(prevented, true);
    assert.strictEqual(dataTransfer.dropEffect, "move");
    assert.ok(row.style.outline);
    const innerTarget = {};
    row.contains = (target) => target === innerTarget;
    assert.strictEqual(handleReportZoneDragLeave({ target: row, relatedTarget: innerTarget }), false);
    assert.ok(row.style.outline);
    row.contains = () => false;
    assert.strictEqual(handleReportZoneDragLeave({ target: row, relatedTarget: null }), true);
    assert.strictEqual(row.style.outline, "");
    assert.strictEqual(handleReportZoneDragEnd(), true);
    assert.strictEqual(chip.style.opacity, "");
  });

  it("moves a task to the dropped zone", async () => {
    await withDocumentStub(async () => {
      state.tasksCache = [{ id: "task-1", title: "Focus", zoneId: "source" }];
      const chip = new FakeTarget("[data-report-zone-task]", { zoneTaskId: "task-1" });
      const row = new FakeTarget("[data-report-zone-drop]", { reportZoneId: "target" });
      let prevented = false;

      assert.strictEqual(handleReportZoneDragStart({ target: chip }), true);
      assert.strictEqual(
        await handleReportZoneDrop({
          target: row,
          preventDefault() { prevented = true; }
        }),
        true
      );

      assert.strictEqual(prevented, true);
      assert.strictEqual(state.tasksCache[0].zoneId, "target");
      assert.strictEqual(chip.style.opacity, "");
    });
  });

  it("ignores unmatched or same-zone drag targets", async () => {
    state.tasksCache = [{ id: "task-1", zoneId: "source" }];
    const chip = new FakeTarget("[data-report-zone-task]", { zoneTaskId: "task-1" });
    const row = new FakeTarget("[data-report-zone-drop]", { reportZoneId: "source" });
    const unmatched = { closest: () => null };

    assert.strictEqual(handleReportZoneDragStart({ target: unmatched }), false);
    assert.strictEqual(handleReportZoneDragOver({ target: unmatched }), false);
    assert.strictEqual(handleReportZoneDragLeave({ target: unmatched }), false);
    assert.strictEqual(await handleReportZoneDrop({ target: unmatched }), false);
    assert.strictEqual(handleReportZoneDragEnd(), false);

    assert.strictEqual(handleReportZoneDragStart({ target: chip }), true);
    assert.strictEqual(handleReportZoneDragOver({ target: row }), false);
    assert.strictEqual(await handleReportZoneDrop({ target: row }), false);
    assert.strictEqual(chip.style.opacity, "");
  });
});
