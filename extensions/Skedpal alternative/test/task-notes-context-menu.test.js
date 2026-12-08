import assert from "node:assert/strict";
import { describe, it } from "mocha";

global.document ??= { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null };
const { setupTaskNotesContextMenu } = await import("../src/ui/tasks/task-notes-context-menu.js");

const bounds = { left: 30, right: 65, top: 30, bottom: 48, width: 170, height: 200 };

function eventTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener(type, listener) {
      assert.equal(listeners.get(type), listener);
      listeners.delete(type);
    },
    dispatch: (type, event) => listeners.get(type)?.(event)
  };
}

function mount() {
  let range;
  const document = {
    ...eventTarget(),
    defaultView: { innerWidth: 600, innerHeight: 480, navigator: { platform: "Win32" } },
    getSelection: () => ({
      rangeCount: Number(Boolean(range)),
      isCollapsed: !range,
      getRangeAt: () => range,
      removeAllRanges: () => { range = null; },
      addRange: (value) => { range = value; }
    })
  };
  function element(tag = "div") {
    const attributes = new Map();
    return {
      ...eventTarget(), tag, children: [], style: {}, dataset: {}, ownerDocument: document,
      contains(node) {return this === node || this.children.some((child) => child.contains(node));},
      closest(selector) {
        if (selector === "[data-notes-context-action]") {return this.dataset.notesContextAction ? this : null;}
        return this.parent?.closest(selector);
      },
      getBoundingClientRect: () => bounds,
      focus() {document.activeElement = this;},
      appendChild(child) { this.children.push(child); child.parent = this; return child; },
      remove() {this.parent.children.splice(this.parent.children.indexOf(this), 1);},
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: (name) => attributes.delete(name),
      getAttribute: (name) => attributes.get(name),
      hasAttribute: (name) => attributes.has(name),
      querySelectorAll(selector) {return this.children.filter((child) => child.tag === selector);},
      querySelector(selector) {return this.querySelectorAll(selector)[0];}
    };
  }
  document.createElement = element;
  const holder = element();
  const content = holder.appendChild(element());
  content.closest = () => content;
  const selectionRange = { commonAncestorContainer: content, cloneRange() {return { ...this };}, getBoundingClientRect: () => bounds };
  const calls = [];
  document.execCommand = (name) => {calls.push(name); return true;};
  const native = { inlineToolbar: { open: () => calls.push("native") } };
  holder.querySelector = (selector) => ({ click: () => calls.push(selector.match(/data-item-name="([^"]+)/)[1]) });
  const cleanup = setupTaskNotesContextMenu(holder, () => native, {
    before: () => calls.push("before"),
    after: () => calls.push("after"),
    bulk: { "block-delete": () => calls.push("delete blocks") }
  });
  function event(target, options = {}) {
    return {
      target, button: 2, clientX: 565, clientY: 452,
      preventDefault() {this.prevented = true;},
      stopPropagation() {},
      stopImmediatePropagation() {},
      ...options
    };
  }
  function select(whole = false) {
    range = selectionRange;
    if (whole) {holder.setAttribute("data-notes-all-selected", "");}
  }
  function open(options) {
    const trigger = event(content, options);
    holder.dispatch("contextmenu", trigger);
    return trigger;
  }
  function action(id) {
    const button = holder.children[1].children.find(({ dataset }) => dataset.notesContextAction === id);
    holder.dispatch("click", event(button));
  }
  return { holder, document, content, select, open, action, event, calls, cleanup };
}

describe("Notes context menu", () => {
  it("keeps native right-click for caret-only text and restores a text range before editing it", () => {
    const ui = mount();
    assert.equal(ui.open().prevented, undefined);
    ui.select();
    const press = ui.event(ui.content);
    ui.holder.dispatch("mousedown", press);
    assert.equal(press.prevented, true);
    assert.equal(ui.open().prevented, true);
    const menu = ui.holder.children[1];
    assert.equal(menu.getAttribute("aria-label"), "Selected Notes text");
    assert.equal(menu.style.left, "385px");
    ui.holder.dispatch("keydown", ui.event(ui.document.activeElement, { key: "End" }));
    assert.equal(ui.document.activeElement.dataset.notesContextAction, "convert-to");
    ui.holder.dispatch("keydown", ui.event(ui.document.activeElement, { key: "Home" }));
    assert.equal(ui.document.activeElement.dataset.notesContextAction, "cut");
    ui.action("bold");
    assert.deepEqual(ui.calls, ["before", "bold", "after"]);
    assert.equal(ui.document.getSelection().getRangeAt(0).commonAncestorContainer, ui.content);
    ui.open();
    ui.action("link");
    ui.open();
    ui.action("copy");
    assert.deepEqual(ui.calls.slice(3), ["native", "link", "copy"]);
    ui.cleanup();
    assert.equal(ui.holder.listeners.size, 0);
    assert.equal(ui.document.listeners.size, 0);
  });

  it("offers block actions after Select All and dismisses with Escape or an outside click", () => {
    const ui = mount();
    ui.select(true);
    ui.open({ clientX: 0, clientY: 0 });
    const menu = ui.holder.children[1];
    assert.equal(menu.getAttribute("aria-label"), "Selected Notes blocks");
    const first = ui.document.activeElement;
    ui.holder.dispatch("keydown", ui.event(first, { key: "Escape" }));
    assert.equal(ui.document.activeElement, ui.holder);
    assert.equal(ui.holder.children.length, 1);
    ui.open();
    ui.document.dispatch("pointerdown", ui.event(null));
    assert.equal(ui.holder.children.length, 1);
    ui.open();
    ui.action("block-delete");
    assert.deepEqual(ui.calls, ["delete blocks"]);
    ui.cleanup();
  });
});
