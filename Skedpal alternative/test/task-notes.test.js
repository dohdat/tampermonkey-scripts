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
    parentNode: null,
    previousElementSibling: null,
    innerHTML: "",
    textContent: "",
    value: "",
    focus() {
      element._focused = true;
    },
    appendChild(child) {
      if (!child) {return child;}
      child.parentNode = element;
      element.children.push(child);
      return child;
    },
    insertBefore(child, referenceNode) {
      if (!child) {return child;}
      child.parentNode = element;
      const index = element.children.indexOf(referenceNode);
      if (index === -1) {
        element.children.push(child);
      } else {
        element.children.splice(index, 0, child);
      }
      return child;
    },
    remove() {
      if (!element.parentNode?.children) {return;}
      const index = element.parentNode.children.indexOf(element);
      if (index !== -1) {
        element.parentNode.children.splice(index, 1);
      }
      element.parentNode = null;
    },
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
      if (selector === "button[data-command-id]") {
        return element.children.filter(
          (child) => child?.tagName === "BUTTON" && child?.dataset?.commandId
        );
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

let taskNotesEditor = null;
let taskNotesInput = null;
let toolbar = null;
let boldButton = null;
let currentTaskNotesEditor = taskNotesEditor;
let currentTaskNotesInput = taskNotesInput;

function mountTaskNotesEditor() {
  taskNotesEditor = createMockElement();
  taskNotesInput = createMockElement({ tagName: "textarea" });
  toolbar = createMockElement({ classNames: ["__toolbar"] });
  boldButton = createMockElement({ tagName: "button" });
  boldButton.setAttribute("data-command-id", "bold");
  toolbar.children = [boldButton];
  taskNotesEditor.previousElementSibling = toolbar;
  currentTaskNotesEditor = taskNotesEditor;
  currentTaskNotesInput = taskNotesInput;
}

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
  focusTaskNotesEditor,
  getTaskNotesEditorValue,
  hasTaskNotesContent,
  initTaskNotesEditor,
  resolveTaskNotesAutoListCommand,
  setTaskNotesEditorValue,
  sanitizeTaskNotesHtml
} = await import("../src/ui/tasks/task-notes.js");

