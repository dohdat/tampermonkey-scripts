import assert from "node:assert/strict";
import { describe, it } from "mocha";

global.document ??= { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null };

const { setupTaskNotesBulkConversion } = await import("../src/ui/tasks/task-notes-bulk-conversion.js");

function eventTarget() {
  const handlers = new Map();
  return {
    handlers,
    addEventListener: (type, handler) => handlers.set(type, handler),
    removeEventListener: (type, handler) => {
      assert.equal(handlers.get(type), handler);
      handlers.delete(type);
    },
    dispatch: (type, event) => handlers.get(type)?.(event)
  };
}

function createElement() {
  const children = [];
  const attributes = new Map();
  const styles = new Map();
  return {
    ...eventTarget(),
    children,
    dataset: {},
    style: {
      setProperty: (name, value) => styles.set(name, value),
      removeProperty: (name) => styles.delete(name),
      getPropertyValue: (name) => styles.get(name) || ""
    },
    offsetHeight: 24,
    contains(element) { return element === this || children.some((child) => child.contains(element)); },
    setAttribute: (name, value) => attributes.set(name, value),
    getAttribute: (name) => attributes.get(name) ?? null,
    removeAttribute: (name) => attributes.delete(name),
    appendChild: (element) => children.push(element),
  };
}

const blockRect = { left: 60, top: 20, height: 24 };

function createListBlock(id, items, selectedIndices, blockSelected = false) {
  const content = {
    children: items.map((_, index) => ({
      matches: () => true,
      querySelector: (selector) => selector.includes("task-notes-checklist-selection") && selectedIndices.includes(index) ? {} : null,
      getBoundingClientRect: () => ({ ...blockRect, top: blockRect.top + index * blockRect.height })
    })),
    matches: (selector) => selector === ".cdx-list",
    getBoundingClientRect: () => blockRect,
    querySelectorAll: () => []
  };
  return {
    ...createElement(),
    dataset: { id },
    querySelector: () => content,
    querySelectorAll: () => [],
    classList: { contains: () => blockSelected },
    saved: { tool: "list", data: { style: "checklist", meta: {}, items } }
  };
}

function mount(blocks) {
  const redactor = {};
  const settings = createElement();
  let settingsOpen = false;
  const settingsActions = [];
  const attributes = new Set();
  let range = null;
  const selection = {
    get rangeCount() { return range ? 1 : 0; },
    isCollapsed: false,
    getRangeAt: () => range,
    removeAllRanges: () => { range = null; },
    addRange: (next) => { range = next; }
  };
  const document = {
    ...eventTarget(),
    createElement: () => ({
      ...createElement(),
      focus() { document.activeElement = this; }
    }),
    getSelection: () => selection,
    createRange: () => ({ selectNodeContents(node) { this.commonAncestorContainer = node; } })
  };
  const trigger = document.createElement();
  trigger.setAttribute("data-test-skedpal", "native-block-handle");
  trigger.setAttribute("tabindex", "-1");
  const toolbar = document.createElement();
  toolbar.parentElement = { getBoundingClientRect: () => ({ top: 0 }) };
  toolbar.appendChild(trigger);
  trigger.closest = () => toolbar;
  const holder = {
    ...eventTarget(),
    ownerDocument: document,
    focus() { document.activeElement = this; },
    hasAttribute: (attribute) => attributes.has(attribute),
    setAttribute: (attribute) => attributes.add(attribute),
    removeAttribute: (attribute) => attributes.delete(attribute),
    contains: (element) => element === holder || element === redactor || settings.contains(element) || blocks.includes(element),
    getBoundingClientRect: () => ({ left: 10, top: 0 }),
    querySelector(selector) {
      if (selector === ".ce-toolbar__settings-btn") {return trigger;}
      if (selector.includes(".ce-popover--opened")) {return settingsOpen ? settings : null;}
      return redactor;
    },
    querySelectorAll: () => blocks
  };
  const calls = [];
  const editor = {
    blocks: {
      getById(id) { return { id, save: async () => blocks.find((block) => block.dataset.id === id).saved }; },
      getBlockIndex: (id) => blocks.findIndex((block) => block.dataset.id === id),
      insert(...args) { calls.push(args); return args[6]; },
      insertMany: (newBlocks, index) => {
        calls.push([newBlocks, index]);
        return newBlocks;
      }
    },
    caret: { setToBlock: (...args) => args[1] === "start" ? settingsActions.push(args) : calls.push(args) },
    toolbar: {
      toggleBlockSettings(open) {
        settingsOpen = open;
        settingsActions.push(open);
      }
    }
  };
  const cleanup = setupTaskNotesBulkConversion(holder, () => editor);
  document.activeElement = holder;
  const bulkActive = () => toolbar.getAttribute("data-test-skedpal") === "task-notes-bulk-toolbar";

  async function convert(format) {
    if (bulkActive() && !settingsOpen) {await holder.dispatch("click", { target: trigger });}
    const target = createElement();
    settings.appendChild(target);
    target.closest = (selector) => selector === ".ce-settings" ? settings : target;
    const isList = !["header", "paragraph"].includes(format);
    target.dataset.itemName = isList ? "list" : format;
    target.querySelector = () => ({ getAttribute: () => format });
    await holder.dispatch("click", { target, stopImmediatePropagation() {} });
  }

  return { holder, toolbar, document, trigger, settingsActions, calls, convert, cleanup, bulkActive };
}

