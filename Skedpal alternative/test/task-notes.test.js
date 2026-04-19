import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

function createMockClassList(initialValues = []) {
  const values = new Set(initialValues);
  return {
    add(value) {
      values.add(value);
    },
    remove(value) {
      values.delete(value);
    },
    contains(value) {
      return values.has(value);
    },
    toggle(value, force) {
      if (force === undefined) {
        if (values.has(value)) {
          values.delete(value);
          return false;
        }
        values.add(value);
        return true;
      }
      if (force) {
        values.add(value);
        return true;
      }
      values.delete(value);
      return false;
    }
  };
}

function createMockElement({ tagName = "div", classNames = [] } = {}) {
  const attributes = new Map();
  const listeners = new Map();
  const element = {
    tagName: tagName.toUpperCase(),
    dataset: {},
    classList: createMockClassList(classNames),
    children: [],
    previousElementSibling: null,
    innerHTML: "",
    value: "",
    addEventListener(type, handler) {
      const handlers = listeners.get(type) || [];
      handlers.push(handler);
      listeners.set(type, handlers);
    },
    removeEventListener(type, handler) {
      const handlers = listeners.get(type) || [];
      listeners.set(type, handlers.filter((candidate) => candidate !== handler));
    },
    dispatchEvent(event) {
      const nextEvent = event || {};
      nextEvent.currentTarget = element;
      if (!nextEvent.target) {
        nextEvent.target = element;
      }
      nextEvent.defaultPrevented = Boolean(nextEvent.defaultPrevented);
      if (typeof nextEvent.preventDefault !== "function") {
        nextEvent.preventDefault = () => {
          nextEvent.defaultPrevented = true;
        };
      }
      const handlers = listeners.get(nextEvent.type) || [];
      handlers.slice().forEach((handler) => handler(nextEvent));
      return !nextEvent.defaultPrevented;
    },
    setAttribute(name, value) {
      const normalized = String(value);
      attributes.set(name, normalized);
      if (name === "data-test-skedpal") {
        element.dataset.testSkedpal = normalized;
      }
      if (name.startsWith("data-")) {
        const datasetKey = name
          .slice(5)
          .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
        element.dataset[datasetKey] = normalized;
      }
    },
    getAttribute(name) {
      return attributes.has(name) ? attributes.get(name) : null;
    },
    querySelectorAll(selector) {
      if (selector === "button, select, input") {
        return element.children;
      }
      return [];
    },
    closest(selector) {
      if (selector === "button[data-command-id]" && element.tagName === "BUTTON" && element.dataset.commandId) {
        return element;
      }
      return null;
    }
  };
  return element;
}

const taskNotesEditor = createMockElement();
const taskNotesInput = createMockElement({ tagName: "textarea" });
const toolbar = createMockElement({ classNames: ["__toolbar"] });
const boldButton = createMockElement({ tagName: "button" });
boldButton.setAttribute("data-command-id", "bold");
toolbar.children = [boldButton];
taskNotesEditor.previousElementSibling = toolbar;
let currentTaskNotesEditor = taskNotesEditor;
let currentTaskNotesInput = taskNotesInput;

function createTextNode(textContent) {
  return {
    nodeType: 3,
    textContent
  };
}

function createElementNode(tagName, childNodes = []) {
  const elementChildren = childNodes.filter((child) => child?.nodeType === 1);
  return {
    nodeType: 1,
    tagName,
    childNodes,
    children: elementChildren
  };
}

let execCommandCalls = [];
let activeCommands = new Set();

const mockDocument = {
  getElementById(id) {
    if (id === "task-notes-editor") {return currentTaskNotesEditor;}
    if (id === "task-notes") {return currentTaskNotesInput;}
    return null;
  },
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  removeEventListener: () => {},
  execCommand(commandId, showUi, value) {
    execCommandCalls.push([commandId, showUi, value]);
    activeCommands.delete(commandId);
    return true;
  },
  queryCommandState(commandId) {
    return activeCommands.has(commandId);
  }
};

const mockWindow = {
  __tinyEditor: {
    transformToEditor(element) {
      element.setAttribute("contenteditable", "true");
    }
  }
};

const {
  cleanupTaskNotesEditor,
  extractTaskNotesPlainText,
  getTaskNotesEditorValue,
  hasTaskNotesContent,
  initTaskNotesEditor,
  setTaskNotesEditorValue,
  sanitizeTaskNotesHtml
} = await import("../src/ui/tasks/task-notes.js");

