import assert from "node:assert/strict";
import { describe, it } from "mocha";

global.document ??= { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null };

const { setupTaskNotesBulkConversion } = await import("../src/ui/tasks/task-notes-bulk-conversion.js");
const { TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR } = await import("../src/ui/constants.js");
const { TASK_NOTES_BULK_ALL_ATTRIBUTE, TASK_NOTES_INLINE_TOOLBAR_BUTTON_SELECTOR, TASK_NOTES_REDACTOR_SELECTOR, TASK_NOTES_TEXT_INPUT_SELECTOR } = await import("../src/ui/tasks/task-notes-constants.js");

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

function createParagraphBlock(id, text, blockSelected = true) {
  const content = createElement();
  content.matches = () => false;
  content.getBoundingClientRect = () => blockRect;
  content.querySelector = () => null;
  content.querySelectorAll = () => [];
  return {
    ...createElement(),
    dataset: { id },
    querySelector: () => content,
    classList: { contains: () => blockSelected },
    saved: { tool: "paragraph", data: { text } }
  };
}

function mount(blocks) {
  const redactor = {};
  let inlineToolbarCloses = 0;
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
    createElement(tag) {
      if (tag === "template") {
        return {
          content: { querySelectorAll: () => [] },
          set innerHTML(html) { this.content.html = html; }
        };
      }
      return {
        ...createElement(),
        get innerHTML() { return this.children.map((child) => child.html).join(""); },
        focus() { document.activeElement = this; }
      };
    },
    getSelection: () => selection,
    createRange: () => ({
      selectNodeContents(node) { this.commonAncestorContainer = node; },
      cloneContents() { return { html: this.commonAncestorContainer.html }; },
      toString() { return this.commonAncestorContainer.textContent; }
    })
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
  const blockIds = blocks.map((block) => block.dataset.id);
  const editor = {
    inlineToolbar: { close() { inlineToolbarCloses += 1; } },
    blocks: {
      getById(id) { return { id, save: async () => blocks.find((block) => block.dataset.id === id).saved }; },
      getBlockIndex: (id) => blockIds.indexOf(id),
      delete(index) {
        calls.push(["delete", index, blockIds[index]]);
        blockIds.splice(index, 1);
      },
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
  let mutationSaves = 0;
  const deletedSelections = [];
  const cleanup = setupTaskNotesBulkConversion(holder, () => editor, {
    onBlockMutation: () => { mutationSaves += 1; },
    onDelete: (selection) => { deletedSelections.push(selection); }
  });
  document.activeElement = holder;
  const bulkActive = () => toolbar.getAttribute("data-test-skedpal") === "task-notes-bulk-toolbar";

  async function activate(format, level) {
    if (bulkActive() && !settingsOpen) {await holder.dispatch("click", { target: trigger });}
    const target = createElement();
    settings.appendChild(target);
    target.closest = (selector) => selector === ".ce-settings" ? settings : target;
    const isList = !["header", "paragraph", "duplicate", "quote", "callout"].includes(format);
    target.dataset.itemName = isList ? "list" : format;
    target.querySelector = () => ({ getAttribute: () => level ?? format });
    await holder.dispatch("click", { target, stopImmediatePropagation() {} });
  }

  return {
    holder, toolbar, document, trigger, settingsActions, calls, convert: activate,
    duplicate: () => activate("duplicate"), get mutationSaves() { return mutationSaves; },
    deletedSelections, get inlineToolbarCloses() { return inlineToolbarCloses; },
    cleanup, bulkActive
  };
}

function mountTextInput(ui, options = {}) {
  const redactor = ui.holder.querySelector(TASK_NOTES_REDACTOR_SELECTOR);
  const contains = ui.holder.contains;
  const text = {
    textContent: "Formatted text",
    contains: (node) => node === text || node?.parentElement === text,
    ...options,
    closest(selector) {
      if (selector === TASK_NOTES_REDACTOR_SELECTOR) {return redactor;}
      return selector === TASK_NOTES_TEXT_INPUT_SELECTOR ? text : null;
    }
  };
  ui.holder.contains = (node) => node === text || contains(node);
  ui.document.activeElement = text;
  return text;
}

function selectAll(ui, target, options = {}) {
  const shortcut = {
    key: "a", ctrlKey: true, target,
    preventDefault() { this.defaultPrevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
    ...options
  };
  ui.holder.dispatch("keydown", shortcut);
  return shortcut;
}

function item(content, checked = false, items = []) {
  return { content, meta: { checked }, items };
}

describe("Task Notes bulk conversion", () => {
  it("preserves Select All when pressing a Notes checkbox and clears it when clicking elsewhere", () => {
    const ui = mount([createListBlock("list", [item("First"), item("Second")], [])]);
    const checkbox = { closest: (selector) => selector === TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR ? checkbox : null };
    const contains = ui.holder.contains;
    ui.holder.contains = (node) => node === checkbox || contains(node);
    selectAll(ui, ui.holder);
    assert.equal(ui.holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE), true);

    ui.document.dispatch("pointerdown", { button: 0, target: checkbox });
    assert.equal(ui.holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE), true);
    assert.equal(ui.bulkActive(), true);

    ui.document.dispatch("pointerdown", { button: 0, target: ui.holder });
    assert.equal(ui.holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE), false);
    assert.equal(ui.bulkActive(), false);
    ui.cleanup();
  });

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
    assert.equal(ui.mutationSaves, 1);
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

  it("combines adjacent selected paragraphs into a single checklist in their original order", async () => {
    const ui = mount([
      createParagraphBlock("first", "Baby wipes"),
      createParagraphBlock("second", "<b>Paper towels</b>"),
      createParagraphBlock("third", "Dish soap")
    ]);
    ui.holder.dispatch("keyup");
    await ui.convert("checklist");
    assert.deepEqual(ui.calls, [
      ["list", { style: "checklist", meta: {}, items: [
        { content: "Baby wipes", meta: {}, items: [] },
        { content: "<b>Paper towels</b>", meta: {}, items: [] },
        { content: "Dish soap", meta: {}, items: [] }
      ] }, undefined, 0, false, true, "first"],
      ["delete", 1, "second"],
      ["delete", 1, "third"],
      ["first", "end"]
    ]);
    assert.equal(ui.mutationSaves, 1);
    ui.cleanup();
  });

  it("preserves an unselected paragraph and an existing checklist between converted paragraphs", async () => {
    const ui = mount([
      createParagraphBlock("first", "First"),
      createParagraphBlock("untouched", "Heading to keep", false),
      createParagraphBlock("second", "Second"),
      createListBlock("existing", [item("Keep checked", true)], [], true),
      createParagraphBlock("third", "Third"),
      createParagraphBlock("fourth", "Fourth")
    ]);
    ui.holder.dispatch("keyup");
    await ui.convert("checklist");
    assert.deepEqual(ui.calls.filter(([type]) => type === "list").map((call) => [
      call[6], call[1].items.map((entry) => entry.content)
    ]), [["first", ["First"]], ["second", ["Second"]], ["third", ["Third", "Fourth"]]]);
    assert.deepEqual(ui.calls.filter(([type]) => type === "delete"), [["delete", 5, "fourth"]]);
    ui.cleanup();
  });

  it("applies each explicit heading level to selected checklist rows", async () => {
    for (const level of [1, 2, 3]) {
      const ui = mount([createListBlock("list", [item("First"), item("Second"), item("Third")], [1, 2])]);
      ui.holder.dispatch("pointerup");
      await ui.convert("header", level);
      assert.deepEqual(ui.calls[1], [[
        { type: "header", data: { text: "Second", level } },
        { type: "header", data: { text: "Third", level } }
      ], 1]);
      ui.cleanup();
    }
  });

  it("converts selected checklist rows to a Callout with line breaks", async () => {
    const ui = mount([createListBlock("list", [item("Keep"), item("Second"), item("<em>Third</em>")], [1, 2])]);
    ui.holder.dispatch("pointerup");
    await ui.convert("callout");
    assert.deepEqual(ui.calls[1], [[{ type: "callout", data: { text: "Second<br><em>Third</em>" } }], 1]);
    ui.cleanup();
  });

  it("copies the selected checklist rows in order without replacing originals", async () => {
    const first = item("Keep first");
    const second = item("Copy checked", true, [item("Nested")]);
    const third = item("<b>Copy formatted</b>");
    const original = createListBlock("list", [first, second, third, item("Keep last")], [1, 2]);
    const another = createListBlock("other", [item("Another block")], []);
    const ui = mount([original, another]);
    ui.holder.dispatch("pointerup");
    await ui.duplicate();

    assert.deepEqual(ui.calls[0], ["list", { style: "checklist", meta: {}, items: [second, third] }, undefined, 1, false]);
    assert.notEqual(ui.calls[0][1].items[0], second);
    assert.equal(original.saved.data.items.length, 4);
    assert.equal(ui.mutationSaves, 1);
    assert.equal(ui.bulkActive(), false);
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

  it("selects text first, then the entire note with a single conversion trigger", async () => {
    const first = item("First");
    const second = item("Second", true);
    const third = item("Third");
    const ui = mount([
      createListBlock("one", [first, second], [0]),
      createListBlock("two", [third], [])
    ]);
    const text = mountTextInput(ui);
    const firstShortcut = selectAll(ui, text);
    assert.equal(firstShortcut.defaultPrevented, true);
    assert.equal(firstShortcut.stopped, true);
    assert.equal(ui.document.getSelection().getRangeAt(0).commonAncestorContainer, text);
    assert.equal(ui.holder.hasAttribute("data-notes-all-selected"), false);
    assert.equal(ui.bulkActive(), false);
    assert.equal(ui.inlineToolbarCloses, 0);

    ui.holder.dispatch("keydown", { key: "Control", target: text });
    const shortcut = selectAll(ui, text);
    assert.equal(shortcut.defaultPrevented, true);
    assert.equal(ui.holder.hasAttribute("data-notes-all-selected"), true);
    assert.equal(ui.inlineToolbarCloses, 1);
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

  it("starts with text again after repositioning the caret", () => {
    const ui = mount([createListBlock("list", [item("First")], [])]);
    const text = mountTextInput(ui);
    assert.equal(selectAll(ui, text, { shiftKey: true }).defaultPrevented, undefined);
    selectAll(ui, text);
    ui.holder.dispatch("keydown", { key: "ArrowLeft", target: text });
    selectAll(ui, text, { ctrlKey: false, metaKey: true });
    assert.equal(ui.document.getSelection().getRangeAt(0).commonAncestorContainer, text);
    assert.equal(ui.bulkActive(), false);
    ui.document.getSelection().removeAllRanges();
    selectAll(ui, text);
    assert.equal(ui.bulkActive(), false);
    ui.cleanup();
  });

  it("advances on a held Ctrl+A and preserves the resulting block selection on further key repeats", () => {
    const ui = mount([createListBlock("list", [item("First"), item("Second")], [])]);
    const text = mountTextInput(ui);
    selectAll(ui, text);
    assert.equal(ui.bulkActive(), false);

    const repeat = selectAll(ui, text, { repeat: true });
    assert.equal(repeat.defaultPrevented, true);
    assert.equal(ui.bulkActive(), true);
    assert.equal(ui.document.activeElement, ui.holder);
    const range = ui.document.getSelection().getRangeAt(0);

    selectAll(ui, ui.holder, { repeat: true });
    selectAll(ui, ui.holder);
    assert.equal(ui.document.getSelection().getRangeAt(0), range);
    assert.equal(ui.inlineToolbarCloses, 1);
    assert.equal(ui.bulkActive(), true);
    ui.cleanup();
  });

  it("preserves the first selection when a keyboard remapper restores Alt between Ctrl+A presses", () => {
    const ui = mount([createListBlock("list", [item("First"), item("Second")], [])]);
    const text = mountTextInput(ui);
    selectAll(ui, text);
    ui.holder.dispatch("keydown", { key: "Alt", altKey: true, target: text });
    selectAll(ui, text);
    assert.equal(ui.bulkActive(), true);
    ui.cleanup();
  });

  it("selects all blocks when the same formatted text has a different range", () => {
    const ui = mount([createListBlock("list", [item("First"), item("Second")], [])]);
    const text = mountTextInput(ui);
    const selection = ui.document.getSelection();
    selectAll(ui, text);
    const formattedChild = { parentElement: text };
    selection.removeAllRanges();
    selection.addRange({ commonAncestorContainer: formattedChild, toString: () => "Formatted text" });
    selectAll(ui, text);
    assert.equal(ui.holder.hasAttribute("data-notes-all-selected"), true);
    assert.equal(ui.bulkActive(), true);
    ui.cleanup();
  });

  it("selects the text again if the current range no longer covers it", () => {
    const ui = mount([createListBlock("list", [item("First")], [])]);
    const text = mountTextInput(ui);
    const selection = ui.document.getSelection();
    selectAll(ui, text);
    selection.removeAllRanges();
    selection.addRange({ commonAncestorContainer: text, toString: () => "Formatted" });
    selectAll(ui, text);
    assert.equal(selection.getRangeAt(0).toString(), "Formatted text");
    assert.equal(ui.bulkActive(), false);
    ui.cleanup();
  });

  it("selects all blocks from a focused inline toolbar button and leaves toolbar inputs alone", () => {
    const ui = mount([createListBlock("list", [item("First"), item("Second")], [])]);
    const text = mountTextInput(ui);
    const button = { closest: (selector) => selector === TASK_NOTES_INLINE_TOOLBAR_BUTTON_SELECTOR ? button : null };
    const contains = ui.holder.contains;
    ui.holder.contains = (node) => node === button || contains(node);
    selectAll(ui, text);
    const search = { closest: () => null };
    ui.document.activeElement = search;
    assert.equal(selectAll(ui, search).defaultPrevented, undefined);
    ui.document.activeElement = button;
    assert.equal(selectAll(ui, button).defaultPrevented, true);
    assert.equal(ui.bulkActive(), true);
    assert.equal(ui.document.activeElement, ui.holder);
    ui.cleanup();
  });

  it("selects the code field itself before selecting all blocks", () => {
    const ui = mount([createListBlock("list", [item("Adjacent checklist")], [])]);
    const code = mountTextInput(ui, {
      tagName: "TEXTAREA", value: "const a = 1;", selectionStart: 2, selectionEnd: 2,
      select() { this.selectionStart = 0; this.selectionEnd = this.value.length; }
    });
    selectAll(ui, code);
    assert.deepEqual([code.selectionStart, code.selectionEnd], [0, code.value.length]);
    assert.equal(ui.bulkActive(), false);
    selectAll(ui, code);
    assert.equal(ui.bulkActive(), true);
    ui.cleanup();
  });

  for (const key of ["Backspace", "Delete"]) {
    it(`consumes ${key} for the whole-note selection and sends it to the Notes clear action`, () => {
      const ui = mount([createListBlock("list", [item("First"), item("Second")], [])]);
      const deletion = {
        key, target: ui.holder,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.stopped = true; }
      };
      ui.document.dispatch("keydown", deletion);
      assert.equal(deletion.defaultPrevented, undefined);
      assert.deepEqual(ui.deletedSelections, []);

      selectAll(ui, ui.holder);
      ui.document.dispatch("keydown", deletion);
      assert.equal(deletion.defaultPrevented, true);
      assert.equal(deletion.stopped, true);
      assert.deepEqual(ui.deletedSelections, [null]);
      assert.equal(ui.holder.hasAttribute("data-notes-all-selected"), false);
      assert.equal(ui.bulkActive(), false);
      ui.cleanup();
    });

    it(`deletes dragged checklist rows and whole blocks with ${key}`, () => {
      const rows = createListBlock("list", [item("Keep"), item("First"), item("Second")], [1, 2], true);
      const whole = createListBlock("whole", [item("Whole block")], [], true);
      const ui = mount([rows, whole, createListBlock("untouched", [item("Keep also")], [])]);
      const event = {
        key, target: ui.holder,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.stopped = true; }
      };
      ui.document.dispatch("keydown", event);
      assert.equal(event.defaultPrevented, true);
      assert.equal(event.stopped, true);
      assert.deepEqual(ui.deletedSelections, [new Map([
        ["list", new Map([[1, { selected: true, children: null }], [2, { selected: true, children: null }]])],
        ["whole", null]
      ])]);
      ui.cleanup();
    });
  }
});
