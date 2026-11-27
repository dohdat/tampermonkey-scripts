import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  querySelector: () => null,
  getElementById: () => null,
  createElement: () => ({
    style: {},
    setAttribute: () => {},
    appendChild: () => {},
    classList: { toggle: () => {} }
  }),
  head: { appendChild: () => {} }
};
global.window = {
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => {}
};

const { setupReportPrewarm } = await import("../src/ui/report-prewarm.js");

class FakeButton {
  constructor(view) {
    this.dataset = { view };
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

  dispatch(type, extra = {}) {
    this.listeners[type]?.({
      currentTarget: this,
      relatedTarget: null,
      ...extra
    });
  }
}

describe("report prewarm", () => {
  it("prewarms the report from hover/focus and cleans up listeners", () => {
    const button = new FakeButton("report");
    let prewarmCount = 0;
    let timerCallback = null;
    let clearedTimer = null;
    const cleanup = setupReportPrewarm([button], {
      prewarmFn: () => {
        prewarmCount += 1;
      },
      setTimeoutFn: (callback, delay) => {
        assert.strictEqual(delay, 80);
        timerCallback = callback;
        return 7;
      },
      clearTimeoutFn: (id) => {
        clearedTimer = id;
      }
    });

    button.dispatch("pointerover");
    assert.strictEqual(prewarmCount, 0);
    timerCallback();
    assert.strictEqual(prewarmCount, 1);

    button.dispatch("focusin");
    button.dispatch("focusout");
    assert.strictEqual(clearedTimer, 7);

    cleanup();
    assert.deepStrictEqual(button.listeners, {});
  });

  it("keeps the queued prewarm when focus stays on the report button", () => {
    const button = new FakeButton("report");
    let clearedTimer = null;
    const cleanup = setupReportPrewarm([button], {
      prewarmFn: () => {},
      setTimeoutFn: () => 11,
      clearTimeoutFn: (id) => {
        clearedTimer = id;
      }
    });

    button.dispatch("pointerover");
    button.dispatch("pointerout", { relatedTarget: button });
    assert.strictEqual(clearedTimer, null);
    button.dataset.view = "tasks";
    button.dispatch("pointerout");
    assert.strictEqual(clearedTimer, null);
    button.dataset.view = "report";
    button.dispatch("pointerout");
    assert.strictEqual(clearedTimer, 11);

    cleanup();
  });

  it("returns a cleanup no-op when no report nav button is present", () => {
    const tasksButton = new FakeButton("tasks");
    const cleanup = setupReportPrewarm([tasksButton]);

    cleanup();

    assert.deepStrictEqual(tasksButton.listeners, {});
  });

  it("handles a missing nav button list", () => {
    const cleanup = setupReportPrewarm(null);

    cleanup();

    assert.ok(true);
  });

  it("uses the default timer functions when custom timers are not provided", () => {
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    const button = new FakeButton("report");
    let timerDelay = null;
    let clearedTimer = null;
    let cleanup = () => {};

    try {
      global.setTimeout = (_callback, delay) => {
        timerDelay = delay;
        return 19;
      };
      global.clearTimeout = (id) => {
        clearedTimer = id;
      };
      cleanup = setupReportPrewarm([button], { prewarmFn: () => {} });

      button.dispatch("pointerover");
      button.dispatch("pointerout");

      assert.strictEqual(timerDelay, 80);
      assert.strictEqual(clearedTimer, 19);
    } finally {
      cleanup();
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });

  it("runs immediately on pointer down so click navigation can reuse the cache", () => {
    const reportButton = new FakeButton("report");
    const tasksButton = new FakeButton("tasks");
    let prewarmCount = 0;
    const cleanup = setupReportPrewarm([reportButton, tasksButton], {
      prewarmFn: () => {
        prewarmCount += 1;
      }
    });

    tasksButton.dispatch("pointerdown");
    assert.strictEqual(prewarmCount, 0);
    reportButton.dispatch("pointerdown");
    assert.strictEqual(prewarmCount, 1);

    cleanup();
  });
});
