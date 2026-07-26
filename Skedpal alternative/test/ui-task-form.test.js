import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this._innerHTML = "";
    this.style = {};
    this.value = "";
    this.disabled = false;
    this.checked = false;
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((n) => this._classSet.add(n)),
      remove: (...names) => names.forEach((n) => this._classSet.delete(n)),
      contains: (name) => this._classSet.has(name)
    };
  }

  focus(options) {
    this._focused = true;
    this._focusOptions = options;
  }
}

const elementMap = new Map([
  ["task-form-wrap", new FakeElement("div")],
  ["task-title", new FakeElement("input")],
  ["task-notes-editor", new FakeElement("div")]
]);

function resetElements() {
  for (const el of elementMap.values()) {
    el.children = [];
    el.dataset = {};
    el.attributes = {};
    el.className = "";
    el.textContent = "";
    el._innerHTML = "";
    el.style = {};
    el.value = "";
    el.disabled = false;
    el.checked = false;
    el._classSet = new Set();
    delete el._focused;
  }
}

function installDomStubs() {
  global.document = {
    body: new FakeElement("body"),
    querySelectorAll: () => [],
    getElementById: (id) => elementMap.get(id) || null
  };
}

installDomStubs();
const { domRefs } = await import("../src/ui/constants.js");
const { openTaskForm, closeTaskForm } = await import("../src/ui/ui.js");

describe("task form ui", () => {
  beforeEach(() => {
    installDomStubs();
    resetElements();
    domRefs.taskFormWrap = elementMap.get("task-form-wrap");
    domRefs.taskToggle = null;
    global.setTimeout = (handler) => {
      handler();
      return 0;
    };
  });

  it("opens and closes without a task toggle button", () => {
    const wrap = elementMap.get("task-form-wrap");
    wrap.classList.add("hidden");

    assert.doesNotThrow(() => openTaskForm());
    assert.strictEqual(wrap.classList.contains("hidden"), false);
    assert.strictEqual(global.document.body.classList.contains("modal-open"), true);

    assert.doesNotThrow(() => closeTaskForm());
    assert.strictEqual(wrap.classList.contains("hidden"), true);
    assert.strictEqual(global.document.body.classList.contains("modal-open"), false);
  });

  it("updates the task toggle label when present", () => {
    const wrap = elementMap.get("task-form-wrap");
    const toggle = new FakeElement("button");
    toggle.textContent = "Create";
    domRefs.taskToggle = toggle;

    openTaskForm();
    assert.strictEqual(wrap.classList.contains("hidden"), false);
    assert.strictEqual(toggle.textContent, "Add task");
    assert.strictEqual(
      elementMap.get("task-title")._focused,
      true
    );
    assert.deepStrictEqual(
      elementMap.get("task-title")._focusOptions,
      { preventScroll: true }
    );

    closeTaskForm();
    assert.strictEqual(wrap.classList.contains("hidden"), true);
    assert.strictEqual(toggle.textContent, "Add task");
  });

  it("can focus the notes editor when requested", () => {
    openTaskForm({ focusTarget: "notes" });

    assert.strictEqual(
      elementMap.get("task-notes-editor")._focused,
      true
    );
    assert.deepStrictEqual(
      elementMap.get("task-notes-editor")._focusOptions,
      { preventScroll: true }
    );
    assert.strictEqual(
      elementMap.get("task-title")._focused,
      undefined
    );
  });

  it("can skip the opening animation for modal handoffs", () => {
    const wrap = elementMap.get("task-form-wrap");
    wrap.classList.add("hidden");

    openTaskForm({ skipOpenAnimation: true });

    assert.strictEqual(wrap.dataset.taskFormSkipOpenAnimation, "true");

    closeTaskForm();

    assert.strictEqual(wrap.dataset.taskFormSkipOpenAnimation, undefined);
  });

  it("can skip body scroll locking for calendar modal handoffs", () => {
    const wrap = elementMap.get("task-form-wrap");
    wrap.classList.add("hidden");

    openTaskForm({ skipBodyScrollLock: true });

    assert.strictEqual(wrap.dataset.taskFormSkipBodyScrollLock, "true");
    assert.strictEqual(global.document.body.classList.contains("modal-open"), false);

    closeTaskForm();

    assert.strictEqual(wrap.dataset.taskFormSkipBodyScrollLock, undefined);
    assert.strictEqual(global.document.body.classList.contains("modal-open"), false);
  });

  it("falls back to the title when notes focus is requested without an editor", () => {
    const previousNotesEditorRef = domRefs.taskNotesEditor;
    elementMap.delete("task-notes-editor");
    domRefs.taskNotesEditor = null;

    try {
      openTaskForm({ focusTarget: "notes" });

      assert.strictEqual(
        elementMap.get("task-title")._focused,
        true
      );
      assert.deepStrictEqual(
        elementMap.get("task-title")._focusOptions,
        { preventScroll: true }
      );
    } finally {
      elementMap.set("task-notes-editor", new FakeElement("div"));
      domRefs.taskNotesEditor = previousNotesEditorRef;
    }
  });

  it("no-ops when task form wrap is missing", () => {
    domRefs.taskFormWrap = null;
    assert.doesNotThrow(() => openTaskForm());
    assert.doesNotThrow(() => closeTaskForm());
  });
});
