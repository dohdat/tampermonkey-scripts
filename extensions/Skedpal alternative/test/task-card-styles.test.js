import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";

import { applyTaskBackgroundStyle } from "../src/ui/tasks/task-card-styles.js";
import { themeColors } from "../src/ui/theme.js";
import { state } from "../src/ui/state/page-state.js";

class FakeElement {
  constructor() {
    this.style = {
      setProperty(name, value) {
        this[name] = value;
      }
    };
    this.attributes = {};
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }
}

const originalSettings = state.settingsCache;

describe("task card styles", () => {
  beforeEach(() => {
    state.settingsCache = { ...state.settingsCache };
  });

  afterEach(() => {
    state.settingsCache = originalSettings;
  });

  it("applies timemap background colors when enabled", () => {
    state.settingsCache.taskBackgroundMode = "timemap";
    const card = new FakeElement();
    card.setAttribute("data-test-skedpal", "task-card");
    const task = { timeMapIds: ["tm-1"] };
    const timeMapById = new Map([["tm-1", { color: "#123456" }]]);
    applyTaskBackgroundStyle(card, task, timeMapById);
    assert.strictEqual(card.style.backgroundColor, "color-mix(in srgb, #123456 var(--calendar-event-tint, 12%), var(--color-slate-800))");
    assert.strictEqual(card.style["--task-card-accent-color"], "#123456");
  });

  it("falls back to priority colors for invalid modes", () => {
    state.settingsCache.taskBackgroundMode = "unknown";
    const card = new FakeElement();
    card.setAttribute("data-test-skedpal", "task-card");
    const task = { priority: 2 };
    applyTaskBackgroundStyle(card, task, new Map());
    assert.strictEqual(card.style.backgroundColor, "var(--calendar-priority-2-fill, color-mix(in srgb, rgb(var(--color-priority-2-rgb)) var(--calendar-event-tint, 12%), var(--color-slate-800)))");
    assert.strictEqual(card.style["--task-card-accent-color"], "rgb(var(--color-priority-2-rgb))");
  });

  it("applies the neutral background when disabled", () => {
    state.settingsCache.taskBackgroundMode = "none";
    const card = new FakeElement();
    card.setAttribute("data-test-skedpal", "task-card");
    const task = { priority: 1 };
    applyTaskBackgroundStyle(card, task, new Map());
    assert.strictEqual(card.style.backgroundColor, `color-mix(in srgb, ${themeColors.slate400} var(--calendar-event-tint, 12%), var(--color-slate-800))`);
    assert.strictEqual(card.style["--task-card-accent-color"], themeColors.slate400);
  });

  it("no-ops on missing card or task and handles non-array timemap ids", () => {
    state.settingsCache.taskBackgroundMode = "timemap";
    assert.doesNotThrow(() => applyTaskBackgroundStyle(null, { timeMapIds: [] }, new Map()));
    assert.doesNotThrow(() => applyTaskBackgroundStyle(new FakeElement(), null, new Map()));

    const card = new FakeElement();
    card.setAttribute("data-test-skedpal", "task-card");
    const task = { timeMapIds: "bad" };
    applyTaskBackgroundStyle(card, task, new Map());
    assert.strictEqual(card.style.backgroundColor, undefined);
    assert.strictEqual(card.style["--task-card-accent-color"], undefined);
  });
});
