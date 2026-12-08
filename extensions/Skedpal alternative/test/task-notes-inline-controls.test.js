import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { ClearFormattingInlineTool, setupTaskNotesInlineControls, StrikethroughInlineTool, UnderlineInlineTool } from "../src/ui/tasks/task-notes-inline-controls.js";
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

  it("positions the mounted formatting menu and stops watching after teardown", () => {
    let onMutation, onFrame, stopped, menu;
    const anchorNode = {};
    const selectionRect = { left: 180, top: 285, right: 272, bottom: 305 };
    const selection = { anchorNode, rangeCount: 1, getRangeAt: () => ({ getBoundingClientRect: () => selectionRect }) };
    const toolbar = {
      matches: (selector) => selector === TASK_NOTES_INLINE_TOOLBAR_SELECTOR,
      offsetParent: { clientLeft: 0, clientTop: 0, getBoundingClientRect: () => ({ left: 105, top: 205 }) },
      style: new Map(),
      setAttribute(name, value) { this[name] = value; },
      removeAttribute(name) { delete this[name]; }
    };
    toolbar.style.setProperty = toolbar.style.set.bind(toolbar.style);
    const view = {
      MutationObserver: class {
        constructor(callback) { onMutation = callback; }
        observe() {}
        disconnect() { stopped = true; }
      },
      requestAnimationFrame(callback) { onFrame = callback; return 1; },
      cancelAnimationFrame() { onFrame = null; },
      addEventListener() {},
      removeEventListener() {}
    };
    const document = {
      ...eventTarget(), defaultView: view, getSelection: () => selection,
      documentElement: { clientWidth: 800, clientHeight: 600 }
    };
    const holder = {
      ...eventTarget(), ownerDocument: document, contains: (node) => node === anchorNode,
      getBoundingClientRect: () => ({ left: 100, top: 200, right: 660, bottom: 520 }),
      querySelector: (selector) => selector === TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR ? menu : null
    };
    const cleanup = setupTaskNotesInlineControls(holder);
    menu = { parentElement: toolbar, querySelector: () => ({ getBoundingClientRect: () => ({ width: 150, height: 38 }) }) };
    onMutation([{ target: toolbar }]);
    assert.equal(toolbar["data-test-skedpal"], "task-notes-inline-toolbar");
    assert.equal(toolbar.style.get("--task-notes-inline-toolbar-left"), "177px");
    assert.equal(toolbar.style.get("--task-notes-inline-toolbar-top"), "116px");

    selectionRect.top -= 10;
    selectionRect.bottom -= 10;
    document.dispatch("scroll");
    onFrame();
    assert.equal(toolbar.style.get("--task-notes-inline-toolbar-top"), "106px");
    document.dispatch("scroll");
    cleanup();
    assert.equal(stopped, true);
    assert.equal(onFrame, null);
    assert.equal(toolbar["data-test-skedpal"], undefined);
    assert.equal(document.listeners.size, 0);
  });

  for (const [Tool, command] of [[StrikethroughInlineTool, "strikeThrough"], [UnderlineInlineTool, "underline"], [ClearFormattingInlineTool, "removeFormat"]]) {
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
