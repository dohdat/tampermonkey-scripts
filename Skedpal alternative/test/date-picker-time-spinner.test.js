import assert from "assert";
import { describe, it } from "mocha";

import { bindDatePickerTimeInputs, bindDatePickerTimeSpinner } from "../src/ui/date-picker-time-spinner.js";

class FakeSpinner {
  constructor() {
    this.listeners = {};
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {delete this.listeners[type];}
  }
}

function createStepButton(part, direction) {
  return {
    dataset: {
      datePickerTimeStep: part,
      datePickerTimeDirection: String(direction)
    },
    closest(selector) {
      return selector === "[data-date-picker-time-step]" ? this : null;
    }
  };
}

function installFakeTimers() {
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  const timers = new Map();
  let nextId = 1;
  global.setTimeout = (callback) => {
    const id = nextId;
    nextId += 1;
    timers.set(id, callback);
    return id;
  };
  global.clearTimeout = (id) => timers.delete(id);

  return {
    runNext() {
      const [id, callback] = timers.entries().next().value || [];
      if (id === undefined) {return;}
      timers.delete(id);
      callback();
    },
    getTimerCount() {
      return timers.size;
    },
    restore() {
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  };
}

describe("date picker time spinner", () => {
  it("repeats held hour and minute controls without repeating their release click", () => {
    const timers = installFakeTimers();
    try {
      const spinner = new FakeSpinner();
      const steps = [];
      const hourIncrease = createStepButton("hour", 1);
      const minuteDecrease = createStepButton("minute", -1);
      const clickEvent = {
        target: hourIncrease,
        preventDefault() { this.prevented = true; },
        stopPropagation() { this.stopped = true; }
      };
      const cleanup = bindDatePickerTimeSpinner({
        spinner,
        onStep: (part, direction) => steps.push([part, direction])
      });

      spinner.listeners.pointerdown({ button: 0, target: hourIncrease });
      timers.runNext();
      timers.runNext();
      spinner.listeners.pointerup();
      spinner.listeners.click(clickEvent);
      spinner.listeners.pointerdown({ button: 0, target: minuteDecrease });
      timers.runNext();
      spinner.listeners.pointercancel();

      assert.deepStrictEqual(steps, [["hour", 1], ["hour", 1], ["minute", -1]]);
      assert.strictEqual(clickEvent.prevented, true);
      assert.strictEqual(clickEvent.stopped, true);
      cleanup();
      assert.strictEqual(timers.getTimerCount(), 0);
      assert.deepStrictEqual(spinner.listeners, {});
    } finally {
      timers.restore();
    }
  });

  it("keeps normal clicks, including AM/PM, as single steps", () => {
    const spinner = new FakeSpinner();
    const steps = [];
    const meridiem = createStepButton("meridiem", 1);
    const minuteIncrease = createStepButton("minute", 1);
    const cleanup = bindDatePickerTimeSpinner({
      spinner,
      onStep: (part, direction) => steps.push([part, direction])
    });

    spinner.listeners.click({ target: meridiem });
    spinner.listeners.click({ target: minuteIncrease });

    assert.deepStrictEqual(steps, [["meridiem", 1], ["minute", 1]]);
    cleanup();
  });

  it("commits typed hour and minute values on change or Enter", () => {
    const hourInput = new FakeSpinner();
    hourInput.dataset = { datePickerTimeInput: "hour" };
    hourInput.value = "05";
    hourInput.blur = () => {hourInput.didBlur = true;};
    const minuteInput = new FakeSpinner();
    minuteInput.dataset = { datePickerTimeInput: "minute" };
    minuteInput.value = "07";
    const changes = [];
    const cleanup = bindDatePickerTimeInputs({
      hourInput,
      minuteInput,
      onChange: (part, value) => changes.push([part, value])
    });

    minuteInput.listeners.change({ currentTarget: minuteInput });
    hourInput.listeners.keydown({
      key: "Enter",
      currentTarget: hourInput,
      preventDefault() {this.prevented = true;}
    });

    assert.deepStrictEqual(changes, [["minute", "07"], ["hour", "05"]]);
    assert.strictEqual(hourInput.didBlur, true);
    cleanup();
    assert.deepStrictEqual(hourInput.listeners, {});
    assert.deepStrictEqual(minuteInput.listeners, {});
  });
});
