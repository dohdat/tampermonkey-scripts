import assert from "assert";
import { describe, it } from "mocha";
import {
  bindMinutesStepper,
  setupMinutesFieldControls
} from "../src/ui/duration-stepper.js";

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
