import assert from "assert";
import { afterEach, describe, it } from "mocha";

import {
  hideTaskFloatingPanel,
  showTaskFloatingPanel
} from "../src/ui/tasks/task-floating-panel.js";

class FakeClassList {
  constructor(initialValues = []) {
    this.values = new Set(initialValues);
  }

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  contains(name) {
    return this.values.has(name);
  }
}

function createFakePanel(initialValues = ["hidden", "opacity-0", "translate-y-2", "scale-[0.98]"]) {
  return {
    classList: new FakeClassList(initialValues),
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
  };
}

describe("task floating panel", () => {
  const originalWindow = global.window;
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;

  afterEach(() => {
    global.window = originalWindow;
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  });

  it("shows and hides immediately when animation support is unavailable", () => {
    global.window = {};
    const panel = createFakePanel();

    showTaskFloatingPanel(panel);
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(panel.classList.contains("opacity-100"), true);
    assert.strictEqual(panel.attributes["aria-hidden"], "false");

    hideTaskFloatingPanel(panel);
    assert.strictEqual(panel.classList.contains("hidden"), true);
    assert.strictEqual(panel.classList.contains("opacity-0"), true);
    assert.strictEqual(panel.attributes["aria-hidden"], "true");
  });

  it("uses the animated path when requestAnimationFrame is available", () => {
    const rafQueue = [];
    const timeouts = new Map();
    let nextTimerId = 1;

    global.window = {
      requestAnimationFrame: (callback) => {
        rafQueue.push(callback);
        return rafQueue.length;
      }
    };
    global.setTimeout = (callback) => {
      const timerId = nextTimerId;
      nextTimerId += 1;
      timeouts.set(timerId, callback);
      return timerId;
    };
    global.clearTimeout = (timerId) => {
      timeouts.delete(timerId);
    };

    const panel = createFakePanel();

    showTaskFloatingPanel(panel);
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(panel.classList.contains("opacity-0"), true);

    rafQueue.shift()?.();
    assert.strictEqual(panel.classList.contains("opacity-100"), true);
    assert.strictEqual(panel.classList.contains("translate-y-0"), true);

    hideTaskFloatingPanel(panel);
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(panel.classList.contains("opacity-0"), true);

    const pendingHide = [...timeouts.values()][0];
    pendingHide?.();
    assert.strictEqual(panel.classList.contains("hidden"), true);
  });
});
