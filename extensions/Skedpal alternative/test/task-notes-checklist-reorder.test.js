import assert from "node:assert/strict";
import { describe, it } from "mocha";

global.document ??= { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null };

const { setupTaskNotesChecklistReorder } = await import("../src/ui/tasks/task-notes-checklist-keyboard.js");
const { TASK_NOTES_CHECKLIST_SELECTION, TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR } = await import("../src/ui/constants.js");
const { TASK_NOTES_LIST_ROW_SELECTOR } = await import("../src/ui/tasks/task-notes-constants.js");
const { contentSelector, rootSelector } = TASK_NOTES_CHECKLIST_SELECTION;

function createRow(label, ownerDocument) {
  const row = {
    label,
    get previousElementSibling() { return this.parentElement.rows[this.parentElement.rows.indexOf(this) - 1]; },
    get nextElementSibling() { return this.parentElement.rows[this.parentElement.rows.indexOf(this) + 1] ?? null; },
    closest(selector) { return selector === rootSelector ? this.parentElement : null; },
    matches: (selector) => selector === TASK_NOTES_LIST_ROW_SELECTOR,
    querySelector: () => checkbox
  };
  const content = createInput(contentSelector);
  const checkbox = createInput(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR);
  checkbox.nextElementSibling = content;
  checkbox.getAttribute = () => checkbox.disabled ? "true" : null;
  return { row, content, checkbox };

  function createInput(inputSelector) {
    const text = {};
    return {
      text,
      closest(selector) {
        if (selector === TASK_NOTES_LIST_ROW_SELECTOR) {return row;}
        return selector.split(",").includes(inputSelector) ? this : null;
      },
      matches: (selector) => selector === inputSelector,
      contains: (node) => node === text,
      focus() { ownerDocument.activeElement = this; },
      scrollIntoView(options) { this.scrollOptions = options; }
    };
  }
}

function createList(items) {
  const rows = items.map(({ row }) => row);
  const block = { querySelector: () => list };
  const list = {
    rows,
    closest: () => block,
    matches: (selector) => selector === rootSelector,
    get firstElementChild() { return rows[0]; },
    get lastElementChild() { return rows.at(-1); },
    insertBefore(row, anchor) {
      const source = row.parentElement.rows;
      source.splice(source.indexOf(row), 1);
      rows.splice(anchor ? rows.indexOf(anchor) : rows.length, 0, row);
      row.parentElement = list;
    }
  };
  for (const row of rows) {row.parentElement = list;}
  return { block, list };
}

function mount() {
  let keydown;
  const selection = { setBaseAndExtent(...args) { this.restored = args; } };
  const ownerDocument = {
    body: {},
    addEventListener(type, handler, capture) {
      assert.equal(type, "keydown");
      assert.equal(capture, true);
      keydown = handler;
    },
    removeEventListener(type, handler, capture) {
      assert.equal(type, "keydown");
      assert.equal(handler, keydown);
      assert.equal(capture, true);
      keydown = null;
    },
    getSelection: () => selection
  };
  const [toilet, paper, soap, detergent] = ["Toilet", "Paper", "Soap", "Detergent"].map((name) => createRow(name, ownerDocument));
  const first = createList([toilet, paper]);
  const second = createList([soap, detergent]);
  first.block.nextElementSibling = second.block;
  second.block.previousElementSibling = first.block;
  const holder = {
    ownerDocument,
    closest() { return this.dialog; },
    contains(target) { return [toilet, paper, soap, detergent].some((item) => item.content === target || item.checkbox === target); },
    querySelector() { return this.hovered; }
  };
  const order = () => [first, second].map(({ list }) => list.rows.map((row) => row.label));
  const history = [];
  const cleanup = setupTaskNotesChecklistReorder(holder, { before: () => history.push(order()), after: () => history.push(order()) });
  const press = (key, target, modifiers = {}) => {
    const event = {
      key, target, shiftKey: true, ...modifiers,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() { this.stopped = true; }
    };
    keydown?.(event);
    return event;
  };
  return { first, order, holder, paper, ownerDocument, selection, press, history, cleanup };
}

describe("Task Notes Shift+arrow checklist reordering", () => {
  it("moves one row at a time, keeps its caret, and saves each move across blocks", () => {
    const ui = mount();
    const { content } = ui.paper;
    Object.assign(ui.selection, { anchorNode: content.text, anchorOffset: 2, focusNode: content.text, focusOffset: 3 });
    content.focus();
    const result = ui.press("ArrowDown", content);
    assert.equal(result.defaultPrevented, true);
    assert.equal(result.stopped, true);
    assert.deepEqual(ui.order(), [["Toilet", "Soap"], ["Paper", "Detergent"]]);
    assert.deepEqual(ui.selection.restored, [content.text, 2, content.text, 3]);
    ui.press("ArrowDown", content, { repeat: true });
    assert.deepEqual(ui.order(), [["Toilet", "Soap"], ["Detergent", "Paper"]]);
    assert.equal(ui.ownerDocument.activeElement, content);
    assert.deepEqual(content.scrollOptions, { block: "nearest" });
    ui.press("ArrowDown", content, { repeat: true });
    assert.equal(ui.history.length, 4);
    ui.press("ArrowUp", content);
    ui.press("ArrowUp", content);
    assert.deepEqual(ui.order(), [["Toilet", "Paper"], ["Soap", "Detergent"]]);
    ui.cleanup();
    assert.equal(ui.press("ArrowUp", content).defaultPrevented, undefined);
  });

  it("moves the hovered row in expanded Notes and gives the row focus", () => {
    const ui = mount();
    const button = {};
    ui.holder.hovered = ui.paper.checkbox;
    assert.equal(ui.press("ArrowUp", button).defaultPrevented, undefined);
    ui.holder.dialog = { contains: (target) => target === button };
    assert.equal(ui.press("ArrowUp", {}).defaultPrevented, undefined);
    assert.equal(ui.press("ArrowUp", button).defaultPrevented, true);
    assert.deepEqual(ui.order(), [["Paper", "Toilet"], ["Soap", "Detergent"]]);
    assert.equal(ui.ownerDocument.activeElement, ui.paper.content);
    ui.cleanup();
  });

  it("keeps other modifiers, unrelated targets, and non-checklist blocks out of the shortcut", () => {
    const ui = mount();
    const { checkbox } = ui.paper;
    for (const modifiers of [{ shiftKey: false, altKey: true }, { ctrlKey: true }, { isComposing: true }]) {
      assert.equal(ui.press("ArrowUp", checkbox, modifiers).defaultPrevented, undefined);
    }
    checkbox.disabled = true;
    assert.equal(ui.press("ArrowUp", checkbox).defaultPrevented, undefined);
    checkbox.disabled = false;
    ui.first.block.nextElementSibling = { querySelector: () => ({ matches: () => false }) };
    ui.press("ArrowDown", checkbox);
    assert.deepEqual(ui.order(), [["Toilet", "Paper"], ["Soap", "Detergent"]]);
    assert.deepEqual(ui.history, []);
    ui.cleanup();
  });
});
