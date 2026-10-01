import assert from "assert";
import { describe, it } from "mocha";

function createFakeButton() {
  const classes = new Set();
  return {
    type: "",
    dataset: {},
    attributes: {},
    children: [],
    className: "",
    textContent: "",
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    classList: {
      add: (...tokens) => tokens.forEach((token) => classes.add(token)),
      contains: (token) => classes.has(token)
    }
  };
}

global.document = {
  querySelectorAll: () => [],
  querySelector: () => null,
  getElementById: () => null,
  createElement: () => createFakeButton()
};

const {
  renderRepeatWeekdayOptions,
  syncRepeatWeekdaySelection,
  normalizeWeeklyCount,
  normalizeWeeklyMinimumGapHours,
  resolveWeeklyMode,
  shouldShowWeeklyMinimumGap,
  syncWeeklyModeInputs,
  syncWeeklyModeLabels,
  syncWeeklyMinimumGap
} = await import("../src/ui/repeat-weekly.js");

describe("repeat weekly helpers", () => {
  it("renders Copy to-style weekday presets and selected days", () => {
    const appended = [];
    const container = {
      innerHTML: "old",
      appendChild: (node) => appended.push(node),
      querySelectorAll: (selector) => {
        if (selector === "[data-weekday-preset]") {return appended[0]?.children || [];}
        if (selector === "[data-day-value]") {return appended[1]?.children || [];}
        return [];
      }
    };
    renderRepeatWeekdayOptions(container, [1, 3]);
    assert.strictEqual(container.innerHTML, "");
    assert.strictEqual(appended.length, 2);
    const [presets, days] = appended;
    assert.strictEqual(presets.children.length, 2);
    assert.strictEqual(presets.children[0].textContent, "Weekdays");
    assert.strictEqual(presets.children[0].dataset.selected, "false");
    assert.strictEqual(days.children.length, 7);
    assert.strictEqual(days.children[1].dataset.testSkedpal, "task-repeat-weekday-btn");
    assert.strictEqual(days.children[1].dataset.dayValue, "1");
    assert.strictEqual(days.children[1].dataset.selected, "true");
    assert.strictEqual(days.children[2].dataset.selected, "false");

    syncRepeatWeekdaySelection(container, [0, 6]);
    assert.strictEqual(presets.children[0].dataset.selected, "false");
    assert.strictEqual(presets.children[1].dataset.selected, "true");
    assert.strictEqual(days.children[0].dataset.selected, "true");
    assert.strictEqual(days.children[1].dataset.selected, "false");
  });

  it("is a no-op when render container is missing", () => {
    assert.doesNotThrow(() => renderRepeatWeekdayOptions(null, [1]));
  });

  it("does not redraw when weekday selection syncing has no picker", () => {
    assert.doesNotThrow(() => syncRepeatWeekdaySelection(null, [1]));
    assert.doesNotThrow(() => syncRepeatWeekdaySelection({}, [1]));
  });

  it("resolves weekly mode from state with fallback", () => {
    assert.strictEqual(resolveWeeklyMode({ weeklyMode: "any" }), "any");
    assert.strictEqual(resolveWeeklyMode({}, "all"), "all");
  });

  it("normalizes weekly occurrence counts", () => {
    assert.strictEqual(normalizeWeeklyCount(3), 3);
    assert.strictEqual(normalizeWeeklyCount("4"), 4);
    assert.strictEqual(normalizeWeeklyCount(0), 1);
    assert.strictEqual(normalizeWeeklyCount("bad"), 1);
  });

  it("normalizes weekly minimum gap hours", () => {
    assert.strictEqual(normalizeWeeklyMinimumGapHours(6), 6);
    assert.strictEqual(normalizeWeeklyMinimumGapHours("4"), 4);
    assert.strictEqual(normalizeWeeklyMinimumGapHours("1.5"), 1.5);
    assert.strictEqual(normalizeWeeklyMinimumGapHours(0), 0);
    assert.strictEqual(normalizeWeeklyMinimumGapHours("bad"), 2);
  });

  it("syncs weekly radio inputs from repeat state", () => {
    const anyInput = { checked: false };
    const allInput = { checked: false };
    syncWeeklyModeInputs({ weeklyMode: "any" }, anyInput, allInput);
    assert.strictEqual(anyInput.checked, true);
    assert.strictEqual(allInput.checked, false);
    syncWeeklyModeInputs({ weeklyMode: "all" }, anyInput, allInput);
    assert.strictEqual(anyInput.checked, false);
    assert.strictEqual(allInput.checked, true);
  });

  it("syncs weekly mode count inputs from repeat state", () => {
    const anyCountEl = { value: "" };
    const allCountEl = { value: "" };
    syncWeeklyModeLabels({ weeklyAnyCount: 2, weeklyAllCount: 3 }, anyCountEl, allCountEl);
    assert.strictEqual(anyCountEl.value, "2");
    assert.strictEqual(allCountEl.value, "3");
    assert.doesNotThrow(() => syncWeeklyModeLabels({}, null, null));
  });

  it("shows minimum gap only when the active weekly count is greater than one", () => {
    assert.strictEqual(
      shouldShowWeeklyMinimumGap({ weeklyMode: "any", weeklyAnyCount: 2, weeklyAllCount: 1 }),
      true
    );
    assert.strictEqual(
      shouldShowWeeklyMinimumGap({ weeklyMode: "all", weeklyAnyCount: 2, weeklyAllCount: 1 }),
      false
    );
  });

  it("syncs the weekly minimum gap row and input", () => {
    const hiddenClasses = new Set(["hidden"]);
    const gapWrap = {
      classList: {
        toggle: (name, force) => {
          if (force) {hiddenClasses.add(name);}
          else {hiddenClasses.delete(name);}
        },
        contains: (name) => hiddenClasses.has(name)
      }
    };
    const gapInput = { value: "", disabled: false };
    syncWeeklyMinimumGap(
      { weeklyMode: "any", weeklyAnyCount: 2, weeklyMinimumGapHours: 6 },
      gapWrap,
      gapInput
    );
    assert.strictEqual(gapWrap.classList.contains("hidden"), false);
    assert.strictEqual(gapInput.disabled, false);
    assert.strictEqual(gapInput.value, "6");

    syncWeeklyMinimumGap(
      { weeklyMode: "any", weeklyAnyCount: 1, weeklyMinimumGapHours: 6 },
      gapWrap,
      gapInput
    );
    assert.strictEqual(gapWrap.classList.contains("hidden"), true);
    assert.strictEqual(gapInput.disabled, true);
  });
});
