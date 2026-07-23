import assert from "assert";
import { describe, it } from "mocha";

class FakeElement {
  constructor(value = "") {
    this.value = value;
    this.listeners = {};
    this.attributes = {};
    this.dataset = {};
    this.iconElement = null;
    this.innerHTML = "";
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  querySelector(selector) {
    return selector === "[data-test-skedpal='task-duration-sync-icon']"
      ? this.iconElement
      : null;
  }
}

global.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => new FakeElement()
};

const { setupTaskDurationControls } = await import("../src/ui/tasks/task-duration-listeners.js");

describe("task duration listeners", () => {
  it("keeps min block at or below duration when sync is off", () => {
    const durationInput = new FakeElement("30m");
    const minBlockInput = new FakeElement("1h");

    const cleanup = setupTaskDurationControls({ durationInput, minBlockInput });

    assert.strictEqual(minBlockInput.value, "30m");

    durationInput.value = "15m";
    durationInput.listeners.change();
    assert.strictEqual(minBlockInput.value, "15m");

    cleanup();
    assert.strictEqual(durationInput.listeners.change, undefined);
    assert.strictEqual(minBlockInput.listeners.change, undefined);
  });

  it("can leave min block unbounded when sync is off", () => {
    const durationInput = new FakeElement("30m");
    const minBlockInput = new FakeElement("1h");

    const cleanup = setupTaskDurationControls({
      durationInput,
      minBlockInput,
      enforceMinBlockBound: false
    });

    assert.strictEqual(minBlockInput.value, "1h");

    durationInput.value = "15m";
    durationInput.listeners.change();
    assert.strictEqual(minBlockInput.value, "1h");

    cleanup();
  });

  it("keeps blank values blank when blank inputs are allowed", () => {
    const durationInput = new FakeElement("");
    const minBlockInput = new FakeElement("");

    const cleanup = setupTaskDurationControls({
      durationInput,
      minBlockInput,
      allowBlank: true
    });

    assert.strictEqual(durationInput.value, "");
    assert.strictEqual(minBlockInput.value, "");

    cleanup();
  });

  it("copies duration changes to min block when sync is pressed", () => {
    const durationInput = new FakeElement("30m");
    const minBlockInput = new FakeElement("15m");
    const syncButton = new FakeElement();
    const icon = new FakeElement();
    syncButton.iconElement = icon;
    syncButton.setAttribute("aria-pressed", "true");

    const cleanup = setupTaskDurationControls({ durationInput, minBlockInput, syncButton });

    assert.ok(icon.innerHTML.includes("<svg"));
    assert.strictEqual(syncButton.dataset.syncState, "connected");
    assert.strictEqual(syncButton.getAttribute("aria-label"), "Disconnect duration and minimum block length");
    assert.strictEqual(syncButton.getAttribute("data-skedpal-tooltip"), "Linked");
    assert.strictEqual(minBlockInput.value, "30m");

    durationInput.value = "1h";
    durationInput.listeners.change();
    assert.strictEqual(minBlockInput.value, "1h");

    cleanup();
    assert.strictEqual(syncButton.listeners.click, undefined);
  });

  it("copies min block changes to duration when sync is pressed", () => {
    const durationInput = new FakeElement("30m");
    const minBlockInput = new FakeElement("30m");
    const syncButton = new FakeElement();
    syncButton.setAttribute("aria-pressed", "true");

    const cleanup = setupTaskDurationControls({ durationInput, minBlockInput, syncButton });

    minBlockInput.value = "45m";
    minBlockInput.listeners.change();
    assert.strictEqual(durationInput.value, "45m");

    cleanup();
  });

  it("copies duration to min block when sync is toggled on", () => {
    const durationInput = new FakeElement("1h");
    const minBlockInput = new FakeElement("15m");
    const syncButton = new FakeElement();
    const icon = new FakeElement();
    syncButton.iconElement = icon;
    syncButton.setAttribute("aria-pressed", "false");
    const clickEvent = {
      prevented: false,
      preventDefault() {
        this.prevented = true;
      }
    };

    const cleanup = setupTaskDurationControls({ durationInput, minBlockInput, syncButton });

    assert.ok(icon.innerHTML.includes("M4 4l12 12"));
    assert.strictEqual(syncButton.dataset.syncState, "disconnected");
    assert.strictEqual(syncButton.getAttribute("aria-label"), "Connect duration and minimum block length");
    assert.strictEqual(syncButton.getAttribute("data-skedpal-tooltip"), "Unlinked");

    syncButton.listeners.click(clickEvent);
    assert.strictEqual(clickEvent.prevented, true);
    assert.strictEqual(syncButton.getAttribute("aria-pressed"), "true");
    assert.strictEqual(syncButton.dataset.syncState, "connected");
    assert.strictEqual(syncButton.getAttribute("data-skedpal-tooltip"), "Linked");
    assert.ok(!icon.innerHTML.includes("M4 4l12 12"));
    assert.strictEqual(minBlockInput.value, "1h");

    cleanup();
  });
});
