import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";

import { domRefs } from "../src/ui/constants.js";
import { state } from "../src/ui/state/page-state.js";
import {
  formatAutoRescheduleLastRun,
  handleAutoRescheduleLastRunMessage,
  initAutoRescheduleSetting,
  syncBackgroundAutoRescheduleAlarm,
  updateAutoRescheduleInputValue
} from "../src/ui/settings-auto-reschedule.js";

class FakeInput {
  constructor(value = "") {
    this.value = value;
    this.checked = false;
    this.disabled = false;
    this.min = "";
    this.max = "";
    this.textContent = "";
    this.listeners = new Map();
    this.classes = new Set();
    this.classList = {
      toggle: (className, enabled) => {
        if (enabled) {
          this.classes.add(className);
        } else {
          this.classes.delete(className);
        }
      },
      contains: (className) => this.classes.has(className)
    };
  }

  addEventListener(type, handler) {
    this.listeners.set(type, handler);
  }

  removeEventListener(type, handler) {
    if (this.listeners.get(type) === handler) {
      this.listeners.delete(type);
    }
  }

  dispatch(type) {
    return this.listeners.get(type)?.();
  }
}

describe("settings auto-reschedule UI", () => {
  const originalEnabled = domRefs.autoRescheduleEnabledCheckbox;
  const originalHours = domRefs.autoRescheduleHoursInput;
  const originalLastRun = domRefs.autoRescheduleLastRunValue;
  const originalChrome = globalThis.chrome;
  let previousSettings = null;

  beforeEach(() => {
    previousSettings = state.settingsCache;
  });

  afterEach(() => {
    domRefs.autoRescheduleEnabledCheckbox = originalEnabled;
    domRefs.autoRescheduleHoursInput = originalHours;
    domRefs.autoRescheduleLastRunValue = originalLastRun;
    state.settingsCache = previousSettings;
    globalThis.chrome = originalChrome;
  });

  it("syncs the toggle and disables the interval input when automation is off", () => {
    const enabled = new FakeInput();
    const hours = new FakeInput("2");
    const lastRun = new FakeInput();
    domRefs.autoRescheduleEnabledCheckbox = enabled;
    domRefs.autoRescheduleHoursInput = hours;
    domRefs.autoRescheduleLastRunValue = lastRun;
    state.settingsCache = {
      autoReschedule: false,
      autoRescheduleIntervalHours: 0,
      autoRescheduleLastRunAt: null
    };

    updateAutoRescheduleInputValue();

    assert.strictEqual(enabled.checked, false);
    assert.strictEqual(hours.value, "0");
    assert.strictEqual(hours.disabled, true);
    assert.strictEqual(hours.classList.contains("opacity-60"), true);
    assert.strictEqual(lastRun.textContent, "Never");
  });

  it("formats the last automatic run timestamp", () => {
    const label = formatAutoRescheduleLastRun("2026-05-08T15:30:00.000Z");

    assert.match(label, /2026|May|8|5\/8/);
    assert.strictEqual(formatAutoRescheduleLastRun("bad"), "Never");
  });

  it("enables automation at the legacy two-hour interval and removes listeners on cleanup", async () => {
    const enabled = new FakeInput();
    const hours = new FakeInput("0");
    const saved = [];
    domRefs.autoRescheduleEnabledCheckbox = enabled;
    domRefs.autoRescheduleHoursInput = hours;
    state.settingsCache = { autoReschedule: false, autoRescheduleIntervalHours: 0 };
    const cleanup = initAutoRescheduleSetting(async (partial) => {
      saved.push(partial);
      state.settingsCache = { ...state.settingsCache, ...partial };
    });

    enabled.checked = true;
    await enabled.dispatch("change");

    assert.deepStrictEqual(saved.at(-1), {
      autoReschedule: true,
      autoRescheduleIntervalHours: 2
    });
    assert.strictEqual(enabled.checked, true);
    assert.strictEqual(hours.value, "2");
    assert.strictEqual(hours.disabled, false);

    cleanup();
    assert.strictEqual(enabled.listeners.has("change"), false);
    assert.strictEqual(hours.listeners.has("change"), false);
  });

  it("persists direct interval changes and syncs the background alarm", async () => {
    const enabled = new FakeInput();
    const hours = new FakeInput("2");
    const saved = [];
    const messages = [];
    domRefs.autoRescheduleEnabledCheckbox = enabled;
    domRefs.autoRescheduleHoursInput = hours;
    state.settingsCache = { autoReschedule: true, autoRescheduleIntervalHours: 2 };
    globalThis.chrome = {
      runtime: {
        sendMessage: (message, callback) => {
          messages.push(message);
          callback();
        },
        lastError: null
      }
    };
    initAutoRescheduleSetting(async (partial) => {
      saved.push(partial);
      state.settingsCache = { ...state.settingsCache, ...partial };
    });

    hours.value = "5";
    await hours.dispatch("change");

    assert.deepStrictEqual(saved.at(-1), {
      autoReschedule: true,
      autoRescheduleIntervalHours: 5
    });
    assert.deepStrictEqual(messages.at(-1), {
      type: "auto-reschedule-settings-updated"
    });
  });

  it("updates the visible last-run value from background notifications", () => {
    const lastRun = new FakeInput();
    domRefs.autoRescheduleLastRunValue = lastRun;
    state.settingsCache = {
      autoReschedule: true,
      autoRescheduleIntervalHours: 2,
      autoRescheduleLastRunAt: null
    };

    const handled = handleAutoRescheduleLastRunMessage({
      type: "auto-reschedule-last-run-updated",
      autoRescheduleLastRunAt: "2026-05-13T19:55:00.000Z"
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(
      state.settingsCache.autoRescheduleLastRunAt,
      "2026-05-13T19:55:00.000Z"
    );
    assert.match(lastRun.textContent, /2026|May|5\/13|13/);
  });

  it("registers and cleans up the last-run background listener", () => {
    const enabled = new FakeInput();
    const hours = new FakeInput("2");
    const listeners = [];
    domRefs.autoRescheduleEnabledCheckbox = enabled;
    domRefs.autoRescheduleHoursInput = hours;
    state.settingsCache = { autoReschedule: true, autoRescheduleIntervalHours: 2 };
    globalThis.chrome = {
      runtime: {
        onMessage: {
          addListener: (handler) => listeners.push(handler),
          removeListener: (handler) => {
            const index = listeners.indexOf(handler);
            if (index >= 0) {
              listeners.splice(index, 1);
            }
          }
        }
      }
    };

    const cleanup = initAutoRescheduleSetting(async () => {});

    assert.strictEqual(listeners.length, 1);
    cleanup();
    assert.strictEqual(listeners.length, 0);
  });

  it("returns a no-op cleanup when auto-reschedule controls are missing", () => {
    domRefs.autoRescheduleEnabledCheckbox = null;
    domRefs.autoRescheduleHoursInput = null;

    assert.doesNotThrow(() => initAutoRescheduleSetting(async () => {})());
  });

  it("does not send a background sync message without the Chrome runtime", () => {
    globalThis.chrome = null;

    assert.doesNotThrow(() => syncBackgroundAutoRescheduleAlarm());
  });
});
