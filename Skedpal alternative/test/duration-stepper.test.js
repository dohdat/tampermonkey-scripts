import assert from "assert";
import { describe, it } from "mocha";
import {
  bindMinutesStepper,
  setupMinutesFieldControls
} from "../src/ui/duration-stepper.js";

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
    assert.strictEqual(decreaseBtn.listeners.click, undefined);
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
