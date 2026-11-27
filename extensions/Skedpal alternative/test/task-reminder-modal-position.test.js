import assert from "assert";
import { beforeEach, describe, it } from "mocha";

import { domRefs } from "../src/ui/constants.js";
import {
  applyReminderPanelPosition,
  resetReminderPanelPosition,
  resolveReminderAnchorFromEvent
} from "../src/ui/tasks/task-reminder-modal-position.js";

class FakeElement {
  constructor() {
    this.style = {};
    this.children = [];
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  querySelector(selector) {
    return this.children.find(
      (child) => child.attributes?.["data-test-skedpal"] === "task-reminder-panel" &&
        selector === '[data-test-skedpal="task-reminder-panel"]'
    ) || null;
  }

  getBoundingClientRect() {
    return { left: 20, top: 40, width: 80, height: 24 };
  }
}

describe("task reminder modal position", () => {
  beforeEach(() => {
    global.window = { innerWidth: 1280, innerHeight: 720 };
    domRefs.taskReminderModal = null;
  });

  it("resolves anchors from click coordinates and target bounds", () => {
    assert.deepStrictEqual(resolveReminderAnchorFromEvent({ clientX: 120, clientY: 160 }), {
      x: 120,
      y: 160
    });

    const target = new FakeElement();
    const originalHTMLElement = global.HTMLElement;
    global.HTMLElement = FakeElement;
    assert.deepStrictEqual(resolveReminderAnchorFromEvent({ target }), {
      x: 60,
      y: 52
    });
    assert.strictEqual(resolveReminderAnchorFromEvent({ target: {} }), null);
    assert.strictEqual(resolveReminderAnchorFromEvent(null), null);
    global.HTMLElement = originalHTMLElement;
  });

  it("positions and resets the reminder panel", () => {
    const modal = new FakeElement();
    const panel = new FakeElement();
    panel.attributes = { "data-test-skedpal": "task-reminder-panel" };
    panel.getBoundingClientRect = () => ({ width: 360, height: 420 });
    modal.appendChild(panel);
    domRefs.taskReminderModal = modal;

    applyReminderPanelPosition({ x: 200, y: 150 });
    assert.strictEqual(panel.style.position, "fixed");
    assert.ok(panel.style.left);
    assert.ok(panel.style.top);
    assert.strictEqual(panel.style.maxHeight, "582px");

    resetReminderPanelPosition();
    assert.strictEqual(panel.style.position, "");
    assert.strictEqual(panel.style.left, "");
    assert.strictEqual(panel.style.top, "");
    assert.strictEqual(panel.style.maxHeight, "");
  });

  it("caps a positioned reminder panel to the viewport space below it", () => {
    const modal = new FakeElement();
    const panel = new FakeElement();
    panel.attributes = { "data-test-skedpal": "task-reminder-panel" };
    panel.getBoundingClientRect = () => ({ width: 360, height: 120 });
    modal.appendChild(panel);
    domRefs.taskReminderModal = modal;

    applyReminderPanelPosition({ x: 200, y: 520 });

    assert.strictEqual(panel.style.top, "496px");
    assert.strictEqual(panel.style.maxHeight, "212px");
  });

  it("keeps bulk reminders above the active toolbar, including keyboard opens on shorter screens", () => {
    const originalBulkToolbar = domRefs.taskBulkEditBanner;
    const originalSelectionToolbar = domRefs.taskSelectionBanner;
    const modal = new FakeElement();
    const panel = new FakeElement();
    panel.attributes = { "data-test-skedpal": "task-reminder-panel" };
    panel.getBoundingClientRect = () => ({ width: 360, height: 420 });
    modal.appendChild(panel);
    domRefs.taskReminderModal = modal;
    domRefs.taskBulkEditBanner = {
      getBoundingClientRect: () => ({ left: 300, top: 640, width: 680, height: 46 })
    };
    try {
      applyReminderPanelPosition({ x: 700, y: 655 }, { avoidTaskToolbar: true });
      assert.strictEqual(panel.style.top, "208px");
      assert.strictEqual(panel.style.maxHeight, "420px");

      window.innerHeight = 340;
      domRefs.taskBulkEditBanner = { getBoundingClientRect: () => ({ height: 0 }) };
      domRefs.taskSelectionBanner = {
        getBoundingClientRect: () => ({ left: 300, top: 280, width: 680, height: 46 })
      };
      applyReminderPanelPosition(null, { avoidTaskToolbar: true });
      assert.strictEqual(panel.style.left, "460px");
      assert.strictEqual(panel.style.top, "12px");
      assert.strictEqual(panel.style.maxHeight, "256px");
    } finally {
      domRefs.taskBulkEditBanner = originalBulkToolbar;
      domRefs.taskSelectionBanner = originalSelectionToolbar;
    }
  });

  it("safely no-ops when the reminder panel is unavailable", () => {
    domRefs.taskReminderModal = new FakeElement();

    applyReminderPanelPosition({ x: 100, y: 120 });
    resetReminderPanelPosition();

    assert.ok(true);
  });
});
