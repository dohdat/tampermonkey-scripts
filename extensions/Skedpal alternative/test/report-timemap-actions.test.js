import "fake-indexeddb/auto.js";
import assert from "assert";
import { describe, it, beforeEach } from "mocha";
import FDBFactory from "fake-indexeddb/build/FDBFactory.js";
import FDBKeyRange from "fake-indexeddb/build/FDBKeyRange.js";

globalThis.indexedDB ??= new FDBFactory.default();
globalThis.IDBKeyRange ??= FDBKeyRange.default;

const {
  buildReportTimeMapMoveUpdate,
  clearReportTimeMapDragState,
  handleReportTimeMapDragEnd,
  handleReportTimeMapDragLeave,
  handleReportTimeMapDragOver,
  handleReportTimeMapDragStart,
  handleReportTimeMapDrop
} = await import("../src/ui/report-timemap-actions.js");
const { setupReportTimeMapListeners } = await import("../src/ui/report-timemap-listeners.js");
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

describe("report timemap actions", () => {
  beforeEach(() => {
    clearReportTimeMapDragState();
    state.tasksCache = [];
  });

  it("builds timemap move updates and skips no-op moves", () => {
    assert.deepStrictEqual(
      buildReportTimeMapMoveUpdate(
        {
          id: "task-1",
          timeMapIds: ["deep", "admin"],
          timeMapOverrides: {
            deep: { rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }] },
            admin: { rules: [{ day: 2, startTime: "09:00", endTime: "10:00" }] }
          }
        },
        "deep",
        "errands"
      ),
      {
        timeMapIds: ["errands", "admin"],
        timeMapOverrides: {
          admin: { rules: [{ day: 2, startTime: "09:00", endTime: "10:00" }] }
        }
      }
    );
    assert.deepStrictEqual(
      buildReportTimeMapMoveUpdate({ id: "task-1", timeMapIds: ["deep", "admin"] }, "deep", "admin"),
      { timeMapIds: ["admin"], timeMapOverrides: {} }
    );
    assert.strictEqual(
      buildReportTimeMapMoveUpdate({ id: "task-1", timeMapIds: ["deep"] }, "deep", "deep"),
      null
    );
    assert.strictEqual(
      buildReportTimeMapMoveUpdate({ id: "task-1", timeMapIds: ["deep"] }, "missing", "admin"),
      null
    );
    assert.strictEqual(buildReportTimeMapMoveUpdate(null, "deep", "admin"), null);
  });

  it("wires and cleans up delegated timemap listeners", () => {
    const list = new FakeList();
    const cleanup = setupReportTimeMapListeners(list);

    assert.ok(list.listeners.dragstart);
    assert.ok(list.listeners.drop);
    cleanup();

    assert.strictEqual(list.listeners.dragstart, undefined);
    assert.strictEqual(list.listeners.drop, undefined);
  });

  it("handles timemap drag hover state", () => {
    state.tasksCache = [{ id: "task-1", timeMapIds: ["source"] }];
    const chip = new FakeTarget("[data-report-timemap-task]", {
      reportTimemapTask: "task-1",
      reportTimemapSourceId: "source"
    });
    const row = new FakeTarget("[data-report-timemap-drop]", { reportTimemapId: "target" });
    const dataTransfer = {
      dropEffect: "",
      effectAllowed: "",
      value: "",
      setData(type, value) {
        this.value = `${type}:${value}`;
      }
    };
    let prevented = false;

    assert.strictEqual(handleReportTimeMapDragStart({ target: chip, dataTransfer }), true);
    assert.strictEqual(dataTransfer.effectAllowed, "move");
    assert.strictEqual(dataTransfer.value, "text/plain:task-1");
    assert.strictEqual(chip.style.opacity, "0.6");
    assert.strictEqual(
      handleReportTimeMapDragOver({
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
    assert.strictEqual(
      handleReportTimeMapDragLeave({ target: row, relatedTarget: innerTarget }),
      false
    );
    assert.ok(row.style.outline);
    row.contains = () => false;
    assert.strictEqual(handleReportTimeMapDragLeave({ target: row, relatedTarget: null }), true);
    assert.strictEqual(row.style.outline, "");
    assert.strictEqual(handleReportTimeMapDragEnd(), true);
    assert.strictEqual(chip.style.opacity, "");
  });

  it("moves a task to the dropped timemap", async () => {
    await withDocumentStub(async () => {
      state.tasksCache = [{ id: "task-1", title: "Focus", timeMapIds: ["source"] }];
      const chip = new FakeTarget("[data-report-timemap-task]", {
        reportTimemapTask: "task-1",
        reportTimemapSourceId: "source"
      });
      const row = new FakeTarget("[data-report-timemap-drop]", { reportTimemapId: "target" });
      let prevented = false;

      assert.strictEqual(handleReportTimeMapDragStart({ target: chip }), true);
      assert.strictEqual(
        await handleReportTimeMapDrop({
          target: row,
          preventDefault() { prevented = true; }
        }),
        true
      );

      assert.strictEqual(prevented, true);
      assert.deepStrictEqual(state.tasksCache[0].timeMapIds, ["target"]);
      assert.strictEqual(chip.style.opacity, "");
    });
  });

  it("ignores unmatched or same-timemap drag targets", async () => {
    state.tasksCache = [{ id: "task-1", timeMapIds: ["source"] }];
    const chip = new FakeTarget("[data-report-timemap-task]", {
      reportTimemapTask: "task-1",
      reportTimemapSourceId: "source"
    });
    const row = new FakeTarget("[data-report-timemap-drop]", { reportTimemapId: "source" });
    const unmatched = { closest: () => null };

    assert.strictEqual(handleReportTimeMapDragStart({ target: unmatched }), false);
    assert.strictEqual(handleReportTimeMapDragOver({ target: unmatched }), false);
    assert.strictEqual(handleReportTimeMapDragLeave({ target: unmatched }), false);
    assert.strictEqual(await handleReportTimeMapDrop({ target: unmatched }), false);
    assert.strictEqual(handleReportTimeMapDragEnd(), false);

    assert.strictEqual(handleReportTimeMapDragStart({ target: chip }), true);
    assert.strictEqual(handleReportTimeMapDragOver({ target: row }), false);
    assert.strictEqual(await handleReportTimeMapDrop({ target: row }), false);
    assert.strictEqual(chip.style.opacity, "");
  });
});
