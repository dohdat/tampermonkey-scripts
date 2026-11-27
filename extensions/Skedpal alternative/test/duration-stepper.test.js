import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  getElementById: () => null,
  querySelectorAll: () => []
};

const {
  attachNumberFieldStepper,
  bindNumberStepper,
  bindMinutesStepper,
  setupMinutesFieldControls
} = await import("../src/ui/duration-stepper.js");

function installFakeTimers() {
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  let nextId = 1;
  const timeouts = new Map();

  global.setTimeout = (callback) => {
    const id = nextId;
    nextId += 1;
    timeouts.set(id, callback);
    return id;
  };
  global.clearTimeout = (id) => {
    timeouts.delete(id);
  };

  return {
    runTimeouts: () => {
      const callbacks = [...timeouts.values()];
      timeouts.clear();
      callbacks.forEach((callback) => callback());
    },
    getTimerCount: () => timeouts.size,
    restore: () => {
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  };
}

class FakeElement {
  constructor(value = "") {
    this.value = value;
    this.min = "";
    this.max = "";
    this.step = "";
    this.listeners = {};
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.parentNode = null;
    this.nextSibling = null;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  appendChild(child) {
    if (child.parentNode) {
      child.parentNode.children = child.parentNode.children.filter((item) => item !== child);
    }
    child.parentNode = this;
    this.children.push(child);
    this.syncSiblings();
    return child;
  }

  insertBefore(child, reference) {
    if (child.parentNode) {
      child.parentNode.children = child.parentNode.children.filter((item) => item !== child);
    }
    const index = this.children.indexOf(reference);
    child.parentNode = this;
    if (index === -1) {
      this.children.push(child);
    } else {
      this.children.splice(index, 0, child);
    }
    this.syncSiblings();
    return child;
  }

  remove() {
    if (!this.parentNode) {return;}
    this.parentNode.children = this.parentNode.children.filter((item) => item !== this);
    this.parentNode.syncSiblings();
    this.parentNode = null;
  }

  syncSiblings() {
    this.children.forEach((child, index) => {
      child.nextSibling = this.children[index + 1] || null;
    });
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  getAttribute(name) {
    return this.attributes[name] || "";
  }
}

describe("duration stepper", () => {
  it("steps the field value through both controls and removes listeners on cleanup", () => {
    const input = new FakeElement("1h");
    const increaseBtn = new FakeElement();
    const decreaseBtn = new FakeElement();
    const changedValues = [];

    const cleanup = bindMinutesStepper({
      input,
      increaseBtn,
      decreaseBtn,
      onChange: (field) => changedValues.push(field.value)
    });

    increaseBtn.listeners.click();
    assert.strictEqual(input.value, "1h 15m");

    decreaseBtn.listeners.click();
    assert.strictEqual(input.value, "1h");
    assert.deepStrictEqual(changedValues, ["1h 15m", "1h"]);

    cleanup();
    assert.strictEqual(increaseBtn.listeners.click, undefined);
    assert.strictEqual(increaseBtn.listeners.pointerdown, undefined);
    assert.strictEqual(increaseBtn.listeners.pointerup, undefined);
    assert.strictEqual(increaseBtn.listeners.pointerleave, undefined);
    assert.strictEqual(increaseBtn.listeners.pointercancel, undefined);
    assert.strictEqual(decreaseBtn.listeners.click, undefined);
    assert.strictEqual(decreaseBtn.listeners.pointerdown, undefined);
  });

  it("repeats stepper changes while holding a control and suppresses the release click", () => {
    const timers = installFakeTimers();
    try {
      const input = new FakeElement("30m");
      const increaseBtn = new FakeElement();
      const changedValues = [];
      const clickEvent = {
        prevented: false,
        stopped: false,
        preventDefault() { this.prevented = true; },
        stopPropagation() { this.stopped = true; }
      };

      const cleanup = bindMinutesStepper({
        input,
        increaseBtn,
        onChange: (field) => changedValues.push(field.value)
      });

      increaseBtn.listeners.pointerdown({ button: 0 });
      assert.strictEqual(input.value, "30m");
      timers.runTimeouts();
      assert.strictEqual(input.value, "45m");
      timers.runTimeouts();
      timers.runTimeouts();
      assert.strictEqual(input.value, "1h 15m");
      increaseBtn.listeners.pointerup();
      increaseBtn.listeners.click(clickEvent);

      assert.strictEqual(input.value, "1h 15m");
      assert.strictEqual(clickEvent.prevented, true);
      assert.strictEqual(clickEvent.stopped, true);
      assert.deepStrictEqual(changedValues, ["45m", "1h", "1h 15m"]);

      cleanup();
      assert.strictEqual(timers.getTimerCount(), 0);
    } finally {
      timers.restore();
    }
  });

  it("steps plain number fields using min, max, and decimal step values", () => {
    const input = new FakeElement("2");
    input.min = "1";
    input.max = "3";
    input.step = "0.5";
    const increaseBtn = new FakeElement();
    const decreaseBtn = new FakeElement();
    const changedValues = [];

    const cleanup = bindNumberStepper({
      input,
      increaseBtn,
      decreaseBtn,
      onChange: (field) => changedValues.push(field.value)
    });

    increaseBtn.listeners.click();
    assert.strictEqual(input.value, "2.5");
    increaseBtn.listeners.click();
    increaseBtn.listeners.click();
    assert.strictEqual(input.value, "3");
    decreaseBtn.listeners.click();
    assert.strictEqual(input.value, "2.5");
    assert.deepStrictEqual(changedValues, ["2.5", "3", "3", "2.5"]);

    cleanup();
    assert.strictEqual(increaseBtn.listeners.click, undefined);
    assert.strictEqual(decreaseBtn.listeners.click, undefined);
  });

  it("starts invalid number fields from their minimum or zero fallback", () => {
    const minInput = new FakeElement("bad");
    minInput.min = "2";
    const zeroInput = new FakeElement("bad");
    const minIncreaseBtn = new FakeElement();
    const zeroIncreaseBtn = new FakeElement();

    const cleanupMin = bindNumberStepper({ input: minInput, increaseBtn: minIncreaseBtn });
    const cleanupZero = bindNumberStepper({ input: zeroInput, increaseBtn: zeroIncreaseBtn });

    minIncreaseBtn.listeners.click();
    zeroIncreaseBtn.listeners.click();
    assert.strictEqual(minInput.value, "3");
    assert.strictEqual(zeroInput.value, "1");

    cleanupMin();
    cleanupZero();
  });

  it("attaches custom number controls around a field and restores it on cleanup", () => {
    const originalCreateElement = global.document.createElement;
    global.document.createElement = () => new FakeElement();
    try {
      const parent = new FakeElement();
      const input = new FakeElement("1");
      input.min = "1";
      input.max = "3";
      input.step = "1";
      input.setAttribute("aria-label", "Repeat interval");
      parent.appendChild(input);

      const cleanup = attachNumberFieldStepper({
        input,
        testId: "task-repeat-interval",
        wrapClassName: "task-repeat-number-wrap"
      });
      const noopCleanup = attachNumberFieldStepper({ input, testId: "duplicate" });
      const wrap = parent.children[0];
      const stepper = wrap.children[1];
      const increase = stepper.children[0];

      assert.strictEqual(input.parentNode, wrap);
      assert.strictEqual(wrap.attributes["data-test-skedpal"], "task-repeat-interval-wrap");
      assert.strictEqual(stepper.attributes["data-test-skedpal"], "task-repeat-interval-stepper");
      increase.listeners.click();
      assert.strictEqual(input.value, "2");
      noopCleanup();
      cleanup();

      assert.strictEqual(parent.children[0], input);
      assert.strictEqual(input.parentNode, parent);
      assert.strictEqual(input.dataset.numberStepperAttached, undefined);
      assert.strictEqual(increase.listeners.click, undefined);
    } finally {
      global.document.createElement = originalCreateElement;
    }
  });

  it("restores a stepped field when cleanup runs after wrapper detachment", () => {
    const originalCreateElement = global.document.createElement;
    global.document.createElement = () => new FakeElement();
    try {
      const parent = new FakeElement();
      const input = new FakeElement("1");
      parent.appendChild(input);
      const cleanup = attachNumberFieldStepper({
        input,
        testId: "task-repeat-end-count",
        wrapClassName: "task-repeat-number-wrap"
      });
      const wrap = parent.children[0];
      wrap.parentNode = null;
      input.parentNode = null;

      cleanup();

      assert.strictEqual(input.parentNode, parent);
      assert.ok(parent.children.includes(input));
    } finally {
      global.document.createElement = originalCreateElement;
    }
  });

  it("clears pending hold timers on cleanup", () => {
    const timers = installFakeTimers();
    try {
      const input = new FakeElement("30m");
      const increaseBtn = new FakeElement();
      const cleanup = bindMinutesStepper({ input, increaseBtn });

      increaseBtn.listeners.pointerdown({ button: 0 });
      assert.strictEqual(timers.getTimerCount(), 1);
      cleanup();
      timers.runTimeouts();

      assert.strictEqual(input.value, "30m");
      assert.strictEqual(timers.getTimerCount(), 0);
    } finally {
      timers.restore();
    }
  });

  it("formats the field on init and responds to blur and change events", () => {
    const input = new FakeElement("90");
    const calls = [];

    const cleanup = setupMinutesFieldControls({
      input,
      onChange: (field) => calls.push(field.value)
    });

    assert.strictEqual(input.value, "1h 30m");
    assert.deepStrictEqual(calls, ["1h 30m"]);

    input.value = "45";
    input.listeners.blur();
    assert.strictEqual(input.value, "45m");

    input.value = "2h";
    input.listeners.change();
    assert.strictEqual(input.value, "2h");
    assert.deepStrictEqual(calls, ["1h 30m", "45m", "2h"]);

    cleanup();
    assert.strictEqual(input.listeners.blur, undefined);
    assert.strictEqual(input.listeners.change, undefined);
  });

  it("handles missing controls and blank values without throwing", () => {
    const blankInput = new FakeElement("");
    const cleanup = setupMinutesFieldControls({
      input: blankInput,
      allowBlank: true
    });
    assert.strictEqual(blankInput.value, "");
    assert.doesNotThrow(() => cleanup());

    const stepperCleanup = bindMinutesStepper();
    assert.doesNotThrow(() => stepperCleanup());
  });
});
