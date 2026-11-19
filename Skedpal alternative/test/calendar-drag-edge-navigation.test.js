import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

const originalDocument = global.document;
let restoreTimers = null;
let resolveCalendarDragEdgeDirection = null;
let updateCalendarDragEdgeNavigation = null;
let clearCalendarDragEdgeNavigation = null;

function buildGrid(dayKeys = []) {
  return {
    getBoundingClientRect: () => ({ left: 100, right: 700, top: 20, height: 480 }),
    querySelectorAll: () => dayKeys.map((day) => ({ dataset: { day } }))
  };
}

describe("calendar drag edge navigation", () => {
  beforeEach(async () => {
    global.document = {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    };
    ({ resolveCalendarDragEdgeDirection, updateCalendarDragEdgeNavigation, clearCalendarDragEdgeNavigation } = await import(
      "../src/ui/calendar-drag-edge-navigation.js"
    ));
  });

  afterEach(() => {
    clearCalendarDragEdgeNavigation?.();
    restoreTimers?.();
    restoreTimers = null;
    global.document = originalDocument;
  });

  it("detects previous and next edge targets", () => {
    const grid = buildGrid();
    assert.strictEqual(resolveCalendarDragEdgeDirection({ clientX: 120 }, grid), "backward");
    assert.strictEqual(resolveCalendarDragEdgeDirection({ clientX: 680 }, grid), "forward");
    assert.strictEqual(resolveCalendarDragEdgeDirection({ clientX: 400 }, grid), "");
  });

  it("does not offer an edge target outside the calendar grid or without a valid day", () => {
    assert.strictEqual(resolveCalendarDragEdgeDirection({ clientX: 99 }, buildGrid()), "");
    global.document.createElement = () => assert.fail("no indicator should be created");
    global.document.body = {};
    const navigate = () => assert.fail("no navigation should be scheduled");
    updateCalendarDragEdgeNavigation({ clientX: 680 }, buildGrid(), navigate);
    updateCalendarDragEdgeNavigation({ clientX: 680 }, buildGrid(["invalid"]), navigate);
  });

  it("shows and clears the edge indicator as the pointer enters and leaves a target", () => {
    const timers = new Map();
    const { setTimeout, clearTimeout } = global;
    restoreTimers = () => Object.assign(global, { setTimeout, clearTimeout });
    global.setTimeout = (callback) => {
      const timer = Symbol();
      timers.set(timer, callback);
      return timer;
    };
    global.clearTimeout = (timer) => timers.delete(timer);
    const indicators = [];
    global.document.body = {
      appendChild: (node) => {
        node.isConnected = true;
        indicators.push(node);
      }
    };
    global.document.createElement = () => ({
      dataset: {}, style: {}, setAttribute: () => {}, remove() { this.isConnected = false; }
    });
    const grid = buildGrid(["2026-11-19", "2026-11-20", "2026-11-21"]);
    const navigate = () => assert.fail("leaving the edge must cancel navigation");

    updateCalendarDragEdgeNavigation({ clientX: 680, clientY: 80 }, grid, navigate);
    assert.strictEqual(indicators[0].dataset.direction, "forward");
    assert.deepStrictEqual(indicators[0].style, {
      left: "640px", top: "20px", width: "60px", height: "480px"
    });
    assert.ok(!indicators[0].textContent);
    updateCalendarDragEdgeNavigation({ clientX: 680, clientY: 160 }, grid, navigate);
    assert.strictEqual(indicators.length, 1);
    assert.strictEqual(indicators[0].style.top, "20px");
    updateCalendarDragEdgeNavigation({ clientX: 120 }, grid, navigate);
    assert.strictEqual(indicators[1].dataset.direction, "backward");
    assert.strictEqual(indicators[1].style.left, "100px");
    updateCalendarDragEdgeNavigation({ clientX: 400, clientY: 80 }, grid, navigate);
    assert.ok(indicators.every((indicator) => !indicator.isConnected));
    assert.strictEqual(timers.size, 0);
    global.document.body = null;
    updateCalendarDragEdgeNavigation({ clientX: 680, clientY: 80 }, grid, navigate);
  });
});
