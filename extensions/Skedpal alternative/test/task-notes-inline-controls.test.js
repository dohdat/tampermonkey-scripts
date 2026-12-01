import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { setupTaskNotesInlineControls, StrikethroughInlineTool, UnderlineInlineTool } from "../src/ui/tasks/task-notes-inline-controls.js";
import {
  TASK_NOTES_INLINE_TOOLBAR_SELECTOR,
  TASK_NOTES_OPEN_INLINE_CONVERSION_SELECTOR,
  TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR
} from "../src/ui/tasks/task-notes-constants.js";

function eventTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, callback, capture) {
      assert.equal(capture, true);
      listeners.set(type, callback);
    },
    removeEventListener(type, callback, capture) {
      assert.equal(capture, true);
      assert.equal(listeners.get(type), callback);
      listeners.delete(type);
    },
    dispatch(type, options = {}) {
      const event = {
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.stopped = true; },
        ...options
      };
      listeners.get(type)?.(event);
      return event;
    }
  };
}

function mountControls() {
  let dropdownOpen = true, toolbarOpen = true;
  const anchorNode = {};
  const editable = { contains: (node) => node === anchorNode };
  const search = {};
  const toolbar = { contains: (node) => node === search };
  const menu = { contains: (node) => node === search };
  const selection = { anchorNode, isCollapsed: false, collapseToEnd() { this.isCollapsed = true; } };
  const document = { ...eventTarget(), activeElement: editable, getSelection: () => selection };
  const holder = {
    ...eventTarget(),
    ownerDocument: document,
    contains: (node) => [editable, anchorNode, search].includes(node),
    querySelector(selector) {
      if (selector === TASK_NOTES_OPEN_INLINE_CONVERSION_SELECTOR) {return dropdownOpen ? menu : null;}
      if (selector === TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR) {return toolbarOpen ? toolbar : null;}
      return selector === TASK_NOTES_INLINE_TOOLBAR_SELECTOR ? toolbar : null;
    }
  };
  const editor = { inlineToolbar: { close() { dropdownOpen = false; toolbarOpen = false; } } };
  const cleanup = setupTaskNotesInlineControls(holder, () => editor);
  return { document, holder, selection, search, cleanup, get dropdownOpen() { return dropdownOpen; } };
}

describe("Task Notes inline controls", () => {
  it("keeps Convert to open for its own selection changes and closes it on outside clicks", () => {
    const ui = mountControls();
    assert.equal(ui.document.dispatch("selectionchange").stopped, true);
    ui.document.activeElement = ui.search;
    assert.equal(ui.document.dispatch("selectionchange").stopped, true);
    ui.document.dispatch("pointerdown", { target: ui.search });
    assert.equal(ui.dropdownOpen, true);
    ui.document.activeElement = {};
    assert.equal(ui.document.dispatch("selectionchange").stopped, undefined);
    ui.document.dispatch("pointerdown", { target: {} });
    assert.equal(ui.dropdownOpen, false);
    assert.equal(ui.document.dispatch("selectionchange").stopped, undefined);
    ui.cleanup();
    assert.equal(ui.document.listeners.size, 0);
    assert.equal(ui.holder.listeners.size, 0);
  });

  it("keeps text focus on toolbar button clicks and dismisses the toolbar with Escape", () => {
    const ui = mountControls();
    const target = { closest: (selector) => selector === ".ce-inline-toolbar button" ? target : null };
    assert.equal(ui.holder.dispatch("mousedown", { button: 0, target }).defaultPrevented, true);
    assert.equal(ui.holder.dispatch("mousedown", { button: 2, target }).defaultPrevented, undefined);
    assert.equal(ui.holder.dispatch("keydown", { key: "Escape" }).stopped, true);
    assert.equal(ui.dropdownOpen, false);
    assert.equal(ui.selection.isCollapsed, true);
    assert.equal(ui.holder.dispatch("keydown", { key: "Escape" }).stopped, undefined);
    ui.cleanup();
  });

  for (const [Tool, command] of [[StrikethroughInlineTool, "strikeThrough"], [UnderlineInlineTool, "underline"]]) {
    it(`records each successful ${command} command separately`, () => {
      const originalDocument = global.document;
      const events = [];
      let active = false, apply = true;
      global.document = {
        queryCommandState: (name) => name === command && active,
        execCommand(name) { events.push(name); active = !active; return apply; }
      };
      try {
        const tool = new Tool({ config: {
          onBeforeInlineFormat: () => events.push("before"),
          onBlockMutation: () => events.push("after")
        } }).render();
        assert.equal(tool.isActive(), false);
        tool.onActivate();
        assert.equal(tool.isActive(), true);
        tool.onActivate();
        assert.equal(tool.isActive(), false);
        apply = false;
        tool.onActivate();
        assert.deepEqual(events, ["before", command, "after", "before", command, "after", "before", command]);
      } finally {
        global.document = originalDocument;
      }
    });
  }
});
