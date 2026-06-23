import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  getElementById: () => null,
  querySelector: () => null
};

const {
  initScheduleGroupWindowSetting,
  updateScheduleGroupWindowInputValue
} = await import("../src/ui/settings-schedule-group-window.js");

class FakeInput {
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

describe("schedule group window setting", () => {
  it("syncs and persists the group window input", async () => {
    const input = new FakeInput();
    const saved = [];
    updateScheduleGroupWindowInputValue(input, { scheduleGroupWindowDays: 14 });
    assert.strictEqual(input.value, "14");

    const cleanup = initScheduleGroupWindowSetting(async (partial) => {
      saved.push(partial);
    }, input);
    input.value = "21";
    await input.listeners.change();

    assert.deepStrictEqual(saved, [{ scheduleGroupWindowDays: 21 }]);
    assert.strictEqual(input.value, "21");
    cleanup();
    assert.strictEqual(input.listeners.change, undefined);
  });

  it("clamps invalid group window values", async () => {
    const input = new FakeInput();
    const saved = [];
    const cleanup = initScheduleGroupWindowSetting(async (partial) => {
      saved.push(partial);
    }, input);
    input.value = "999";

    await input.listeners.change();

    assert.deepStrictEqual(saved, [{ scheduleGroupWindowDays: 60 }]);
    assert.strictEqual(input.value, "60");
    cleanup();
  });
});