describe("task notes", () => {
  beforeEach(() => {
    global.document = mockDocument;
    global.window = mockWindow;
    delete global.DOMParser;
    currentTaskNotesEditor = taskNotesEditor;
    currentTaskNotesInput = taskNotesInput;
    taskNotesEditor.innerHTML = "";
    taskNotesInput.value = "";
    execCommandCalls = [];
    activeCommands = new Set();
  });

  afterEach(() => {
    cleanupTaskNotesEditor();
  });

  it("converts plain text notes to paragraph html", () => {
    const html = sanitizeTaskNotesHtml("First line\nSecond line");
    assert.strictEqual(html, "<p>First line<br>Second line</p>");
  });

  it("returns empty output for blank or non-string note values", () => {
    assert.strictEqual(sanitizeTaskNotesHtml("   "), "");
    assert.strictEqual(sanitizeTaskNotesHtml(null), "");
    assert.strictEqual(extractTaskNotesPlainText(""), "");
  });

  it("keeps basic list formatting when notes are already html", () => {
    const html = sanitizeTaskNotesHtml("<ul><li>One</li><li>Two</li></ul>");
    assert.strictEqual(html, "<ul><li>One</li><li>Two</li></ul>");
  });

  it("extracts plain text from stored html notes", () => {
    const text = extractTaskNotesPlainText("<p>Intro</p><ul><li>One</li><li>Two</li></ul>");
    assert.ok(text.includes("Intro"));
    assert.ok(text.includes("One"));
    assert.ok(text.includes("Two"));
  });

  it("detects whether notes have actual content", () => {
    assert.strictEqual(hasTaskNotesContent(""), false);
    assert.strictEqual(hasTaskNotesContent("<p>Has content</p>"), true);
  });

  it("preserves editor selection on toolbar mouse down and syncs hidden input", () => {
    initTaskNotesEditor();
    taskNotesEditor.innerHTML = "<p>Formatted note</p>";
    taskNotesEditor.dispatchEvent({ type: "input" });

    assert.strictEqual(taskNotesInput.value, "<p>Formatted note</p>");
    assert.strictEqual(toolbar.dataset.testSkedpal, "task-notes-toolbar");
    assert.strictEqual(boldButton.dataset.testSkedpal, "task-notes-toolbar-item");

    const mouseDownEvent = { type: "mousedown", target: boldButton };
    toolbar.dispatchEvent(mouseDownEvent);
    assert.strictEqual(mouseDownEvent.defaultPrevented, true);
  });

  it("clears latched inline formatting when the empty editor regains focus", () => {
    activeCommands = new Set(["bold"]);
    initTaskNotesEditor();

    taskNotesEditor.dispatchEvent({ type: "focus" });

    assert.deepStrictEqual(execCommandCalls, [["bold", false, null]]);
  });

  it("returns sanitized input content when the editor is unavailable", () => {
    currentTaskNotesEditor = null;
    currentTaskNotesInput.value = "Line one\nLine two";

    const sanitized = getTaskNotesEditorValue();

    assert.strictEqual(sanitized, "<p>Line one<br>Line two</p>");
  });

  it("updates the mounted editor and reads sanitized notes back from it", () => {
    const sanitized = setTaskNotesEditorValue("Mounted\neditor");
    const readback = getTaskNotesEditorValue();

    assert.strictEqual(sanitized, "<p>Mounted<br>editor</p>");
    assert.strictEqual(taskNotesEditor.innerHTML, "<p>Mounted<br>editor</p>");
    assert.strictEqual(readback, "<p>Mounted<br>editor</p>");
  });

  it("stores sanitized notes even when the editor has not been mounted", () => {
    currentTaskNotesEditor = null;

    const sanitized = setTaskNotesEditorValue("Queued\nnotes");

    assert.strictEqual(sanitized, "<p>Queued<br>notes</p>");
    assert.strictEqual(taskNotesInput.value, "<p>Queued<br>notes</p>");
  });

  it("sanitizes structured html through the DOM parser path", () => {
    global.DOMParser = class MockDomParser {
      parseFromString() {
        return {
          body: {
            firstElementChild: createElementNode("div", [
              createTextNode("Lead "),
              createElementNode("b", [createTextNode("Bold")]),
              createElementNode("br"),
              createElementNode("div", [createTextNode("Block")]),
              createElementNode("p"),
              createElementNode("ul", [
                createElementNode("li", [createTextNode("One")]),
                createElementNode("li")
              ])
            ])
          }
        };
      }
    };

    const html = sanitizeTaskNotesHtml("<p>ignored</p>");

    assert.strictEqual(html, "Lead <strong>Bold</strong><br><p>Block</p><ul><li>One</li></ul>");
  });

  it("extracts nested list text through the DOM parser path", () => {
    global.DOMParser = class MockDomParser {
      parseFromString() {
        return {
          body: {
            firstElementChild: createElementNode("div", [
              createElementNode("p", [createTextNode("Intro")]),
              createElementNode("ol", [
                createElementNode("li", [createTextNode("First")]),
                createElementNode("li", [
                  createTextNode("Second"),
                  createElementNode("ul", [
                    createElementNode("li", [createTextNode("Nested")])
                  ])
                ])
              ])
            ])
          }
        };
      }
    };

    const text = extractTaskNotesPlainText("<p>ignored</p>");

    assert.ok(text.includes("Intro"));
    assert.ok(text.includes("1. First"));
    assert.ok(text.includes("2. Second"));
    assert.ok(text.includes("- Nested"));
  });

  it("falls back to child-node text for unsupported elements and ignores non-elements", () => {
    global.DOMParser = class MockDomParser {
      parseFromString() {
        return {
          body: {
            firstElementChild: createElementNode("div", [
              { nodeType: 8, textContent: "ignore me" },
              createElementNode("span", [createTextNode("Loose text")])
            ])
          }
        };
      }
    };

    const text = extractTaskNotesPlainText("<p>ignored</p>");

    assert.strictEqual(text, "Loose text");
  });

  it("returns a no-op cleanup when notes fields are missing", () => {
    currentTaskNotesEditor = null;
    currentTaskNotesInput = null;

    const cleanup = initTaskNotesEditor();

    assert.doesNotThrow(() => cleanup());
  });

  it("does not prevent default for non-command toolbar interactions", () => {
    initTaskNotesEditor();
    const mouseDownEvent = { type: "mousedown", target: toolbar };

    toolbar.dispatchEvent(mouseDownEvent);

    assert.strictEqual(mouseDownEvent.defaultPrevented, false);
  });

  it("tracks editor selection changes from keyboard and mouse events", () => {
    initTaskNotesEditor();

    assert.doesNotThrow(() => taskNotesEditor.dispatchEvent({ type: "keyup" }));
    assert.doesNotThrow(() => taskNotesEditor.dispatchEvent({ type: "mouseup" }));
  });

  it("queues editor refocus after toolbar command clicks", () => {
    const originalQueueMicrotask = global.queueMicrotask;
    global.queueMicrotask = (callback) => callback();

    try {
      initTaskNotesEditor();
      assert.doesNotThrow(() => toolbar.dispatchEvent({ type: "click", target: boldButton }));
    } finally {
      global.queueMicrotask = originalQueueMicrotask;
    }
  });

  it("reuses the existing editor cleanup and tolerates redundant cleanup calls", () => {
    cleanupTaskNotesEditor();
    const cleanup = initTaskNotesEditor();
    const sameCleanup = initTaskNotesEditor();

    assert.strictEqual(sameCleanup, cleanup);
    assert.doesNotThrow(() => cleanupTaskNotesEditor());
    assert.doesNotThrow(() => cleanupTaskNotesEditor());
  });

  it("leaves inline formatting latched when the focused editor still has content", () => {
    activeCommands = new Set(["bold"]);
    initTaskNotesEditor();
    taskNotesEditor.innerHTML = "<p>Keep formatting</p>";

    taskNotesEditor.dispatchEvent({ type: "focus" });

    assert.deepStrictEqual(execCommandCalls, []);
  });

  it("initializes cleanly without a toolbar or transformer", () => {
    currentTaskNotesEditor = createMockElement();
    currentTaskNotesEditor.setAttribute("contenteditable", "true");
    currentTaskNotesInput = createMockElement({ tagName: "textarea" });
    global.window = {};

    const cleanup = initTaskNotesEditor();
    currentTaskNotesEditor.innerHTML = "<p>Plain</p>";
    currentTaskNotesEditor.dispatchEvent({ type: "input" });

    assert.strictEqual(currentTaskNotesInput.value, "<p>Plain</p>");
    assert.doesNotThrow(() => cleanup());
  });
});
