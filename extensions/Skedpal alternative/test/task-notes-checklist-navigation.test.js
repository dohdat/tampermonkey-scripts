import assert from "node:assert/strict";
import { describe, it } from "mocha";

global.document ??= { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null };

const { setupTaskNotesChecklistNavigation } = await import("../src/ui/tasks/task-notes-checklist-keyboard.js");

function rect(top, left = 0) {
  return { top, bottom: top + 10, left, right: 200, height: 10 };
}

function mountChecklist() {
  const selection = {
    isCollapsed: true,
    rangeCount: 1,
    getRangeAt: () => ({ getBoundingClientRect: () => rect(selection.anchorNode.input.top, selection.anchorOffset) }),
    collapse(node, offset) { this.anchorNode = node; this.anchorOffset = offset; }
  };
  let focused;
  let pressed;
  const points = [];
  const ownerDocument = {
    getSelection: () => selection,
    createRange() {
      return {
        selectNodeContents(input) { this.input = input; },
        getClientRects() { return this.input.lines; },
        collapse(toStart) {
          this.startContainer = this.input.text;
          this.startOffset = toStart ? 0 : this.input.length;
        }
      };
    },
    caretRangeFromPoint(x, y) {
      points.push({ x, y });
      if (!focused.lines.length) {return null;}
      return { startContainer: focused.text, startOffset: Math.min(x, focused.length) };
    }
  };
  function buildInput(length, top) {
    const input = {
      ownerDocument, length, top, lines: [rect(top)], isContentEditable: true,
      closest() { return this.list; },
      contains(node) { return node === this.text; },
      getBoundingClientRect: () => rect(top),
      focus() { focused = this; },
      scrollIntoView() {}
    };
    input.text = { input };
    return input;
  }
  function buildList(inputs) {
    const block = { querySelector: () => list };
    const list = { matches: () => true, querySelectorAll: () => inputs, closest: () => block };
    for (const input of inputs) {input.list = list;}
    return block;
  }
  const inputs = [buildInput(12, 10), buildInput(3, 30), buildInput(18, 50)];
  const firstBlock = buildList(inputs.slice(0, 2));
  const nextBlock = buildList(inputs.slice(2));
  firstBlock.nextElementSibling = nextBlock;
  nextBlock.previousElementSibling = firstBlock;
  const cleanup = setupTaskNotesChecklistNavigation({
    addEventListener: (_type, handler) => { pressed = handler; },
    removeEventListener: () => { pressed = undefined; }
  });

  function press(key, options = {}) {
    const event = {
      key, target: { closest: () => focused }, ...options,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() { this.stopped = true; }
    };
    pressed?.(event);
    return event;
  }
  inputs[0].focus();
  selection.collapse(inputs[0].text, 8);
  return { inputs, points, selection, press, cleanup };
}

describe("Task Notes checklist caret navigation", () => {
  it("moves to the next or previous item with one press and keeps the column across a short item", () => {
    const { inputs: [first, short, third], points, selection, press, cleanup } = mountChecklist();
    const key = press("ArrowDown");
    assert.equal(key.defaultPrevented, true);
    assert.equal(key.stopped, true);
    assert.equal(selection.anchorNode, short.text);
    assert.equal(selection.anchorOffset, 3);
    press("ArrowDown", { repeat: true });
    assert.equal(selection.anchorNode, third.text);
    assert.equal(selection.anchorOffset, 8);
    press("ArrowUp");
    press("ArrowUp");
    assert.equal(selection.anchorNode, first.text);
    assert.deepEqual(points.map(({ x }) => x), [8, 8, 8, 8]);
    cleanup();
    assert.equal(press("ArrowDown").defaultPrevented, undefined);
  });

  it("leaves wrapped lines, selections and modified arrows to their existing handlers", () => {
    const { inputs: [first], selection, press, cleanup } = mountChecklist();
    first.lines.push(rect(21));
    assert.equal(press("ArrowDown").defaultPrevented, undefined);
    first.lines.pop();
    assert.equal(press("ArrowUp").defaultPrevented, undefined);
    assert.equal(press("ArrowDown", { shiftKey: true }).defaultPrevented, undefined);
    assert.equal(press("ArrowDown", { ctrlKey: true }).defaultPrevented, undefined);
    selection.isCollapsed = false;
    assert.equal(press("ArrowDown").defaultPrevented, undefined);
    assert.equal(selection.anchorNode, first.text);
    cleanup();
  });

  it("places the caret in an empty item when hit testing returns no range", () => {
    const { inputs: [, short], selection, press, cleanup } = mountChecklist();
    short.length = 0;
    short.lines = [];
    press("ArrowDown");
    assert.equal(selection.anchorNode, short.text);
    assert.equal(selection.anchorOffset, 0);
    cleanup();
  });
});