function item(content, checked = false, items = []) {
  return { content, meta: { checked }, items };
}

describe("Task Notes bulk conversion", () => {
  it("converts the selected checklist rows in order and retains surrounding checks", async () => {
    const first = item("Keep first", true);
    const last = item("Keep last", true);
    const block = createListBlock("list", [first, item("One"), item("<b>Two</b>"), last], [1, 2]);
    const other = createListBlock("other", [item("Other list")], []);
    const ui = mount([block, other]);
    ui.holder.dispatch("pointerup");
    assert.equal(ui.bulkActive(), true);
    assert.equal(ui.toolbar.children[0], ui.trigger);
    assert.equal(ui.toolbar.style.getPropertyValue("--task-notes-bulk-toolbar-top"), "44px");
    const mouse = { target: ui.trigger, stopImmediatePropagation() { this.stopped = true; } };
    ui.document.dispatch("mousedown", mouse);
    assert.equal(mouse.stopped, true);
    await ui.holder.dispatch("click", mouse);
    assert.deepEqual(ui.settingsActions, [["list", "start"], true]);

    await ui.convert("paragraph");
    const [replace, insert, caret] = ui.calls;
    assert.deepEqual(replace, ["list", { style: "checklist", meta: {}, items: [first] }, undefined, 0, false, true, "list"]);
    assert.deepEqual(insert, [[
      { type: "paragraph", data: { text: "One<br><b>Two</b>" } },
      { type: "list", data: { style: "checklist", meta: {}, items: [last] } }
    ], 1]);
    assert.deepEqual(caret, [insert[0][1], "end"]);
    assert.equal(ui.bulkActive(), false);
    assert.equal(ui.trigger.getAttribute("data-test-skedpal"), "native-block-handle");
    assert.equal(ui.trigger.getAttribute("tabindex"), "-1");
    mouse.stopped = false;
    ui.document.dispatch("mousedown", mouse);
    assert.equal(mouse.stopped, false);
    ui.cleanup();
    assert.equal(ui.document.handlers.size, 0);
    assert.equal(ui.holder.handlers.size, 0);
    assert.deepEqual(ui.settingsActions, [["list", "start"], true, false]);
  });

  it("converts multiple selected blocks to a list style and keeps nested items", async () => {
    const first = item("Parent", true, [item("Child")]);
    const second = item("Next");
    const ui = mount([
      createListBlock("first", [first], [], true),
      createListBlock("second", [second], [], true)
    ]);
    ui.holder.dispatch("keyup");
    assert.equal(ui.bulkActive(), true);
    await ui.convert("ordered");
    assert.deepEqual(ui.calls, [
      ["list", { style: "ordered", meta: {}, items: [first] }, undefined, 0, false, true, "first"],
      ["list", { style: "ordered", meta: {}, items: [second] }, undefined, 1, false, true, "second"],
      ["second", "end"]
    ]);
    ui.cleanup();
  });

  it("uses the native Heading item for selected checklist rows", async () => {
    const first = item("First");
    const ui = mount([createListBlock("list", [first, item("Second"), item("Third")], [1, 2])]);
    ui.holder.dispatch("pointerup");
    await ui.convert("header");
    assert.deepEqual(ui.calls[1], [[
      { type: "header", data: { text: "Second", level: 2 } },
      { type: "header", data: { text: "Third", level: 2 } }
    ], 1]);
    ui.cleanup();
  });

  it("keeps the control hidden for a single row and discards selection when clicking outside", async () => {
    const block = createListBlock("list", [item("First"), item("Second")], [0]);
    const ui = mount([block]);
    ui.holder.dispatch("pointerup");
    assert.equal(ui.bulkActive(), false);
    ui.document.dispatch("pointerdown", { target: {} });
    await ui.convert("unordered");
    assert.deepEqual(ui.calls, []);
    ui.cleanup();
  });

  it("selects the entire note with one Ctrl+A and exposes one conversion trigger", async () => {
    const first = item("First");
    const second = item("Second", true);
    const third = item("Third");
    const ui = mount([
      createListBlock("one", [first, second], [0]),
      createListBlock("two", [third], [])
    ]);
    const shortcut = {
      key: "a", ctrlKey: true, target: ui.holder,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {}
    };
    ui.holder.dispatch("keydown", shortcut);
    assert.equal(shortcut.defaultPrevented, true);
    assert.equal(ui.holder.hasAttribute("data-notes-all-selected"), true);
    assert.equal(ui.bulkActive(), true);
    assert.deepEqual(ui.toolbar.children, [ui.trigger]);
    assert.equal(ui.trigger.getAttribute("data-test-skedpal"), "task-notes-bulk-convert");
    const tab = {
      key: "Tab", target: ui.holder,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() {}
    };
    ui.document.dispatch("keydown", tab);
    assert.equal(tab.defaultPrevented, true);
    assert.equal(ui.document.activeElement, ui.trigger);
    await ui.convert("unordered");
    assert.deepEqual(ui.calls.slice(0, 2).map((args) => args[1].items), [[first, second], [third]]);
    assert.equal(ui.holder.hasAttribute("data-notes-all-selected"), false);
    assert.equal(ui.bulkActive(), false);
    ui.cleanup();
  });
});
