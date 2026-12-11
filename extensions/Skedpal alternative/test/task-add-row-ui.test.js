import "fake-indexeddb/auto";
import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { restoreTestCrypto, setTestCrypto } from "./test-crypto.js";

import {
  ADD_TASK_BUTTON_TEST_ID,
  ADD_TASK_GRAMMAR_BUTTON_TEST_ID,
  ADD_TASK_GRAMMAR_WRAP_TEST_ID,
  ADD_TASK_INPUT_TEST_ID,
  ADD_TASK_ROW_TEST_ID,
  domRefs
} from "../src/ui/constants.js";
import {
  buildAddTaskRow,
  collapseAddTaskRowForInput,
  handleAddTaskGrammarClick,
  handleAddTaskInputTabGrammar,
  handleAddTaskInputSubmit,
  buildQuickAddTaskPayloadsFromTitles,
  handleAddTaskInputConversion,
  handleAddTaskInputSelection,
  handleAddTaskOutsideClick,
  handleAddTaskRowClick,
  handleAddTaskLiteralClick,
  parseClipboardTaskTitles
} from "../src/ui/tasks/task-add-row.js";
import { handleAddTaskInputBackspace } from "../src/ui/tasks/task-add-row-backspace.js";
import { handleTaskListInputKeydown, handleTaskListInputPaste, registerTaskListInputHandlers } from "../src/ui/tasks/task-list-inputs.js";
import { deleteTask, getAllTasks, saveTask } from "../src/data/db.js";
import { state } from "../src/ui/state/page-state.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.innerHTML = "";
    this.textContent = "";
    this.style = {};
    this.value = "";
    this.type = "";
    this.maxLength = 0;
    this.placeholder = "";
    this.selectionStart = 0;
    this.selectionEnd = 0;
    this.clientWidth = 220;
    this.offsetWidth = 220;
    this.scrollLeft = 0;
    this._matches = new Set();
    this._closest = new Map();
    this._query = new Map();
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes[name] = stringValue;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      this.dataset[key] = stringValue;
    }
  }

  removeAttribute(name) {
    delete this.attributes[name];
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      delete this.dataset[key];
    }
  }

  matches(selector) {
    return this._matches.has(selector);
  }

  closest(selector) {
    return this._closest.get(selector) || null;
  }

  querySelector(selector) {
    return this._query.get(selector) || null;
  }

  focus() {
    this.focused = true;
  }

  setSelectionRange(start, end) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }
}

const originalDocument = global.document;
const originalHTMLElement = global.HTMLElement;
const originalWindow = global.window;
const originalEvent = global.Event;

