import assert from "assert";
import { describe, it } from "mocha";
import { syncRepeatSubtasksInOrderControl } from "../src/ui/repeat-ordered.js";

function buildElement() {
  const classes = new Set();
  return {
    checked: false,
    disabled: false,
    classList: {
      toggle: (name, force) => {
        if (force) {classes.add(name);}
        else {classes.delete(name);}
      },
      contains: (name) => classes.has(name)
    }
  };
}

describe("ordered repeat UI", () => {
  it("shows the control for task repeat drafts and restores its checked state", () => {
    const field = buildElement();
    const input = buildElement();
    syncRepeatSubtasksInOrderControl(
      { repeatTarget: "task", repeatState: { unit: "week", repeatSubtasksInOrder: true } },
      field,
      input
    );
    assert.strictEqual(field.classList.contains("hidden"), false);
    assert.strictEqual(input.checked, true);
    assert.strictEqual(input.disabled, false);
  });

  it("hides and disables the control outside task repeat drafts", () => {
    const field = buildElement();
    const input = buildElement();
    syncRepeatSubtasksInOrderControl(
      { repeatTarget: "subsection", repeatState: { unit: "week", repeatSubtasksInOrder: true } },
      field,
      input
    );
    assert.strictEqual(field.classList.contains("hidden"), true);
    assert.strictEqual(input.checked, true);
    assert.strictEqual(input.disabled, true);

    syncRepeatSubtasksInOrderControl(
      { repeatTarget: "task", repeatState: { unit: "none", repeatSubtasksInOrder: true } },
      field,
      input
    );
    assert.strictEqual(field.classList.contains("hidden"), true);
    assert.strictEqual(input.disabled, true);
  });
});
