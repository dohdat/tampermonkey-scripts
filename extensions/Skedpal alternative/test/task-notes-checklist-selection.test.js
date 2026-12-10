import assert from "node:assert/strict";
import { describe, it } from "mocha";

global.document ??= { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null };

const { TASK_NOTES_CHECKLIST_SELECTION, TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR } = await import("../src/ui/constants.js");
const { setupTaskNotesChecklistSelection } = await import("../src/ui/tasks/task-notes-checklist-selection.js");
const { extendTaskNotesChecklistRenderer } = await import("../src/ui/tasks/task-notes-checklist-status.js");
const { TASK_NOTES_BULK_ALL_ATTRIBUTE } = await import("../src/ui/tasks/task-notes-constants.js");
const { rootSelector, contentSelector, toolbarSelector, checkedClass, failedClass, selectionTestId } = TASK_NOTES_CHECKLIST_SELECTION;

function eventTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener: (type, handler) => listeners.set(type, handler),
    removeEventListener(type, handler) {
      assert.equal(listeners.get(type) ?? handler, handler);
      listeners.delete(type);
    },
    dispatch(type, options) {
      const event = {
        type, button: 0, pointerId: 1, detail: 1,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.propagationStopped = true; },
        stopImmediatePropagation() { this.stopPropagation(); },
        ...options
      };
      listeners.get(type)?.(event);
      return event;
    }
  };
}

function createMarker() {
  const attributes = new Map();
  return {
    attributes,
    setAttribute: (name, value) => attributes.set(name, value),
    remove() { this.row.marker = null; }
  };
}

function createChecklist(top, initialStates) {
  const list = {
    getBoundingClientRect: () => ({ left: 50, top, bottom: top + initialStates.length * 20 })
  };
  const boxes = initialStates.map((initiallyChecked, index) => {
    const classes = new Set(initiallyChecked ? [checkedClass] : []);
    const attributes = new Map();
    const row = { appendChild(marker) { this.marker = marker; marker.row = this; } };
    return {
      parentElement: row,
      getBoundingClientRect: () => ({ top: top + index * 20 }),
      closest(selector) {
        if (selector === rootSelector) {return list;}
        return selector === TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR ? this : null;
      },
      classList: {
        contains: (name) => classes.has(name),
        toggle: (name, present) => present ? classes.add(name) : classes.delete(name)
      },
      setAttribute: (name, value) => attributes.set(name, value),
      getAttribute: (name) => attributes.get(name)
    };
  });
  return { list, boxes };
}

function mountChecklist(mutation) {
  const { list, boxes } = createChecklist(10, [true, false, true, false]);
  const other = createChecklist(110, [false, false]);
  const gutter = { closest: () => null };
  const toolbar = { closest(selector) { return selector === toolbarSelector ? this : null; } };
  const content = { previousElementSibling: boxes[1], closest(selector) { return selector === contentSelector ? this : null; } };
  const ownerDocument = {
    ...eventTarget(),
    createElement: createMarker,
    getSelection: () => ({ removeAllRanges() { ownerDocument.textSelectionCleared = true; } })
  };
  const elements = [list, other.list, gutter, toolbar, content, ...boxes, ...other.boxes];
  const attributes = new Set();
  const holder = {
    ...eventTarget(),
    ownerDocument,
    contains: (element) => elements.includes(element),
    hasAttribute: (name) => attributes.has(name),
    setAttribute: (name) => attributes.add(name),
    removeAttribute: (name) => attributes.delete(name),
    querySelectorAll: (selector) => selector === rootSelector ? [list, other.list] : [...boxes, ...other.boxes],
    focus() { this.focused = true; }
  };
  const cleanup = setupTaskNotesChecklistSelection(holder, () => { holder.toolbarClosed = true; }, mutation);

  function pointer(type, target, clientY, options = {}) {
    return ownerDocument.dispatch(type, { target, clientX: 40, clientY, ...options });
  }

  function click(target) {
    const captured = ownerDocument.dispatch("click", { target });
    if (captured.propagationStopped) {return;}
    holder.dispatch("click", { target });
    // The Editor.js list's click listener then toggles the clicked checkbox.
    target.classList.toggle(checkedClass, !target.classList.contains(checkedClass));
  }

  function selected() {
    return boxes.map((checkbox) => Boolean(checkbox.parentElement.marker));
  }

  function checked() {
    return boxes.map((checkbox) => checkbox.classList.contains(checkedClass));
  }

  return { boxes, other, gutter, toolbar, content, holder, ownerDocument, pointer, click, selected, checked, cleanup };
}

