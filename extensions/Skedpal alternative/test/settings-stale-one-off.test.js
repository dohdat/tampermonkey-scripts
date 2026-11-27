import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  getElementById: () => null,
  querySelector: () => null
};

const {
  initStaleOneOffTaskDaysSetting,
  normalizeStaleOneOffTaskDays,
  updateStaleOneOffTaskDaysInputValue
} = await import("../src/ui/settings-stale-one-off.js");

class FakeInput {
  constructor(value = "") {
    this.value = value;
    this.min = "";
    this.max = "";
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

describe("old one-off task setting", () => {
  it("normalizes invalid threshold values to the default", () => {
    assert.strictEqual(normalizeStaleOneOffTaskDays("bad"), 14);
    assert.strictEqual(normalizeStaleOneOffTaskDays(0), 1);
    assert.strictEqual(normalizeStaleOneOffTaskDays(999), 365);
  });

  it("syncs and persists the threshold input", async () => {
    const input = new FakeInput();
    const saved = [];
    updateStaleOneOffTaskDaysInputValue(input, { staleOneOffTaskDays: 21 });
    assert.strictEqual(input.value, "21");

    const cleanup = initStaleOneOffTaskDaysSetting(async (partial) => {
      saved.push(partial);
    }, input);
    input.value = "30";
    await input.listeners.change();

    assert.deepStrictEqual(saved, [{ staleOneOffTaskDays: 30 }]);
    assert.strictEqual(input.value, "30");
    cleanup();
    assert.strictEqual(input.listeners.change, undefined);
  });
});