describe("task add row ui helpers", () => {
  beforeEach(() => {
    global.document = {
      createElement: (tagName) => new FakeElement(tagName),
      querySelectorAll: () => [],
      getElementById: () => null
    };
    global.HTMLElement = FakeElement;
    global.window = {
      dispatchEvent: () => true,
      setTimeout: () => 1,
      clearTimeout: () => {}
    };
    global.Event = class {
      constructor(type) {
        this.type = type;
      }
    };
    domRefs.notificationBanner = new FakeElement("div");
    domRefs.notificationMessage = new FakeElement("div");
    domRefs.notificationUndoButton = new FakeElement("button");
    domRefs.notificationCloseButton = new FakeElement("button");
    state.settingsCache = {
      ...state.settingsCache,
      autoSortNewTasks: false,
      fixGrammarEnabled: true
    };
    state.tasksCache = [];
    state.notificationHideTimeout = null;
    state.notificationUndoHandler = null;
  });

  afterEach(() => {
    global.document = originalDocument;
    global.HTMLElement = originalHTMLElement;
    global.window = originalWindow;
    global.Event = originalEvent;
    restoreTestCrypto();
  });

  it("builds add-task row structure with expected data-test hooks", () => {
    const row = buildAddTaskRow({
      sectionId: "sec-1",
      subsectionId: "sub-1",
      parentId: "parent-1"
    });
    assert.strictEqual(row.dataset.addTaskRow, "true");
    assert.strictEqual(row.attributes["data-test-skedpal"], ADD_TASK_ROW_TEST_ID);
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const preview = row.children[2];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    assert.strictEqual(button.attributes["data-test-skedpal"], ADD_TASK_BUTTON_TEST_ID);
    assert.match(button.className, /\bfont-normal\b/);
    assert.strictEqual(input.attributes["data-test-skedpal"], ADD_TASK_INPUT_TEST_ID);
    assert.strictEqual(grammarWrap.attributes["data-test-skedpal"], ADD_TASK_GRAMMAR_WRAP_TEST_ID);
    assert.strictEqual(
      grammarButton.attributes["data-test-skedpal"],
      ADD_TASK_GRAMMAR_BUTTON_TEST_ID
    );
    assert.strictEqual(grammarButton.className.includes("absolute"), true);
    assert.strictEqual(grammarButton.className.includes("right-2"), true);
    assert.strictEqual(grammarWrap.className.includes("relative"), true);
    assert.strictEqual(grammarWrap.className.includes("w-full"), true);
    assert.strictEqual(row.className.includes("relative"), true);
    assert.strictEqual(row.className.includes("task-add-row--subsection"), false);
    assert.strictEqual(preview.attributes["data-test-skedpal"], "task-add-conversion-preview");
    assert.strictEqual(preview.className.includes("task-title-parser-preview--add"), true);
    assert.strictEqual(button.dataset.addTaskParent, "parent-1");
    assert.strictEqual(input.dataset.addTaskSubsection, "sub-1");
  });

  it("aligns subsection quick-add rows with root tasks and nests child-task rows", () => {
    state.tasksCalendarSplit = false;
    state.tasksCache = [
      { id: "root-task" },
      { id: "task-1", subtaskParentId: "root-task" }
    ];
    const subsectionRow = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const childTaskRow = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1", parentId: "task-1" });

    assert.strictEqual(subsectionRow.className.includes("task-add-row--subsection"), true);
    assert.strictEqual(childTaskRow.className.includes("task-add-row--subsection"), false);
    assert.strictEqual(subsectionRow.style.marginLeft, undefined);
    assert.strictEqual(childTaskRow.style.marginLeft, "20px");
  });

  it("updates conversion preview only for matching add-task input elements", () => {
    const input = new FakeElement("input");
    input._matches.add("[data-add-task-input]");
    input.value = "Pay bills tomorrow";
    const row = new FakeElement("div");
    const preview = new FakeElement("div");
    preview.classList.add("opacity-0", "pointer-events-none");
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input._closest.set("[data-add-task-row]", row);

    handleAddTaskInputConversion({ target: input });
    assert.ok(preview.innerHTML || preview.textContent === "");
    assert.ok(preview.innerHTML.includes("Pay bills"));
    assert.strictEqual(input.classList.contains("task-title-parser-input--highlighted"), true);
    assert.strictEqual(preview.classList.contains("opacity-0"), false);

    const other = new FakeElement("input");
    handleAddTaskInputConversion({ target: other });
    assert.strictEqual(other.dataset.titleLiterals, undefined);
  });

  it("shows quick-add grammar icon whenever add-task row is active", () => {
    const row = buildAddTaskRow({ sectionId: "sec-1" });
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    row.dataset.addTaskActive = "true";
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    input._closest.set("[data-add-task-row]", row);
    input._matches.add("[data-add-task-input]");
    input.value = "Fix this sentence";
    handleAddTaskInputSelection({ target: input });
    assert.strictEqual(grammarButton.classList.contains("hidden"), false);

    input.selectionStart = 2;
    input.selectionEnd = 2;
    handleAddTaskInputSelection({ target: input });
    assert.strictEqual(grammarButton.classList.contains("hidden"), false);
  });

  it("ignores conversion events for non-HTMLElement targets", () => {
    assert.doesNotThrow(() => handleAddTaskInputConversion({ target: {} }));
  });

  it("adds literal chips to title parsing context and prevents default event", () => {
    const input = new FakeElement("input");
    input.value = "Start project by Friday";
    const preview = new FakeElement("div");
    const row = new FakeElement("div");
    row._query.set("[data-add-task-input]", input);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input._closest.set("[data-add-task-row]", row);

    const chip = new FakeElement("button");
    chip.dataset.titleLiteral = "Friday";
    chip._closest.set("[data-add-task-row]", row);
    const event = {
      target: {
        closest: (selector) => (selector === "[data-title-literal]" ? chip : null)
      },
      preventDefaultCalled: false,
      stopPropagationCalled: false,
      preventDefault() {
        this.preventDefaultCalled = true;
      },
      stopPropagation() {
        this.stopPropagationCalled = true;
      }
    };

    const handled = handleAddTaskLiteralClick(event);
    assert.strictEqual(handled, true);
    assert.ok(input.dataset.titleLiterals);
    assert.strictEqual(event.preventDefaultCalled, true);
    assert.strictEqual(event.stopPropagationCalled, true);
  });

  it("returns false for literal clicks without valid chips/inputs", () => {
    assert.strictEqual(
      handleAddTaskLiteralClick({ target: { closest: () => null } }),
      false
    );
    assert.strictEqual(
      handleAddTaskLiteralClick({
        target: {
          closest: () => ({
            dataset: { titleLiteral: "x" },
            closest: () => ({ querySelector: () => null })
          })
        }
      }),
      false
    );
  });

  it("returns false when clicking an already-selected literal chip", () => {
    const input = new FakeElement("input");
    input.value = "Plan for Friday";
    input.dataset.titleLiterals = "[\"Friday\"]";
    const row = new FakeElement("div");
    row._query.set("[data-add-task-input]", input);
    const chip = new FakeElement("button");
    chip.dataset.titleLiteral = "Friday";
    chip._closest.set("[data-add-task-row]", row);
    const handled = handleAddTaskLiteralClick({
      target: { closest: () => chip },
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    assert.strictEqual(handled, false);
  });

  it("parses clipboard titles across bullet/number/CRLF styles", () => {
    const titles = parseClipboardTaskTitles("* Alpha\r\n3) Beta\r\n- Gamma");
    assert.deepStrictEqual(titles, ["Alpha", "Beta", "Gamma"]);
  });

  it("activates clicked add-task row and collapses other active rows", () => {
    const activeRow = buildAddTaskRow({ sectionId: "s1" });
    const activeButton = activeRow.children[0];
    const activeInput = activeRow.children[1].children[0];
    activeRow._query.set("[data-add-task-button]", activeButton);
    activeRow._query.set("[data-add-task-input]", activeInput);
    activeRow._query.set('[data-test-skedpal="task-add-conversion-preview"]', activeRow.children[2]);
    activeRow._query.set("[data-add-task-grammar-wrap]", activeRow.children[1]);
    activeRow._query.set("[data-add-task-grammar-button]", activeRow.children[1].children[1]);
    const otherRow = buildAddTaskRow({ sectionId: "s2" });
    const otherButton = otherRow.children[0];
    const otherInput = otherRow.children[1].children[0];
    otherRow._query.set("[data-add-task-button]", otherButton);
    otherRow._query.set("[data-add-task-input]", otherInput);
    otherRow._query.set('[data-test-skedpal="task-add-conversion-preview"]', otherRow.children[2]);
    otherRow._query.set("[data-add-task-grammar-wrap]", otherRow.children[1]);
    otherRow._query.set("[data-add-task-grammar-button]", otherRow.children[1].children[1]);
    otherRow.dataset.addTaskActive = "true";
    otherInput.value = "old";
    otherInput.dataset.titleLiterals = '["today"]';

    global.document.querySelectorAll = () => [activeRow, otherRow];
    activeButton.closest = (selector) => (selector === "[data-add-task-row]" ? activeRow : null);

    const handled = handleAddTaskRowClick(activeButton);
    assert.strictEqual(handled, true);
    assert.strictEqual(activeRow.dataset.addTaskActive, "true");
    assert.strictEqual(activeButton.classList.contains("hidden"), true);
    assert.strictEqual(activeInput.classList.contains("hidden"), false);
    assert.strictEqual(activeRow.children[1].classList.contains("hidden"), false);
    assert.strictEqual(activeInput.focused, true);
    assert.strictEqual(otherRow.dataset.addTaskActive, undefined);
    assert.strictEqual(otherButton.classList.contains("hidden"), false);
    assert.strictEqual(otherRow.children[1].classList.contains("hidden"), true);
    assert.strictEqual(otherInput.value, "");
    assert.strictEqual(otherInput.dataset.titleLiterals, undefined);
  });

  it("collapses an active quick-add row when clicking outside it", () => {
    const row = buildAddTaskRow({ sectionId: "s1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', row.children[2]);
    row.dataset.addTaskActive = "true";
    input.classList.remove("hidden");
    grammarWrap.classList.remove("hidden");
    button.classList.add("hidden");
    input.value = "Draft task";
    input.dataset.titleLiterals = '["Draft"]';
    global.document.querySelectorAll = () => [row];

    const handled = handleAddTaskOutsideClick({ target: new FakeElement("div") });

    assert.strictEqual(handled, true);
    assert.strictEqual(row.dataset.addTaskActive, undefined);
    assert.strictEqual(input.classList.contains("hidden"), true);
    assert.strictEqual(grammarWrap.classList.contains("hidden"), true);
    assert.strictEqual(button.classList.contains("hidden"), false);
    assert.strictEqual(input.value, "");
    assert.strictEqual(input.dataset.titleLiterals, undefined);
  });

  it("keeps an active quick-add row open when clicking inside it", () => {
    const row = buildAddTaskRow({ sectionId: "s1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarWrap.children[1]);
    row.dataset.addTaskActive = "true";
    input.value = "Draft task";
    input._closest.set("[data-add-task-row]", row);
    global.document.querySelectorAll = () => [row];

    const handled = handleAddTaskOutsideClick({ target: input });

    assert.strictEqual(handled, false);
    assert.strictEqual(row.dataset.addTaskActive, "true");
    assert.strictEqual(input.value, "Draft task");
  });

  it("prefills quick-add input with the subsection default task title when activated", () => {
    state.settingsCache = {
      ...state.settingsCache,
      subsections: {
        s1: [
          {
            id: "sub-1",
            name: "Deep Work",
            template: { title: "Focus" }
          }
        ]
      }
    };
    const row = buildAddTaskRow({ sectionId: "s1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarWrap.children[1]);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    button.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    global.document.querySelectorAll = () => [row];

    const handled = handleAddTaskRowClick(button);

    assert.strictEqual(handled, true);
    assert.strictEqual(input.value, "Focus");
    assert.strictEqual(input.selectionStart, "Focus".length);
    assert.strictEqual(input.selectionEnd, "Focus".length);
  });

  it("does not prefill the subsection default title for subtask quick add", () => {
    state.settingsCache = {
      ...state.settingsCache,
      subsections: {
        "sec-1": [
          {
            id: "sub-1",
            name: "Deep Work",
            template: { title: "Focus" }
          }
        ]
      }
    };
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1", parentId: "parent-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarWrap.children[1]);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    button.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    global.document.querySelectorAll = () => [row];

    const handled = handleAddTaskRowClick(button);

    assert.strictEqual(handled, true);
    assert.strictEqual(input.value, "");
    assert.strictEqual(input.selectionStart, 0);
    assert.strictEqual(input.selectionEnd, 0);
  });

  it("returns false when add-task row click does not resolve a row", () => {
    const button = new FakeElement("button");
    button.closest = () => null;
    assert.strictEqual(handleAddTaskRowClick(button), false);
  });

  it("collapses row when input blur helper is called", () => {
    const row = buildAddTaskRow({ sectionId: "s1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const preview = row.children[2];
    row.dataset.addTaskActive = "true";
    input.classList.remove("hidden");
    grammarWrap.classList.remove("hidden");
    input.value = "task title";
    input.dataset.titleLiterals = '["tomorrow"]';
    preview.textContent = "preview";
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarWrap.children[1]);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);

    collapseAddTaskRowForInput(input);
    assert.strictEqual(row.dataset.addTaskActive, undefined);
    assert.strictEqual(input.classList.contains("hidden"), true);
    assert.strictEqual(grammarWrap.classList.contains("hidden"), true);
    assert.strictEqual(input.value, "");
    assert.strictEqual(preview.textContent, "");
    assert.strictEqual(button.classList.contains("hidden"), false);
  });

  it("returns false and collapses for empty submit input", async () => {
    const row = buildAddTaskRow({ sectionId: "s1" });
    const button = row.children[0];
    const input = row.children[1].children[0];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input.value = "   ";
    const savedBefore = await getAllTasks();
    const result = await handleAddTaskInputSubmit(input);
    const savedAfter = await getAllTasks();
    assert.strictEqual(result, false);
    assert.deepStrictEqual(savedAfter, savedBefore);
    assert.strictEqual(input.classList.contains("hidden"), true);
  });

  it("submits non-empty quick-add input and persists a task", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const input = row.children[1].children[0];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input.dataset.addTaskSection = "sec-1";
    input.dataset.addTaskSubsection = "sub-1";
    input.value = "Write more tests";
    state.tasksCache = [];

    const result = await handleAddTaskInputSubmit(input);
    assert.strictEqual(result, true);
    const tasks = await getAllTasks();
    const created = tasks.find((task) => task.title === "Write more tests");
    assert.ok(created);
    assert.strictEqual(created.section, "sec-1");
    assert.strictEqual(created.subsection, "sub-1");
    await Promise.all(tasks.map((task) => deleteTask(task.id)));
  });

  it("keeps quick-add stable while the task save completes", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.dataset.addTaskSection = "sec-1";
    input.dataset.addTaskSubsection = "sub-1";
    input.value = "Deferred quick add";
    state.tasksCache = [];
    let resolveSave;
    const savePromise = new Promise((resolve) => { resolveSave = resolve; });

    const submitPromise = handleAddTaskInputSubmit(input, {
      saveQuickAddTaskFn: async () => savePromise
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.strictEqual(row.dataset.addTaskSaving, "true");
    assert.strictEqual(row.classList.contains("task-add-row--saving"), true);
    assert.strictEqual(input.readOnly, true);
    assert.strictEqual(input.attributes["aria-busy"], "true");
    assert.strictEqual(grammarButton.disabled, true);
    assert.strictEqual(await handleAddTaskInputSubmit(input, {
      saveQuickAddTaskFn: async () => savePromise
    }), false);
    resolveSave();
    assert.strictEqual(await submitPromise, true);
    assert.strictEqual(row.dataset.addTaskSaving, undefined);
    assert.strictEqual(row.classList.contains("task-add-row--saving"), false);
    assert.strictEqual(input.readOnly, false);
    assert.strictEqual(input.attributes["aria-busy"], "false");
  });

  it("restores quick-add for a retry when saving fails", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarWrap.children[1]);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', row.children[2]);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.dataset.addTaskSection = "sec-1";
    input.value = "Retry this task";

    const storageError = new Error("storage unavailable");
    const errors = [];
    const originalError = console.error;
    console.error = (...args) => { errors.push(args); };
    try {
      const result = await handleAddTaskInputSubmit(input, {
        saveQuickAddTaskFn: async () => { throw storageError; }
      });
      assert.strictEqual(result, false);
    } finally {
      console.error = originalError;
    }

    assert.deepStrictEqual(errors, [["Failed to add task.", storageError]]);
    assert.strictEqual(row.dataset.addTaskSaving, undefined);
    assert.strictEqual(row.classList.contains("task-add-row--saving"), false);
    assert.strictEqual(input.readOnly, false);
    assert.strictEqual(input.value, "Retry this task");
  });

  it("refreshes task cache immediately after quick-add submit", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input.dataset.addTaskSection = "sec-1";
    input.dataset.addTaskSubsection = "sub-1";
    input.value = "Refresh immediately";
    state.tasksCache = [];
    let refreshCalls = 0;

    const result = await handleAddTaskInputSubmit(input, {
      refreshTasksFn: async () => {
        refreshCalls += 1;
        state.tasksCache = await getAllTasks();
      }
    });

    assert.strictEqual(result, true);
    assert.strictEqual(refreshCalls, 1);
    assert.strictEqual(state.tasksCache.some((task) => task.title === "Refresh immediately"), true);
    await Promise.all(state.tasksCache.map((task) => deleteTask(task.id)));
    state.tasksCache = [];
  });

  it("refreshes the list before closing a quick-add input submitted with Enter", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.dataset.addTaskSection = "sec-1";
    input.dataset.addTaskSubsection = "sub-1";
    handleAddTaskRowClick(button);
    input.value = "Keyboard quick add";
    state.tasksCache = [];
    let refreshCalls = 0;
    const listeners = new Map();
    const taskList = {
      addEventListener: (type, handler) => listeners.set(type, handler),
      removeEventListener(type, handler) {
        assert.equal(listeners.get(type), handler);
        listeners.delete(type);
      }
    };
    const updates = [];
    global.window.dispatchEvent = (event) => {updates.push({ type: event.type, detail: event.detail });};
    const cleanup = registerTaskListInputHandlers(taskList, async () => {
      assert.equal(input.classList.contains("hidden"), false);
      assert.equal(row.dataset.addTaskSaving, "true");
      refreshCalls += 1;
      state.tasksCache = await getAllTasks();
    });
    await listeners.get("keydown")({ key: "Enter", target: input, preventDefault() {} });

    assert.strictEqual(refreshCalls, 1);
    assert.equal(input.classList.contains("hidden"), true);
    assert.deepEqual(updates, [{ type: "skedpal:tasks-updated", detail: { cacheRefreshed: true } }]);
    assert.strictEqual(state.tasksCache.some((task) => task.title === "Keyboard quick add"), true);
    await listeners.get("paste")({ target: button });
    cleanup();
    assert.equal(listeners.size, 0);
    await Promise.all(state.tasksCache.map((task) => deleteTask(task.id)));
    state.tasksCache = [];
  });

  it("persists the subsection default title from quick-add when submitted unchanged", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      subsections: {
        "sec-1": [
          {
            id: "sub-1",
            name: "Deep Work",
            template: { title: "Focus" }
          }
        ]
      }
    };
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarWrap.children[1]);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    button.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    global.document.querySelectorAll = () => [row];
    state.tasksCache = [];

    handleAddTaskRowClick(button);
    const result = await handleAddTaskInputSubmit(input);

    assert.strictEqual(result, true);
    const tasks = await getAllTasks();
    const created = tasks.find((task) => task.title === "Focus");
    assert.ok(created);
    assert.strictEqual(created.section, "sec-1");
    assert.strictEqual(created.subsection, "sub-1");
    await Promise.all(tasks.map((task) => deleteTask(task.id)));
  });

  it("submits a child task when add-task parent id is present", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1", parentId: "parent-1" });
    const button = row.children[0];
    const input = row.children[1].children[0];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input.dataset.addTaskSection = "sec-1";
    input.dataset.addTaskSubsection = "sub-1";
    input.dataset.addTaskParent = "parent-1";
    input.value = "Child follow-up";
    state.tasksCache = [
      {
        id: "parent-1",
        section: "sec-parent",
        subsection: "sub-parent",
        order: 1,
        timeMapIds: [],
        repeat: { type: "none" }
      }
    ];

    const result = await handleAddTaskInputSubmit(input);
    assert.strictEqual(result, true);
    const tasks = await getAllTasks();
    const created = tasks.find((task) => task.title === "Child follow-up");
    assert.ok(created);
    assert.strictEqual(created.subtaskParentId, "parent-1");
    await Promise.all(tasks.map((task) => deleteTask(task.id)));
  });

  it("refreshes task cache immediately after pasting multiple quick-add tasks", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.dataset.addTaskSection = "sec-1";
    input.dataset.addTaskSubsection = "sub-1";
    state.tasksCache = [];
    setTestCrypto({
      randomUUID: (() => {
        let counter = 0;
        return () => {
          counter += 1;
          return `quick-add-${counter}`;
        };
      })()
    });
    let refreshCalls = 0;
    const dispatched = [];
    global.window.dispatchEvent = (event) => {
      dispatched.push([event.type, event.detail.cacheRefreshed]);
      return true;
    };

    await handleTaskListInputPaste(
      {
        target: input,
        clipboardData: {
          getData: () =>
            "[!] Review and prioritize urgent emails\n[!] Submit weekly project report to manager\n[ ] Prepare slides for team meeting\n[ ] Call client for feedback on new proposal"
        },
        preventDefault() {}
      },
      {
        refreshTasksFn: async () => {
          refreshCalls += 1;
          state.tasksCache = await getAllTasks();
        }
      }
    );

    assert.strictEqual(refreshCalls, 1);
    assert.strictEqual(state.tasksCache.length, 4);
    assert.deepStrictEqual(
      state.tasksCache.map((task) => task.title),
      buildQuickAddTaskPayloadsFromTitles({
        titles: [
          "[!] Review and prioritize urgent emails",
          "[!] Submit weekly project report to manager",
          "[ ] Prepare slides for team meeting",
          "[ ] Call client for feedback on new proposal"
        ],
        sectionId: "sec-1",
        subsectionId: "sub-1",
        tasks: []
      }).map((task) => task.title)
    );
    assert.deepStrictEqual(dispatched, [["skedpal:tasks-updated", true]]);
    await Promise.all(state.tasksCache.map((task) => deleteTask(task.id)));
    state.tasksCache = [];
  });

  it("does not auto-sort root siblings after pasting multiple quick-add subtasks", async () => {
    const parent = {
      id: "parent-task",
      title: "Parent task",
      section: "sec-1",
      subsection: "sub-1",
      order: 1,
      priority: 3
    };
    const sibling = {
      id: "higher-priority-root",
      title: "Higher priority root",
      section: "sec-1",
      subsection: "sub-1",
      order: 2,
      priority: 5
    };
    await saveTask(parent);
    await saveTask(sibling);
    state.tasksCache = [parent, sibling];
    state.settingsCache = { ...state.settingsCache, autoSortNewTasks: true };
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1", parentTask: parent });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.dataset.addTaskSection = "sec-1";
    input.dataset.addTaskSubsection = "sub-1";
    input.dataset.addTaskParent = "parent-task";
    setTestCrypto({
      randomUUID: (() => {
        let counter = 0;
        return () => {
          counter += 1;
          return `quick-subtask-batch-${counter}`;
        };
      })()
    });

    await handleTaskListInputPaste(
      {
        target: input,
        clipboardData: { getData: () => "Child one\nChild two" },
        preventDefault() {}
      },
      {
        refreshTasksFn: async () => {
          state.tasksCache = await getAllTasks();
        }
      }
    );

    const tasks = await getAllTasks();
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const children = tasks.filter((task) => task.subtaskParentId === "parent-task");

    assert.strictEqual(byId.get("parent-task").order, 1);
    assert.strictEqual(byId.get("higher-priority-root").order, 2);
    assert.deepStrictEqual(children.map((task) => task.title), ["Child one", "Child two"]);
    await Promise.all(tasks.map((task) => deleteTask(task.id)));
    state.tasksCache = [];
  });

  it("collapses add-task input on Escape keydown", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.value = "Hide me";
    let prevented = false;

    await handleTaskListInputKeydown({
      key: "Escape",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(input.classList.contains("hidden"), true);
  });

  it("keeps the trailing quick-edit text and removes its token on Backspace in quick add", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.value = "Review inbox tomorrow";
    input.selectionStart = input.value.length;
    input.selectionEnd = input.value.length;
    handleAddTaskInputConversion({ target: input });
    let prevented = false;

    const handled = handleAddTaskInputBackspace({
      key: "Backspace",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "Review inbox tomorrow");
    assert.strictEqual(input.dataset.titleLiterals, "[\"tomorrow\"]");
    assert.strictEqual(preview.classList.contains("opacity-0"), true);
  });

  it("removes the recurrence token from a pasted quick-add title on Backspace", () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const input = row.children[1].children[0];
    const preview = row.children[2];
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input._matches.add("[data-add-task-input]");
    input._closest.set("[data-add-task-row]", row);
    input.value = "daily task";
    input.selectionStart = input.value.length;
    input.selectionEnd = input.value.length;
    handleAddTaskInputConversion({ target: input });
    let prevented = false;

    const handled = handleAddTaskInputBackspace({
      key: "Backspace",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "daily task");
    assert.strictEqual(input.dataset.titleLiterals, '["daily"]');
    assert.strictEqual(preview.classList.contains("opacity-0"), true);
  });

  it("removes a pasted recurrence token when Backspace follows that token", () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const input = row.children[1].children[0];
    const preview = row.children[2];
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input._matches.add("[data-add-task-input]");
    input._closest.set("[data-add-task-row]", row);
    input.value = "daily task";
    input.selectionStart = "daily".length;
    input.selectionEnd = "daily".length;
    handleAddTaskInputConversion({ target: input });
    let prevented = false;

    const handled = handleAddTaskInputBackspace({
      key: "Backspace",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "daily task");
    assert.strictEqual(input.dataset.titleLiterals, '["daily"]');
    assert.strictEqual(preview.classList.contains("opacity-0"), true);
  });

  it("keeps other quick-edit highlights visible when Backspace removes only the trailing token", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.value = "Review inbox tomorrow weekly";
    input.selectionStart = input.value.length;
    input.selectionEnd = input.value.length;
    handleAddTaskInputConversion({ target: input });
    let prevented = false;

    const handled = handleAddTaskInputBackspace({
      key: "Backspace",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "Review inbox tomorrow weekly");
    assert.strictEqual(input.dataset.titleLiterals, "[\"weekly\"]");
    assert.strictEqual(preview.classList.contains("opacity-0"), false);
    assert.ok(preview.innerHTML.includes("task-title-conversion-highlight"));
  });

  it("keeps normal Backspace behavior when the caret is not at the end of quick add", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.value = "Review inbox tomorrow";
    input.selectionStart = 6;
    input.selectionEnd = 6;
    let prevented = false;

    const handled = handleAddTaskInputBackspace({
      key: "Backspace",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
    assert.strictEqual(input.value, "Review inbox tomorrow");
  });

  it("keeps normal Backspace behavior when quick add has no trailing quick-edit token", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.value = "Review inbox";
    input.selectionStart = input.value.length;
    input.selectionEnd = input.value.length;
    let prevented = false;

    const handled = handleAddTaskInputBackspace({
      key: "Backspace",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
    assert.strictEqual(input.value, "Review inbox");
  });

  it("ignores non-Backspace keys for quick-add token removal", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.value = "Review inbox tomorrow";
    input.selectionStart = input.value.length;
    input.selectionEnd = input.value.length;
    let prevented = false;

    const handled = handleAddTaskInputBackspace({
      key: "Delete",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
    assert.strictEqual(input.value, "Review inbox tomorrow");
  });

  it("removes the trailing quick-edit token even when quick add preview is missing", async () => {
    const input = new FakeElement("input");
    const row = new FakeElement("div");
    input._matches.add("[data-add-task-input]");
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    row.querySelector = () => null;
    input.value = "Review inbox weekly";
    input.selectionStart = undefined;
    input.selectionEnd = undefined;
    let prevented = false;

    const handled = handleAddTaskInputBackspace({
      key: "Backspace",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "Review inbox weekly");
    assert.strictEqual(input.dataset.titleLiterals, "[\"weekly\"]");
  });

  it("handles empty subsection input on Enter without adding a subsection", async () => {
    const input = new FakeElement("input");
    input._matches.add("[data-subsection-input]");
    input.dataset.subsectionInput = "sec-1";
    input.value = "   ";
    let prevented = false;

    await handleTaskListInputKeydown({
      key: "Enter",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "   ");
  });

  it("handles empty child subsection input on Enter without adding a subsection", async () => {
    const input = new FakeElement("input");
    input._matches.add("[data-child-subsection-input]");
    input.dataset.childSubsectionInput = "sub-1";
    input.value = "   ";
    let prevented = false;

    await handleTaskListInputKeydown({
      key: "Enter",
      target: input,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "   ");
  });

  it("submits a subsection input on Enter when a value is present", async () => {
    const input = new FakeElement("input");
    const wrap = new FakeElement("div");
    wrap.classList.remove("hidden");
    input._matches.add("[data-subsection-input]");
    input.dataset.subsectionInput = "section-work-default";
    input.value = "Inbox";
    input.closest = (selector) =>
      selector === '[data-subsection-form="section-work-default"]' ? wrap : null;
    global.__skedpalTestLoadTasks = async () => {};

    await handleTaskListInputKeydown({
      key: "Enter",
      target: input,
      preventDefault() {}
    });

    assert.strictEqual(input.value, "");
    assert.strictEqual(wrap.classList.contains("hidden"), true);
    delete global.__skedpalTestLoadTasks;
  });

  it("submits a child subsection input on Enter when a value is present", async () => {
    const input = new FakeElement("input");
    const wrap = new FakeElement("div");
    const card = new FakeElement("div");
    const sectionCard = new FakeElement("div");
    sectionCard.dataset.sectionCard = "section-work-default";
    card.closest = (selector) => (selector === "[data-section-card]" ? sectionCard : null);
    input._matches.add("[data-child-subsection-input]");
    input.dataset.childSubsectionInput = "sub-parent";
    input.value = "Urgent";
    input.closest = (selector) => {
      if (selector === '[data-subsection-card="sub-parent"]') {return card;}
      if (selector === '[data-child-subsection-form="sub-parent"]') {return wrap;}
      return null;
    };
    global.__skedpalTestLoadTasks = async () => {};

    await handleTaskListInputKeydown({
      key: "Enter",
      target: input,
      preventDefault() {}
    });

    assert.strictEqual(input.value, "");
    assert.strictEqual(wrap.classList.contains("hidden"), true);
    delete global.__skedpalTestLoadTasks;
  });

  it("ignores single-line clipboard pastes for quick-add batching", async () => {
    const input = new FakeElement("input");
    input._matches.add("[data-add-task-input]");
    let prevented = false;
    let refreshCalls = 0;

    await handleTaskListInputPaste(
      {
        target: input,
        clipboardData: { getData: () => "Only one task" },
        preventDefault() {
          prevented = true;
        }
      },
      {
        refreshTasksFn: async () => {
          refreshCalls += 1;
        }
      }
    );

    assert.strictEqual(prevented, false);
    assert.strictEqual(refreshCalls, 0);
  });

  it("ignores quick-add paste events from non-task inputs", async () => {
    const input = new FakeElement("input");
    let prevented = false;
    let refreshCalls = 0;

    await handleTaskListInputPaste(
      {
        target: input,
        clipboardData: { getData: () => "First task\nSecond task" },
        preventDefault() {
          prevented = true;
        }
      },
      {
        refreshTasksFn: async () => {
          refreshCalls += 1;
        }
      }
    );

    assert.strictEqual(prevented, false);
    assert.strictEqual(refreshCalls, 0);
  });

  it("prepends the current input value to pasted task batches when it differs", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.dataset.addTaskSection = "sec-1";
    input.dataset.addTaskSubsection = "sub-1";
    input.value = "Prepended task";
    state.tasksCache = [];
    setTestCrypto({
      randomUUID: (() => {
        let counter = 0;
        return () => {
          counter += 1;
          return `quick-batch-${counter}`;
        };
      })()
    });

    await handleTaskListInputPaste(
      {
        target: input,
        clipboardData: { getData: () => "Second task\nThird task" },
        preventDefault() {}
      },
      {
        refreshTasksFn: async () => {
          state.tasksCache = await getAllTasks();
        }
      }
    );

    assert.deepStrictEqual(
      state.tasksCache.map((task) => task.title),
      ["Prepended task", "Second task", "Third task"]
    );
    await Promise.all(state.tasksCache.map((task) => deleteTask(task.id)));
    state.tasksCache = [];
  });

  it("does not duplicate the current input when it matches the first pasted task", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    input.dataset.addTaskSection = "sec-1";
    input.dataset.addTaskSubsection = "sub-1";
    input.value = "Same first task";
    state.tasksCache = [];
    setTestCrypto({
      randomUUID: (() => {
        let counter = 0;
        return () => {
          counter += 1;
          return `quick-match-${counter}`;
        };
      })()
    });

    await handleTaskListInputPaste(
      {
        target: input,
        clipboardData: { getData: () => "Same first task\nSecond task" },
        preventDefault() {}
      },
      {
        refreshTasksFn: async () => {
          state.tasksCache = await getAllTasks();
        }
      }
    );

    assert.deepStrictEqual(
      state.tasksCache.map((task) => task.title),
      ["Same first task", "Second task"]
    );
    await Promise.all(state.tasksCache.map((task) => deleteTask(task.id)));
    state.tasksCache = [];
  });

  it("refreshes pasted quick-add tasks immediately without section context", async () => {
    const row = buildAddTaskRow({});
    const button = row.children[0];
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row._query.set("[data-add-task-button]", button);
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    input.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input._matches.add("[data-add-task-input]");
    state.tasksCache = null;
    setTestCrypto({
      randomUUID: (() => {
        let counter = 0;
        return () => {
          counter += 1;
          return `quick-root-${counter}`;
        };
      })()
    });
    const dispatched = [];
    global.window.dispatchEvent = (event) => {
      dispatched.push(event.type);
      return true;
    };

    await handleTaskListInputPaste({
      target: input,
      clipboardData: { getData: () => "Inbox task\nFollow up task" },
      preventDefault() {}
    });

    const tasks = await getAllTasks();
    assert.deepStrictEqual(tasks.map((task) => task.title), ["Inbox task", "Follow up task"]);
    assert.strictEqual(tasks.every((task) => !task.section && !task.subsection), true);
    assert.deepStrictEqual(dispatched, ["skedpal:tasks-updated"]);
    await Promise.all(tasks.map((task) => deleteTask(task.id)));
    state.tasksCache = [];
  });

  it("applies grammar fixes from the quick-add grammar button", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row.dataset.addTaskActive = "true";
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    grammarButton.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input.value = "fix grammar quickly";
    input.selectionStart = 0;
    input.selectionEnd = input.value.length;
    const event = {
      target: {
        closest: (selector) => (selector === "[data-add-task-grammar-button]" ? grammarButton : null)
      },
      preventDefaultCalled: false,
      stopPropagationCalled: false,
      preventDefault() {
        this.preventDefaultCalled = true;
      },
      stopPropagation() {
        this.stopPropagationCalled = true;
      }
    };

    const handled = await handleAddTaskGrammarClick(event, {
      fixGrammarFn: async () => "Fix grammar quickly."
    });
    assert.strictEqual(handled, true);
    assert.strictEqual(input.value, "Fix grammar quickly.");
    assert.strictEqual(event.preventDefaultCalled, true);
    assert.strictEqual(event.stopPropagationCalled, true);
  });

  it("uses Tab to fix quick-add grammar once per current title", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    row.dataset.addTaskActive = "true";
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    input._closest.set("[data-add-task-row]", row);
    input._matches.add("[data-add-task-input]");
    grammarButton.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input.value = "fix grammar quickly";

    let firstPrevented = false;
    const firstHandled = await handleAddTaskInputTabGrammar({
      target: input,
      key: "Tab",
      preventDefault: () => { firstPrevented = true; }
    }, {
      fixGrammarFn: async () => "Fix grammar quickly."
    });

    let secondPrevented = false;
    const secondHandled = await handleAddTaskInputTabGrammar({
      target: input,
      key: "Tab",
      preventDefault: () => { secondPrevented = true; }
    }, {
      fixGrammarFn: async () => "Should not run"
    });

    assert.strictEqual(firstHandled, true);
    assert.strictEqual(firstPrevented, true);
    assert.strictEqual(input.value, "Fix grammar quickly.");
    assert.strictEqual(grammarButton.dataset.lastGrammarValue, "Fix grammar quickly.");
    assert.strictEqual(secondHandled, false);
    assert.strictEqual(secondPrevented, false);
  });

  it("ignores quick-add Tab grammar for empty or modified key presses", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    input._closest.set("[data-add-task-row]", row);
    input._matches.add("[data-add-task-input]");
    grammarButton.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input.value = "   ";

    assert.strictEqual(await handleAddTaskInputTabGrammar({
      target: input,
      key: "Tab",
      preventDefault() {}
    }, {
      fixGrammarFn: async () => "Should not run"
    }), false);

    input.value = "fix grammar";
    assert.strictEqual(await handleAddTaskInputTabGrammar({
      target: input,
      key: "Tab",
      shiftKey: true,
      preventDefault() {}
    }, {
      fixGrammarFn: async () => "Should not run"
    }), false);
  });

  it("shows undo and restores the previous quick-add title after grammar fixes", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    const preview = row.children[2];
    row.dataset.addTaskActive = "true";
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-wrap]", grammarWrap);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    row._query.set('[data-test-skedpal="task-add-conversion-preview"]', preview);
    grammarButton.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    input.value = "fix grammar quickly";
    input.selectionStart = 0;
    input.selectionEnd = input.value.length;

    await handleAddTaskGrammarClick({
      target: {
        closest: (selector) => (selector === "[data-add-task-grammar-button]" ? grammarButton : null)
      },
      preventDefault() {},
      stopPropagation() {}
    }, {
      fixGrammarFn: async () => "Fix grammar quickly."
    });

    assert.strictEqual(input.value, "Fix grammar quickly.");
    assert.strictEqual(domRefs.notificationMessage.textContent, "Grammar fixed.");
    assert.ok(typeof domRefs.notificationUndoButton.onclick === "function");

    await domRefs.notificationUndoButton.onclick();
    assert.strictEqual(input.value, "fix grammar quickly");
    assert.strictEqual(input.selectionStart, 0);
    assert.strictEqual(input.selectionEnd, "fix grammar quickly".length);
  });

  it("keeps focus when quick-add grammar button is clicked with empty text", async () => {
    const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
    const grammarWrap = row.children[1];
    const input = grammarWrap.children[0];
    const grammarButton = grammarWrap.children[1];
    row.dataset.addTaskActive = "true";
    row._query.set("[data-add-task-input]", input);
    row._query.set("[data-add-task-grammar-button]", grammarButton);
    grammarButton.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
    const event = {
      target: {
        closest: (selector) => (selector === "[data-add-task-grammar-button]" ? grammarButton : null)
      },
      preventDefault() {},
      stopPropagation() {}
    };

    const handled = await handleAddTaskGrammarClick(event, {
      fixGrammarFn: async () => "Should not run"
    });
    assert.strictEqual(handled, true);
    assert.strictEqual(input.focused, true);
  });

  it("returns false when quick-add grammar click does not target grammar button", async () => {
    const handled = await handleAddTaskGrammarClick({
      target: { closest: () => null },
      preventDefault() {},
      stopPropagation() {}
    });
    assert.strictEqual(handled, false);
  });

  it("keeps quick-add input stable when grammar fix fails", async () => {
    const originalConsoleError = console.error;
    console.error = () => {};
    try {
      const row = buildAddTaskRow({ sectionId: "sec-1", subsectionId: "sub-1" });
      const grammarWrap = row.children[1];
      const input = grammarWrap.children[0];
      const grammarButton = grammarWrap.children[1];
      row.dataset.addTaskActive = "true";
      row._query.set("[data-add-task-input]", input);
      row._query.set("[data-add-task-grammar-button]", grammarButton);
      grammarButton.closest = (selector) => (selector === "[data-add-task-row]" ? row : null);
      input.value = "fix grammar";
      input.selectionStart = 0;
      input.selectionEnd = input.value.length;
      const event = {
        target: {
          closest: (selector) => (selector === "[data-add-task-grammar-button]" ? grammarButton : null)
        },
        preventDefault() {},
        stopPropagation() {}
      };

      const handled = await handleAddTaskGrammarClick(event, {
        fixGrammarFn: async () => {
          throw new Error("boom");
        }
      });
      assert.strictEqual(handled, true);
      assert.strictEqual(input.value, "fix grammar");
      assert.strictEqual(grammarButton.dataset.loading, "false");
    } finally {
      console.error = originalConsoleError;
    }
  });
});