describe("Task Notes checklist row selection", () => {
  it("marks a checkbox failed on right-click and clears failure with X", () => {
    const changes = [];
    const ui = mountChecklist({ before: () => changes.push("before"), after: () => changes.push("after") });
    const box = ui.boxes[0];
    const menu = ui.holder.dispatch("contextmenu", { target: box, button: 2 });

    assert.equal(menu.defaultPrevented, true);
    assert.equal(menu.propagationStopped, true);
    assert.equal(box.classList.contains(checkedClass), false);
    assert.equal(box.classList.contains(failedClass), true);
    assert.equal(box.getAttribute("aria-checked"), "mixed");
    ui.holder.dispatch("keydown", { key: "x", target: box, repeat: true });
    assert.equal(box.classList.contains(failedClass), true);

    ui.holder.dispatch("keydown", { key: "X", target: box });
    assert.equal(box.getAttribute("aria-checked"), "false");
    assert.deepEqual(changes, ["before", "after", "before", "after"]);
    ui.cleanup();
    assert.equal(ui.holder.listeners.has("contextmenu"), false);
  });

  it("applies a failed result to the selected rows and clears it when they are checked", () => {
    const ui = mountChecklist();
    ui.pointer("pointerdown", ui.boxes[1], 31);
    ui.pointer("pointermove", ui.boxes[2], 51);
    ui.pointer("pointerup", ui.boxes[2], 51);

    ui.holder.dispatch("contextmenu", { target: ui.boxes[1], button: 2 });
    assert.deepEqual(ui.boxes.map((box) => box.classList.contains(failedClass)), [false, true, true, false]);
    ui.pointer("pointerdown", ui.boxes[1], 31);
    ui.pointer("pointerup", ui.boxes[1], 31);
    ui.click(ui.boxes[1]);
    assert.equal(ui.boxes[2].classList.contains(failedClass), false);
    assert.ok(ui.checked()[2]);
    ui.cleanup();
  });

  it("activates a focused checkbox with Space and lets Tab move focus", () => {
    const ui = mountChecklist();
    const box = ui.boxes[1];
    box.click = () => ui.click(box);
    assert.equal(ui.holder.dispatch("keydown", { key: " ", target: box }).defaultPrevented, true);
    assert.equal(box.classList.contains(checkedClass), true);
    const tab = ui.holder.dispatch("keydown", { key: "Tab", target: box });
    assert.equal(tab.propagationStopped, true);
    assert.equal(tab.defaultPrevented, undefined);
    ui.cleanup();
  });

  it("restores failed metadata in the list renderer and saves the next checked state", () => {
    const { boxes: [box] } = createChecklist(0, [false]);
    const item = { querySelector: () => box };
    const renderer = {
      renderItem: () => item,
      getItemMeta: () => ({ checked: box.classList.contains(checkedClass) }),
      toggleCheckbox: () => box.classList.toggle(checkedClass, !box.classList.contains(checkedClass))
    };
    extendTaskNotesChecklistRenderer(renderer);
    renderer.renderItem("Exercise", { checked: false, failed: true });
    assert.equal(box.getAttribute("role"), "checkbox");
    assert.equal(box.tabIndex, 0);
    assert.deepEqual(renderer.getItemMeta(item), { checked: false, failed: true });

    renderer.toggleCheckbox(box);
    assert.equal(box.classList.contains(failedClass), false);
    assert.equal(box.getAttribute("aria-checked"), "true");
    assert.deepEqual(renderer.getItemMeta(item), { checked: true });
  });

  it("sets every checklist box in selected Notes to the clicked box's next state", () => {
    const ui = mountChecklist();
    const boxes = [...ui.boxes, ...ui.other.boxes];
    ui.holder.setAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE);

    ui.pointer("pointerdown", ui.boxes[1], 31);
    ui.pointer("pointerup", ui.boxes[1], 31);
    ui.click(ui.boxes[1]);
    assert.ok(boxes.every((box) => box.classList.contains(checkedClass)));

    ui.click(ui.other.boxes[0]);
    assert.ok(boxes.every((box) => !box.classList.contains(checkedClass)));

    ui.holder.removeAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE);
    ui.click(ui.boxes[1]);
    assert.deepEqual(ui.checked(), [false, true, false, false]);
    assert.ok(ui.other.boxes.every((box) => !box.classList.contains(checkedClass)));
    ui.cleanup();
  });

  it("selects an upward range and sets every selected box to the clicked box's next state", () => {
    const ui = mountChecklist();
    ui.pointer("pointerdown", ui.boxes[3], 70);
    ui.pointer("pointermove", ui.boxes[1], 31);
    ui.pointer("pointerup", ui.boxes[1], 31);
    ui.click(ui.boxes[1]);
    assert.equal(ui.holder.focused, true);
    assert.deepEqual(ui.selected(), [false, true, true, true]);
    assert.deepEqual(ui.checked(), [true, false, true, false]);

    ui.pointer("pointerdown", ui.boxes[1], 31);
    ui.pointer("pointerup", ui.boxes[1], 31);
    ui.click(ui.boxes[1]);
    assert.deepEqual(ui.checked(), [true, true, true, true]);
    assert.deepEqual(ui.selected(), [false, true, true, true]);

    ui.pointer("pointerdown", ui.boxes[2], 51);
    ui.pointer("pointerup", ui.boxes[2], 51);
    ui.click(ui.boxes[2]);
    assert.deepEqual(ui.checked(), [true, false, false, false]);
    ui.cleanup();
  });

  it("leaves Ctrl+A to the Notes editor and clears dragged checklist selections with Escape", () => {
    const ui = mountChecklist();
    assert.equal(ui.holder.dispatch("keydown", { key: "a", ctrlKey: true }).defaultPrevented, undefined);
    ui.pointer("pointerdown", ui.gutter, 31);
    ui.pointer("pointermove", ui.gutter, 51);
    ui.pointer("pointerup", ui.gutter, 51);
    assert.deepEqual(ui.selected(), [false, true, true, false]);

    assert.equal(ui.holder.dispatch("keydown", { key: "A", ctrlKey: true }).defaultPrevented, undefined);
    assert.deepEqual(ui.selected(), [false, true, true, false]);
    const marker = ui.boxes[1].parentElement.marker;
    assert.equal(marker.attributes.get("data-test-skedpal"), selectionTestId);
    assert.equal(marker.attributes.get("data-mutation-free"), "true");

    const escape = ui.holder.dispatch("keydown", { key: "Escape" });
    assert.equal(escape.defaultPrevented, true);
    assert.equal(escape.propagationStopped, true);
    assert.deepEqual(ui.selected(), [false, false, false, false]);
    assert.ok(ui.other.boxes.every((checkbox) => !checkbox.parentElement.marker));
    ui.cleanup();
  });

  it("leaves Ctrl+A in a checklist text field to the Notes editor", () => {
    const ui = mountChecklist();
    const checklistShortcut = ui.holder.dispatch("keydown", { key: "a", ctrlKey: true, target: ui.content });
    assert.equal(checklistShortcut.defaultPrevented, undefined);
    assert.deepEqual(ui.selected(), [false, false, false, false]);
    ui.cleanup();
  });

  it("extends or shrinks a range from the first clicked row with Shift-click", () => {
    const ui = mountChecklist();
    ui.pointer("pointerdown", ui.content, 31);
    ui.pointer("pointerup", ui.content, 31);

    const shiftClick = (box, y) => {
      const down = ui.pointer("pointerdown", box, y, { shiftKey: true });
      assert.equal(down.defaultPrevented, true);
      ui.pointer("pointerup", box, y, { shiftKey: true });
      ui.click(box);
    };
    shiftClick(ui.boxes[0], 11);
    assert.deepEqual(ui.selected(), [true, true, false, false]);
    shiftClick(ui.boxes[3], 71);
    assert.deepEqual(ui.selected(), [false, true, true, true]);
    shiftClick(ui.boxes[2], 51);
    assert.deepEqual(ui.selected(), [false, true, true, false]);
    assert.deepEqual(ui.checked(), [true, false, true, false]);

    ui.pointer("pointerdown", ui.boxes[1], 31);
    ui.pointer("pointerup", ui.boxes[1], 31);
    ui.click(ui.boxes[1]);
    assert.deepEqual(ui.checked(), [true, true, true, false]);
    assert.ok(ui.other.boxes.every((box) => !box.classList.contains(checkedClass)));
    ui.cleanup();
  });

  it("can start a range with Shift-click and extend it across blocks with Shift-drag", () => {
    const ui = mountChecklist();
    ui.pointer("pointerdown", ui.boxes[2], 51, { shiftKey: true });
    ui.pointer("pointerup", ui.boxes[2], 51, { shiftKey: true });
    ui.click(ui.boxes[2]);
    assert.deepEqual(ui.selected(), [false, false, true, false]);

    ui.pointer("pointerdown", ui.boxes[3], 71, { shiftKey: true });
    ui.pointer("pointermove", ui.other.boxes[0], 111, { shiftKey: true });
    ui.pointer("pointerup", ui.other.boxes[0], 111, { shiftKey: true });
    ui.click(ui.other.boxes[0]);
    assert.deepEqual(ui.selected(), [false, false, true, true]);
    assert.ok(ui.other.boxes[0].parentElement.marker);
    assert.equal(ui.other.boxes[1].parentElement.marker, undefined);
    assert.deepEqual(ui.checked(), [true, false, true, false]);
    assert.ok(ui.other.boxes.every((box) => !box.classList.contains(checkedClass)));
    ui.cleanup();
  });

  it("starts selection on the editor toolbar or text and extends across checklist blocks", () => {
    const ui = mountChecklist();
    assert.equal(ui.pointer("pointerdown", ui.toolbar, 31).defaultPrevented, undefined);
    ui.pointer("pointermove", ui.other.boxes[0], 115);
    ui.pointer("pointerup", ui.other.boxes[0], 115);
    assert.deepEqual(ui.selected(), [false, true, true, true]);
    assert.equal(ui.holder.toolbarClosed, true);
    assert.ok(ui.other.boxes[0].parentElement.marker);
    assert.equal(ui.other.boxes[1].parentElement.marker, undefined);

    assert.equal(ui.pointer("pointerdown", ui.content, 31).defaultPrevented, undefined);
    ui.pointer("pointermove", ui.content, 36);
    assert.deepEqual(ui.selected(), [false, false, false, false]);
    assert.equal(ui.ownerDocument.dispatch("mousemove", {}).defaultPrevented, undefined);
    ui.pointer("pointermove", ui.boxes[2], 51);
    assert.deepEqual(ui.selected(), [false, true, true, false]);
    assert.equal(ui.ownerDocument.textSelectionCleared, true);
    assert.equal(ui.ownerDocument.dispatch("mousemove", {}).defaultPrevented, true);
    ui.cleanup();
  });

  it("preserves single clicks and text selection and removes listeners even during a drag", () => {
    const ui = mountChecklist();
    assert.equal(ui.pointer("pointerdown", ui.content, 31).defaultPrevented, undefined);
    ui.pointer("pointerup", ui.content, 31);
    assert.equal(ui.ownerDocument.listeners.has("pointermove"), false);
    ui.pointer("pointerdown", ui.boxes[1], 31);
    ui.pointer("pointerup", ui.boxes[1], 31);
    ui.click(ui.boxes[1]);
    assert.deepEqual(ui.checked(), [true, true, true, false]);

    ui.pointer("pointerdown", ui.boxes[0], 11);
    ui.pointer("pointermove", ui.boxes[2], 51);
    ui.pointer("pointercancel", ui.boxes[2], 51);
    assert.equal(ui.ownerDocument.listeners.has("pointermove"), false);
    ui.pointer("pointerdown", {}, 51);
    assert.deepEqual(ui.selected(), [false, false, false, false]);

    ui.pointer("pointerdown", ui.boxes[0], 11);
    ui.pointer("pointermove", ui.boxes[2], 51);
    ui.cleanup();
    assert.deepEqual(ui.selected(), [false, false, false, false]);
    assert.equal(ui.holder.listeners.size, 0);
    assert.equal(ui.ownerDocument.listeners.size, 0);
  });
});
