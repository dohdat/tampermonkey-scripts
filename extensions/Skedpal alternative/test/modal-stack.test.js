import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { DIMMING_MODAL_SELECTOR, MICRO_MODAL_OPEN_CLASS, MODAL_ACTIVE_ATTR, MODAL_CLOSING_ATTR, MODAL_HANDOFF_ATTR, MODAL_OPEN_ATTR, MODAL_SCROLL_LOCK_ATTR } from "../src/ui/constants.js";
import { closeModalFocusTrap, openModalFocusTrap } from "../src/ui/modal-micromodal.js";
import { initModalStack, isModalSuspended } from "../src/ui/modal-stack.js";

function createModal({ dimming = false } = {}) {
  const attributes = new Set();
  return {
    hidden: true,
    isConnected: true,
    nativeOpen: false,
    classList: { contains: () => false },
    matches(selector) {
      return (selector === "dialog:modal" && this.nativeOpen) || (selector === DIMMING_MODAL_SELECTOR && dimming);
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
  it("uses MicroModal to wrap Tab while leaving Escape to the owning dialog", () => {
    const previous = { document: global.document, HTMLElement: global.HTMLElement, getComputedStyle: global.getComputedStyle };
    const listeners = new Map();
    const pageListeners = new Map();
    const attributes = new Map();
    const classes = new Set(["task-modal"]);
    const doc = {
      defaultView: {}, activeElement: null,
      addEventListener: (type, handler) => pageListeners.set(type, handler),
      removeEventListener: (type) => pageListeners.delete(type)
    };
    const modal = Object.assign(new (class TestElement {})(), {
      id: "focus-demo", ownerDocument: doc,
      classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name), contains: (name) => classes.has(name) },
      getAttribute: (name) => attributes.get(name), setAttribute: (name, value) => attributes.set(name, value),
      matches: () => true,
      addEventListener: (type, handler) => listeners.set(type, handler),
      removeEventListener: (type) => listeners.delete(type)
    });
    function control({ visible = true } = {}) {
      return {
        tabIndex: 0, matches: () => false, closest: () => null, hasAttribute: () => false,
        getClientRects: () => visible ? [{}] : [],
        focus() {doc.activeElement = this;}
      };
    }
    const first = control();
    const last = control();
    modal.querySelectorAll = () => [control({ visible: false }), first, last];
    modal.contains = (target) => target === first || target === last;
    global.HTMLElement = modal.constructor;
    global.document = doc;
    global.getComputedStyle = () => ({ visibility: "visible" });
    try {
      openModalFocusTrap(modal);
      assert.equal(doc.activeElement, first);
      assert.equal(modal.getAttribute("aria-hidden"), "false");
      let backdropPrevented = false;
      listeners.get("mousedown")({ target: modal, currentTarget: modal, preventDefault() {backdropPrevented = true;} });
      assert.equal(backdropPrevented, true);
      listeners.get("keydown")({ key: "Tab", shiftKey: true, preventDefault() {} });
      assert.equal(doc.activeElement, last);
      listeners.get("keydown")({ key: "Tab", preventDefault() {} });
      assert.equal(doc.activeElement, first);
      listeners.get("keydown")({ key: "Escape" });
      assert.equal(classes.has(MICRO_MODAL_OPEN_CLASS), true);
      closeModalFocusTrap(modal);
      assert.equal(modal.getAttribute("aria-hidden"), "true");
      assert.equal(classes.has(MICRO_MODAL_OPEN_CLASS), false);
      assert.equal(listeners.size, 0);
      assert.equal(pageListeners.size, 0);
    } finally {
      closeModalFocusTrap(modal);
      Object.assign(global, previous);
    }
  });

  it("marks stacked and replacement dialog handoffs until they close", () => {
    const popup = createModal();
    const picker = createModal();
    const edit = createModal();
    popup.hidden = false;
    const stack = setupStack([popup, picker, edit]);
    assert.equal(popup.hasAttribute(MODAL_HANDOFF_ATTR), false);
    picker.hidden = false;
    stack.notify(picker);
    assert.equal(picker.hasAttribute(MODAL_HANDOFF_ATTR), true);
    assert.equal(isModalSuspended(popup), true);

    edit.hidden = false;
    stack.notify(edit);
    assert.equal(edit.hasAttribute(MODAL_HANDOFF_ATTR), true);
    edit.hidden = true;
    stack.notify(edit);
    picker.hidden = true;
    stack.notify(picker);
    assert.equal(picker.hasAttribute(MODAL_HANDOFF_ATTR), false);

    popup.hidden = true;
    edit.hidden = false;
    stack.notify(popup, edit);
    assert.equal(edit.hasAttribute(MODAL_HANDOFF_ATTR), true);

    edit.hidden = true;
    picker.hidden = false;
    stack.notify(edit, picker);
    assert.equal(edit.hasAttribute(MODAL_HANDOFF_ATTR), false);
    assert.equal(picker.hasAttribute(MODAL_HANDOFF_ATTR), true);

    stack.cleanup();
    assert.equal(picker.hasAttribute(MODAL_HANDOFF_ATTR), false);
  });

  it("uses the shared dimming entrance for dialogs opened from a transparent Calendar preview", () => {
    const preview = Object.assign(createModal(), { id: "calendar-event-modal", hidden: false });
    const picker = Object.assign(createModal({ dimming: true }), { id: "date-picker-modal" });
    const history = Object.assign(createModal({ dimming: true }), { id: "repeat-complete-modal" });
    const stack = setupStack([preview, picker, history]);
    try {
      picker.hidden = false;
      stack.notify(picker);
      assert.equal(picker.hasAttribute(MODAL_HANDOFF_ATTR), false);
      assert.equal(picker.hasAttribute(MODAL_ACTIVE_ATTR), true);
      assert.equal(isModalSuspended(preview), true);

      picker.hidden = true;
      stack.notify(picker);
      assert.equal(preview.hasAttribute(MODAL_ACTIVE_ATTR), true);
      assert.equal(isModalSuspended(preview), false);

      preview.hidden = true;
      history.hidden = false;
      stack.notify(preview, history);
      assert.equal(history.hasAttribute(MODAL_HANDOFF_ATTR), false);
      assert.equal(history.hasAttribute(MODAL_ACTIVE_ATTR), true);

      picker.hidden = false;
      stack.notify(picker);
      assert.equal(picker.hasAttribute(MODAL_HANDOFF_ATTR), true);
    } finally {
      stack.cleanup();
    }
  });

  it("uses the short handoff for Calendar Edit and the regular entrance for standalone Edit", () => {
    const preview = Object.assign(createModal(), { id: "calendar-event-modal", hidden: false });
    const editor = Object.assign(createModal({ dimming: true }), { id: "task-form-wrap" });
    const stack = setupStack([preview, editor]);
    try {
      preview.hidden = true;
      editor.hidden = false;
      stack.notify(preview, editor);
      assert.equal(editor.hasAttribute(MODAL_ACTIVE_ATTR), true);
      assert.equal(editor.hasAttribute(MODAL_HANDOFF_ATTR), true);

      editor.hidden = true;
      stack.notify(editor);
      editor.hidden = false;
      stack.notify(editor);
      assert.equal(editor.hasAttribute(MODAL_ACTIVE_ATTR), true);
      assert.equal(editor.hasAttribute(MODAL_HANDOFF_ATTR), false);
    } finally {
      stack.cleanup();
    }
  });

  it("animates only the last connected dimming dialog and clears the marker on reopen or teardown", () => {
    const task = createModal({ dimming: true });
    const picker = createModal({ dimming: true });
    const preview = createModal();
    task.hidden = false;
    const stack = setupStack([task, picker, preview]);

    picker.hidden = false;
    stack.notify(picker);
    picker.hidden = true;
    stack.notify(picker);
    assert.equal(task.hasAttribute(MODAL_ACTIVE_ATTR), true);
    assert.equal(picker.hasAttribute(MODAL_CLOSING_ATTR), false);

    task.hidden = true;
    stack.notify(task);
    assert.equal(task.hasAttribute(MODAL_ACTIVE_ATTR), false);
    assert.equal(task.hasAttribute(MODAL_CLOSING_ATTR), true);
    task.hidden = false;
    stack.notify(task);
    assert.equal(task.hasAttribute(MODAL_CLOSING_ATTR), false);

    task.isConnected = false;
    stack.notify(task);
    assert.equal(task.hasAttribute(MODAL_CLOSING_ATTR), false);
    preview.hidden = false;
    stack.notify(preview);
    preview.hidden = true;
    stack.notify(preview);
    assert.equal(preview.hasAttribute(MODAL_CLOSING_ATTR), false);

    picker.hidden = false;
    stack.notify(picker);
    picker.hidden = true;
    stack.notify(picker);
    assert.equal(picker.hasAttribute(MODAL_CLOSING_ATTR), true);
    stack.cleanup();
    assert.equal(picker.hasAttribute(MODAL_CLOSING_ATTR), false);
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
