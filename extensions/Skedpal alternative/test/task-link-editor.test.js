import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.href = "";
    this.target = "";
    this.rel = "";
    this.style = {};
    this.parentElement = null;
    this._handlers = {};
    this._innerHTML = "";
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name),
      toggle: (name, force) => {
        const shouldAdd = force === undefined ? !this._classSet.has(name) : Boolean(force);
        if (shouldAdd) {
          this._classSet.add(name);
        } else {
          this._classSet.delete(name);
        }
        return shouldAdd;
      }
    };
  }

  get innerHTML() {
    return this._innerHTML;
  }

  set innerHTML(value) {
    this._innerHTML = String(value);
    if (value === "") {
      this.children = [];
    }
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  get nextSibling() {
    const siblings = this.parentElement?.children || [];
    return siblings[siblings.indexOf(this) + 1] || null;
  }

  insertBefore(child, referenceChild) {
    if (child.parentElement) {
      child.parentElement.children = child.parentElement.children.filter((node) => node !== child);
    }
    child.parentElement = this;
    const index = referenceChild ? this.children.indexOf(referenceChild) : -1;
    if (index === -1) {
      this.children.push(child);
    } else {
      this.children.splice(index, 0, child);
    }
    return child;
  }

  remove() {
    if (!this.parentElement) {return;}
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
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

  focus() {
    this.focused = true;
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {
      delete this._handlers[type];
    }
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

  getAttribute(name) {
    return this.attributes[name];
  }

  matches(selector) {
    if (selector === "a") {
      return this.tagName === "A";
    }
    if (selector === ".calendar-event") {
      return this.classList.contains("calendar-event");
    }
    if (selector === "[data-task-link-group]") {
      return Boolean(this.dataset.taskLinkGroup);
    }
    const exactTestMatch = selector.match(/^\[data-test-skedpal='([^']+)'\]$/u);
    if (exactTestMatch) {
      return this.dataset.testSkedpal === exactTestMatch[1];
    }
    const prefixTestMatch = selector.match(/^\[data-test-skedpal\^='([^']+)'\]$/u);
    if (prefixTestMatch) {
      return this.dataset.testSkedpal?.startsWith(prefixTestMatch[1]) || false;
    }
    const removeMatch = selector === "[data-task-link-remove='true']";
    if (removeMatch) {
      return this.dataset.taskLinkRemove === "true";
    }
    const dragHandleMatch = selector === "[data-task-link-drag-handle='true']";
    if (dragHandleMatch) {
      return this.dataset.taskLinkDragHandle === "true";
    }
    const openLinkMatch = selector === "[data-task-link-open='true']";
    if (openLinkMatch) {
      return this.dataset.taskLinkOpen === "true";
    }
    const headerActionMatch = selector === "[data-task-link-header-action='ignore']";
    if (headerActionMatch) {
      return this.dataset.taskLinkHeaderAction === "ignore";
    }
    return false;
  }

  getBoundingClientRect() {
    return { top: 0, height: 10 };
  }

  closest(selector) {
    let current = this;
    while (current) {
      if (current.matches(selector)) {return current;}
      current = current.parentElement;
    }
    return null;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (node) => {
      if (node.matches?.(selector)) {
        matches.push(node);
      }
      node.children.forEach(visit);
    };
    this.children.forEach(visit);
    return matches;
  }
}

const originalDocument = global.document;
const originalChrome = global.chrome;

function appendTestNode(parent, testId, tagName = "div") {
  const node = new FakeElement(tagName);
  node.setAttribute("data-test-skedpal", testId);
  parent.appendChild(node);
  return node;
}

function buildEditorDom(root = new FakeElement("div")) {
  const editor = appendTestNode(root, "task-link-inline-field", "section");
  const header = appendTestNode(editor, "task-link-label-row");
  const collapse = appendTestNode(header, "task-link-collapse", "button");
  appendTestNode(collapse, "task-link-collapse-icon", "span");
  appendTestNode(header, "task-link-header-icon", "span");
  appendTestNode(header, "task-link-inline-label");
  appendTestNode(header, "task-link-count", "span");
  const clear = appendTestNode(header, "task-link-clear", "button");
  clear.setAttribute("data-task-link-header-action", "ignore");
  const body = appendTestNode(editor, "task-link-body");
  const input = appendTestNode(body, "task-link-input", "textarea");
  input.id = "task-link";
  appendTestNode(body, "task-link-add", "button");
  const openAllControl = appendTestNode(body, "task-link-open-all-control", "label");
  appendTestNode(openAllControl, "task-link-open-all", "input");
  appendTestNode(body, "task-link-list");
  appendTestNode(body, "task-link-empty");
  return { root, editor, input };
}

function installDom(root, input) {
  const head = new FakeElement("head");
  const findById = (node, id) => {
    if (node?.id === id) {return node;}
    for (const child of node?.children || []) {
      const match = findById(child, id);
      if (match) {return match;}
    }
    return null;
  };
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    getElementById: (id) => (id === "task-link" ? input : findById(root, id) || findById(head, id)),
    head,
    querySelector: (selector) => root.querySelector(selector),
    querySelectorAll: (selector) => root.querySelectorAll(selector)
  };
}

function byTest(root, testId) {
  return root.querySelector(`[data-test-skedpal='${testId}']`);
}

describe("task link editor", () => {
  let renderTaskLinkEditor = null;
  let setupTaskLinkEditor = null;

  beforeEach(async () => {
    installDom(new FakeElement("div"), null);
    ({ renderTaskLinkEditor, setupTaskLinkEditor } = await import("../src/ui/tasks/task-link-editor.js"));
  });

  afterEach(() => {
    global.document = originalDocument;
    global.chrome = originalChrome;
  });

  it("renders titled markdown links as editable rows", () => {
    const { root, input } = buildEditorDom();
    installDom(root, input);
    input.value = "[Confluence page](https://splunk.atlassian.net/wiki/spaces/PROD)\n[Slack thread](https://splunk.slack.com/archives/C071YKSMQ4X)";

    renderTaskLinkEditor(input);

    const rows = root.querySelectorAll("[data-test-skedpal='task-link-row']");
    assert.strictEqual(rows.length, 2);
    assert.strictEqual(byTest(root, "task-link-count").textContent, "2");
    assert.strictEqual(rows[0].querySelector("[data-test-skedpal='task-link-title-input']").value, "Confluence page");
    assert.strictEqual(rows[1].querySelector("[data-test-skedpal='task-link-url-input']").value, "https://splunk.slack.com/archives/C071YKSMQ4X");
    assert.strictEqual(rows[0].querySelector("[data-test-skedpal='task-link-open-0']").getAttribute("href"), "https://splunk.atlassian.net/wiki/spaces/PROD");
    assert.strictEqual(byTest(root, "task-link-empty").classList.contains("hidden"), true);
  });

  it("syncs row edits back to the hidden markdown value", () => {
    const { root, input } = buildEditorDom();
    installDom(root, input);
    input.value = "https://old.example";
    const cleanups = [];
    setupTaskLinkEditor(cleanups);

    const row = root.querySelector("[data-test-skedpal='task-link-row']");
    row.querySelector("[data-test-skedpal='task-link-title-input']").value = "Spec";
    row.querySelector("[data-test-skedpal='task-link-url-input']").value = "https://new.example/spec";
    byTest(root, "task-link-list")._handlers.input({
      currentTarget: byTest(root, "task-link-list")
    });

    assert.strictEqual(input.value, "[Spec](https://new.example/spec)");
    assert.strictEqual(byTest(root, "task-link-count").textContent, "1");
    assert.strictEqual(row.querySelector("[data-test-skedpal^='task-link-open-']").getAttribute("href"), "https://new.example/spec");
    assert.strictEqual(row.querySelector("[data-test-skedpal^='task-link-url-icon-']"), null);
    cleanups.forEach((cleanup) => cleanup());
    assert.strictEqual(byTest(root, "task-link-list")._handlers.input, undefined);
  });

  it("shows Open all only when the editor contains two distinct usable links", () => {
    const { root, input } = buildEditorDom();
    installDom(root, input);
    input.value = "example.com";
    setupTaskLinkEditor([]);

    const control = byTest(root, "task-link-open-all-control");
    const add = byTest(root, "task-link-add");
    const list = byTest(root, "task-link-list");
    assert.ok(control.classList.contains("hidden"));

    add._handlers.click({ currentTarget: add, preventDefault() {} });
    assert.ok(control.classList.contains("hidden"));
    const urlInput = byTest(list.children[1], "task-link-url-input");
    urlInput.value = "https://example.com/";
    list._handlers.input({ currentTarget: list });
    assert.ok(control.classList.contains("hidden"));

    urlInput.value = "https://second.example/task";
    list._handlers.input({ currentTarget: list });
    assert.ok(!control.classList.contains("hidden"));

    list._handlers.click({
      currentTarget: list,
      target: byTest(list.children[1], "task-link-remove-1"),
      preventDefault() {}
    });
    assert.ok(control.classList.contains("hidden"));
  });

  it("opens grouped links from the Calendar link icon or Tasks view title", async () => {
    const { setupTaskLinkOpening } = await import("../src/ui/tasks/task-link-opening.js");
    const { buildTaskTitleText } = await import("../src/ui/tasks/task-title-elements.js");
    const { buildEventTitle } = await import("../src/ui/calendar-event-title.js");
    const { buildScheduledEvent } = await import("../src/ui/calendar-helpers.js");
    const { resolveCalendarEventOpenDecision } = await import("../src/ui/calendar-interaction-routing.js");
    const root = new FakeElement("main");
    const task = {
      title: "Review MRs",
      link: "example.com\nhttps://example.com/\n[Second](https://second.example/task)\nhttps://%\njavascript://example.com"
    };
    const calls = [];
    global.chrome = { tabs: { create: async (properties) => calls.push(properties) } };
    const cleanup = setupTaskLinkOpening(root);
    const taskTitle = root.appendChild(buildTaskTitleText(task, "", false));
    const taskLink = taskTitle.appendChild(new FakeElement("a"));
    const event = buildScheduledEvent(task, {
      start: "2026-12-02T18:00:00Z",
      end: "2026-12-02T18:15:00Z"
    }, 0, new Set());
    const calendarBlock = root.appendChild(new FakeElement("div"));
    calendarBlock.classList.add("calendar-event");
    const calendarTitle = calendarBlock.appendChild(buildEventTitle({ event }));
    const calendarTitleText = byTest(calendarTitle, "calendar-event-title-link-text");
    const calendarIconLink = byTest(calendarTitle, "calendar-event-title-link");
    const calendarIcon = byTest(calendarTitle, "calendar-event-title-link-icon");
    assert.strictEqual(calendarTitleText.tagName, "SPAN");
    assert.strictEqual(calendarTitleText.getAttribute("data-skedpal-tooltip"), undefined);
    assert.strictEqual(calendarIconLink.getAttribute("data-skedpal-tooltip"), "Open all task links");
    assert.strictEqual(calendarTitle.querySelectorAll("[data-test-skedpal='calendar-event-title-link-icon']").length, 1);
    const ungroupedTitle = root.appendChild(buildEventTitle({
      event: { ...event, link: "https://example.com/\nhttps://second.example/task", openAllLinks: false }
    }));
    const nativeLink = ungroupedTitle.querySelector("a");
    assert.strictEqual(ungroupedTitle.querySelectorAll("[data-test-skedpal='calendar-event-title-link-icon']").length, 2);
    const expectedTabs = [
      { url: "https://example.com/", active: false },
      { url: "https://second.example/task", active: false }
    ];

    const clicks = [
      [taskLink, true],
      [calendarTitleText, false],
      [calendarIcon, true],
      [nativeLink, false]
    ];
    for (const [target, opensGroup] of clicks) {
      const previousCount = calls.length;
      const click = {
        target,
        preventDefault() {this.defaultPrevented = true;},
        stopPropagation() {this.stopped = true;}
      };
      root._handlers.click(click);
      assert.strictEqual(Boolean(click.defaultPrevented), opensGroup);
      assert.strictEqual(Boolean(click.stopped), opensGroup);
      assert.deepStrictEqual(calls.slice(previousCount), opensGroup ? expectedTabs : []);
    }
    const routingOptions = { getEventMetaFromBlockFn: () => event };
    assert.strictEqual(resolveCalendarEventOpenDecision({ target: calendarTitleText }, routingOptions).type, "open-task");
    assert.strictEqual(resolveCalendarEventOpenDecision({ target: calendarIcon }, routingOptions).type, "ignore");

    cleanup();
    assert.strictEqual(root._handlers.click, undefined);
  });

  it("adds, removes, and clears link rows", () => {
    const { root, editor, input } = buildEditorDom();
    installDom(root, input);
    input.value = "";
    const cleanups = [];
    setupTaskLinkEditor(cleanups);

    byTest(root, "task-link-add")._handlers.click({
      currentTarget: byTest(root, "task-link-add"),
      preventDefault() {}
    });
    let rows = root.querySelectorAll("[data-test-skedpal='task-link-row']");
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].querySelector("[data-test-skedpal='task-link-title-input']").focused, true);
    assert.strictEqual(rows[0].querySelector("[data-test-skedpal='task-link-open-0']").getAttribute("aria-disabled"), "true");

    rows[0].querySelector("[data-test-skedpal='task-link-url-input']").value = "example.com";
    byTest(root, "task-link-list")._handlers.input({
      currentTarget: byTest(root, "task-link-list")
    });
    assert.strictEqual(input.value, "example.com");
    assert.strictEqual(rows[0].querySelector("[data-test-skedpal='task-link-open-0']").getAttribute("href"), "https://example.com");

    rows[0].querySelector("[data-test-skedpal='task-link-url-input']").value = "";
    byTest(root, "task-link-list")._handlers.input({
      currentTarget: byTest(root, "task-link-list")
    });
    assert.strictEqual(rows[0].querySelector("[data-test-skedpal='task-link-open-0']").getAttribute("href"), undefined);
    assert.strictEqual(rows[0].querySelector("[data-test-skedpal='task-link-open-0']").getAttribute("aria-disabled"), "true");

    rows[0].querySelector("[data-test-skedpal='task-link-url-input']").value = "https://example.com";
    byTest(root, "task-link-list")._handlers.input({
      currentTarget: byTest(root, "task-link-list")
    });

    rows[0].querySelector("[data-task-link-remove='true']")._handlers.click?.({ preventDefault() {} });
    byTest(root, "task-link-list")._handlers.click({
      currentTarget: byTest(root, "task-link-list"),
      target: rows[0].querySelector("[data-task-link-remove='true']"),
      preventDefault() {}
    });
    assert.strictEqual(root.querySelectorAll("[data-test-skedpal='task-link-row']").length, 0);
    assert.strictEqual(input.value, "");

    byTest(root, "task-link-add")._handlers.click({
      currentTarget: byTest(root, "task-link-add"),
      preventDefault() {}
    });
    byTest(root, "task-link-clear")._handlers.click({
      currentTarget: byTest(root, "task-link-clear"),
      preventDefault() {}
    });
    assert.strictEqual(root.querySelectorAll("[data-test-skedpal='task-link-row']").length, 0);

    assert.strictEqual(editor.dataset.collapsed, undefined);
  });

  it("reorders rows by dragging the handle and syncs markdown order", () => {
    const { root, input } = buildEditorDom();
    installDom(root, input);
    input.value = "[First](https://first.example)\n[Second](https://second.example)\n[Third](https://third.example)";
    setupTaskLinkEditor([]);

    const list = byTest(root, "task-link-list");
    const rows = root.querySelectorAll("[data-test-skedpal='task-link-row']");
    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      setData(type, value) {
        this.type = type;
        this.value = value;
      }
    };

    list._handlers.dragstart({
      target: rows[0].querySelector("[data-task-link-drag-handle='true']"),
      dataTransfer
    });
    assert.strictEqual(rows[0].classList.contains("sortable-ghost"), true);
    assert.strictEqual(rows[0].classList.contains("sortable-chosen"), true);
    list._handlers.dragover({
      currentTarget: list,
      target: rows[2],
      clientY: 10,
      dataTransfer,
      preventDefault() {}
    });
    assert.deepStrictEqual(
      list.children.map((row) => row.querySelector("[data-test-skedpal='task-link-title-input']").value),
      ["Second", "Third", "First"]
    );
    assert.strictEqual(dataTransfer.dropEffect, "move");
    list._handlers.drop({ currentTarget: list, preventDefault() {} });

    assert.strictEqual(
      input.value,
      "[Second](https://second.example)\n[Third](https://third.example)\n[First](https://first.example)"
    );
    assert.strictEqual(root.querySelectorAll("[data-test-skedpal='task-link-row']").length, 3);
    assert.strictEqual(rows[0].classList.contains("sortable-ghost"), false);
    assert.strictEqual(dataTransfer.effectAllowed, "move");
    assert.strictEqual(dataTransfer.dropEffect, "move");
  });

  it("arms row dragging from the handle and resets draggable state", () => {
    const { root, input } = buildEditorDom();
    installDom(root, input);
    input.value = "[First](https://first.example)\n[Second](https://second.example)";
    setupTaskLinkEditor([]);

    const list = byTest(root, "task-link-list");
    const rows = root.querySelectorAll("[data-test-skedpal='task-link-row']");
    const handle = rows[0].querySelector("[data-task-link-drag-handle='true']");

    assert.strictEqual(rows[0].draggable, undefined);
    list._handlers.pointerdown({
      currentTarget: list,
      target: handle,
      pointerId: 1
    });
    assert.strictEqual(rows[0].draggable, true);
    assert.strictEqual(rows[0].dataset.dragArmed, "true");
    list._handlers.pointerup({
      currentTarget: list
    });
    assert.strictEqual(rows[0].draggable, false);
    assert.strictEqual(rows[0].dataset.dragArmed, undefined);

    list._handlers.pointerdown({
      currentTarget: list,
      target: handle,
      pointerId: 1
    });

    list._handlers.dragstart({
      target: rows[0]
    });
    assert.strictEqual(rows[0].classList.contains("sortable-drag"), true);
    list._handlers.dragover({
      currentTarget: list,
      target: rows[1],
      clientY: 10,
      preventDefault() {}
    });
    assert.deepStrictEqual(
      list.children.map((row) => row.querySelector("[data-test-skedpal='task-link-title-input']").value),
      ["Second", "First"]
    );
    list._handlers.drop({ currentTarget: list, preventDefault() {} });

    assert.strictEqual(
      input.value,
      "[Second](https://second.example)\n[First](https://first.example)"
    );
    assert.strictEqual(rows[0].draggable, false);
    assert.strictEqual(rows[0].dataset.dragArmed, undefined);
  });

  it("restores the original order when a drag is canceled", () => {
    const { root, input } = buildEditorDom();
    installDom(root, input);
    input.value = "[First](https://first.example)\n[Second](https://second.example)";
    setupTaskLinkEditor([]);

    const list = byTest(root, "task-link-list");
    const rows = root.querySelectorAll("[data-test-skedpal='task-link-row']");
    list._handlers.dragstart({
      target: rows[0].querySelector("[data-task-link-drag-handle='true']")
    });
    list._handlers.dragover({
      currentTarget: list,
      target: rows[1],
      clientY: 10,
      preventDefault() {}
    });

    assert.deepStrictEqual(
      list.children.map((row) => row.querySelector("[data-test-skedpal='task-link-title-input']").value),
      ["Second", "First"]
    );

    list._handlers.dragend({ currentTarget: list });

    assert.deepStrictEqual(
      list.children.map((row) => row.querySelector("[data-test-skedpal='task-link-title-input']").value),
      ["First", "Second"]
    );
    assert.strictEqual(input.value, "[First](https://first.example)\n[Second](https://second.example)");
  });

  it("ignores non-handle drags and cleans up dragend state", () => {
    const { root, input } = buildEditorDom();
    installDom(root, input);
    input.value = "[First](https://first.example)\n[Second](https://second.example)";
    setupTaskLinkEditor([]);

    const list = byTest(root, "task-link-list");
    const rows = root.querySelectorAll("[data-test-skedpal='task-link-row']");

    list._handlers.dragstart({
      target: rows[0].querySelector("[data-test-skedpal='task-link-title-input']")
    });
    assert.strictEqual(rows[0].dataset.dragging, undefined);

    list._handlers.dragstart({
      target: rows[0].querySelector("[data-task-link-drag-handle='true']")
    });
    assert.strictEqual(rows[0].dataset.dragging, "true");
    list._handlers.dragend({ currentTarget: list });
    assert.strictEqual(rows[0].dataset.dragging, undefined);
  });

  it("handles no-op dragover and can insert before a target row", () => {
    const { root, input } = buildEditorDom();
    installDom(root, input);
    input.value = "[First](https://first.example)\n[Second](https://second.example)";
    setupTaskLinkEditor([]);

    const list = byTest(root, "task-link-list");
    const rows = root.querySelectorAll("[data-test-skedpal='task-link-row']");

    list._handlers.dragover({
      currentTarget: list,
      target: rows[1],
      clientY: 0,
      preventDefault() {}
    });
    assert.strictEqual(input.value, "[First](https://first.example)\n[Second](https://second.example)");

    list._handlers.dragstart({
      target: rows[1].querySelector("[data-task-link-drag-handle='true']")
    });
    list._handlers.dragover({
      currentTarget: list,
      target: rows[0],
      clientY: 0,
      preventDefault() {}
    });
    assert.deepStrictEqual(
      list.children.map((row) => row.querySelector("[data-test-skedpal='task-link-title-input']").value),
      ["Second", "First"]
    );
    list._handlers.drop({ currentTarget: list, preventDefault() {} });

    assert.strictEqual(input.value, "[Second](https://second.example)\n[First](https://first.example)");
  });

  it("leaves collapse clicks to the shared modal section handler", () => {
    const root = new FakeElement("div");
    const first = buildEditorDom(root);
    const second = buildEditorDom(root);
    installDom(root, first.input);
    setupTaskLinkEditor([]);

    assert.strictEqual(first.editor.dataset.collapsed, undefined);
    assert.strictEqual(second.editor.dataset.collapsed, undefined);
    assert.strictEqual(byTest(second.editor, "task-link-label-row")._handlers.click, undefined);
    assert.strictEqual(byTest(second.editor, "task-link-collapse")._handlers.click, undefined);
  });

  it("ignores setup when the link editor is absent", () => {
    const root = new FakeElement("div");
    const input = new FakeElement("textarea");
    installDom(root, input);
    const cleanups = [];

    setupTaskLinkEditor(cleanups);

    assert.deepStrictEqual(cleanups, []);
  });

  it("handles incomplete editor controls and ignored row clicks", () => {
    const { root, editor, input } = buildEditorDom();
    installDom(root, input);
    const list = byTest(root, "task-link-list");
    const body = byTest(root, "task-link-body");
    const cleanups = [];
    setupTaskLinkEditor(cleanups);

    list._handlers.click({
      currentTarget: list,
      target: list,
      preventDefault() {}
    });
    assert.strictEqual(input.value, "");

    body.children = body.children.filter((child) => child !== list);
    list.parentElement = null;
    byTest(root, "task-link-add")._handlers.click({
      currentTarget: byTest(root, "task-link-add"),
      preventDefault() {}
    });
    assert.strictEqual(root.querySelector("[data-test-skedpal='task-link-row']"), null);

    assert.strictEqual(editor.dataset.collapsed, undefined);
  });
});
