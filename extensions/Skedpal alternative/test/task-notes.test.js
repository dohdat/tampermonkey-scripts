import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { domRefs, TASK_NOTES_TEXT_CACHE_MAX_CHARS, TASK_NOTES_TEXT_CACHE_MAX_ENTRIES } from "../src/ui/constants.js";
import { getTaskNotesInlineCommandState } from "../src/ui/tasks/task-notes-inline-state.js";
import {
  executeTaskNotesToolbarCommandById,
  resolveTaskNotesSelectionLinkHref,
  sanitizeTaskNotesHref
} from "../src/ui/tasks/task-notes-command-actions.js";
import {
  armTaskNotesCollapseSelectionFromClick,
  collapseTaskNotesSelectionFromMouseDown,
  consumeTaskNotesMouseDownState,
  hasExpandedTaskNotesSelection as hasExpandedTaskNotesMouseSelection,
  shouldCollapseTaskNotesSelectionFromClick,
  shouldPreserveTaskNotesSelectionOnMouseDown as shouldPreserveTaskNotesMouseSelection,
  syncTaskNotesSelectionPreserveState as syncTaskNotesMouseSelectionPreserveState
} from "../src/ui/tasks/task-notes-mousedown-state.js";
import { ensureTaskNotesToolbar, prepareTaskNotesEditorElement } from "../src/ui/tasks/task-notes-toolbar.js";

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
  function syncChildSiblings() {
    element.children.forEach((child, index) => {
      child.previousElementSibling = index > 0 ? element.children[index - 1] : null;
    });
  }
  const element = {
    tagName: tagName.toUpperCase(),
    dataset: {},
    classList: createMockClassList(classNames),
    children: [],
    parentNode: null,
    previousElementSibling: null,
    style: {},
    innerHTML: "",
    textContent: "",
    value: "",
    offsetWidth: 0,
    offsetHeight: 0,
    focus() {
      element._focused = true;
    },
    appendChild(child) {
      if (!child) {return child;}
      child.parentNode = element;
      element.children.push(child);
      syncChildSiblings();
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
      syncChildSiblings();
      return child;
    },
    insertAdjacentElement(position, child) {
      if (!child) {return child;}
      if (position === "beforebegin") {
        if (element.parentNode?.insertBefore) {
          element.parentNode.insertBefore(child, element);
        } else {
          child.parentNode = element.parentNode;
          element.previousElementSibling = child;
        }
      }
      return child;
    },
    remove() {
      if (!element.parentNode?.children) {return;}
      const index = element.parentNode.children.indexOf(element);
      if (index !== -1) {
        element.parentNode.children.splice(index, 1);
        element.parentNode.children.forEach((child, childIndex) => {
          child.previousElementSibling = childIndex > 0 ? element.parentNode.children[childIndex - 1] : null;
        });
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
    getBoundingClientRect() {
      if (element._rect) {return element._rect;}
      return {
        left: 0,
        top: 0,
        right: element.offsetWidth,
        bottom: element.offsetHeight,
        width: element.offsetWidth,
        height: element.offsetHeight
      };
    },
    contains(node) {
      let current = node || null;
      while (current) {
        if (current === element) {return true;}
        current = current.parentNode || null;
      }
      return false;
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
let taskNotesEditorWrap = null;
let headingButton = null;
let boldButton = null;
let linkButton = null;
let strikeButton = null;
let codeButton = null;
let checklistButton = null;
let currentTaskNotesEditor = taskNotesEditor;
let currentTaskNotesInput = taskNotesInput;

function findMockElementByTestId(root, testId) {
  const stack = Array.from(root?.children || []);
  while (stack.length) {
    const node = stack.shift();
    if (!node) {continue;}
    if (node?.dataset?.testSkedpal === testId) {return node;}
    stack.unshift(...Array.from(node.children || []));
  }
  return null;
}

function mountTaskNotesEditor() {
  taskNotesEditorWrap = createMockElement();
  taskNotesEditor = createMockElement();
  taskNotesInput = createMockElement({ tagName: "textarea" });
  toolbar = createMockElement({ classNames: ["__toolbar"] });
  taskNotesEditorWrap._rect = {
    left: 100,
    top: 200,
    right: 500,
    bottom: 420,
    width: 400,
    height: 220
  };
  toolbar.offsetWidth = 280;
  toolbar.offsetHeight = 40;
  toolbar._rect = {
    left: 100,
    top: 200,
    right: 380,
    bottom: 240,
    width: 280,
    height: 40
  };
  headingButton = createMockElement({ tagName: "button" });
  headingButton.setAttribute("data-command-id", "heading1");
  boldButton = createMockElement({ tagName: "button" });
  boldButton.setAttribute("data-command-id", "bold");
  linkButton = createMockElement({ tagName: "button" });
  linkButton.setAttribute("data-command-id", "link");
  strikeButton = createMockElement({ tagName: "button" });
  strikeButton.setAttribute("data-command-id", "strikethrough");
  codeButton = createMockElement({ tagName: "button" });
  codeButton.setAttribute("data-command-id", "codeblock");
  checklistButton = createMockElement({ tagName: "button" });
  checklistButton.setAttribute("data-command-id", "checklist");
  toolbar.appendChild(headingButton);
  toolbar.appendChild(boldButton);
  toolbar.appendChild(linkButton);
  toolbar.appendChild(strikeButton);
  toolbar.appendChild(codeButton);
  toolbar.appendChild(checklistButton);
  taskNotesEditorWrap.appendChild(toolbar);
  taskNotesEditorWrap.appendChild(taskNotesEditor);
  taskNotesEditorWrap.appendChild(taskNotesInput);
  currentTaskNotesEditor = taskNotesEditor;
  currentTaskNotesInput = taskNotesInput;
}

function createTextNode(textContent) {
  return {
    nodeType: 3,
    textContent
  };
}

function createElementNode(tagName, childNodes = [], attributes = {}) {
  const elementChildren = childNodes.filter((child) => child?.nodeType === 1);
  return {
    nodeType: 1,
    tagName,
    attributes,
    childNodes,
    children: elementChildren
    ,
    getAttribute(name) {
      return attributes[name] || null;
    }
  };
}

let execCommandCalls = [];
let activeCommands = new Set();
const documentListeners = new Map();
const windowListeners = new Map();

const mockDocument = {
  getElementById(id) {
    if (id === "task-notes-editor") {return currentTaskNotesEditor;}
    if (id === "task-notes") {return currentTaskNotesInput;}
    return null;
  },
  createElement(tagName) {
    return createMockElement({ tagName });
  },
  createElementNS(namespace, tagName) {
    return createMockElement({ tagName });
  },
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener(type, handler) {
    const handlers = documentListeners.get(type) || [];
    handlers.push(handler);
    documentListeners.set(type, handlers);
  },
  removeEventListener(type, handler) {
    const handlers = documentListeners.get(type) || [];
    documentListeners.set(type, handlers.filter((candidate) => candidate !== handler));
  },
  dispatchEvent(event) {
    const nextEvent = event || {};
    nextEvent.currentTarget = mockDocument;
    const handlers = documentListeners.get(nextEvent.type) || [];
    handlers.slice().forEach((handler) => handler(nextEvent));
    return true;
  },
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
  prompt: () => null,
  addEventListener(type, handler) {
    const handlers = windowListeners.get(type) || [];
    handlers.push(handler);
    windowListeners.set(type, handlers);
  },
  removeEventListener(type, handler) {
    const handlers = windowListeners.get(type) || [];
    windowListeners.set(type, handlers.filter((candidate) => candidate !== handler));
  },
  dispatchEvent(event) {
    const nextEvent = event || {};
    const handlers = windowListeners.get(nextEvent.type) || [];
    handlers.slice().forEach((handler) => handler(nextEvent));
    return true;
  }
};

global.document = mockDocument;
global.window = mockWindow;

const {
  cleanupTaskNotesEditor,
  extractTaskNotesPlainText,
  focusTaskNotesEditor,
  getTaskNotesEditorValue,
  hasTaskNotesContent,
  initTaskNotesEditor,
  resetTaskNotesLatchedInlineTypingState,
  resolveTaskNotesAutoListCommand,
  renderTaskNotesHtml,
  setTaskNotesEditorValue,
  sanitizeTaskNotesHtml
} = await import("../src/ui/tasks/task-notes.js");
const {
  renderTaskNotesCheckboxes,
  toggleTaskNotesCheckboxAtIndex
} = await import("../src/ui/tasks/task-notes-checkboxes.js");
const {
  buildTaskNotesEditorJsDataFromHtml,
  extractTaskNotesEditorJsText,
  isTaskNotesEditorJsValue,
  normalizeTaskNotesEditorJsData,
  parseTaskNotesEditorJsData,
  renderTaskNotesEditorJsHtml,
  serializeTaskNotesEditorJsData
} = await import("../src/ui/tasks/task-notes-editorjs-data.js");
const {
  mountTaskNotesEditorJsWithLoader
} = await import("../src/ui/tasks/task-notes-editorjs.js");

describe("task notes", () => {
  beforeEach(() => {
    global.document = mockDocument;
    global.window = mockWindow;
    delete global.DOMParser;
    mountTaskNotesEditor();
    execCommandCalls = [];
    activeCommands = new Set();
    documentListeners.clear();
    windowListeners.clear();
    domRefs.taskNotesEditor = null;
    domRefs.taskNotesInput = null;
    consumeTaskNotesMouseDownState();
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

  it("keeps strikeout formatting when notes are already html", () => {
    const html = sanitizeTaskNotesHtml("<p>Keep <s>this</s> text</p>");
    assert.strictEqual(html, "<p>Keep <s>this</s> text</p>");
  });

  it("keeps headings, links, and code blocks when notes are already html", () => {
    const html = sanitizeTaskNotesHtml(
      "<h1>Title</h1><p><a href=\"https://example.com\">Link</a></p><pre><code>const x = 1;</code></pre>"
    );
    assert.strictEqual(
      html,
      "<h1>Title</h1><p><a href=\"https://example.com\">Link</a></p><pre><code>const x = 1;</code></pre>"
    );
  });

  it("turns raw note urls into safe links through the DOM sanitizer path", () => {
    global.DOMParser = class MockDomParser {
      parseFromString() {
        return {
          body: {
            firstElementChild: createElementNode("div", [
              createElementNode("p", [
                createTextNode("Open https://app.slack.com/client/T123/C456.")
              ]),
              createElementNode("p", [
                createTextNode("Then read example.com/docs")
              ])
            ])
          }
        };
      }
    };

    const html = sanitizeTaskNotesHtml("ignored");

    assert.strictEqual(
      html,
      "<p>Open <a href=\"https://app.slack.com/client/T123/C456\" target=\"_blank\" rel=\"noopener noreferrer\">https://app.slack.com/client/T123/C456</a>.</p><p>Then read <a href=\"https://example.com/docs\" target=\"_blank\" rel=\"noopener noreferrer\">example.com/docs</a></p>"
    );
  });

  it("does not relink existing anchors or code block urls", () => {
    global.DOMParser = class MockDomParser {
      parseFromString() {
        return {
          body: {
            firstElementChild: createElementNode("div", [
              createElementNode("p", [
                createElementNode("a", [
                  createTextNode("https://example.com")
                ], { href: "https://example.com" })
              ]),
              createElementNode("pre", [
                createElementNode("code", [
                  createTextNode("curl https://api.example.com")
                ])
              ])
            ])
          }
        };
      }
    };

    const html = sanitizeTaskNotesHtml("ignored");

    assert.strictEqual(
      html,
      "<p><a href=\"https://example.com\" target=\"_blank\" rel=\"noopener noreferrer\">https://example.com</a></p><pre><code>curl https://api.example.com</code></pre>"
    );
  });

  it("renders and extracts Editor.js task notes data", () => {
    const value = JSON.stringify({
      blocks: [
        { type: "header", data: { text: "Plan", level: 2 } },
        { type: "paragraph", data: { text: "Line <b>one</b>" } },
        { type: "code", data: { code: "const value = 1 < 2;" } },
        {
          type: "list",
          data: {
            style: "checklist",
            items: [{ content: "Done", meta: { checked: true }, items: [] }]
          }
        }
      ]
    });

    assert.strictEqual(
      renderTaskNotesEditorJsHtml(value),
      "<h2>Plan</h2><p>Line <b>one</b></p><pre><code>const value = 1 &lt; 2;</code></pre><ul><li>[x] Done</li></ul>"
    );
    assert.ok(extractTaskNotesEditorJsText(value).includes("Plan"));
    assert.ok(extractTaskNotesEditorJsText(value).includes("const value = 1 < 2;"));
    assert.ok(extractTaskNotesPlainText(value).includes("[x] Done"));
    assert.ok(sanitizeTaskNotesHtml(value).includes("<h2>Plan</h2>"));
  });

  it("preserves all saved heading levels when reopening task notes", () => {
    const headings = ["Summary", "Plan", "Details"];
    const blocks = headings.map((text, index) => ({ type: "header", data: { text, level: index + 1 } }));
    const html = "<h1>Summary</h1><h2>Plan</h2><h3>Details</h3>";
    assert.strictEqual(extractTaskNotesPlainText(html), headings.join("\n"));
    global.DOMParser = class MockDomParser {
      parseFromString(source) {
        assert.strictEqual(source, `<div>${html}</div>`);
        const nodes = headings.map((text, index) => createElementNode(`h${index + 1}`, [createTextNode(text)]));
        return { body: { firstElementChild: createElementNode("div", nodes) } };
      }
    };
    const rendered = renderTaskNotesHtml(JSON.stringify({ blocks }));
    assert.strictEqual(rendered, html);
    assert.deepStrictEqual(buildTaskNotesEditorJsDataFromHtml(rendered).blocks, blocks);
    assert.strictEqual(extractTaskNotesPlainText(rendered), headings.join("\n\n"));
  });

  it("preserves blank paragraphs and soft breaks inside saved notes", () => {
    const paragraph = (text) => ({ type: "paragraph", data: { text } });
    const blocks = ["First question", "", "<br>", "Second question<br><br><br>More detail"].map(paragraph);
    const value = serializeTaskNotesEditorJsData({
      blocks: [paragraph(" "), ...blocks, paragraph("<br>")]
    });
    assert.deepStrictEqual(parseTaskNotesEditorJsData(value).blocks, blocks);
    assert.strictEqual(serializeTaskNotesEditorJsData({ blocks: [paragraph(""), paragraph("<br>&nbsp;")] }), "");

    const html = "<p>First question</p><p><br></p><p><br></p><p>Second question<br><br><br>More detail</p>";
    const nodes = [
      createElementNode("p", [createTextNode("First question")]),
      createElementNode("p", [createElementNode("br")]),
      createElementNode("p", [createElementNode("br")]),
      createElementNode("p", [
        createTextNode("Second question"), createElementNode("br"), createElementNode("br"),
        createElementNode("br"), createTextNode("More detail")
      ])
    ];
    nodes[1].innerHTML = "<br>";
    nodes[2].innerHTML = "<br>";
    nodes[3].innerHTML = blocks[3].data.text;
    global.DOMParser = class MockDomParser {
      parseFromString(source) {
        assert.strictEqual(source, `<div>${html}</div>`);
        return { body: { firstElementChild: createElementNode("div", nodes) } };
      }
    };
    assert.strictEqual(renderTaskNotesHtml(value), html);
    assert.deepStrictEqual(buildTaskNotesEditorJsDataFromHtml(html).blocks, [
      blocks[0], paragraph("<br>"), blocks[2], blocks[3]
    ]);
  });

  it("round trips Quotes and Callouts through the Notes renderer with formatted text", () => {
    const blocks = [
      { type: "quote", data: { text: "<em>Quoted text</em>" } },
      { type: "callout", data: { text: "Remember<br><u>the next step</u>" } }
    ];
    const html = "<blockquote><em>Quoted text</em></blockquote><aside>Remember<br><u>the next step</u></aside>";
    const saved = serializeTaskNotesEditorJsData({ blocks });
    assert.deepEqual(parseTaskNotesEditorJsData(saved).blocks, blocks);
    assert.equal(renderTaskNotesEditorJsHtml(saved), html);
    assert.equal(extractTaskNotesEditorJsText(saved), "Quoted text\n\nRemember\nthe next step");

    const quote = createElementNode("blockquote", [createElementNode("em", [createTextNode("Quoted text")])]);
    quote.innerHTML = blocks[0].data.text;
    const callout = createElementNode("aside", [
      createTextNode("Remember"), createElementNode("br"), createElementNode("u", [createTextNode("the next step")])
    ]);
    callout.innerHTML = blocks[1].data.text;
    global.DOMParser = class {
      parseFromString(source) {
        assert.equal(source, `<div>${html}</div>`);
        return { body: { firstElementChild: createElementNode("div", [quote, callout]) } };
      }
    };
    assert.equal(renderTaskNotesHtml(saved), html);
    assert.deepEqual(buildTaskNotesEditorJsDataFromHtml(html).blocks, blocks);
  });

  it("renders editable and read-only Quote and Callout tools", async () => {
    const { TaskNotesQuoteTool, TaskNotesCalloutTool } = await import("../src/ui/tasks/task-notes-text-block.js");
    for (const [Tool, type, tag] of [
      [TaskNotesQuoteTool, "quote", "blockquote"],
      [TaskNotesCalloutTool, "callout", "aside"]
    ]) {
      assert.deepEqual(Tool.pasteConfig.tags, [tag.toUpperCase()]);
      const tool = new Tool({ data: { text: "<b>Formatted</b>" } });
      const element = tool.render();
      assert.equal(element.tagName.toLowerCase(), tag);
      assert.equal(element.contentEditable, "true");
      assert.equal(element.getAttribute("data-test-skedpal"), `task-notes-${type}-block`);
      assert.equal(element.innerHTML, "<b>Formatted</b>");
      tool.onPaste({ detail: { data: { innerHTML: "<u>Pasted</u>" } } });
      element.textContent = "Pasted";
      assert.deepEqual(tool.save(element), { text: "<u>Pasted</u>" });
      element.textContent = "";
      assert.deepEqual(tool.save(element), { text: "" });

      const preview = new Tool({ data: { text: "Preview" }, readOnly: true }).render();
      assert.equal(preview.innerHTML, "Preview");
      assert.equal(preview.getAttribute("data-placeholder"), null);
    }
  });

  it("converts sanitized html notes into Editor.js blocks", () => {
    global.DOMParser = class MockDomParser {
      parseFromString() {
        return {
          body: {
            firstElementChild: createElementNode("div", [
              createElementNode("h1", [createTextNode("Title")]),
              createElementNode("p", [createTextNode("Paragraph")]),
              createElementNode("pre", [createTextNode("const value = 1;")]),
              createElementNode("ul", [
                createElementNode("li", [createTextNode("One")]),
                createElementNode("li", [createTextNode("Two")])
              ])
            ])
          }
        };
      }
    };

    const data = buildTaskNotesEditorJsDataFromHtml("<h1>Title</h1><p>Paragraph</p><ul><li>One</li><li>Two</li></ul>");
    const serialized = serializeTaskNotesEditorJsData(data);
    const parsed = JSON.parse(serialized);

    assert.strictEqual(parsed.schema, "skedpal-editorjs-notes-v1");
    assert.strictEqual(parsed.blocks[0].type, "header");
    assert.strictEqual(parsed.blocks[1].data.text, "Paragraph");
    assert.strictEqual(parsed.blocks[2].type, "code");
    assert.strictEqual(parsed.blocks[2].data.code, "const value = 1;");
    assert.strictEqual(parsed.blocks[3].data.items.length, 2);
  });

  it("converts legacy checkbox list markers into Editor.js checklist data", () => {
    global.DOMParser = class MockDomParser {
      parseFromString() {
        return {
          body: {
            firstElementChild: createElementNode("div", [
              createElementNode("ul", [
                createElementNode("li", [createTextNode("[ ] Testing notes")]),
                createElementNode("li", [createTextNode("[x] Done")]),
                createElementNode("li", [createTextNode("[-] Missed")])
              ])
            ])
          }
        };
      }
    };

    const data = buildTaskNotesEditorJsDataFromHtml("<ul><li>[ ] Testing notes</li><li>[x] Done</li><li>[-] Missed</li></ul>");

    assert.strictEqual(data.blocks[0].data.style, "checklist");
    assert.strictEqual(data.blocks[0].data.items[0].content, "Testing notes");
    assert.deepStrictEqual(data.blocks[0].data.items[0].meta, { checked: false });
    assert.strictEqual(data.blocks[0].data.items[1].content, "Done");
    assert.deepStrictEqual(data.blocks[0].data.items[1].meta, { checked: true });
    assert.deepStrictEqual(data.blocks[0].data.items[2].meta, { checked: false, failed: true });
    const saved = serializeTaskNotesEditorJsData(data);
    assert.deepStrictEqual(buildTaskNotesEditorJsDataFromHtml(saved).blocks, data.blocks);
    assert.match(renderTaskNotesEditorJsHtml(saved), /<li>\[-\] Missed<\/li>/u);
    assert.match(extractTaskNotesEditorJsText(saved), /- \[-\] Missed/u);
  });

  it("repairs saved Editor.js lists that contain literal checkbox markers", () => {
    const data = normalizeTaskNotesEditorJsData({
      blocks: [{
        type: "list",
        data: {
          style: "unordered",
          items: [
            "[ ] Testing notes",
            { content: "[x] Done", meta: {}, items: [] }
          ]
        }
      }]
    });

    assert.strictEqual(data.blocks[0].data.style, "checklist");
    assert.strictEqual(data.blocks[0].data.items[0].content, "Testing notes");
    assert.deepStrictEqual(data.blocks[0].data.items[0].meta, { checked: false });
    assert.strictEqual(data.blocks[0].data.items[1].content, "Done");
    assert.deepStrictEqual(data.blocks[0].data.items[1].meta, { checked: true });
  });

  it("converts text-only and nested html notes into Editor.js blocks", () => {
    let parseCount = 0;
    global.DOMParser = class MockDomParser {
      parseFromString() {
        parseCount += 1;
        if (parseCount === 1) {
          return {
            body: {
              firstElementChild: {
                children: [],
                textContent: "Loose body text"
              }
            }
          };
        }
        return {
          body: {
            firstElementChild: createElementNode("div", [
              createElementNode("h2", [
                createElementNode("span", [createTextNode("Nested title")])
              ]),
              createElementNode("ol", [
                createElementNode("li", [createTextNode("First")])
              ])
            ])
          }
        };
      }
    };

    const textOnly = buildTaskNotesEditorJsDataFromHtml("Loose body text");
    const nested = buildTaskNotesEditorJsDataFromHtml("<h2><span>Nested title</span></h2><ol><li>First</li></ol>");

    assert.strictEqual(textOnly.blocks[0].data.text, "Loose body text");
    assert.strictEqual(nested.blocks[0].data.text, "Nested title");
    assert.strictEqual(nested.blocks[1].data.style, "ordered");
  });

  it("normalizes invalid and fallback Editor.js note data", () => {
    assert.strictEqual(parseTaskNotesEditorJsData("{bad json"), null);
    assert.strictEqual(parseTaskNotesEditorJsData("plain"), null);
    assert.strictEqual(isTaskNotesEditorJsValue({ blocks: [] }), true);
    assert.strictEqual(renderTaskNotesEditorJsHtml("plain"), "");
    assert.strictEqual(extractTaskNotesEditorJsText("plain"), "");
    assert.strictEqual(serializeTaskNotesEditorJsData({ blocks: [] }), "");

    const normalized = normalizeTaskNotesEditorJsData({
      blocks: [
        null,
        { type: "header", data: { text: "Default level" } },
        { type: "header", data: { text: "Deep", level: 99 } },
        { type: "code", data: { code: "console.log('ok')" } },
        { type: "list", data: { style: "bad", items: ["Loose item"] } },
        { type: "list", data: { style: "unordered", items: { bad: true } } },
        {
          type: "list",
          data: {
            style: "unordered",
            items: [{ content: "Object item", meta: "bad", items: [{ content: "", items: [] }] }]
          }
        },
        { type: "unknown", data: { text: "Fallback paragraph" } },
        { type: "paragraph", data: { text: "" } }
      ]
    });
    const noBlocks = normalizeTaskNotesEditorJsData({ blocks: "bad" });

    assert.strictEqual(normalized.blocks[0].data.level, 2);
    assert.strictEqual(normalized.blocks[1].data.level, 6);
    assert.strictEqual(normalized.blocks[2].type, "code");
    assert.strictEqual(normalized.blocks[2].data.code, "console.log('ok')");
    assert.strictEqual(normalized.blocks[3].data.style, "unordered");
    assert.strictEqual(normalized.blocks[3].data.items[0].content, "Loose item");
    assert.strictEqual(normalized.blocks[4].data.items[0].meta.constructor, Object);
    assert.strictEqual(normalized.blocks[5].type, "paragraph");
    assert.strictEqual(normalized.blocks.length, 6);
    assert.deepStrictEqual(noBlocks.blocks, []);
  });

  it("builds Editor.js notes data without DOMParser and from existing data", () => {
    delete global.DOMParser;
    const fallback = buildTaskNotesEditorJsDataFromHtml("Raw <value>");
    const existing = buildTaskNotesEditorJsDataFromHtml(JSON.stringify({
      blocks: [{ type: "paragraph", data: { text: "Existing" } }]
    }));

    assert.strictEqual(fallback.blocks[0].data.text, "Raw &lt;value&gt;");
    assert.strictEqual(existing.blocks[0].data.text, "Existing");
  });

  it("builds Editor.js notes data from DOMParser body fallbacks", () => {
    global.DOMParser = class MockDomParser {
      parseFromString() {
        return {
          body: {
            firstElementChild: null,
            children: [
              createElementNode("p", [createTextNode("Body child")])
            ],
            textContent: "Body child"
          }
        };
      }
    };

    const data = buildTaskNotesEditorJsDataFromHtml("<p>Body child</p>");

    assert.strictEqual(data.blocks[0].data.text, "Body child");
  });

  it("builds Editor.js notes from mixed DOM element content paths", () => {
    let removedNestedList = false;
    const nestedList = createElementNode("ul", [
      createElementNode("li", [createTextNode("Nested child")])
    ]);
    const listItem = {
      nodeType: 1,
      tagName: "li",
      children: [nestedList],
      childNodes: [createTextNode("Parent"), nestedList],
      cloneNode() {
        return {
          innerHTML: "Parent",
          querySelectorAll() {
            return [{
              remove() {
                removedNestedList = true;
              }
            }];
          }
        };
      }
    };
    global.DOMParser = class MockDomParser {
      parseFromString() {
        return {
          body: {
            firstElementChild: {
              children: [
                { tagName: "h3", innerHTML: "Inner <b>html</b>", children: [], childNodes: [] },
                { tagName: "p", textContent: "Text only", children: [], childNodes: [] },
                { tagName: "ul", children: [{ tagName: "span" }, listItem], childNodes: [] }
              ],
              textContent: "mixed"
            }
          }
        };
      }
    };

    const data = buildTaskNotesEditorJsDataFromHtml("<h3>Inner</h3><p>Text</p><ul><li>Parent</li></ul>");

    assert.strictEqual(data.blocks[0].data.text, "Inner <b>html</b>");
    assert.strictEqual(data.blocks[1].data.text, "Text only");
    assert.strictEqual(data.blocks[2].data.items[0].content, "Parent");
    assert.strictEqual(data.blocks[2].data.items[0].items[0].content, "Nested child");
    assert.strictEqual(removedNestedList, true);
  });

  it("renders nested and unchecked Editor.js lists", () => {
    const value = JSON.stringify({
      blocks: [
        {
          type: "list",
          data: {
            style: "checklist",
            items: [
              {
                content: "Parent",
                meta: { checked: false },
                items: [{ content: "Child <b>item</b>", meta: { checked: true }, items: [] }]
              }
            ]
          }
        },
        {
          type: "list",
          data: {
            style: "ordered",
            items: [{ content: "Numbered", meta: {}, items: [] }]
          }
        }
      ]
    });

    assert.strictEqual(
      renderTaskNotesEditorJsHtml(value),
      "<ul><li>[ ] Parent<ul><li>[x] Child <b>item</b></li></ul></li></ul><ol><li>Numbered</li></ol>"
    );
    assert.ok(extractTaskNotesEditorJsText(value).includes("- [ ] Parent"));
    assert.ok(extractTaskNotesEditorJsText(value).includes("1. Numbered"));
  });

  it("extracts paragraph Editor.js notes with line breaks and empty fallbacks", () => {
    const value = JSON.stringify({
      blocks: [
        { type: "paragraph", data: { text: "First<br>Second" } },
        { type: "paragraph", data: {} }
      ]
    });

    assert.strictEqual(extractTaskNotesEditorJsText(value), "First\nSecond");
  });

  it("mounts Editor.js notes with injected browser modules and debounced save", async () => {
    const originalElement = global.Element;
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    class FakeBrowserElement {
      constructor() {
        this.listeners = new Map();
      }
      addEventListener(type, handler, capture) {
        this.listeners.set(capture ? `${type}:capture` : type, handler);
      }
      removeEventListener(type, handler, capture) {
        const key = capture ? `${type}:capture` : type;
        if (this.listeners.get(key) === handler) {
          this.listeners.delete(key);
        }
      }
      dispatchEvent(event) {
        this.listeners.get(`${event.type}:capture`)?.(event);
        this.listeners.get(event.type)?.(event);
      }
    }
    const holder = new FakeBrowserElement();
    holder.dataset = {};
    const task = { id: "task-editorjs", notes: "<p>Initial</p>" };
    let savedNotes = "";
    let previewNotes = "";
    let checklistTitleEnabled = null;
    let timer = null;
    let clearCount = 0;
    let destroyed = false;
    let renderedData = null;
    const editorConfigs = [];
    let editorConfig = null;
    class FakeEditor {
      constructor(config) {
        editorConfig = config;
        editorConfigs.push(config);
        config.onReady();
      }
      async save() {
        return {
          version: "test",
          blocks: [{ type: "paragraph", data: { text: "Saved" } }]
        };
      }
      async render(data) {
        renderedData = data;
      }
      destroy() {
        destroyed = true;
      }
    }
    class FakeHeader {
      static get toolbox() {
        return { icon: "<svg></svg>", title: "Heading" };
      }

      static get conversionConfig() {
        return { export: "text" };
      }
      constructor(api) {
        this.api = api;
        this.heading = { isConnected: true };
      }
      setLevel(level) {
        this.heading = { level, isConnected: true };
      }
      render() {
        return this.heading;
      }
    }
    class FakeList {
      static get conversionConfig() {
        return { export: "items" };
      }
      renderSettings() {
        return [
          { label: "Unordered" },
          { label: "Ordered" },
          { label: "Checklist" },
          ...(this.listStyle === "ordered" ? [{ type: "separator" }] : []),
          { label: "Start with" },
          { label: "Counter type" },
          { label: "Convert to" },
          { label: "Move up" },
          { label: "Delete" },
          { label: "Move down" }
        ];
      }
    }
    class FakeCode {
      static get conversionConfig() {
        return { export: "code" };
      }
    }
    global.Element = FakeBrowserElement;
    global.setTimeout = (handler, delay) => {
      timer = { handler, delay };
      return timer;
    };
    global.clearTimeout = () => {
      clearCount += 1;
      timer = null;
    };

    try {
      const cleanup = mountTaskNotesEditorJsWithLoader({
        holder,
        task,
        initialHtml: "<p>Initial</p>",
        onNotesChange: (notes) => {
          previewNotes = notes;
        },
        onChecklistTitleChange: async (checked) => {
          checklistTitleEnabled = checked;
          task.checklistTitleEnabled = checked;
          task.checklistTitleOptOut = !checked;
        },
        onSave: async (notes) => {
          savedNotes = notes;
        }
      }, async () => ({ EditorJS: FakeEditor, Header: FakeHeader, EditorjsList: FakeList, Code: FakeCode }));
      await Promise.resolve();

      assert.strictEqual(holder.dataset.editorState, "ready");
      assert.strictEqual(editorConfig.placeholder, "");
      assert.strictEqual(editorConfig.i18n.messages.ui.popover.Filter, "Find an action");
      assert.strictEqual(editorConfig.i18n.messages.blockTunes.delete.Delete, "Delete block");
      assert.deepEqual(editorConfig.tunes, ["duplicate", "moveUp", "moveDown", "delete"]);
      const DeleteTune = editorConfig.tools.delete.class;
      let deletes = 0;
      let blockCount = 2;
      let insertedBlock;
      const deleteAction = new DeleteTune({
        config: { onBlockDelete() {} },
        api: {
          i18n: { t: (key) => editorConfig.i18n.messages.blockTunes.delete[key] },
          blocks: {
            delete: () => { deletes += 1; },
            getBlocksCount: () => blockCount,
            insert: (...args) => { insertedBlock = args; }
          }
        }
      }).render();
      assert.strictEqual(DeleteTune.isTune, true);
      assert.strictEqual(deleteAction.title, "Delete block");
      assert.strictEqual(deleteAction.confirmation, undefined);
      assert.strictEqual(deleteAction.closeOnActivate, true);
      deleteAction.onActivate();
      assert.strictEqual(deletes, 1);
      blockCount = 1;
      deleteAction.onActivate();
      assert.strictEqual(deletes, 1);
      assert.deepEqual(insertedBlock, [
        "list", { style: "checklist", meta: {}, items: [{ content: "", meta: { checked: false }, items: [] }] },
        undefined, 0, true, true
      ]);
      assert.deepStrictEqual(editorConfig.inlineToolbar, ["convertTo", "link", "bold", "italic", "underline", "strikethrough", "clear-formatting"]);
      assert.deepStrictEqual(editorConfig.tools.header.inlineToolbar, editorConfig.inlineToolbar.slice(1));
      assert.deepStrictEqual(editorConfig.tools.list.inlineToolbar, editorConfig.inlineToolbar.slice(1));
      assert.equal(editorConfig.tools.quote.class.toolbox.title, "Quote");
      assert.equal(editorConfig.tools.callout.class.toolbox.title, "Callout");
      const header = editorConfig.tools.header;
      assert.equal(header.config.defaultLevel, 2);
      assert.deepStrictEqual(header.class.toolbox.map(({ title, data }) => [title, data.level]), [
        ["Heading 1", 1], ["Heading 2", 2], ["Heading 3", 3]
      ]);
      assert.match(header.class.toolbox[2].icon, /data-notes-heading-level="3"/);
      assert.deepStrictEqual(editorConfig.tools.header.class.conversionConfig, { export: "text" });
      const openedHeadingLevels = [];
      const headerTool = new editorConfig.tools.header.class({
        toolbar: { open: () => openedHeadingLevels.push(headerTool.render().level) }
      });
      for (const level of editorConfig.tools.header.config.levels) {
        headerTool.setLevel(level);
        assert.strictEqual(openedHeadingLevels.length, level - 1);
        await Promise.resolve();
        assert.strictEqual(openedHeadingLevels.at(-1), level);
      }
      headerTool.setLevel(1);
      headerTool.render().isConnected = false;
      await Promise.resolve();
      assert.deepStrictEqual(openedHeadingLevels, [1, 2, 3]);
      assert.deepStrictEqual(editorConfig.tools.list.class.conversionConfig, { export: "items" });
      assert.strictEqual(editorConfig.tools.code.class.conversionConfig, undefined);
      assert.strictEqual(editorConfig.tools.table, undefined);
      const listTool = new editorConfig.tools.list.class();
      listTool.listStyle = "ordered";
      assert.deepStrictEqual(
        listTool.renderSettings().map((setting) => setting.label),
        ["Convert to", "Move up", "Delete", "Move down"]
      );
      listTool.listStyle = "checklist";
      const checklistSettings = listTool.renderSettings();
      assert.deepStrictEqual(
        checklistSettings.map((setting) => setting.label),
        ["Convert to", "Shown in title", "Move up", "Delete", "Move down"]
      );
      assert.strictEqual(checklistSettings[1].name, "task-notes-checklist-title");
      assert.match(checklistSettings[1].icon, /data-test-skedpal="task-notes-checklist-title-icon"/);
      assert.doesNotMatch(checklistSettings[1].icon, /<circle/);
      assert.strictEqual(checklistSettings[1].isActive(), true);
      assert.strictEqual(checklistSettings[1].toggle, true);
      await checklistSettings[1].onActivate();
      assert.strictEqual(checklistTitleEnabled, false);
      assert.strictEqual(checklistSettings[1].isActive(), false);
      const refreshedListTool = new editorConfig.tools.list.class();
      refreshedListTool.listStyle = "checklist";
      assert.strictEqual(refreshedListTool.renderSettings()[1].label, "Show in title");
      assert.strictEqual(editorConfig.tools.strikethrough.class.isInline, true);
      assert.deepStrictEqual(editorConfig.tools.strikethrough.class.sanitize, {
        s: {},
        strike: {},
        del: {}
      });
      const strikeButton = new editorConfig.tools.strikethrough.class().render();
      assert.strictEqual(strikeButton.hint.title, "Strikethrough");
      assert.ok(
        strikeButton.icon.includes('data-test-skedpal="task-notes-strikethrough-icon"')
      );
      const UnderlineTool = editorConfig.tools.underline.class;
      assert.strictEqual(UnderlineTool.isInline, true);
      assert.deepStrictEqual(UnderlineTool.sanitize, { u: {} });
      const underlineButton = new UnderlineTool().render();
      assert.strictEqual(underlineButton.hint.title, "Underline");
      assert.ok(underlineButton.icon.includes('data-test-skedpal="task-notes-underline-icon"'));
      for (const { icon } of [strikeButton, underlineButton]) {
        assert.match(icon, /^<svg\b/);
        assert.match(icon, /viewBox="0 0 24 24"/);
        assert.match(icon, /stroke="currentColor" stroke-width="2"/);
      }
      let propagationStopped = false;
      let defaultPrevented = false;
      [
        { type: "pointerdown" },
        { type: "mousedown" },
        { type: "mouseup" },
        { type: "click" },
        { type: "dblclick" },
        { type: "keydown", key: "/", ctrlKey: false },
        { type: "keydown", key: "a", ctrlKey: true },
        { type: "keydown", key: "a", metaKey: true },
        { type: "keydown", key: "a", ctrlKey: true, shiftKey: true }
      ].forEach((eventInit) => {
        propagationStopped = false;
        defaultPrevented = false;
        holder.dispatchEvent({
          ...eventInit,
          stopPropagation() {
            propagationStopped = true;
          },
          preventDefault() {
            defaultPrevented = true;
          }
        });
        assert.strictEqual(propagationStopped, eventInit.type !== "mouseup");
        assert.strictEqual(defaultPrevented, false);
      });
      editorConfig.onChange();
      const firstTimer = timer;
      editorConfig.onChange();
      assert.strictEqual(holder.dataset.editorState, "dirty");
      assert.strictEqual(timer.delay, 650);
      assert.notStrictEqual(timer, firstTimer);
      assert.strictEqual(clearCount, 1);
      for (let index = 0; index < 4; index += 1) {
        await Promise.resolve();
      }
      assert.ok(previewNotes.includes("Saved"));
      assert.strictEqual(savedNotes, "");
      timer.handler();
      for (let index = 0; index < 4; index += 1) {
        await Promise.resolve();
      }

      assert.ok(savedNotes.includes("Saved"));
      assert.strictEqual(task.notes, savedNotes);
      assert.strictEqual(holder.dataset.editorState, "saved");
      assert.strictEqual(await cleanup.getNotesText(), "Saved");
      editorConfig.onChange();
      await cleanup.flushPendingChanges();
      assert.strictEqual(holder.dataset.editorState, "saved");
      await cleanup.clearNotes();
      assert.deepEqual(renderedData.blocks, [{
        type: "list",
        data: { style: "checklist", meta: {}, items: [{ content: "", meta: { checked: false }, items: [] }] }
      }]);
      assert.strictEqual(savedNotes, "");
      assert.strictEqual(task.notes, "");
      assert.strictEqual(holder.dataset.notesEmpty, "true");
      assert.strictEqual(holder.dataset.editorState, "saved");
      editorConfig.onChange();
      await cleanup();
      assert.strictEqual(destroyed, true);
      assert.strictEqual(clearCount, 3);
      ["pointerdown", "mousedown", "mouseup", "click", "dblclick", "keydown", "keydown:capture"].forEach((eventType) => {
        assert.strictEqual(holder.listeners.has(eventType), false);
      });

      const emptyCleanup = mountTaskNotesEditorJsWithLoader({
        holder,
        task: { id: "empty-editorjs", notes: "" },
        initialHtml: "",
        onSave: async () => {}
      }, async () => ({ EditorJS: FakeEditor, Header: class {}, EditorjsList: class {}, Code: class FakeCode {} }));
      await Promise.resolve();
      assert.strictEqual(editorConfigs.at(-1)?.placeholder, "Add notes...");
      assert.deepEqual(editorConfigs.at(-1)?.data.blocks, renderedData.blocks);
      emptyCleanup();
    } finally {
      global.Element = originalElement;
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });

  it("duplicates the block that opened the Notes menu and saves the copy immediately", async () => {
    const { TaskNotesDuplicateTune } = await import("../src/ui/tasks/task-notes-duplicate.js");
    const source = { level: 2, text: "<b>Heading</b>" };
    const original = { id: "source", holder: { isConnected: true }, save: async () => ({ tool: "header", data: source }) };
    const copy = { id: "copy" };
    const calls = [];
    const tune = new TaskNotesDuplicateTune({
      block: original,
      api: {
        blocks: {
          getBlockIndex(id) { assert.equal(id, "source"); return 2; },
          insert(...args) { calls.push(args); return copy; }
        },
        caret: { setToBlock: (...args) => calls.push(args) }
      },
      config: { onBlockDuplicate: () => calls.push("save") }
    }).render();
    assert.equal(TaskNotesDuplicateTune.isTune, true);
    assert.equal(tune.title, "Duplicate");
    assert.equal(tune.closeOnActivate, true);
    await tune.onActivate();
    assert.deepEqual(calls, [["header", source, undefined, 3, false], [copy, "end"], "save"]);
    assert.notEqual(calls[0][1], source);
  });

  it("saves deleted blocks before the Editor.js change event and before closing", async () => {
    const originalElement = global.Element;
    class FakeBrowserElement {}
    const holder = new FakeBrowserElement();
    holder.dataset = {};
    const task = { id: "task-delete-block", notes: "<p>Delete me</p><p>Keep me</p>" };
    const blocks = [
      { type: "paragraph", data: { text: "Delete me" } },
      { type: "paragraph", data: { text: "Keep me" } }
    ];
    let deleteBlock;
    let destroyed = false;
    const savedNotes = [];
    class FakeEditor {
      constructor(config) {
        const { class: DeleteTune, config: tuneConfig } = config.tools.delete;
        deleteBlock = new DeleteTune({
          config: tuneConfig,
          api: {
            i18n: { t: (key) => key },
            blocks: {
              getBlocksCount: () => blocks.length,
              delete: () => { blocks.shift(); },
              insert: (type, data) => { blocks.splice(0, 1, { type, data }); }
            }
          }
        }).render().onActivate;
        config.onReady();
      }
      async save() {
        assert.strictEqual(destroyed, false);
        return { blocks: [...blocks] };
      }
      destroy() { destroyed = true; }
    }
    global.Element = FakeBrowserElement;
    try {
      const cleanup = mountTaskNotesEditorJsWithLoader({
        holder,
        task,
        initialHtml: task.notes,
        onSave: async (notes) => { savedNotes.push(notes); }
      }, async () => ({ EditorJS: FakeEditor, Header: class {}, EditorjsList: class {}, Code: class {} }));
      await Promise.resolve();

      deleteBlock();
      await new Promise((resolve) => setImmediate(resolve));
      assert.strictEqual(savedNotes.length, 1);
      assert.deepStrictEqual(JSON.parse(savedNotes[0]).blocks, [blocks[0]]);

      deleteBlock();
      await cleanup();
      assert.deepStrictEqual(savedNotes, [savedNotes[0], ""]);
      assert.strictEqual(task.notes, "");
      assert.strictEqual(destroyed, true);
    } finally {
      global.Element = originalElement;
    }
  });

  it("keeps the latest notes when an earlier Editor.js save finishes afterward", async () => {
    const originalElement = global.Element;
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    class FakeBrowserElement {
      addEventListener() {}
      removeEventListener() {}
    }
    const holder = new FakeBrowserElement();
    holder.dataset = {};
    let editorConfig = null;
    let timer = null;
    let stallNextSave = false;
    let resolveStaleSave = null;
    let latestText = "Unchecked";
    const savedNotes = [];
    function buildEditorData(text) {
      return { version: "test", blocks: [{ type: "paragraph", data: { text } }] };
    }
    class FakeEditor {
      constructor(config) {
        editorConfig = config;
        config.onReady();
      }
      save() {
        if (stallNextSave) {
          stallNextSave = false;
          return new Promise((resolve) => {
            resolveStaleSave = resolve;
          });
        }
        return Promise.resolve(buildEditorData(latestText));
      }
      destroy() {}
    }
    global.Element = FakeBrowserElement;
    global.setTimeout = (handler) => {
      timer = { handler };
      return timer;
    };
    global.clearTimeout = () => {
      timer = null;
    };

    try {
      const task = { id: "task-save-order", notes: "" };
      const cleanup = mountTaskNotesEditorJsWithLoader({
        holder,
        task,
        initialHtml: "",
        onSave: async (notes) => {
          savedNotes.push(notes);
        }
      }, async () => ({ EditorJS: FakeEditor, Header: class {}, EditorjsList: class {}, Code: class {} }));
      await Promise.resolve();

      editorConfig.onChange();
      await Promise.resolve();
      stallNextSave = true;
      timer.handler();
      for (let index = 0; index < 4; index += 1) {
        await Promise.resolve();
      }
      assert.ok(resolveStaleSave);
      latestText = "Checked";
      editorConfig.onChange();
      const flushPromise = cleanup.flushPendingChanges();
      resolveStaleSave(buildEditorData("Unchecked"));
      await flushPromise;

      assert.strictEqual(savedNotes.length, 1);
      assert.strictEqual(JSON.parse(savedNotes[0]).blocks[0].data.text, "Checked");
      assert.strictEqual(task.notes, savedNotes[0]);
      cleanup();
    } finally {
      global.Element = originalElement;
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });

  it("re-renders Editor.js notes when save linkifies pasted urls", async () => {
    const originalElement = global.Element;
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    class FakeBrowserElement {}
    const holder = new FakeBrowserElement();
    holder.dataset = {};
    let savedNotes = "";
    let timer = null;
    let timeoutCount = 0;
    let editorConfig = null;
    let renderedData = null;
    class FakeEditor {
      constructor(config) {
        editorConfig = config;
        config.onReady();
      }
      async save() {
        return {
          version: "test",
          blocks: [{ type: "paragraph", data: { text: "Open example.com/docs" } }]
        };
      }
      async render(data) {
        renderedData = data;
        editorConfig.onChange();
      }
      destroy() {}
    }
    global.Element = FakeBrowserElement;
    global.setTimeout = (handler, delay) => {
      timeoutCount += 1;
      timer = { handler, delay };
      return timer;
    };
    global.clearTimeout = () => {
      timer = null;
    };

    try {
      const cleanup = mountTaskNotesEditorJsWithLoader({
        holder,
        task: { id: "task-linkify-editorjs", notes: "" },
        initialHtml: "",
        onSave: async (notes) => {
          savedNotes = notes;
        }
      }, async () => ({ EditorJS: FakeEditor, Header: class {}, EditorjsList: class {}, Code: class {} }));
      await Promise.resolve();

      editorConfig.onChange();
      timer.handler();
      await cleanup.flushPendingChanges();

      assert.ok(JSON.parse(savedNotes).blocks[0].data.text.includes("<a href=\"https://example.com/docs\""));
      assert.ok(renderedData.blocks[0].data.text.includes("<a href=\"https://example.com/docs\""));
      assert.strictEqual(timeoutCount, 1);
      assert.strictEqual(holder.dataset.editorState, "saved");
      cleanup();
    } finally {
      global.Element = originalElement;
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });

  it("waits for the mounted editor and its first attachment previews before layout is ready", async () => {
    const originalElement = global.Element;
    class FakeBrowserElement {
      addEventListener() {}
      removeEventListener() {}
    }
    const holder = new FakeBrowserElement();
    holder.dataset = {};
    let finishEditor, finishPreview;
    const editorReady = new Promise((resolve) => { finishEditor = resolve; });
    const previewReady = new Promise((resolve) => { finishPreview = resolve; });
    class PendingEditor {
      constructor(config) {
        this.isReady = editorReady;
        config.tools.attachment.config.trackPreviewLoad(previewReady);
      }

      destroy() {}
    }
    global.Element = FakeBrowserElement;
    try {
      const cleanup = mountTaskNotesEditorJsWithLoader({
        holder, task: { id: "pending-preview-editor" }, initialHtml: "", enableAttachments: true
      }, async () => ({ EditorJS: PendingEditor, Header: class {}, EditorjsList: class {}, Code: class {} }));
      let ready = false;
      const layout = cleanup.whenLayoutReady().then(() => { ready = true; });
      await Promise.resolve();
      assert.equal(ready, false);
      finishEditor();
      await Promise.resolve();
      assert.equal(ready, false);
      finishPreview();
      await layout;
      assert.equal(ready, true);
      cleanup();
    } finally {
      global.Element = originalElement;
    }
  });

  it("lays out initial Notes images before the editor finishes background initialization", async () => {
    const originalElement = global.Element;
    class FakeBrowserElement {
      addEventListener() {}
      removeEventListener() {}
    }
    const holder = new FakeBrowserElement();
    holder.dataset = {};
    let finishEditor, finishFirst, finishSecond;
    const editorReady = new Promise((resolve) => {finishEditor = resolve;});
    const first = new Promise((resolve) => {finishFirst = resolve;});
    const second = new Promise((resolve) => {finishSecond = resolve;});
    class PendingEditor {
      constructor(config) {
        this.isReady = editorReady;
        config.tools.attachment.config.trackPreviewLoad(first);
        config.tools.attachment.config.trackPreviewLoad(second);
      }

      destroy() {}
    }
    const data = { blocks: ["image-a", "image-b"].map((name) => ({
      type: "attachment", data: { id: `notes-attachment:${name}`, name }
    })) };
    global.Element = FakeBrowserElement;
    try {
      const cleanup = mountTaskNotesEditorJsWithLoader({
        holder, task: { id: "notes-preview-first" }, initialHtml: data, enableAttachments: true
      }, async () => ({ EditorJS: PendingEditor, Header: class {}, EditorjsList: class {}, Code: class {} }));
      let laidOut = false, enabled = false;
      const layout = cleanup.whenLayoutReady().then(() => {laidOut = true;});
      const editor = cleanup.whenEditorReady().then(() => {enabled = true;});
      finishFirst();
      await Promise.resolve();
      assert.equal(laidOut, false);
      finishSecond();
      await layout;
      assert.equal(enabled, false);
      finishEditor();
      await editor;
      assert.equal(enabled, true);
      cleanup();
    } finally {
      global.Element = originalElement;
    }
  });

  it("destroys an Editor.js instance that becomes ready after its holder closes", async () => {
    const originalElement = global.Element;
    class FakeBrowserElement {}
    const holder = new FakeBrowserElement();
    holder.dataset = { editorState: "loading" };
    let finishReady;
    let destroyCalls = 0;
    class PendingEditor {
      constructor(config) {
        this.isReady = new Promise((resolve) => {
          finishReady = () => {
            this.destroy = () => { destroyCalls += 1; };
            config.onReady();
            config.onChange();
            resolve();
          };
        });
      }
    }
    global.Element = FakeBrowserElement;
    try {
      const cleanup = mountTaskNotesEditorJsWithLoader({
        holder,
        task: { id: "pending-editor" },
        initialHtml: "",
        onSave: async () => assert.fail("Closed editor must not save")
      }, async () => ({ EditorJS: PendingEditor, Header: class {}, EditorjsList: class {}, Code: class {} }));
      await Promise.resolve();

      cleanup();
      assert.strictEqual(destroyCalls, 0);
      finishReady();
      await Promise.resolve();
      assert.strictEqual(destroyCalls, 1);
      assert.strictEqual(holder.dataset.editorState, "loading");
      cleanup();
      assert.strictEqual(destroyCalls, 1);
    } finally {
      global.Element = originalElement;
    }
  });

  it("handles Editor.js mount fallbacks and save failures", async () => {
    const originalElement = global.Element;
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    const originalConsoleWarn = console.warn;
    class FakeBrowserElement {}
    const holder = new FakeBrowserElement();
    holder.dataset = {};
    let timer = null;
    let destroyed = false;
    let editorConfig = null;
    class RejectingEditor {
      constructor(config) {
        editorConfig = config;
        config.onReady();
      }
      async save() {
        throw new Error("save failed");
      }
      destroy() {
        destroyed = true;
      }
    }
    global.Element = FakeBrowserElement;
    global.setTimeout = (handler) => {
      timer = { handler };
      return timer;
    };
    global.clearTimeout = () => {
      timer = null;
    };
    console.warn = () => {};

    try {
      const noHolderCleanup = mountTaskNotesEditorJsWithLoader({
        holder: null,
        task: {},
        initialHtml: "",
        onSave: async () => {}
      }, async () => ({ EditorJS: RejectingEditor, Header: class {}, EditorjsList: class {}, Code: class FakeCode {} }));
      assert.doesNotThrow(() => noHolderCleanup());

      const cleanup = mountTaskNotesEditorJsWithLoader({
        holder,
        task: { id: "rejecting" },
        initialHtml: "",
        onSave: async () => {}
      }, async () => ({ EditorJS: RejectingEditor, Header: class {}, EditorjsList: class {}, Code: class FakeCode {} }));
      await Promise.resolve();

      editorConfig.onChange();
      timer.handler();
      for (let index = 0; index < 4; index += 1) {
        await Promise.resolve();
      }

      assert.strictEqual(holder.dataset.editorState, "error");
      cleanup();
      assert.strictEqual(destroyed, true);
    } finally {
      global.Element = originalElement;
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
      console.warn = originalConsoleWarn;
    }
  });

  it("handles Editor.js load failure and cleanup before modules resolve", async () => {
    const originalElement = global.Element;
    const originalConsoleWarn = console.warn;
    class FakeBrowserElement {}
    const holder = new FakeBrowserElement();
    holder.dataset = {};
    let resolveModules = null;
    let warned = false;
    global.Element = FakeBrowserElement;
    console.warn = () => {
      warned = true;
    };

    try {
      const failedCleanup = mountTaskNotesEditorJsWithLoader({
        holder,
        task: {},
        initialHtml: "",
        onSave: async () => {}
      }, async () => {
        throw new Error("load failed");
      });
      await Promise.resolve();
      await Promise.resolve();

      assert.strictEqual(holder.dataset.editorState, "error");
      assert.strictEqual(warned, true);
      failedCleanup();

      holder.dataset = {};
      const cleanupBeforeReady = mountTaskNotesEditorJsWithLoader({
        holder,
        task: {},
        initialHtml: "",
        onSave: async () => {}
      }, () => new Promise((resolve) => {
        resolveModules = resolve;
      }));
      cleanupBeforeReady();
      resolveModules({ EditorJS: class {}, Header: class {}, EditorjsList: class {}, Code: class FakeCode {} });
      await Promise.resolve();
      await Promise.resolve();

      assert.strictEqual(holder.dataset.editorState, undefined);
    } finally {
      global.Element = originalElement;
      console.warn = originalConsoleWarn;
    }
  });

  it("detects markdown-style list shortcuts", () => {
    assert.strictEqual(resolveTaskNotesAutoListCommand("-"), "insertunorderedlist");
    assert.strictEqual(resolveTaskNotesAutoListCommand("*"), "insertunorderedlist");
    assert.strictEqual(resolveTaskNotesAutoListCommand("1."), "insertorderedlist");
    assert.strictEqual(resolveTaskNotesAutoListCommand("1)"), "insertorderedlist");
    assert.strictEqual(resolveTaskNotesAutoListCommand("plain"), "");
  });

  it("renders markdown-style note checkbox markers as checkbox inputs", () => {
    let replacement = null;
    const textNode = {
      nodeType: 3,
      textContent: "- [ ] Add checkbox support",
      replaceWith(node) {
        replacement = node;
      }
    };

    const count = renderTaskNotesCheckboxes({ childNodes: [textNode] });
    const checkbox = replacement?.children?.[0];
    const labelText = replacement?.children?.[1];

    assert.strictEqual(count, 1);
    assert.strictEqual(checkbox?.getAttribute("role"), "checkbox");
    assert.strictEqual(checkbox?.getAttribute("aria-checked"), "false");
    assert.strictEqual(checkbox?.dataset?.taskNotesCheckboxIndex, "0");
    assert.strictEqual(checkbox?.dataset?.testSkedpal, "task-notes-checkbox");
    assert.strictEqual(labelText?.dataset?.testSkedpal, "task-notes-checkbox-label");
    assert.strictEqual(labelText?.className, "task-notes-checkbox-label");
    assert.strictEqual(labelText?.textContent, "Add checkbox support");
  });

  it("renders checked note checkbox markers as disabled inputs when requested", () => {
    let replacement = null;
    const textNode = {
      nodeType: 3,
      textContent: "[x] Done",
      replaceWith(node) {
        replacement = node;
      }
    };

    const count = renderTaskNotesCheckboxes({ childNodes: [textNode] }, { disabled: true });
    const checkbox = replacement?.children?.[0];

    assert.strictEqual(count, 1);
    assert.strictEqual(checkbox?.getAttribute("aria-checked"), "true");
    assert.strictEqual(checkbox?.getAttribute("aria-disabled"), "true");
    assert.strictEqual(checkbox?.getAttribute("aria-label"), "Mark note item incomplete");
    assert.strictEqual(replacement?.children?.[1]?.className, "task-notes-checkbox-label");
  });

  it("toggles markdown-style note checkbox markers by rendered index", () => {
    const notes = "<ul><li>[ ] Add checkbox support</li><li>[x] Verify detail clicks</li></ul>";

    assert.strictEqual(
      toggleTaskNotesCheckboxAtIndex(notes, 0, true),
      "<ul><li>[x] Add checkbox support</li><li>[x] Verify detail clicks</li></ul>"
    );
    assert.strictEqual(
      toggleTaskNotesCheckboxAtIndex(notes, 1, false),
      "<ul><li>[ ] Add checkbox support</li><li>[ ] Verify detail clicks</li></ul>"
    );
  });

  it("renders failed markers as red-X checklist controls in the read-only preview", () => {
    let replacement;
    const textNode = {
      nodeType: 3,
      textContent: "[-] Missed",
      replaceWith: (node) => { replacement = node; }
    };
    assert.strictEqual(renderTaskNotesCheckboxes({ childNodes: [textNode] }, { disabled: true }), 1);
    assert.strictEqual(replacement.children[0].getAttribute("aria-checked"), "mixed");
    assert.strictEqual(replacement.children[0].getAttribute("aria-label"), "Failed checklist item");
    assert.strictEqual(replacement.children[1].textContent, "Missed");
  });

  it("leaves note checkbox markers unchanged when the index is invalid", () => {
    const notes = "- [ ] First\n- [x] Second";

    assert.strictEqual(toggleTaskNotesCheckboxAtIndex(notes, -1, true), notes);
    assert.strictEqual(toggleTaskNotesCheckboxAtIndex(notes, 3, true), notes);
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

  it("extracts text from an Editor.js object", () => {
    const notes = { blocks: [{ type: "paragraph", data: { text: "Structured note" } }] };
    assert.strictEqual(extractTaskNotesPlainText(notes), "Structured note");
  });

  describe("plain text cache", () => {
    let parses;

    beforeEach(() => {
      parses = 0;
      global.DOMParser = class MockNotesParser {
        parseFromString(html) {
          parses += 1;
          const text = html.match(/<p>([^<]+)<\/p>/)?.[1];
          const children = text ? [createElementNode("p", [createTextNode(text)])] : [];
          return { body: { firstElementChild: createElementNode("div", children) } };
        }
      };
    });

    afterEach(() => {
      delete global.DOMParser;
    });

    it("shares parsed text between callers and reads edited content", () => {
      const initial = "<p>Initial draft</p>";
      assert.strictEqual(extractTaskNotesPlainText(initial), "Initial draft");
      assert.strictEqual(hasTaskNotesContent(initial), true);
      assert.strictEqual(parses, 2);

      assert.strictEqual(extractTaskNotesPlainText("<p>Edited draft</p>"), "Edited draft");
      assert.strictEqual(parses, 4);

      const empty = "<p><br></p>";
      assert.strictEqual(hasTaskNotesContent(empty), false);
      assert.strictEqual(extractTaskNotesPlainText(empty), "");
      assert.strictEqual(parses, 5);
    });

    it("evicts the least recently read note when the entry limit is reached", () => {
      for (let index = 0; index < TASK_NOTES_TEXT_CACHE_MAX_ENTRIES; index += 1) {
        extractTaskNotesPlainText(`Sample ${index}`);
      }
      extractTaskNotesPlainText("Sample 0");
      extractTaskNotesPlainText("Another note");
      const before = parses;
      assert.strictEqual(extractTaskNotesPlainText("Sample 0"), "Sample 0");
      assert.strictEqual(parses, before);
      assert.strictEqual(extractTaskNotesPlainText("Sample 1"), "Sample 1");
      assert.strictEqual(parses, before + 2);
    });

    it("bounds the total size and skips entries larger than the budget", () => {
      const first = "a".repeat(Math.floor(TASK_NOTES_TEXT_CACHE_MAX_CHARS / 3));
      const second = first.replaceAll("a", "b");
      extractTaskNotesPlainText(first);
      extractTaskNotesPlainText(second);
      assert.strictEqual(extractTaskNotesPlainText(second), second);
      assert.strictEqual(parses, 4);
      assert.strictEqual(extractTaskNotesPlainText(first), first);
      assert.strictEqual(parses, 6);

      const oversized = "c".repeat(Math.floor(TASK_NOTES_TEXT_CACHE_MAX_CHARS / 2) + 1);
      assert.strictEqual(extractTaskNotesPlainText(oversized), oversized);
      assert.strictEqual(extractTaskNotesPlainText(oversized), oversized);
      assert.strictEqual(extractTaskNotesPlainText(first), first);
      assert.strictEqual(parses, 10);
    });
  });

  it("sanitizes note link values for supported and unsupported protocols", () => {
    assert.strictEqual(sanitizeTaskNotesHref("example.com"), "https://example.com");
    assert.strictEqual(sanitizeTaskNotesHref("#section"), "#section");
    assert.strictEqual(sanitizeTaskNotesHref("/tasks"), "/tasks");
    assert.strictEqual(sanitizeTaskNotesHref("javascript:alert(1)"), "");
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

  it("keeps the toolbar hidden until notes text is highlighted", () => {
    initTaskNotesEditor();

    assert.strictEqual(toolbar.dataset.selectionVisible, "false");
    assert.strictEqual(toolbar.getAttribute("aria-hidden"), "true");
    assert.strictEqual(toolbar.classList.contains("__toolbar--selection-visible"), false);
  });

  it("shows the toolbar when an expanded notes selection exists", () => {
    const originalGetSelection = global.window.getSelection;
    const textNode = createTextNode("Selected text");
    textNode.parentNode = taskNotesEditor;
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Selected text";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 260,
              bottom: 282,
              width: 80,
              height: 22
            };
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      global.document.dispatchEvent({ type: "selectionchange" });

      assert.strictEqual(toolbar.dataset.selectionVisible, "true");
      assert.strictEqual(toolbar.getAttribute("aria-hidden"), "false");
      assert.strictEqual(toolbar.classList.contains("__toolbar--selection-visible"), true);
      assert.strictEqual(toolbar.style.left, "8px");
      assert.strictEqual(toolbar.style.top, "10px");
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("hides the toolbar again when the notes selection collapses", () => {
    const originalGetSelection = global.window.getSelection;
    const textNode = createTextNode("Selected text");
    textNode.parentNode = taskNotesEditor;
    let selection = {
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Selected text";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 260,
              bottom: 282,
              width: 80,
              height: 22
            };
          }
        };
      }
    };
    global.window.getSelection = () => selection;

    try {
      initTaskNotesEditor();
      global.document.dispatchEvent({ type: "selectionchange" });
      selection = {
        anchorNode: textNode,
        rangeCount: 1,
        isCollapsed: true,
        toString() {
          return "";
        },
        getRangeAt() {
          return {
            collapsed: true,
            startContainer: textNode
          };
        }
      };
      global.document.dispatchEvent({ type: "selectionchange" });

      assert.strictEqual(toolbar.dataset.selectionVisible, "false");
      assert.strictEqual(toolbar.getAttribute("aria-hidden"), "true");
      assert.strictEqual(toolbar.classList.contains("__toolbar--selection-visible"), false);
      assert.strictEqual(boldButton.getAttribute("aria-pressed"), "false");
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("repositions the floating toolbar on editor scroll and window resize", () => {
    const originalGetSelection = global.window.getSelection;
    const textNode = createTextNode("Selected text");
    textNode.parentNode = taskNotesEditor;
    let selectionRect = {
      left: 180,
      top: 260,
      right: 260,
      bottom: 282,
      width: 80,
      height: 22
    };
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Selected text";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return selectionRect;
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      global.document.dispatchEvent({ type: "selectionchange" });
      assert.strictEqual(toolbar.style.left, "8px");
      assert.strictEqual(toolbar.style.top, "10px");

      selectionRect = {
        left: 260,
        top: 298,
        right: 320,
        bottom: 320,
        width: 60,
        height: 22
      };
      taskNotesEditor.dispatchEvent({ type: "scroll" });
      assert.strictEqual(toolbar.style.left, "50px");
      assert.strictEqual(toolbar.style.top, "48px");

      selectionRect = {
        left: 300,
        top: 304,
        right: 360,
        bottom: 326,
        width: 60,
        height: 22
      };
      global.window.dispatchEvent({ type: "resize" });
      assert.strictEqual(toolbar.style.left, "90px");
      assert.strictEqual(toolbar.style.top, "54px");
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("removes the document selection listener during notes cleanup", () => {
    initTaskNotesEditor();
    assert.strictEqual((documentListeners.get("selectionchange") || []).length, 1);
    assert.strictEqual((windowListeners.get("resize") || []).length, 1);

    cleanupTaskNotesEditor();

    assert.strictEqual((documentListeners.get("selectionchange") || []).length, 0);
    assert.strictEqual((windowListeners.get("resize") || []).length, 0);
  });

  it("keeps existing toolbar item test ids when decorating the toolbar", () => {
    boldButton.setAttribute("data-test-skedpal", "prewired-toolbar-item");

    initTaskNotesEditor();

    assert.strictEqual(boldButton.dataset.testSkedpal, "prewired-toolbar-item");
    assert.strictEqual(toolbar.dataset.testSkedpal, "task-notes-toolbar");
  });

  it("clears latched inline formatting when the empty editor regains focus", () => {
    const originalQueryCommandValue = global.document.queryCommandValue;
    activeCommands = new Set(["bold", "strikethrough"]);
    global.document.queryCommandValue = () => "h1";
    initTaskNotesEditor();

    try {
      taskNotesEditor.dispatchEvent({ type: "focus" });

      assert.deepStrictEqual(execCommandCalls, [
        ["bold", false, null],
        ["strikethrough", false, null],
        ["formatBlock", false, "p"]
      ]);
    } finally {
      global.document.queryCommandValue = originalQueryCommandValue;
    }
  });

  it("clears a latched heading block format on the first plain click into an empty editor", () => {
    const originalQueryCommandValue = global.document.queryCommandValue;
    global.document.queryCommandValue = () => "h1";
    initTaskNotesEditor();

    try {
      taskNotesEditor.dispatchEvent({ type: "mousedown", button: 0, detail: 1 });

      assert.deepStrictEqual(execCommandCalls, [["formatBlock", false, "p"]]);
    } finally {
      global.document.queryCommandValue = originalQueryCommandValue;
    }
  });

  it("clears a late empty heading wrapper after the editor selection updates", async () => {
    const originalGetSelection = global.window.getSelection;
    const originalQueryCommandValue = global.document.queryCommandValue;
    global.window.getSelection = () => ({
      anchorNode: taskNotesEditor,
      rangeCount: 1,
      isCollapsed: true,
      getRangeAt() {
        return {
          collapsed: true,
          startContainer: taskNotesEditor
        };
      }
    });
    initTaskNotesEditor();
    taskNotesEditor.innerHTML = "<h1><br></h1>";
    global.document.queryCommandValue = () => "h1";

    try {
      taskNotesEditor.dispatchEvent({ type: "mouseup", button: 0, detail: 1 });
      await Promise.resolve();

      assert.deepStrictEqual(execCommandCalls, [["formatBlock", false, "p"]]);
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.queryCommandValue = originalQueryCommandValue;
    }
  });

  it("marks active toolbar formatting states for highlighted text", () => {
    const originalGetSelection = global.window.getSelection;
    const paragraph = createMockElement({ tagName: "p" });
    const strong = createMockElement({ tagName: "strong" });
    const textNode = createTextNode("Keep formatting");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [strong];
    strong.parentNode = paragraph;
    strong.children = [];
    textNode.parentNode = strong;
    taskNotesEditor.children = [paragraph];
    initTaskNotesEditor();
    taskNotesEditor.innerHTML = "<p>Keep formatting</p>";
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Keep formatting";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 260,
              bottom: 282,
              width: 80,
              height: 22
            };
          }
        };
      }
    });

    try {
      global.document.dispatchEvent({ type: "selectionchange" });

      assert.strictEqual(boldButton.classList.contains("active"), true);
      assert.strictEqual(boldButton.getAttribute("aria-pressed"), "true");
      assert.strictEqual(toolbar.dataset.selectionVisible, "true");
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("executes heading formatting through formatBlock", () => {
    initTaskNotesEditor();

    toolbar.dispatchEvent({ type: "click", target: headingButton });

    assert.deepStrictEqual(execCommandCalls, [["formatBlock", false, "h1"]]);
  });

  it("toggles heading formatting back to paragraph when the current block is already h1", () => {
    const originalGetSelection = global.window.getSelection;
    const originalQueryCommandValue = global.document.queryCommandValue;
    global.window.getSelection = () => ({
      anchorNode: taskNotesEditor,
      rangeCount: 1,
      isCollapsed: true,
      getRangeAt() {
        return {
          collapsed: true,
          startContainer: taskNotesEditor
        };
      }
    });
    global.document.queryCommandValue = (commandId) => commandId === "formatBlock" ? "h1" : "";

    try {
      initTaskNotesEditor();

      toolbar.dispatchEvent({ type: "click", target: headingButton });

      assert.deepStrictEqual(execCommandCalls, [["formatBlock", false, "p"]]);
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.queryCommandValue = originalQueryCommandValue;
    }
  });

  it("executes code block formatting through formatBlock", () => {
    initTaskNotesEditor();

    toolbar.dispatchEvent({ type: "click", target: codeButton });

    assert.deepStrictEqual(execCommandCalls, [["formatBlock", false, "pre"]]);
  });

  it("converts highlighted notes lines into checklist markers from the toolbar", () => {
    const originalGetSelection = global.window.getSelection;
    global.window.getSelection = () => ({
      anchorNode: taskNotesEditor,
      rangeCount: 1,
      toString() {
        return "Check wife's room\nCheck Cece's room";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: taskNotesEditor,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 320,
              bottom: 282,
              width: 140,
              height: 22
            };
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      toolbar.dispatchEvent({ type: "click", target: checklistButton });

      assert.deepStrictEqual(execCommandCalls, [
        ["insertHTML", false, "<p>[ ] Check wife's room<br>[ ] Check Cece's room</p>"]
      ]);
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("converts highlighted checklist markers back into plain lines from the toolbar", () => {
    const originalGetSelection = global.window.getSelection;
    global.window.getSelection = () => ({
      anchorNode: taskNotesEditor,
      rangeCount: 1,
      toString() {
        return "[ ] Check wife's room\n[x] Check Cece's room";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: taskNotesEditor,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 320,
              bottom: 282,
              width: 140,
              height: 22
            };
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      toolbar.dispatchEvent({ type: "click", target: checklistButton });

      assert.deepStrictEqual(execCommandCalls, [
        ["insertHTML", false, "<p>Check wife's room<br>Check Cece's room</p>"]
      ]);
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("opens an inline link editor from the toolbar", () => {
    initTaskNotesEditor();
    toolbar.dispatchEvent({ type: "click", target: linkButton });

    const linkInput = findMockElementByTestId(toolbar, "task-notes-link-input");

    assert.strictEqual(toolbar.classList.contains("__toolbar--link-editor-open"), true);
    assert.strictEqual(linkInput?._focused, true);
    assert.deepStrictEqual(execCommandCalls, []);
  });

  it("creates links from the inline toolbar editor", () => {
    initTaskNotesEditor();
    toolbar.dispatchEvent({ type: "click", target: linkButton });

    const linkInput = findMockElementByTestId(toolbar, "task-notes-link-input");
    const applyButton = findMockElementByTestId(toolbar, "task-notes-link-apply");
    linkInput.value = "example.com";
    toolbar.dispatchEvent({ type: "click", target: applyButton });

    assert.deepStrictEqual(execCommandCalls, [["createLink", false, "https://example.com"]]);
    assert.strictEqual(toolbar.classList.contains("__toolbar--link-editor-open"), false);
  });

  it("keeps the original highlighted text when editor focus collapses the live selection during link apply", () => {
    const originalGetSelection = global.window.getSelection;
    const originalFocus = taskNotesEditor.focus;
    const paragraph = createMockElement({ tagName: "p" });
    const selectedTextNode = createTextNode("Testing note");
    const insertedNodes = [];
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [];
    selectedTextNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    const expandedRange = {
      collapsed: false,
      startContainer: selectedTextNode,
      cloneRange() {
        return this;
      },
      extractContents() {
        return {
          childNodes: [selectedTextNode],
          textContent: "Testing note"
        };
      },
      insertNode(node) {
        insertedNodes.push(node);
      }
    };
    const collapsedRange = {
      collapsed: true,
      startContainer: taskNotesEditor
    };
    const selection = {
      anchorNode: selectedTextNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return selection.isCollapsed ? "" : "Testing note";
      },
      getRangeAt() {
        return selection.isCollapsed ? collapsedRange : expandedRange;
      }
    };
    global.window.getSelection = () => selection;
    taskNotesEditor.focus = () => {
      taskNotesEditor._focused = true;
      selection.anchorNode = taskNotesEditor;
      selection.isCollapsed = true;
      taskNotesEditor.dispatchEvent({ type: "focus" });
    };

    try {
      initTaskNotesEditor();
      toolbar.dispatchEvent({ type: "click", target: linkButton });

      const linkInput = findMockElementByTestId(toolbar, "task-notes-link-input");
      const applyButton = findMockElementByTestId(toolbar, "task-notes-link-apply");
      linkInput.value = "google.com";
      toolbar.dispatchEvent({ type: "click", target: applyButton });

      assert.deepStrictEqual(execCommandCalls, []);
      assert.strictEqual(insertedNodes.length, 1);
      assert.strictEqual(insertedNodes[0].getAttribute("href"), "https://google.com");
      assert.strictEqual(insertedNodes[0].children[0], selectedTextNode);
    } finally {
      global.window.getSelection = originalGetSelection;
      taskNotesEditor.focus = originalFocus;
    }
  });

  it("restores the saved selection after refocusing before applying a link", () => {
    const callbackOrder = [];

    executeTaskNotesToolbarCommandById("link", {
      focusEditor: () => callbackOrder.push("focus"),
      restoreSelection: () => callbackOrder.push("restore"),
      getSelection: () => ({ anchorNode: null }),
      linkHref: "google.com"
    });

    assert.deepStrictEqual(callbackOrder, ["focus", "restore"]);
    assert.deepStrictEqual(execCommandCalls, [["createLink", false, "https://google.com"]]);
  });

  it("wraps the saved highlighted text in a link even when the live selection is collapsed", () => {
    const originalCreateRange = global.document.createRange;
    const selectedTextNode = createTextNode("Testing link");
    const extractedFragment = {
      childNodes: [selectedTextNode],
      textContent: "Testing link"
    };
    const insertedNodes = [];
    const selectionOperations = [];
    const savedRange = {
      collapsed: false,
      cloneRange() {
        return this;
      },
      extractContents() {
        return extractedFragment;
      },
      insertNode(node) {
        insertedNodes.push(node);
      }
    };
    global.document.createRange = () => ({
      selectNodeContents(node) {
        selectionOperations.push(["selectNodeContents", node]);
      }
    });

    try {
      executeTaskNotesToolbarCommandById("link", {
        getSelection: () => ({
        anchorNode: taskNotesEditor,
        rangeCount: 1,
        isCollapsed: true,
        removeAllRanges() {
          selectionOperations.push(["removeAllRanges"]);
        },
        addRange(range) {
          selectionOperations.push(["addRange", range]);
        },
        getRangeAt() {
          return {
            collapsed: true,
            startContainer: taskNotesEditor
          };
        }
        }),
        getSavedSelectionRange: () => savedRange,
        linkHref: "google.com"
      });

      assert.deepStrictEqual(execCommandCalls, []);
      assert.strictEqual(insertedNodes.length, 1);
      assert.strictEqual(insertedNodes[0].tagName, "A");
      assert.strictEqual(insertedNodes[0].getAttribute("href"), "https://google.com");
      assert.strictEqual(insertedNodes[0].children[0], selectedTextNode);
      assert.strictEqual(selectionOperations[0][0], "selectNodeContents");
      assert.deepStrictEqual(selectionOperations.slice(1).map(([name]) => name), ["removeAllRanges", "addRange"]);
    } finally {
      global.document.createRange = originalCreateRange;
    }
  });

  it("still wraps a saved link range when browser selection update helpers are unavailable", () => {
    const selectedTextNode = createTextNode("Testing link");
    const insertedNodes = [];
    const savedRange = {
      collapsed: false,
      extractContents() {
        return {
          childNodes: [selectedTextNode],
          textContent: "Testing link"
        };
      },
      insertNode(node) {
        insertedNodes.push(node);
      }
    };

    executeTaskNotesToolbarCommandById("link", {
      getSelection: () => ({
        anchorNode: taskNotesEditor,
        rangeCount: 0
      }),
      getSavedSelectionRange: () => savedRange,
      linkHref: "google.com"
    });

    assert.deepStrictEqual(execCommandCalls, []);
    assert.strictEqual(insertedNodes.length, 1);
    assert.strictEqual(insertedNodes[0].getAttribute("href"), "https://google.com");
  });

  it("falls back to createLink when inserting the saved link range throws", () => {
    const savedRange = {
      collapsed: false,
      extractContents() {
        return {
          childNodes: [createTextNode("Testing link")],
          textContent: "Testing link"
        };
      },
      insertNode() {
        throw new Error("insert failed");
      }
    };

    executeTaskNotesToolbarCommandById("link", {
      getSelection: () => ({
        anchorNode: taskNotesEditor,
        rangeCount: 0
      }),
      getSavedSelectionRange: () => savedRange,
      linkHref: "google.com"
    });

    assert.deepStrictEqual(execCommandCalls, [["createLink", false, "https://google.com"]]);
  });

  it("updates the current selection link without recreating it", () => {
    const anchor = createMockElement({ tagName: "a" });
    const textNode = createTextNode("Existing link");
    textNode.parentNode = anchor;

    executeTaskNotesToolbarCommandById("link", {
      getSelection: () => ({ anchorNode: textNode }),
      linkHref: "updated.example.com"
    });

    assert.strictEqual(resolveTaskNotesSelectionLinkHref({ anchorNode: textNode }), "https://updated.example.com");
    assert.deepStrictEqual(execCommandCalls, []);
  });

  it("removes the current selection link when the inline editor is submitted blank", () => {
    const anchor = createMockElement({ tagName: "a" });
    const textNode = createTextNode("Existing link");
    textNode.parentNode = anchor;

    executeTaskNotesToolbarCommandById("link", {
      getSelection: () => ({ anchorNode: textNode }),
      linkHref: "   "
    });

    assert.deepStrictEqual(execCommandCalls, [["unlink", false, null]]);
  });

  it("does nothing when the inline link editor is submitted blank without an existing link", () => {
    const result = executeTaskNotesToolbarCommandById("link", {
      getSelection: () => ({ anchorNode: taskNotesEditor }),
      linkHref: "   "
    });

    assert.strictEqual(result, false);
    assert.deepStrictEqual(execCommandCalls, []);
  });

  it("closes the inline link editor on escape without mutating notes", () => {
    initTaskNotesEditor();
    toolbar.dispatchEvent({ type: "click", target: linkButton });

    const linkInput = findMockElementByTestId(toolbar, "task-notes-link-input");
    toolbar.dispatchEvent({ type: "keydown", target: linkInput, key: "Escape" });

    assert.strictEqual(toolbar.classList.contains("__toolbar--link-editor-open"), false);
    assert.deepStrictEqual(execCommandCalls, []);
  });

  it("allows a plain editor click to replace an existing notes selection", () => {
    const originalGetSelection = global.window.getSelection;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("Plain text");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [];
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Plain text";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });
      const mouseDownEvent = { type: "mousedown", button: 0, detail: 1 };
      taskNotesEditor.dispatchEvent(mouseDownEvent);

      assert.strictEqual(mouseDownEvent.defaultPrevented, false);
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("allows mouse selection after keyboard select all in the notes editor", () => {
    const originalGetSelection = global.window.getSelection;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("Plain text");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [];
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Plain text";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keydown", key: "a", ctrlKey: true });
      global.document.dispatchEvent({ type: "selectionchange" });
      taskNotesEditor.dispatchEvent({ type: "keyup" });
      const mouseDownEvent = { type: "mousedown", button: 0, detail: 1 };
      taskNotesEditor.dispatchEvent(mouseDownEvent);

      assert.strictEqual(mouseDownEvent.defaultPrevented, false);
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("allows editor mousedown when the current notes selection is collapsed", () => {
    const originalGetSelection = global.window.getSelection;
    const textNode = createTextNode("");
    textNode.parentNode = taskNotesEditor;
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: true,
      toString() {
        return "";
      },
      getRangeAt() {
        return {
          collapsed: true,
          startContainer: textNode
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });
      const mouseDownEvent = { type: "mousedown", button: 0, detail: 1 };
      taskNotesEditor.dispatchEvent(mouseDownEvent);

      assert.strictEqual(mouseDownEvent.defaultPrevented, false);
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("does not intercept non-primary clicks when the notes selection is expanded", () => {
    const originalGetSelection = global.window.getSelection;
    const textNode = createTextNode("Plain text");
    textNode.parentNode = taskNotesEditor;
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Plain text";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });
      const mouseDownEvent = { type: "mousedown", button: 2, detail: 1 };
      taskNotesEditor.dispatchEvent(mouseDownEvent);

      assert.strictEqual(mouseDownEvent.defaultPrevented, false);
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("does not intercept multi-click gestures when the notes selection is expanded", () => {
    const originalGetSelection = global.window.getSelection;
    const textNode = createTextNode("Plain text");
    textNode.parentNode = taskNotesEditor;
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Plain text";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });
      const mouseDownEvent = { type: "mousedown", button: 0, detail: 2 };
      taskNotesEditor.dispatchEvent(mouseDownEvent);

      assert.strictEqual(mouseDownEvent.defaultPrevented, false);
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("allows editor clicks on expanded selections even when the browser selection has no toString helper", () => {
    const originalGetSelection = global.window.getSelection;
    const textNode = createTextNode("Plain text");
    textNode.parentNode = taskNotesEditor;
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 240,
              bottom: 282,
              width: 60,
              height: 22
            };
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });
      const mouseDownEvent = { type: "mousedown", button: 0, detail: 1 };
      taskNotesEditor.dispatchEvent(mouseDownEvent);

      assert.strictEqual(mouseDownEvent.defaultPrevented, false);
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("tracks expanded selections without a toString helper in the mousedown state helper", () => {
    const originalGetSelection = global.window.getSelection;
    const textNode = createTextNode("Plain text");
    textNode.parentNode = taskNotesEditor;
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false
    });

    try {
      syncTaskNotesMouseSelectionPreserveState(taskNotesEditor);

      assert.strictEqual(hasExpandedTaskNotesMouseSelection(taskNotesEditor), true);
      assert.strictEqual(
        shouldPreserveTaskNotesMouseSelection(taskNotesEditor, { button: 0, detail: 1 }),
        true
      );
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("collapses the next click after a toolbar command with caretPositionFromPoint", () => {
    const originalGetSelection = global.window.getSelection;
    const originalCaretRangeFromPoint = global.document.caretRangeFromPoint;
    const originalCaretPositionFromPoint = global.document.caretPositionFromPoint;
    const originalCreateRange = global.document.createRange;
    const textNode = createTextNode("Bold text");
    textNode.parentNode = taskNotesEditor;
    let removeAllRangesCalled = false;
    let addedRange = null;

    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Bold text";
      },
      removeAllRanges() {
        removeAllRangesCalled = true;
      },
      addRange(range) {
        addedRange = range;
      }
    });
    global.document.caretRangeFromPoint = undefined;
    global.document.caretPositionFromPoint = () => ({
      offsetNode: textNode,
      offset: 2
    });
    global.document.createRange = () => ({
      startContainer: null,
      startOffset: 0,
      setStart(node, offset) {
        this.startContainer = node;
        this.startOffset = offset;
      },
      collapse() {}
    });

    try {
      armTaskNotesCollapseSelectionFromClick();

      assert.strictEqual(shouldCollapseTaskNotesSelectionFromClick(taskNotesEditor), true);
      assert.strictEqual(
        collapseTaskNotesSelectionFromMouseDown(taskNotesEditor, { clientX: 12, clientY: 24 }),
        true
      );
      assert.strictEqual(removeAllRangesCalled, true);
      assert.ok(addedRange);
      assert.strictEqual(addedRange.startContainer, textNode);
      assert.strictEqual(addedRange.startOffset, 2);
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.caretRangeFromPoint = originalCaretRangeFromPoint;
      global.document.caretPositionFromPoint = originalCaretPositionFromPoint;
      global.document.createRange = originalCreateRange;
    }
  });

  it("ignores click-collapse ranges that resolve outside the notes editor", () => {
    const originalGetSelection = global.window.getSelection;
    const originalCaretRangeFromPoint = global.document.caretRangeFromPoint;
    const outsideNode = createTextNode("Outside");
    let removeAllRangesCalled = false;

    global.window.getSelection = () => ({
      removeAllRanges() {
        removeAllRangesCalled = true;
      },
      addRange() {
        throw new Error("Should not add a range outside the editor");
      }
    });
    global.document.caretRangeFromPoint = () => ({
      startContainer: outsideNode,
      collapse() {}
    });

    try {
      assert.strictEqual(
        collapseTaskNotesSelectionFromMouseDown(taskNotesEditor, { clientX: 5, clientY: 10 }),
        false
      );
      assert.strictEqual(removeAllRangesCalled, false);
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.caretRangeFromPoint = originalCaretRangeFromPoint;
    }
  });

  it("returns false when click-collapse cannot resolve any caret API", () => {
    const originalGetSelection = global.window.getSelection;
    const originalCaretRangeFromPoint = global.document.caretRangeFromPoint;
    const originalCaretPositionFromPoint = global.document.caretPositionFromPoint;
    const originalCreateRange = global.document.createRange;

    global.window.getSelection = () => ({
      removeAllRanges() {
        throw new Error("Should not clear selection without a range");
      },
      addRange() {
        throw new Error("Should not add a range without a caret API");
      }
    });
    global.document.caretRangeFromPoint = undefined;
    global.document.caretPositionFromPoint = undefined;
    global.document.createRange = undefined;

    try {
      assert.strictEqual(
        collapseTaskNotesSelectionFromMouseDown(taskNotesEditor, { clientX: 5, clientY: 10 }),
        false
      );
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.caretRangeFromPoint = originalCaretRangeFromPoint;
      global.document.caretPositionFromPoint = originalCaretPositionFromPoint;
      global.document.createRange = originalCreateRange;
    }
  });

  it("returns false when caretRangeFromPoint throws during click-collapse", () => {
    const originalGetSelection = global.window.getSelection;
    const originalCaretRangeFromPoint = global.document.caretRangeFromPoint;

    global.window.getSelection = () => ({
      removeAllRanges() {
        throw new Error("Should not clear selection when range resolution fails");
      },
      addRange() {
        throw new Error("Should not add a range when range resolution fails");
      }
    });
    global.document.caretRangeFromPoint = () => {
      throw new Error("caretRangeFromPoint failed");
    };

    try {
      assert.strictEqual(
        collapseTaskNotesSelectionFromMouseDown(taskNotesEditor, { clientX: 5, clientY: 10 }),
        false
      );
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.caretRangeFromPoint = originalCaretRangeFromPoint;
    }
  });

  it("returns false when caretPositionFromPoint throws during click-collapse", () => {
    const originalGetSelection = global.window.getSelection;
    const originalCaretRangeFromPoint = global.document.caretRangeFromPoint;
    const originalCaretPositionFromPoint = global.document.caretPositionFromPoint;
    const originalCreateRange = global.document.createRange;

    global.window.getSelection = () => ({
      removeAllRanges() {
        throw new Error("Should not clear selection when caret position fails");
      },
      addRange() {
        throw new Error("Should not add a range when caret position fails");
      }
    });
    global.document.caretRangeFromPoint = undefined;
    global.document.caretPositionFromPoint = () => {
      throw new Error("caretPositionFromPoint failed");
    };
    global.document.createRange = () => ({
      setStart() {},
      collapse() {}
    });

    try {
      assert.strictEqual(
        collapseTaskNotesSelectionFromMouseDown(taskNotesEditor, { clientX: 5, clientY: 10 }),
        false
      );
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.caretRangeFromPoint = originalCaretRangeFromPoint;
      global.document.caretPositionFromPoint = originalCaretPositionFromPoint;
      global.document.createRange = originalCreateRange;
    }
  });

  it("intercepts the next editor click after a toolbar command", () => {
    const originalGetSelection = global.window.getSelection;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("Bold text");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [];
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Bold text";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });
      toolbar.dispatchEvent({ type: "click", target: boldButton });
      const mouseDownEvent = { type: "mousedown", button: 0, detail: 1 };
      taskNotesEditor.dispatchEvent(mouseDownEvent);

      assert.strictEqual(mouseDownEvent.defaultPrevented, true);
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("consumes the toolbar click guard after one editor click", () => {
    const originalGetSelection = global.window.getSelection;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("Bold text");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [];
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Bold text";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });
      toolbar.dispatchEvent({ type: "click", target: boldButton });
      taskNotesEditor.dispatchEvent({ type: "mousedown", button: 0, detail: 1 });
      const secondMouseDownEvent = { type: "mousedown", button: 0, detail: 1 };
      taskNotesEditor.dispatchEvent(secondMouseDownEvent);

      assert.strictEqual(secondMouseDownEvent.defaultPrevented, false);
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("clears latched bold formatting when plain typing state is reset", () => {
    const originalGetSelection = global.window.getSelection;
    const originalExecCommand = global.document.execCommand;
    const originalQueryCommandState = global.document.queryCommandState;
    let latchedBold = false;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("");
    paragraph.parentNode = taskNotesEditor;
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: true,
      getRangeAt() {
        return {
          collapsed: true,
          startContainer: textNode
        };
      }
    });
    global.document.execCommand = (commandId, showUi, value) => {
      execCommandCalls.push([commandId, showUi, value]);
      if (commandId === "bold") {
        latchedBold = !latchedBold;
      }
      return true;
    };
    global.document.queryCommandState = (commandId) => commandId === "bold" ? latchedBold : false;

    try {
      latchedBold = true;
      resetTaskNotesLatchedInlineTypingState(taskNotesEditor);

      assert.deepStrictEqual(execCommandCalls.map(([commandId]) => commandId), ["bold"]);
      assert.strictEqual(latchedBold, false);
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.execCommand = originalExecCommand;
      global.document.queryCommandState = originalQueryCommandState;
    }
  });

  it("resets pending bold formatting on the next plain editor click after a toolbar command", () => {
    const originalGetSelection = global.window.getSelection;
    const originalExecCommand = global.document.execCommand;
    const originalQueryCommandState = global.document.queryCommandState;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("");
    let latchedBold = false;
    paragraph.parentNode = taskNotesEditor;
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: true,
      getRangeAt() {
        return {
          collapsed: true,
          startContainer: textNode
        };
      }
    });
    global.document.execCommand = (commandId, showUi, value) => {
      execCommandCalls.push([commandId, showUi, value]);
      if (commandId === "bold") {
        latchedBold = !latchedBold;
      }
      return true;
    };
    global.document.queryCommandState = (commandId) => commandId === "bold" ? latchedBold : false;

    try {
      initTaskNotesEditor();
      toolbar.dispatchEvent({ type: "click", target: boldButton });
      taskNotesEditor.dispatchEvent({ type: "mousedown", button: 0, detail: 1 });

      assert.deepStrictEqual(execCommandCalls.map(([commandId]) => commandId), ["bold", "bold"]);
      assert.strictEqual(latchedBold, false);
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.execCommand = originalExecCommand;
      global.document.queryCommandState = originalQueryCommandState;
    }
  });

  it("resets pending heading formatting on the next plain editor click after a toolbar command", () => {
    const originalGetSelection = global.window.getSelection;
    const originalExecCommand = global.document.execCommand;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("");
    paragraph.parentNode = taskNotesEditor;
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: true,
      getRangeAt() {
        return {
          collapsed: true,
          startContainer: textNode
        };
      }
    });
    global.document.execCommand = (commandId, showUi, value) => {
      execCommandCalls.push([commandId, showUi, value]);
      return true;
    };

    try {
      initTaskNotesEditor();
      toolbar.dispatchEvent({ type: "click", target: headingButton });
      taskNotesEditor.dispatchEvent({ type: "mousedown", button: 0, detail: 1 });

      assert.deepStrictEqual(execCommandCalls, [
        ["formatBlock", false, "h1"],
        ["formatBlock", false, "p"]
      ]);
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.execCommand = originalExecCommand;
    }
  });

  it("focuses the editor before clearing pending heading formatting on a plain click", () => {
    const originalGetSelection = global.window.getSelection;
    const originalExecCommand = global.document.execCommand;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("");
    paragraph.parentNode = taskNotesEditor;
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: true,
      getRangeAt() {
        return {
          collapsed: true,
          startContainer: textNode
        };
      }
    });
    taskNotesEditor._focused = false;
    global.document.execCommand = (commandId, showUi, value) => {
      if (!taskNotesEditor._focused && commandId === "formatBlock" && value === "p") {
        return false;
      }
      execCommandCalls.push([commandId, showUi, value]);
      return true;
    };

    try {
      initTaskNotesEditor();
      toolbar.dispatchEvent({ type: "click", target: headingButton });
      taskNotesEditor._focused = false;
      taskNotesEditor.dispatchEvent({ type: "mousedown", button: 0, detail: 1 });

      assert.strictEqual(taskNotesEditor._focused, true);
      assert.deepStrictEqual(execCommandCalls, [
        ["formatBlock", false, "h1"],
        ["formatBlock", false, "p"]
      ]);
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.execCommand = originalExecCommand;
    }
  });

  it("resets latched heading formatting on the next plain editor click after a toolbar command", () => {
    const originalGetSelection = global.window.getSelection;
    const originalExecCommand = global.document.execCommand;
    const originalCaretRangeFromPoint = global.document.caretRangeFromPoint;
    const selectedTextNode = createTextNode("Heading text");
    const clickedParagraph = createMockElement({ tagName: "p" });
    const clickedTextNode = createTextNode("");
    let selection = {
      anchorNode: selectedTextNode,
      rangeCount: 1,
      isCollapsed: false,
      toString() {
        return "Heading text";
      },
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: selectedTextNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 260,
              bottom: 282,
              width: 80,
              height: 22
            };
          }
        };
      },
      removeAllRanges() {
        selection.rangeCount = 0;
      },
      addRange(range) {
        selection = {
          anchorNode: range.startContainer,
          rangeCount: 1,
          isCollapsed: true,
          toString() {
            return "";
          },
          getRangeAt() {
            return range;
          },
          removeAllRanges: selection.removeAllRanges,
          addRange: selection.addRange
        };
      }
    };

    clickedParagraph.parentNode = taskNotesEditor;
    clickedTextNode.parentNode = clickedParagraph;
    taskNotesEditor.children = [clickedParagraph];
    global.window.getSelection = () => selection;
    global.document.execCommand = (commandId, showUi, value) => {
      execCommandCalls.push([commandId, showUi, value]);
      return true;
    };
    global.document.caretRangeFromPoint = () => ({
      startContainer: clickedTextNode,
      collapse() {
        return true;
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });
      toolbar.dispatchEvent({ type: "click", target: headingButton });
      taskNotesEditor.dispatchEvent({
        type: "mousedown",
        button: 0,
        detail: 1,
        clientX: 12,
        clientY: 18
      });

      assert.deepStrictEqual(execCommandCalls, [
        ["formatBlock", false, "h1"],
        ["formatBlock", false, "p"]
      ]);
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.execCommand = originalExecCommand;
      global.document.caretRangeFromPoint = originalCaretRangeFromPoint;
    }
  });

  it("does not mark bold active for plain highlighted text when command state is stale", () => {
    const originalGetSelection = global.window.getSelection;
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("Plain text");
    activeCommands = new Set(["bold"]);
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [];
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 240,
              bottom: 282,
              width: 60,
              height: 22
            };
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });

      assert.strictEqual(boldButton.classList.contains("active"), false);
      assert.strictEqual(boldButton.getAttribute("aria-pressed"), "false");
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("marks bold active from the selected notes markup even when queryCommandState is false", () => {
    const originalGetSelection = global.window.getSelection;
    const paragraph = createMockElement({ tagName: "p" });
    const strong = createMockElement({ tagName: "strong" });
    const textNode = createTextNode("Bold text");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [strong];
    strong.parentNode = paragraph;
    strong.children = [];
    textNode.parentNode = strong;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 240,
              bottom: 282,
              width: 60,
              height: 22
            };
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });

      assert.strictEqual(boldButton.classList.contains("active"), true);
      assert.strictEqual(boldButton.getAttribute("aria-pressed"), "true");
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("marks strikeout active from the selected notes markup even when queryCommandState is false", () => {
    const originalGetSelection = global.window.getSelection;
    const paragraph = createMockElement({ tagName: "p" });
    const strike = createMockElement({ tagName: "s" });
    const textNode = createTextNode("Done text");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [strike];
    strike.parentNode = paragraph;
    strike.children = [];
    textNode.parentNode = strike;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 240,
              bottom: 282,
              width: 60,
              height: 22
            };
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });

      assert.strictEqual(strikeButton.classList.contains("active"), true);
      assert.strictEqual(strikeButton.getAttribute("aria-pressed"), "true");
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("keeps the heading button visually inactive even when the selected notes markup is a heading", () => {
    const originalGetSelection = global.window.getSelection;
    const heading = createMockElement({ tagName: "h1" });
    const textNode = createTextNode("Title");
    heading.parentNode = taskNotesEditor;
    heading.children = [];
    textNode.parentNode = heading;
    taskNotesEditor.children = [heading];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 240,
              bottom: 282,
              width: 60,
              height: 22
            };
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });

      assert.strictEqual(headingButton.classList.contains("active"), false);
      assert.strictEqual(headingButton.getAttribute("aria-pressed"), "false");
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("marks link active from the selected notes markup even when queryCommandState is false", () => {
    const originalGetSelection = global.window.getSelection;
    const paragraph = createMockElement({ tagName: "p" });
    const anchor = createMockElement({ tagName: "a" });
    const textNode = createTextNode("Linked");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [anchor];
    anchor.parentNode = paragraph;
    anchor.children = [];
    textNode.parentNode = anchor;
    taskNotesEditor.children = [paragraph];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 240,
              bottom: 282,
              width: 60,
              height: 22
            };
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });

      assert.strictEqual(linkButton.classList.contains("active"), true);
      assert.strictEqual(linkButton.getAttribute("aria-pressed"), "true");
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("marks code block active from the selected notes markup even when queryCommandState is false", () => {
    const originalGetSelection = global.window.getSelection;
    const pre = createMockElement({ tagName: "pre" });
    const code = createMockElement({ tagName: "code" });
    const textNode = createTextNode("const x = 1;");
    pre.parentNode = taskNotesEditor;
    pre.children = [code];
    code.parentNode = pre;
    code.children = [];
    textNode.parentNode = code;
    taskNotesEditor.children = [pre];
    global.window.getSelection = () => ({
      anchorNode: textNode,
      rangeCount: 1,
      isCollapsed: false,
      getRangeAt() {
        return {
          collapsed: false,
          startContainer: textNode,
          getBoundingClientRect() {
            return {
              left: 180,
              top: 260,
              right: 240,
              bottom: 282,
              width: 60,
              height: 22
            };
          }
        };
      }
    });

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });

      assert.strictEqual(codeButton.classList.contains("active"), true);
      assert.strictEqual(codeButton.getAttribute("aria-pressed"), "true");
    } finally {
      global.window.getSelection = originalGetSelection;
    }
  });

  it("falls back to a direct editor anchor when contains is unavailable", () => {
    const toolbarlessEditor = createMockElement();
    delete toolbarlessEditor.contains;

    const active = getTaskNotesInlineCommandState(toolbarlessEditor, "bold", {
      anchorNode: toolbarlessEditor,
      rangeCount: 0
    });

    assert.strictEqual(active, false);
  });

  it("detects underline from computed styles on the selected notes node", () => {
    const originalGetComputedStyle = global.window.getComputedStyle;
    const paragraph = createMockElement({ tagName: "p" });
    const styledSpan = createMockElement({ tagName: "span" });
    const textNode = createTextNode("Styled text");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [styledSpan];
    styledSpan.parentNode = paragraph;
    styledSpan.children = [];
    textNode.parentNode = styledSpan;
    taskNotesEditor.children = [paragraph];
    global.window.getComputedStyle = () => ({ textDecorationLine: "underline" });

    try {
      const active = getTaskNotesInlineCommandState(taskNotesEditor, "underline", {
        anchorNode: textNode,
        rangeCount: 1,
        getRangeAt() {
          return {
            startContainer: textNode
          };
        }
      });

      assert.strictEqual(active, true);
    } finally {
      global.window.getComputedStyle = originalGetComputedStyle;
    }
  });

  it("detects italic from inline styles when computed styles are unavailable", () => {
    const originalGetComputedStyle = global.window.getComputedStyle;
    const paragraph = createMockElement({ tagName: "p" });
    const styledSpan = createMockElement({ tagName: "span" });
    const textNode = createTextNode("Italic text");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [styledSpan];
    styledSpan.parentNode = paragraph;
    styledSpan.children = [];
    styledSpan.style = { fontStyle: "italic" };
    textNode.parentNode = styledSpan;
    taskNotesEditor.children = [paragraph];
    global.window.getComputedStyle = undefined;

    try {
      const active = getTaskNotesInlineCommandState(taskNotesEditor, "italic", {
        anchorNode: textNode,
        rangeCount: 1,
        getRangeAt() {
          return {
            startContainer: textNode
          };
        }
      });

      assert.strictEqual(active, true);
    } finally {
      global.window.getComputedStyle = originalGetComputedStyle;
    }
  });

  it("returns null for inline state when the selection has no anchor node", () => {
    const active = getTaskNotesInlineCommandState(taskNotesEditor, "bold", {
      anchorNode: null,
      rangeCount: 0
    });

    assert.strictEqual(active, null);
  });

  it("returns false for unsupported inline commands within the notes selection", () => {
    const paragraph = createMockElement({ tagName: "p" });
    const textNode = createTextNode("Plain text");
    paragraph.parentNode = taskNotesEditor;
    paragraph.children = [];
    textNode.parentNode = paragraph;
    taskNotesEditor.children = [paragraph];

    const active = getTaskNotesInlineCommandState(taskNotesEditor, "subscript", {
      anchorNode: textNode,
      rangeCount: 1,
      getRangeAt() {
        return {
          startContainer: textNode
        };
      }
    });

    assert.strictEqual(active, false);
  });

  it("keeps toolbar commands inactive when queryCommandState throws", () => {
    const originalGetSelection = global.window.getSelection;
    const originalQueryCommandState = global.document.queryCommandState;
    global.window.getSelection = () => null;
    global.document.queryCommandState = () => {
      throw new Error("queryCommandState failed");
    };

    try {
      initTaskNotesEditor();
      taskNotesEditor.dispatchEvent({ type: "keyup" });

      assert.strictEqual(boldButton.classList.contains("active"), false);
      assert.strictEqual(boldButton.getAttribute("aria-pressed"), "false");
    } finally {
      global.window.getSelection = originalGetSelection;
      global.document.queryCommandState = originalQueryCommandState;
    }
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
              createElementNode("h1", [createTextNode("Title")]),
              createTextNode("Lead "),
              createElementNode("b", [createTextNode("Bold")]),
              createElementNode("a", [createTextNode("Link")], { href: "example.com" }),
              createElementNode("br"),
              createElementNode("div", [createTextNode("Block")]),
              createElementNode("pre", [createElementNode("code", [createTextNode("const x = 1;")])]),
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

    assert.strictEqual(
      html,
      "<h1>Title</h1>Lead <strong>Bold</strong><a href=\"https://example.com\" target=\"_blank\" rel=\"noopener noreferrer\">Link</a><br><p>Block</p><pre><code>const x = 1;</code></pre><ul><li>One</li></ul>"
    );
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

  it("extracts fallback child-node text after sanitization keeps the html path active", () => {
    let parseCount = 0;
    global.DOMParser = class MockDomParser {
      parseFromString() {
        parseCount += 1;
        if (parseCount === 1) {
          return {
            body: {
              firstElementChild: createElementNode("div", [
                createElementNode("p", [createTextNode("Kept html")])
              ])
            }
          };
        }
        return {
          body: {
            firstElementChild: createElementNode("div", [
              createElementNode("span", [createTextNode("Loose text")]),
              { nodeType: 8, textContent: "ignore me" }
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

  it("tolerates execCommand failures on toolbar clicks", () => {
    const originalExecCommand = global.document.execCommand;
    global.document.execCommand = () => {
      throw new Error("format failed");
    };

    try {
      initTaskNotesEditor();
      assert.doesNotThrow(() => toolbar.dispatchEvent({ type: "click", target: boldButton }));
    } finally {
      global.document.execCommand = originalExecCommand;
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

  it("creates the toolbar through the parent insertBefore fallback", () => {
    const editorParent = createMockElement();
    const editor = createMockElement();
    delete editor.insertAdjacentElement;
    editorParent.appendChild(editor);

    const createdToolbar = ensureTaskNotesToolbar(editor);
    const toolbarBuffer = createdToolbar.children.find(
      (child) => child?.dataset?.testSkedpal === "task-notes-toolbar-buffer"
    );
    const headingToolbarButton = createdToolbar.children.find(
      (child) => child?.dataset?.commandId === "heading1"
    );

    assert.strictEqual(editorParent.children[0], createdToolbar);
    assert.strictEqual(editor.previousElementSibling, createdToolbar);
    assert.strictEqual(createdToolbar.dataset.testSkedpal, "task-notes-toolbar");
    assert.strictEqual(createdToolbar.children[0], toolbarBuffer);
    assert.strictEqual(
      createdToolbar.children.some((child) => child?.dataset?.commandId === "strikethrough"),
      true
    );
    assert.strictEqual(
      createdToolbar.children.some((child) => child?.dataset?.commandId === "heading1"),
      true
    );
    assert.strictEqual(
      createdToolbar.children.some((child) => child?.dataset?.commandId === "link"),
      true
    );
    assert.strictEqual(
      createdToolbar.children.some((child) => child?.dataset?.commandId === "checklist"),
      true
    );
    assert.strictEqual(
      createdToolbar.children.some((child) => child?.dataset?.commandId === "codeblock"),
      true
    );
    assert.strictEqual(toolbarBuffer?.disabled, true);
    assert.strictEqual(headingToolbarButton?.children?.[0]?.textContent, "H1");
    assert.strictEqual(headingToolbarButton?.children?.[0]?.dataset?.testSkedpal, "task-notes-toolbar-label");
    assert.strictEqual(headingToolbarButton?.children?.[0]?.dataset?.toolbarLabelVariant, "heading");
    [
      ["bold", "B"],
      ["italic", "I"],
      ["underline", "U"],
      ["strikethrough", "S"]
    ].forEach(([commandId, labelText]) => {
      const toolbarButton = createdToolbar.children.find((child) => child?.dataset?.commandId === commandId);
      const label = toolbarButton?.children?.[0];

      assert.strictEqual(label?.dataset?.testSkedpal, "task-notes-toolbar-label");
      assert.strictEqual(label?.dataset?.toolbarLabelVariant, commandId);
      assert.strictEqual(label?.textContent, labelText);
      assert.strictEqual(label?.children?.length, 0);
    });
  });

  it("returns null when there is no editor for toolbar creation and ignores empty editor prep", () => {
    assert.strictEqual(ensureTaskNotesToolbar(null), null);
    assert.doesNotThrow(() => prepareTaskNotesEditorElement(null));
  });

  it("prepares the notes editor element for local toolbar mode", () => {
    const editor = createMockElement();

    prepareTaskNotesEditorElement(editor);

    assert.strictEqual(editor.getAttribute("contenteditable"), "true");
    assert.strictEqual(editor.classList.contains("__editor"), true);
  });
});