describe("task notes", () => {
  beforeEach(() => {
    global.document = mockDocument;
    global.window = mockWindow;
    delete global.DOMParser;
    mountTaskNotesEditor();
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

  it("detects markdown-style list shortcuts", () => {
    assert.strictEqual(resolveTaskNotesAutoListCommand("-"), "insertunorderedlist");
    assert.strictEqual(resolveTaskNotesAutoListCommand("*"), "insertunorderedlist");
    assert.strictEqual(resolveTaskNotesAutoListCommand("1."), "insertorderedlist");
    assert.strictEqual(resolveTaskNotesAutoListCommand("1)"), "insertorderedlist");
    assert.strictEqual(resolveTaskNotesAutoListCommand("plain"), "");
  });

  it("turns a dash marker into a bulleted list on space", () => {
    const originalGetSelection = global.window.getSelection;
    const originalCreateElement = global.document.createElement;
    const originalCreateRange = global.document.createRange;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("-");
    paragraph.textContent = "-";
    paragraph.parentNode = taskNotesEditor;
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    let rangeCallCount = 0;
    const selection = {
      rangeCount: 1,
      isCollapsed: true,
      getRangeAt() {
        return {
          collapsed: true,
          startContainer: textNode,
          startOffset: 1
        };
      },
      removeAllRanges() {},
      addRange() {}
    };
    global.window.getSelection = () => selection;
    global.document.createElement = (tagName) => createMockElement({ tagName });
    global.document.createRange = () => {
      rangeCallCount += 1;
      if (rangeCallCount === 1) {
        return {
          selectNodeContents() {},
          setEnd() {},
          toString() {
            return "-";
          }
        };
      }
      return {
        selectNodeContents() {},
        collapse() {}
      };
    };

    try {
      initTaskNotesEditor();
      const keyDownEvent = { type: "keydown", key: " ", target: taskNotesEditor };

      taskNotesEditor.dispatchEvent(keyDownEvent);

      assert.strictEqual(keyDownEvent.defaultPrevented, true);
      assert.strictEqual(taskNotesEditor.children[0]?.tagName, "UL");
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.createElement = originalCreateElement;
      global.document.createRange = originalCreateRange;
    }
  });

  it("turns a root-level dash marker into a bulleted list on space", () => {
    const originalGetSelection = global.window.getSelection;
    const originalCreateElement = global.document.createElement;
    const originalCreateRange = global.document.createRange;
    taskNotesEditor.textContent = "-";
    let rangeCallCount = 0;
    const selection = {
      rangeCount: 1,
      isCollapsed: true,
      getRangeAt() {
        return {
          collapsed: true,
          startContainer: taskNotesEditor,
          startOffset: 1
        };
      },
      removeAllRanges() {},
      addRange() {}
    };
    global.window.getSelection = () => selection;
    global.document.createElement = (tagName) => createMockElement({ tagName });
    global.document.createRange = () => {
      rangeCallCount += 1;
      if (rangeCallCount === 1) {
        return {
          selectNodeContents() {},
          setEnd() {},
          toString() {
            return "-";
          }
        };
      }
      return {
        selectNodeContents() {},
        collapse() {}
      };
    };

    try {
      initTaskNotesEditor();
      const keyDownEvent = { type: "keydown", key: " ", target: taskNotesEditor };

      taskNotesEditor.dispatchEvent(keyDownEvent);

      assert.strictEqual(keyDownEvent.defaultPrevented, true);
      assert.strictEqual(taskNotesEditor.children[0]?.tagName, "UL");
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.createElement = originalCreateElement;
      global.document.createRange = originalCreateRange;
    }
  });

  it("falls back to focusing the new list item when selection range controls are unavailable", () => {
    const originalGetSelection = global.window.getSelection;
    const originalCreateElement = global.document.createElement;
    const originalCreateRange = global.document.createRange;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("-");
    paragraph.textContent = "-";
    paragraph.parentNode = taskNotesEditor;
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      rangeCount: 1,
      isCollapsed: true,
      getRangeAt() {
        return {
          collapsed: true,
          startContainer: textNode,
          startOffset: 1
        };
      }
    });
    global.document.createElement = (tagName) => createMockElement({ tagName });
    global.document.createRange = () => ({
      selectNodeContents() {},
      setEnd() {},
      toString() {
        return "-";
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keydown", key: " ", target: taskNotesEditor });

      assert.strictEqual(taskNotesEditor.children[0]?.children[0]?._focused, true);
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.createElement = originalCreateElement;
      global.document.createRange = originalCreateRange;
    }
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

  it("marks active toolbar formatting states on focus", () => {
    activeCommands = new Set(["bold"]);
    initTaskNotesEditor();
    taskNotesEditor.innerHTML = "<p>Keep formatting</p>";

    taskNotesEditor.dispatchEvent({ type: "focus" });

    assert.strictEqual(boldButton.classList.contains("active"), true);
    assert.strictEqual(boldButton.getAttribute("aria-pressed"), "true");
  });

  it("returns sanitized input content when the editor is unavailable", () => {
    currentTaskNotesEditor = null;
    currentTaskNotesInput.value = "Line one\nLine two";

    const sanitized = getTaskNotesEditorValue();

    assert.strictEqual(sanitized, "<p>Line one<br>Line two</p>");
  });

  it("focuses the mounted notes editor when present", () => {
    assert.strictEqual(focusTaskNotesEditor(), true);
  });

  it("returns false when focusing notes without a mounted editor", () => {
    currentTaskNotesEditor = null;

    assert.strictEqual(focusTaskNotesEditor(), false);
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

  it("falls back to setTimeout when queueMicrotask is unavailable for toolbar clicks", () => {
    const originalQueueMicrotask = global.queueMicrotask;
    const originalSetTimeout = global.setTimeout;
    let scheduled = false;
    global.queueMicrotask = undefined;
    global.setTimeout = (callback) => {
      scheduled = true;
      callback();
      return 0;
    };

    try {
      initTaskNotesEditor();
      assert.doesNotThrow(() => toolbar.dispatchEvent({ type: "click", target: boldButton }));
      assert.strictEqual(scheduled, true);
    } finally {
      global.queueMicrotask = originalQueueMicrotask;
      global.setTimeout = originalSetTimeout;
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
