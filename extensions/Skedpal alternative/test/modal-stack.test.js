import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { MODAL_ACTIVE_ATTR, MODAL_FROM_TRANSPARENT_OVERLAY_ATTR, MODAL_HANDOFF_ATTR, MODAL_OPEN_ATTR, MODAL_SCROLL_LOCK_ATTR, MODAL_TRANSPARENT_OVERLAY_SELECTOR } from "../src/ui/constants.js";
import { initModalStack, isModalSuspended } from "../src/ui/modal-stack.js";

function createModal() {
  const attributes = new Set();
  return {
    hidden: true,
    isConnected: true,
    nativeOpen: false,
    transparentBackdrop: false,
    classList: { contains: () => false },
    matches(selector) {
      if (selector === MODAL_TRANSPARENT_OVERLAY_SELECTOR) {return this.transparentBackdrop;}
      return selector === "dialog:modal" && this.nativeOpen;
    },
    contains(node) { return node?.closest?.() === this; },
    hasAttribute: (name) => attributes.has(name),
    removeAttribute: (name) => attributes.delete(name),
    toggleAttribute(name, value) {
      if (value) {attributes.add(name);} else {attributes.delete(name);}
    }
  };
}

function setupStack(appModals, { lockScroll = false } = {}) {
  const listeners = new Map();
  const observers = [];
  const doc = {
    body: createModal(),
    activeElement: null,
    querySelectorAll: (selector) => selector === ".task-modal" ? appModals : [],
    addEventListener: (type, handler) => listeners.set(type, handler),
    removeEventListener: (type) => listeners.delete(type)
  };
  doc.body.classList.contains = (name) => name === "modal-open" && lockScroll;
  class Observer {
    constructor(handleChanges) {
      this.handleChanges = handleChanges;
      observers.push(this);
    }
    observe() {}
    disconnect() { this.disconnected = true; }
  }
  const cleanup = initModalStack(doc, Observer);
  return {
    notify: (...modals) => observers[0].handleChanges(modals.map((target) => ({ target }))),
    focus: (target) => listeners.get("focusin")({ target }),
    cleanup,
    doc,
    observers,
    listeners
  };
}

describe("modal stack", () => {
  it("uses the transparent handoff for stacked and replacement dialogs until they close", () => {
    const popup = createModal();
    const picker = createModal();
    const edit = createModal();
    popup.hidden = false;
    popup.transparentBackdrop = true;
    const stack = setupStack([popup, picker, edit]);
    assert.equal(popup.hasAttribute(MODAL_HANDOFF_ATTR), false);
    picker.hidden = false;
    stack.notify(picker);
    assert.equal(picker.hasAttribute(MODAL_HANDOFF_ATTR), true);
    assert.equal(picker.hasAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR), true);
    assert.equal(isModalSuspended(popup), true);

    edit.hidden = false;
    stack.notify(edit);
    assert.equal(edit.hasAttribute(MODAL_HANDOFF_ATTR), true);
    assert.equal(edit.hasAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR), true);
    edit.hidden = true;
    stack.notify(edit);
    picker.hidden = true;
    stack.notify(picker);
    assert.equal(picker.hasAttribute(MODAL_HANDOFF_ATTR), false);
    assert.equal(picker.hasAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR), false);

    popup.hidden = true;
    edit.hidden = false;
    stack.notify(popup, edit);
    assert.equal(edit.hasAttribute(MODAL_HANDOFF_ATTR), true);
    assert.equal(edit.hasAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR), true);

    edit.hidden = true;
    picker.hidden = false;
    stack.notify(edit, picker);
    assert.equal(edit.hasAttribute(MODAL_HANDOFF_ATTR), false);
    assert.equal(edit.hasAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR), false);
    assert.equal(picker.hasAttribute(MODAL_HANDOFF_ATTR), true);
    assert.equal(picker.hasAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR), true);

    stack.cleanup();
    assert.equal(picker.hasAttribute(MODAL_HANDOFF_ATTR), false);
    assert.equal(picker.hasAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR), false);
  });

  it("shows the most recently opened dialog and resumes the previous one with its focus", () => {
    const task = createModal();
    const date = createModal();
    const override = createModal();
    task.hidden = false;
    const stack = setupStack([task, date, override], { lockScroll: true });
    const focused = [];
    const title = { closest: () => task, focus: (options) => focused.push(options) };
    stack.focus(title);
    date.hidden = false;
    override.hidden = false;
    stack.notify(override, date);
    assert.equal(date.hasAttribute(MODAL_ACTIVE_ATTR), true);
    assert.equal(date.hasAttribute(MODAL_HANDOFF_ATTR), true);
    assert.equal(date.hasAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR), false);
    assert.equal(isModalSuspended(task), true);
    assert.equal(isModalSuspended(override), true);

    stack.doc.body.classList.contains = () => false;
    override.hidden = true;
    date.hidden = true;
    stack.notify(override, date);
    assert.equal(task.hasAttribute(MODAL_ACTIVE_ATTR), true);
    assert.equal(task.hasAttribute(MODAL_HANDOFF_ATTR), false);
    assert.equal(isModalSuspended(task), false);
    assert.equal(isModalSuspended(override), false);
    assert.equal(stack.doc.body.hasAttribute(MODAL_SCROLL_LOCK_ATTR), true);
    assert.deepEqual(focused, [{ preventScroll: true }]);

    stack.cleanup();
    assert.equal(stack.doc.body.hasAttribute(MODAL_SCROLL_LOCK_ATTR), false);
    assert.equal(task.hasAttribute(MODAL_ACTIVE_ATTR), false);
    assert.equal(stack.observers[0].disconnected, true);
    assert.equal(stack.listeners.has("focusin"), false);
  });

  it("handles native dialogs and image viewers added after initialization", () => {
    const notes = createModal();
    const imageViewer = createModal();
    const stack = setupStack([]);
    notes.nativeOpen = true;
    stack.notify(notes);
    assert.equal(notes.hasAttribute(MODAL_ACTIVE_ATTR), true);
    imageViewer.toggleAttribute(MODAL_OPEN_ATTR, true);
    stack.notify(imageViewer);
    assert.equal(notes.hasAttribute(MODAL_ACTIVE_ATTR), true);
    assert.equal(isModalSuspended(imageViewer), true);

    notes.isConnected = false;
    stack.notify(notes);
    assert.equal(notes.hasAttribute(MODAL_ACTIVE_ATTR), false);
    assert.equal(isModalSuspended(imageViewer), false);
    assert.equal(imageViewer.hasAttribute(MODAL_ACTIVE_ATTR), true);

    imageViewer.toggleAttribute(MODAL_OPEN_ATTR, false);
    stack.notify(imageViewer);
    assert.equal(imageViewer.hasAttribute(MODAL_ACTIVE_ATTR), false);
    stack.cleanup();
  });
});
