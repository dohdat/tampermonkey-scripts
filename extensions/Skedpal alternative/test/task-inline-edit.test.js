import "fake-indexeddb/auto";
import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";
import { domRefs } from "../src/ui/constants.js";
import { state } from "../src/ui/state/page-state.js";

describe("inline edit parsing guard", () => {
  const originalDocument = global.document;
  const originalWindow = global.window;

  function findByTestAttr(root, value) {
    if (!root) {return null;}
    if (root.attributes?.["data-test-skedpal"] === value) {return root;}
    for (const child of root.children || []) {
      const found = findByTestAttr(child, value);
      if (found) {return found;}
    }
    return null;
  }

  beforeEach(() => {
    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.dataset = {};
        this.attributes = {};
        this.style = {};
        this.className = "";
        this._textContent = "";
        this.value = "";
        this.scrollLeft = 0;
        this._selection = null;
        this.innerHTML = "";
        this.parentElement = null;
        this.listeners = {};
        this._classSet = new Set();
        this.classList = {
          add: (...names) => names.forEach((n) => this._classSet.add(n)),
          remove: (...names) => names.forEach((n) => this._classSet.delete(n)),
          toggle: (name, force) => {
            if (force === undefined) {
              if (this._classSet.has(name)) {this._classSet.delete(name);}
              else {this._classSet.add(name);}
              return;
            }
            if (force) {this._classSet.add(name);}
            else {this._classSet.delete(name);}
          },
          contains: (name) => this._classSet.has(name)
        };
      }

      get textContent() {
        return this._textContent;
      }

      set textContent(value) {
        this._textContent = value;
        this.children = [];
      }

      appendChild(child) {
        child.parentElement = this;
        this.children.push(child);
        return child;
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
        if (name.startsWith("data-")) {
          const key = name
            .slice("data-".length)
            .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
          this.dataset[key] = value;
        }
      }

      addEventListener(type, handler) {
        this.listeners[type] = handler;
      }

      removeEventListener(type, handler) {
        if (this.listeners[type] === handler) {
          delete this.listeners[type];
        }
      }

      dispatchEvent(event) {
        const handler = this.listeners[event.type];
        if (handler) {
          handler(event);
        }
        return true;
      }

      focus() {}

      remove() {
        if (!this.parentElement) {return;}
        this.parentElement.children = (this.parentElement.children || []).filter(
          (child) => child !== this
        );
        this.parentElement = null;
      }

      getBoundingClientRect() {
        return { left: 0, width: 0 };
      }

      setSelectionRange(start, end) {
        this._selection = { start, end };
      }

      closest(selector) {
        let current = this;
        while (current) {
          if (selector.startsWith(".")) {
            const className = selector.slice(1);
            if (current.classList.contains(className)) {return current;}
          } else if (selector.startsWith("[")) {
            const match = selector.match(/\[data-(.+?)=["']?(.+?)["']?\]/);
            if (match) {
              const key = match[1].replace(/-([a-z])/g, (_m, l) => l.toUpperCase());
              if (current.dataset?.[key] === match[2]) {return current;}
            }
            if (selector === "[data-task-id]" && current.dataset?.taskId) {return current;}
          } else if (selector === "a" && current.tagName === "A") {
            return current;
          }
          current = current.parentElement;
        }
        return null;
      }
    }
    global.document = {
      createTextNode: (value) => Object.assign(new FakeElement("#text"), { textContent: value }),
      createElement: (tag) => {
        if (tag === "canvas") {
          return {
            getContext: () => ({
              measureText: () => ({ width: 0 })
            })
          };
        }
        return new FakeElement(tag);
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      open: () => null,
      setTimeout: () => 1,
      clearTimeout: () => {},
      getComputedStyle: () => ({
        paddingLeft: "0",
        font: "12px sans-serif",
        fontStyle: "normal",
        fontVariant: "normal",
        fontWeight: "400",
        fontSize: "12px",
        fontFamily: "sans-serif"
      })
    };
    domRefs.notificationBanner = document.createElement("div");
    domRefs.notificationMessage = document.createElement("div");
    domRefs.notificationUndoButton = document.createElement("button");
    domRefs.notificationCloseButton = document.createElement("button");
    state.settingsCache = { ...(state.settingsCache || {}), fixGrammarEnabled: true };
  });

  afterEach(() => {
    global.document = originalDocument;
    global.window = originalWindow;
  });

  it("skips parsing when parsing is inactive", async () => {
    const { buildTitleUpdateFromInput } = await import(
      "../src/ui/title-date-utils.js"
    );
    const task = {
      title: "Setup weekly",
      deadline: null,
      startFrom: null,
      repeat: { type: "none" }
    };
    const update = buildTitleUpdateFromInput({
      task,
      inputValue: "Setup weekly",
      originalTitle: "Setup weekly",
      parsingActive: false,
      literals: [],
      maxLength: 200
    });
    assert.strictEqual(update.shouldSave, false);
    assert.strictEqual(update.nextTitle, "Setup weekly");
    assert.strictEqual(update.nextRepeat, task.repeat);
  });

  it("parses when parsing is active", async () => {
    const { buildTitleUpdateFromInput } = await import(
      "../src/ui/title-date-utils.js"
    );
    const task = {
      title: "Setup weekly",
      deadline: null,
      startFrom: null,
      repeat: { type: "none" }
    };
    const update = buildTitleUpdateFromInput({
      task,
      inputValue: "Setup weekly",
      originalTitle: "Setup weekly",
      parsingActive: true,
      literals: [],
      maxLength: 200
    });
    assert.strictEqual(update.shouldSave, true);
    assert.strictEqual(update.nextTitle, "Setup");
  });

  it("allows inline edit for linked task titles", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-link", title: "Linked task", link: "https://example.com" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const anchor = document.createElement("a");
    anchor.href = task.link;
    titleEl.appendChild(anchor);
    row.appendChild(titleEl);
    card.appendChild(row);

    let prevented = false;
    let stopped = false;
    handleTaskTitleDoubleClick({
      target: anchor,
      clientX: 0,
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped = true; }
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, true);
    assert.ok(input);
  });

  it("restores the title link and checklist items on cancel", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = {
      id: "t-cancel",
      title: "Link cancel",
      link: "https://example.com",
      notes: "<ul><li>[ ] Check filter</li></ul>"
    };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const anchor = document.createElement("a");
    anchor.href = task.link;
    titleEl.appendChild(anchor);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: anchor,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.ok(input);
    assert.strictEqual(input.value, task.title);
    input.dispatchEvent({ type: "keydown", key: "Escape", preventDefault: () => {} });
    const restoredAnchor = findByTestAttr(titleEl, "task-title-link");
    assert.ok(restoredAnchor);
    const restoredIcon = findByTestAttr(titleEl, "task-title-link-icon");
    assert.ok(restoredIcon);
    assert.strictEqual(findByTestAttr(titleEl, "task-title-checklist-count")?.textContent, "0");
    assert.strictEqual(findByTestAttr(titleEl, "task-title-checklist-total")?.textContent, "/1");
  });

  it("starts inline edit for plain titles without preventing default", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-plain", title: "Plain task" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    let prevented = false;
    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => { prevented = true; },
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.strictEqual(prevented, false);
    assert.ok(input);
  });

  it("shows grammar icon during inline title edit", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-icon", title: "fix this grammar" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const grammarBtn = findByTestAttr(titleEl, "task-title-inline-grammar-btn");
    assert.ok(grammarBtn);
    assert.notStrictEqual(grammarBtn.hidden, true);
  });

  it("hides grammar icon during inline title edit when grammar fixes are disabled", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-disabled", title: "fix this grammar" };
    state.settingsCache = { ...(state.settingsCache || {}), fixGrammarEnabled: false };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const grammarBtn = findByTestAttr(titleEl, "task-title-inline-grammar-btn");
    assert.ok(grammarBtn);
    assert.strictEqual(grammarBtn.hidden, true);
    assert.strictEqual(grammarBtn.disabled, true);
  });

  it("attaches pasted clipboard images during inline title edit", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { getTaskImagesByTaskId } = await import("../src/data/db.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const originalFileReader = global.FileReader;
    const task = { id: "t-inline-image-paste", title: "Paste image" };
    state.tasksCache = [task];

    global.FileReader = class {
      readAsDataURL() {
        this.result = "data:image/png;base64,clip";
        this.onload?.();
      }
    };

    try {
      const card = document.createElement("div");
      card.dataset.taskId = task.id;
      const row = document.createElement("div");
      row.classList.add("task-title-row");
      const titleEl = document.createElement("div");
      titleEl.setAttribute("data-test-skedpal", "task-title");
      row.appendChild(titleEl);
      card.appendChild(row);

      handleTaskTitleDoubleClick({
        target: titleEl,
        clientX: 0,
        preventDefault: () => {},
        stopPropagation: () => {}
      });

      const input = findByTestAttr(titleEl, "task-title-inline-input");
      const status = findByTestAttr(titleEl, "task-title-inline-paste-status");
      assert.ok(input);
      assert.ok(status);

      let prevented = false;
      await input.listeners.paste({
        clipboardData: {
          items: [{
            type: "image/png",
            getAsFile: () => ({ type: "image/png", name: "clip.png" })
          }]
        },
        preventDefault: () => { prevented = true; }
      });

      assert.strictEqual(prevented, true);
      assert.strictEqual(status.textContent, "Attachment added.");
      assert.strictEqual(Array.isArray(state.tasksCache[0].imageIds), true);
      assert.strictEqual(state.tasksCache[0].imageIds.length, 1);
      assert.strictEqual((await getTaskImagesByTaskId(task.id)).length, 1);
    } finally {
      global.FileReader = originalFileReader;
    }
  });

  it("hides task duration and title actions while inline editing, then restores them", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-inline-hide-controls", title: "Hide controls" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    const duration = document.createElement("span");
    duration.setAttribute("data-test-skedpal", "task-duration");
    const actions = document.createElement("div");
    actions.setAttribute("data-test-skedpal", "task-title-actions");
    const streak = document.createElement("span");
    streak.setAttribute("data-test-skedpal", "task-repeat-streak");
    const summaryWrap = document.createElement("div");
    summaryWrap.setAttribute("data-test-skedpal", "task-actions-wrap");
    const summaryRow = document.createElement("div");
    summaryRow.setAttribute("data-test-skedpal", "task-summary-row");
    summaryWrap.appendChild(summaryRow);
    row.appendChild(titleEl);
    row.appendChild(duration);
    row.appendChild(actions);
    row.appendChild(streak);
    row.appendChild(summaryWrap);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(row.classList.contains("task-title-row--editing"), true);
    assert.strictEqual(row.classList.contains("task-title-row--edit-enter"), true);
    assert.strictEqual(duration.style.display, "none");
    assert.strictEqual(actions.style.display, "none");
    assert.strictEqual(streak.style.display, "none");
    assert.strictEqual(summaryWrap.style.display, "none");
    assert.strictEqual(summaryRow.style.display, "none");
    assert.strictEqual(titleEl.style.display, "flex");
    assert.strictEqual(titleEl.style.overflow, "visible");
    assert.strictEqual(titleEl.style.maxHeight, "var(--size-26px)");

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.ok(input);
    input.dispatchEvent({ type: "keydown", key: "Escape", preventDefault: () => {} });

    assert.strictEqual(row.classList.contains("task-title-row--editing"), false);
    assert.strictEqual(row.classList.contains("task-title-row--edit-enter"), false);
    assert.strictEqual(duration.style.display, "");
    assert.strictEqual(actions.style.display, "");
    assert.strictEqual(streak.style.display, "");
    assert.strictEqual(summaryWrap.style.display, "");
    assert.strictEqual(summaryRow.style.display, "");
    assert.strictEqual(titleEl.style.display, "");
    assert.strictEqual(titleEl.style.overflow, "");
    assert.strictEqual(titleEl.style.maxHeight, "");
  });

  it("applies grammar fix from the inline grammar icon", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-apply", title: "fix grammar quickly" };
    state.tasksCache = [task];
    state.settingsCache = { ...(state.settingsCache || {}), groqApiKey: "test-key" };
    const previousFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "Fix grammar quickly." } }]
      })
    });

    try {
      const card = document.createElement("div");
      card.dataset.taskId = task.id;
      const row = document.createElement("div");
      row.classList.add("task-title-row");
      const titleEl = document.createElement("div");
      titleEl.setAttribute("data-test-skedpal", "task-title");
      const span = document.createElement("span");
      titleEl.appendChild(span);
      row.appendChild(titleEl);
      card.appendChild(row);

      handleTaskTitleDoubleClick({
        target: span,
        clientX: 0,
        preventDefault: () => {},
        stopPropagation: () => {}
      });

      const input = findByTestAttr(titleEl, "task-title-inline-input");
      const grammarBtn = findByTestAttr(titleEl, "task-title-inline-grammar-btn");
      assert.ok(input);
      assert.ok(grammarBtn);

      let pointerPrevented = false;
      grammarBtn.dispatchEvent({
        type: "pointerdown",
        preventDefault: () => { pointerPrevented = true; }
      });
      assert.strictEqual(pointerPrevented, true);

      await grammarBtn.listeners.click({
        type: "click",
        preventDefault: () => {}
      });
      assert.strictEqual(input.value, "Fix grammar quickly.");
    } finally {
      global.fetch = previousFetch;
    }
  });

  it("uses Tab to trigger inline grammar fix once, then allows normal tabbing", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-tab", title: "fix grammar quickly" };
    state.tasksCache = [task];
    state.settingsCache = { ...(state.settingsCache || {}), groqApiKey: "test-key" };
    const previousFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "Fix grammar quickly." } }]
      })
    });

    try {
      const card = document.createElement("div");
      card.dataset.taskId = task.id;
      const row = document.createElement("div");
      row.classList.add("task-title-row");
      const titleEl = document.createElement("div");
      titleEl.setAttribute("data-test-skedpal", "task-title");
      row.appendChild(titleEl);
      card.appendChild(row);

      handleTaskTitleDoubleClick({
        target: titleEl,
        clientX: 0,
        preventDefault: () => {},
        stopPropagation: () => {}
      });

      const input = findByTestAttr(titleEl, "task-title-inline-input");
      const grammarBtn = findByTestAttr(titleEl, "task-title-inline-grammar-btn");
      assert.ok(input);
      assert.ok(grammarBtn);

      let firstPrevented = false;
      await input.listeners.keydown({
        type: "keydown",
        key: "Tab",
        preventDefault: () => { firstPrevented = true; }
      });
      assert.strictEqual(firstPrevented, true);
      assert.strictEqual(input.value, "Fix grammar quickly.");
      assert.strictEqual(grammarBtn.dataset.success, "true");

      let secondPrevented = false;
      await input.listeners.keydown({
        type: "keydown",
        key: "Tab",
        preventDefault: () => { secondPrevented = true; }
      });
      assert.strictEqual(secondPrevented, false);
    } finally {
      global.fetch = previousFetch;
    }
  });

  it("ignores inline grammar Tab shortcuts for empty or modified-tab key presses", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-tab-ignore", title: "fix grammar quickly" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: titleEl,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.ok(input);

    input.value = "   ";
    let emptyPrevented = false;
    await input.listeners.keydown({
      type: "keydown",
      key: "Tab",
      preventDefault: () => { emptyPrevented = true; }
    });
    assert.strictEqual(emptyPrevented, false);

    input.value = "fix grammar quickly";
    let shiftPrevented = false;
    await input.listeners.keydown({
      type: "keydown",
      key: "Tab",
      shiftKey: true,
      preventDefault: () => { shiftPrevented = true; }
    });
    assert.strictEqual(shiftPrevented, false);
  });

  it("restores the previous inline title from the undo banner", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-undo", title: "fix grammar quickly" };
    state.tasksCache = [task];
    state.settingsCache = { ...(state.settingsCache || {}), groqApiKey: "test-key" };
    const previousFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "Fix grammar quickly." } }]
      })
    });

    try {
      const card = document.createElement("div");
      card.dataset.taskId = task.id;
      const row = document.createElement("div");
      row.classList.add("task-title-row");
      const titleEl = document.createElement("div");
      titleEl.setAttribute("data-test-skedpal", "task-title");
      const span = document.createElement("span");
      titleEl.appendChild(span);
      row.appendChild(titleEl);
      card.appendChild(row);

      handleTaskTitleDoubleClick({
        target: span,
        clientX: 0,
        preventDefault: () => {},
        stopPropagation: () => {}
      });

      const input = findByTestAttr(titleEl, "task-title-inline-input");
      const grammarBtn = findByTestAttr(titleEl, "task-title-inline-grammar-btn");
      assert.ok(input);
      assert.ok(grammarBtn);

      await grammarBtn.listeners.click({
        type: "click",
        preventDefault: () => {}
      });
      assert.strictEqual(input.value, "Fix grammar quickly.");
      assert.strictEqual(domRefs.notificationMessage.textContent, "Grammar fixed.");

      await domRefs.notificationUndoButton.onclick();
      assert.strictEqual(input.value, "fix grammar quickly");
    } finally {
      global.fetch = previousFetch;
    }
  });

  it("shows and resets grammar success feedback after inline grammar fix", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-success-feedback", title: "fix grammar quickly" };
    state.tasksCache = [task];
    state.settingsCache = { ...(state.settingsCache || {}), groqApiKey: "test-key" };

    const previousFetch = global.fetch;
    const previousSetTimeout = global.setTimeout;
    const previousClearTimeout = global.clearTimeout;
    const scheduled = [];
    const cleared = [];
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "Fix grammar quickly." } }]
      })
    });
    global.setTimeout = (handler) => {
      scheduled.push(handler);
      return scheduled.length;
    };
    global.clearTimeout = (id) => {
      cleared.push(id);
    };

    try {
      const card = document.createElement("div");
      card.dataset.taskId = task.id;
      const row = document.createElement("div");
      row.classList.add("task-title-row");
      const titleEl = document.createElement("div");
      titleEl.setAttribute("data-test-skedpal", "task-title");
      row.appendChild(titleEl);
      card.appendChild(row);

      handleTaskTitleDoubleClick({
        target: titleEl,
        clientX: 0,
        preventDefault: () => {},
        stopPropagation: () => {}
      });

      const grammarBtn = findByTestAttr(titleEl, "task-title-inline-grammar-btn");
      assert.ok(grammarBtn);
      await grammarBtn.listeners.click({
        type: "click",
        preventDefault: () => {}
      });

      assert.strictEqual(grammarBtn.dataset.success, "true");
      assert.strictEqual(grammarBtn.attributes["aria-label"], "Grammar fixed");
      assert.strictEqual(grammarBtn.classList.contains("text-lime-300"), true);
      assert.strictEqual(scheduled.length, 1);

      await grammarBtn.listeners.click({
        type: "click",
        preventDefault: () => {}
      });
      assert.strictEqual(cleared.length > 0, true);

      scheduled[scheduled.length - 1]?.();
      assert.strictEqual(grammarBtn.dataset.success, "false");
      assert.strictEqual(grammarBtn.attributes["aria-label"], "Fix grammar");
      assert.strictEqual(grammarBtn.classList.contains("text-lime-300"), false);
    } finally {
      global.fetch = previousFetch;
      global.setTimeout = previousSetTimeout;
      global.clearTimeout = previousClearTimeout;
    }
  });

  it("keeps inline edit stable when grammar request fails", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-error", title: "fix grammar" };
    state.tasksCache = [task];
    state.settingsCache = { ...(state.settingsCache || {}), groqApiKey: "test-key" };
    const previousFetch = global.fetch;
    const previousConsoleError = console.error;
    console.error = () => {};
    global.fetch = async () => ({
      ok: false,
      status: 500,
      statusText: "Server Error",
      json: async () => ({ error: { message: "failed" } })
    });

    try {
      const card = document.createElement("div");
      card.dataset.taskId = task.id;
      const row = document.createElement("div");
      row.classList.add("task-title-row");
      const titleEl = document.createElement("div");
      titleEl.setAttribute("data-test-skedpal", "task-title");
      row.appendChild(titleEl);
      card.appendChild(row);

      handleTaskTitleDoubleClick({
        target: titleEl,
        clientX: 0,
        preventDefault: () => {},
        stopPropagation: () => {}
      });

      const grammarBtn = findByTestAttr(titleEl, "task-title-inline-grammar-btn");
      assert.ok(grammarBtn);
      await grammarBtn.listeners.click({
        type: "click",
        preventDefault: () => {}
      });
      assert.strictEqual(grammarBtn.dataset.loading, "false");
    } finally {
      global.fetch = previousFetch;
      console.error = previousConsoleError;
    }
  });

  it("keeps title unchanged when grammar response is empty", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-empty-response", title: "Original Title" };
    state.tasksCache = [task];
    state.settingsCache = { ...(state.settingsCache || {}), groqApiKey: "test-key" };
    const previousFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "   " } }]
      })
    });

    try {
      const card = document.createElement("div");
      card.dataset.taskId = task.id;
      const titleEl = document.createElement("div");
      titleEl.setAttribute("data-test-skedpal", "task-title");
      card.appendChild(titleEl);

      handleTaskTitleDoubleClick({
        target: titleEl,
        clientX: 0,
        preventDefault: () => {},
        stopPropagation: () => {}
      });

      const input = findByTestAttr(titleEl, "task-title-inline-input");
      const grammarBtn = findByTestAttr(titleEl, "task-title-inline-grammar-btn");
      assert.ok(input);
      assert.ok(grammarBtn);
      await grammarBtn.listeners.click({
        type: "click",
        preventDefault: () => {}
      });
      assert.strictEqual(input.value, task.title);
    } finally {
      global.fetch = previousFetch;
    }
  });

  it("keeps focus when grammar icon is clicked with an empty title", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-empty", title: "Original title" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: titleEl,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    const grammarBtn = findByTestAttr(titleEl, "task-title-inline-grammar-btn");
    assert.ok(input);
    assert.ok(grammarBtn);
    input.value = "   ";
    await grammarBtn.listeners.click({
      type: "click",
      preventDefault: () => {}
    });
    assert.strictEqual(input.value, "   ");
  });

  it("handles inline grammar click when input value is empty", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-grammar-empty-string", title: "Original title" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: titleEl,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    const grammarBtn = findByTestAttr(titleEl, "task-title-inline-grammar-btn");
    assert.ok(input);
    assert.ok(grammarBtn);
    input.value = "";
    await grammarBtn.listeners.click({
      type: "click",
      preventDefault: () => {}
    });
    assert.strictEqual(input.value, "");
  });

  it("restores plain title text on cancel", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-plain-cancel", title: "Plain cancel" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.ok(input);
    input.dispatchEvent({ type: "keydown", key: "Escape", preventDefault: () => {} });
    assert.strictEqual(titleEl.textContent, task.title);
  });

  it("restores checklist progress on blur when the title is unchanged", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-blur", title: "Blur title", notes: "<ul><li>[ ] Check water</li></ul>" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: titleEl,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.ok(input);
    input.dispatchEvent({ type: "blur" });
    assert.strictEqual(titleEl.textContent, task.title);
    assert.strictEqual(findByTestAttr(titleEl, "task-title-checklist-count")?.textContent, "0");
    assert.strictEqual(findByTestAttr(titleEl, "task-title-checklist-total")?.textContent, "/1");
    assert.strictEqual(titleEl.attributes["data-skedpal-tooltip"], "Blur title (0/1)");
  });

  it("saves changed inline titles through inline edit handlers", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = {
      id: "t-save-inline",
      title: "Old title",
      notes: "<ul><li>[x] Change filter</li></ul>",
      deadline: null,
      startFrom: null,
      repeat: { type: "none" },
      reminders: []
    };
    state.tasksCache = [task];
    const savedTasks = [];
    let loadCalled = 0;
    state.inlineTitleEditHandlers = {
      saveTask: async (nextTask) => {
        savedTasks.push(nextTask);
      },
      loadTasks: async () => {
        loadCalled += 1;
      },
      updateParentTaskDescendants: async () => {}
    };

    try {
      const card = document.createElement("div");
      card.dataset.taskId = task.id;
      const row = document.createElement("div");
      row.classList.add("task-title-row");
      const titleEl = document.createElement("div");
      titleEl.setAttribute("data-test-skedpal", "task-title");
      row.appendChild(titleEl);
      card.appendChild(row);

      handleTaskTitleDoubleClick({
        target: titleEl,
        clientX: 0,
        preventDefault: () => {},
        stopPropagation: () => {}
      });

      const input = findByTestAttr(titleEl, "task-title-inline-input");
      assert.ok(input);
      input.value = "New title";
      input.dispatchEvent({ type: "keydown", key: "Enter", preventDefault: () => {} });
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.strictEqual(savedTasks.length, 1);
      assert.strictEqual(savedTasks[0].title, "New title");
      assert.strictEqual(savedTasks[0].notes, task.notes);
      assert.strictEqual(findByTestAttr(titleEl, "task-title-checklist-count")?.textContent, "1");
      assert.strictEqual(findByTestAttr(titleEl, "task-title-checklist-total")?.textContent, "/1");
      assert.strictEqual(titleEl.attributes["data-skedpal-tooltip"], "New title (1/1)");
      assert.strictEqual(loadCalled, 1);
    } finally {
      state.inlineTitleEditHandlers = null;
    }
  });

  it("keeps the inline editor stable until the title save completes", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-save-inline-pending", title: "Old title" };
    state.tasksCache = [task];
    let resolveSave;
    state.inlineTitleEditHandlers = {
      saveTask: () => new Promise((resolve) => { resolveSave = resolve; }),
      loadTasks: async () => {},
      updateParentTaskDescendants: async () => {}
    };

    try {
      const card = document.createElement("div");
      card.dataset.taskId = task.id;
      const row = document.createElement("div");
      row.classList.add("task-title-row");
      const titleEl = document.createElement("div");
      titleEl.setAttribute("data-test-skedpal", "task-title");
      row.appendChild(titleEl);
      card.appendChild(row);

      handleTaskTitleDoubleClick({
        target: titleEl,
        clientX: 0,
        preventDefault: () => {},
        stopPropagation: () => {}
      });

      const input = findByTestAttr(titleEl, "task-title-inline-input");
      assert.ok(input);
      input.value = "New title";
      const finishPromise = input.listeners.keydown({
        type: "keydown",
        key: "Enter",
        preventDefault: () => {}
      });
      await new Promise((resolve) => setTimeout(resolve, 0));

      assert.strictEqual(row.classList.contains("task-title-row--editing"), true);
      assert.strictEqual(row.classList.contains("task-title-row--saving"), true);
      assert.strictEqual(input.readOnly, true);
      assert.strictEqual(input.attributes["aria-busy"], "true");

      resolveSave();
      await finishPromise;
      assert.strictEqual(row.classList.contains("task-title-row--editing"), false);
      assert.strictEqual(row.classList.contains("task-title-row--saving"), false);
      assert.strictEqual(titleEl.textContent, "New title");
    } finally {
      state.inlineTitleEditHandlers = null;
    }
  });

  it("clears stale saving state when a new inline edit starts", async () => {
    const { setInlineTitleRowEditing } = await import(
      "../src/ui/tasks/task-inline-edit-dom.js"
    );
    const row = document.createElement("div");
    row.classList.add("task-title-row", "task-title-row--saving");
    const titleEl = document.createElement("div");
    row.appendChild(titleEl);

    setInlineTitleRowEditing(titleEl, true);

    assert.strictEqual(row.classList.contains("task-title-row--editing"), true);
    assert.strictEqual(row.classList.contains("task-title-row--saving"), false);
  });

  it("ignores double click outside title", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const orphan = document.createElement("div");
    handleTaskTitleDoubleClick({
      target: orphan,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    assert.strictEqual(orphan.children.length, 0);
  });

  it("ignores double click when task is missing", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    state.tasksCache = [];

    const card = document.createElement("div");
    card.dataset.taskId = "missing-task";
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.strictEqual(input, null);
  });

  it("ignores double click when already editing", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-editing", title: "Already editing" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    titleEl.dataset.inlineEditing = "true";
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.strictEqual(input, null);
  });

  it("ignores double click when task id is missing", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.strictEqual(input, null);
  });

  it("shows conversion preview when title has dates", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-preview", title: "Pay bill tomorrow" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    const preview = findByTestAttr(titleEl, "task-title-inline-conversion-preview");
    assert.ok(input);
    assert.ok(preview);
    assert.ok(preview.innerHTML.includes("task-title-conversion-highlight"));
    assert.ok(preview.innerHTML.includes("Pay bill"));
    assert.strictEqual(input.classList.contains("task-title-parser-input--highlighted"), true);
    let prevented = false;
    preview.dispatchEvent({
      type: "pointerdown",
      preventDefault: () => { prevented = true; }
    });
    assert.strictEqual(prevented, true);
    let literalPrevented = false;
    let literalStopped = false;
    preview.dispatchEvent({
      type: "click",
      target: {
        closest: (selector) => (
          selector === "[data-title-literal]"
            ? { dataset: { titleLiteral: "tomorrow" } }
            : null
        )
      },
      preventDefault: () => { literalPrevented = true; },
      stopPropagation: () => { literalStopped = true; }
    });
    assert.strictEqual(literalPrevented, true);
    assert.strictEqual(literalStopped, true);
  });

  it("keeps inline title text while removing trailing parsed token on Backspace", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-inline-weekly", title: "Test task weekly" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    const preview = findByTestAttr(titleEl, "task-title-inline-conversion-preview");
    assert.ok(input);
    assert.ok(preview);
    input.selectionStart = input.value.length;
    input.selectionEnd = input.value.length;
    input.dispatchEvent({ type: "input" });
    assert.strictEqual(preview.classList.contains("opacity-0"), false);

    let prevented = false;
    await input.listeners.keydown({
      type: "keydown",
      key: "Backspace",
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "Test task weekly");
    assert.ok(input.dataset.titleLiterals.includes("weekly"));
    assert.strictEqual(preview.classList.contains("opacity-0"), true);
    assert.strictEqual(input.classList.contains("task-title-parser-input--highlighted"), false);
  });

  it("keeps remaining inline title highlights visible when Backspace removes only the trailing token", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-inline-two-tokens", title: "Test task tomorrow weekly" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    const preview = findByTestAttr(titleEl, "task-title-inline-conversion-preview");
    assert.ok(input);
    assert.ok(preview);
    input.selectionStart = input.value.length;
    input.selectionEnd = input.value.length;
    input.dispatchEvent({ type: "input" });

    let prevented = false;
    await input.listeners.keydown({
      type: "keydown",
      key: "Backspace",
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "Test task tomorrow weekly");
    assert.ok(input.dataset.titleLiterals.includes("weekly"));
    assert.strictEqual(preview.classList.contains("opacity-0"), false);
    assert.ok(preview.innerHTML.includes("task-title-conversion-highlight"));
  });

  it("keeps normal Backspace behavior in inline title edit when there is no trailing parsed token", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-inline-no-token", title: "Test task notes" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.ok(input);
    input.selectionStart = input.value.length;
    input.selectionEnd = input.value.length;

    let prevented = false;
    await input.listeners.keydown({
      type: "keydown",
      key: "Backspace",
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(prevented, false);
    assert.strictEqual(input.value, "Test task notes");
    assert.strictEqual(input.dataset.titleLiterals, undefined);
  });

  it("removes the trailing inline title token even when preview state is unavailable", async () => {
    const { handleInlineTitleInputBackspace } = await import(
      "../src/ui/tasks/task-inline-edit-backspace.js"
    );
    const input = document.createElement("input");
    input.value = "Test task weekly";
    input.selectionStart = undefined;
    input.selectionEnd = undefined;
    let prevented = false;

    const handled = handleInlineTitleInputBackspace({
      key: "Backspace",
      preventDefault: () => {
        prevented = true;
      }
    }, input);

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "Test task weekly");
    assert.strictEqual(input.dataset.titleLiterals, "[\"weekly\"]");
  });

  it("commits inline edit with Enter when no changes", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-enter", title: "No change" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.ok(input);
    input.dispatchEvent({ type: "keydown", key: "Enter", preventDefault: () => {} });
    assert.strictEqual(titleEl.textContent, task.title);
  });

  it("updates descendants after inline edit when parent has subtasks", async () => {
    const { applyInlineTitleUpdate } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const parent = {
      id: "parent-inline",
      title: "Parent task",
      deadline: null,
      startFrom: null,
      repeat: { type: "none" }
    };
    const child = { id: "child-inline", subtaskParentId: parent.id };
    const tasksCache = [parent, child];
    const saved = [];
    let descendantArgs = null;
    const update = {
      shouldSave: true,
      nextTitle: "Parent task",
      nextDeadline: null,
      nextStartFrom: "2026-01-02T00:00:00.000Z",
      nextRepeat: { type: "none" }
    };

    await applyInlineTitleUpdate(parent, update, {
      tasksCache,
      saveTaskFn: async (task) => {
        saved.push(task);
      },
      updateDescendantsFn: async (parentId, updatedTask) => {
        descendantArgs = { parentId, updatedTask };
      },
      loadTasksFn: async () => {}
    });

    assert.strictEqual(saved.length, 1);
    assert.strictEqual(descendantArgs?.parentId, parent.id);
    assert.strictEqual(descendantArgs?.updatedTask?.startFrom, update.nextStartFrom);
  });

  it("prevents link clicks inside titles without modifier keys", async () => {
    const { handleTaskTitleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const anchor = document.createElement("a");
    titleEl.appendChild(anchor);

    let prevented = false;
    let stopped = false;
    const handled = handleTaskTitleClick({
      target: anchor,
      metaKey: false,
      ctrlKey: false,
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped = true; }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, true);
  });

  it("allows link clicks inside titles with modifier keys", async () => {
    const { handleTaskTitleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const anchor = document.createElement("a");
    titleEl.appendChild(anchor);

    const handled = handleTaskTitleClick({
      target: anchor,
      metaKey: true,
      ctrlKey: false,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(handled, false);
  });

  it("opens a new tab when the title link icon is clicked", async () => {
    const { handleTaskTitleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const anchor = document.createElement("a");
    anchor.href = "https://example.com";
    const icon = document.createElement("span");
    icon.setAttribute("data-test-skedpal", "task-title-link-icon");
    anchor.appendChild(icon);
    titleEl.appendChild(anchor);

    let prevented = false;
    let stopped = false;
    let openedArgs = null;
    global.window.open = (...args) => {
      openedArgs = args;
      return null;
    };

    const handled = handleTaskTitleClick({
      target: icon,
      metaKey: false,
      ctrlKey: false,
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped = true; }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, true);
    assert.deepStrictEqual(openedArgs, ["https://example.com", "_blank", "noopener,noreferrer"]);
  });

  it("opens explicit extra title link controls", async () => {
    const { handleTaskTitleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const anchor = document.createElement("a");
    anchor.href = "https://second.example";
    anchor.setAttribute("data-task-title-open-link", "true");
    const icon = document.createElement("span");
    anchor.appendChild(icon);
    titleEl.appendChild(anchor);

    let openedArgs = null;
    global.window.open = (...args) => {
      openedArgs = args;
      return null;
    };

    const handled = handleTaskTitleClick({
      target: icon,
      metaKey: false,
      ctrlKey: false,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(openedArgs, ["https://second.example", "_blank", "noopener,noreferrer"]);
  });

  it("ignores clicks without anchors or outside titles", async () => {
    const { handleTaskTitleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const span = document.createElement("span");
    const handledNoAnchor = handleTaskTitleClick({
      target: span,
      metaKey: false,
      ctrlKey: false,
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    assert.strictEqual(handledNoAnchor, false);

    const anchor = document.createElement("a");
    const handledNoTitle = handleTaskTitleClick({
      target: anchor,
      metaKey: false,
      ctrlKey: false,
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    assert.strictEqual(handledNoTitle, false);
  });

  it("no-ops when inline updates are not saveable", async () => {
    const { applyInlineTitleUpdate } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const result = await applyInlineTitleUpdate(null, { shouldSave: true }, {});
    assert.strictEqual(result, null);
    const task = { id: "t-nosave", reminders: ["r1"] };
    const noSave = await applyInlineTitleUpdate(task, { shouldSave: false }, {});
    assert.strictEqual(noSave, null);
  });

  it("keeps existing reminders when update reminders are invalid", async () => {
    const { applyInlineTitleUpdate } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const task = {
      id: "t-reminders",
      title: "Task",
      reminders: ["keep"],
      deadline: null,
      startFrom: null,
      repeat: { type: "none" }
    };
    const update = {
      shouldSave: true,
      nextTitle: "Task",
      nextDeadline: null,
      nextStartFrom: null,
      nextRepeat: { type: "none" },
      nextReminders: "not-array"
    };
    const saved = [];
    const updated = await applyInlineTitleUpdate(task, update, {
      saveTaskFn: async (next) => saved.push(next)
    });
    assert.strictEqual(saved.length, 1);
    assert.deepStrictEqual(updated.reminders, ["keep"]);
  });

  it("updates reminders when provided as arrays", async () => {
    const { applyInlineTitleUpdate } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const task = {
      id: "t-reminders-array",
      title: "Task",
      reminders: ["old"],
      deadline: null,
      startFrom: null,
      repeat: { type: "none" }
    };
    const update = {
      shouldSave: true,
      nextTitle: "Task",
      nextDeadline: null,
      nextStartFrom: null,
      nextRepeat: { type: "none" },
      nextReminders: ["new"]
    };
    const updated = await applyInlineTitleUpdate(task, update, {
      saveTaskFn: async () => {}
    });
    assert.deepStrictEqual(updated.reminders, ["new"]);
  });

  it("falls back to the end of the title when caret context is invalid", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const originalCreateElement = global.document.createElement;
    global.document.createElement = (tag) => {
      if (tag === "canvas") {
        return { getContext: () => null };
      }
      return originalCreateElement(tag);
    };
    const task = { id: "t-caret", title: "Caret test" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const span = document.createElement("span");
    titleEl.appendChild(span);
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: span,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.ok(input);
    input.dispatchEvent({ type: "pointerdown", target: input, clientX: NaN });
    assert.strictEqual(input._selection.start, input.value.length);
    global.document.createElement = originalCreateElement;
  });

  it("places the caret on normal clicks and leaves Shift-click selection to the input", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const originalCreateElement = global.document.createElement;
    global.document.createElement = (tag) => {
      if (tag === "canvas") {
        return {
          getContext: () => ({
            measureText: () => ({ width: 10 })
          })
        };
      }
      return originalCreateElement(tag);
    };
    const task = { id: "t-caret-2", title: "Hello" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    card.appendChild(titleEl);

    handleTaskTitleDoubleClick({
      target: titleEl,
      clientX: 5,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    input.getBoundingClientRect = () => ({ left: 0, width: 100 });
    global.window.getComputedStyle = () => ({
      paddingLeft: "0",
      font: "12px sans-serif",
      fontStyle: "normal",
      fontVariant: "normal",
      fontWeight: "400",
      fontSize: "12px",
      fontFamily: "sans-serif"
    });
    input.dispatchEvent({ type: "pointerdown", target: input, clientX: 1 });
    assert.strictEqual(input._selection.start, 0);
    input.dispatchEvent({ type: "pointerdown", target: input, clientX: 35, shiftKey: true });
    assert.deepStrictEqual(input._selection, { start: 0, end: 0 });
    global.document.createElement = originalCreateElement;
  });

  it("moves caret to the end when clicking after the input text", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const originalCreateElement = global.document.createElement;
    global.document.createElement = (tag) => {
      if (tag === "canvas") {
        return {
          getContext: () => ({
            measureText: () => ({ width: 8 })
          })
        };
      }
      return originalCreateElement(tag);
    };
    const task = { id: "t-caret-end", title: "Hello" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    card.appendChild(titleEl);

    handleTaskTitleDoubleClick({
      target: titleEl,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.ok(input);
    input.getBoundingClientRect = () => ({ left: 0, width: 100 });
    global.window.getComputedStyle = () => ({
      paddingLeft: "0",
      font: "12px sans-serif",
      fontStyle: "normal",
      fontVariant: "normal",
      fontWeight: "400",
      fontSize: "12px",
      fontFamily: "sans-serif"
    });
    input.dispatchEvent({ type: "pointerdown", target: input, clientX: 200 });
    assert.strictEqual(input._selection.start, input.value.length);
    global.document.createElement = originalCreateElement;
  });

  it("skips pointer handling when clicking outside the input", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-pointer-skip", title: "Skip" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const row = document.createElement("div");
    row.classList.add("task-title-row");
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    row.appendChild(titleEl);
    card.appendChild(row);

    handleTaskTitleDoubleClick({
      target: titleEl,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    const initialSelection = input._selection;
    input.dispatchEvent({ type: "pointerdown", target: row, clientX: 0 });
    assert.deepStrictEqual(input._selection, initialSelection);
  });

  it("allows inline edits even without a title row", async () => {
    const { handleTaskTitleDoubleClick } = await import(
      "../src/ui/tasks/task-inline-edit.js"
    );
    const { state } = await import("../src/ui/state/page-state.js");
    const task = { id: "t-no-row", title: "No row" };
    state.tasksCache = [task];

    const card = document.createElement("div");
    card.dataset.taskId = task.id;
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    card.appendChild(titleEl);

    handleTaskTitleDoubleClick({
      target: titleEl,
      clientX: 0,
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    const input = findByTestAttr(titleEl, "task-title-inline-input");
    assert.ok(input);
  });
});
