import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import {
  cleanupTaskModalSections,
  expandTaskModalNotesSection,
  initTaskModalSections,
  resetTaskModalSections
} from "../src/ui/task-modal-sections.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.className = "";
    this._classSet = new Set();
    this._handlers = {};
    this.parentElement = null;
    this.setAttribute("data-test-skedpal", `test-${this.tagName.toLowerCase()}`);
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {
      delete this._handlers[type];
    }
  }

  matches(selector) {
    if (!selector) {return false;}
    if (selector.startsWith(".")) {
      return this._classSet.has(selector.slice(1));
    }
    if (selector.startsWith("[data-")) {
      const match = selector.match(/\[data-([a-z-]+)="([^"]+)"\]/);
      if (!match) {return false;}
      const key = match[1]
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      return this.dataset[key] === match[2];
    }
    if (selector === "form") {
      return this.tagName === "FORM";
    }
    if (selector.includes(",")) {
      return selector
        .split(",")
        .map((part) => part.trim().toUpperCase())
        .includes(this.tagName);
    }
    return this.tagName === selector.toUpperCase();
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches(selector)) {return node;}
      node = node.parentElement;
    }
    return null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (node) => {
      if (node.matches(selector)) {
        matches.push(node);
      }
      node.children.forEach((child) => visit(child));
    };
    visit(this);
    return matches;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function buildSection(id, { collapsed = false, testId = "" } = {}) {
  const section = new FakeElement("section");
  section.setAttribute("data-collapsible", "true");
  section.dataset.collapsed = collapsed ? "true" : "false";
  if (testId) {
    section.setAttribute("data-test-skedpal", testId);
  }
  const header = new FakeElement("div");
  header.classList.add("task-modal__section-header");
  const toggle = new FakeElement("button");
  toggle.classList.add("task-modal__section-toggle");
  const content = new FakeElement("div");
  content.classList.add("task-modal__section-content");
  header.appendChild(toggle);
  section.appendChild(header);
  section.appendChild(content);
  section.id = id;
  return { section, header, toggle, content };
}

describe("task modal sections", () => {
  let form = null;
  let sectionA = null;
  let sectionB = null;
  let sectionC = null;
  let notesInput = null;
  const originalWindow = global.window;
  const originalDocument = global.document;

  beforeEach(() => {
    const builtA = buildSection("section-a", {
      collapsed: true,
      testId: "task-modal-section-time"
    });
    const builtB = buildSection("section-b", { collapsed: false });
    const builtC = buildSection("section-c", {
      collapsed: true,
      testId: "task-modal-section-organization"
    });
    sectionA = builtA;
    sectionB = builtB;
    sectionC = builtC;
    sectionB.section.setAttribute("data-test-skedpal", "task-modal-section-notes");
    form = new FakeElement("form");
    form.appendChild(builtA.section);
    form.appendChild(builtB.section);
    form.appendChild(builtC.section);
    notesInput = { value: "" };

    global.document = {
      getElementById: (id) => {
        if (id === "task-form") {return form;}
        if (id === "task-notes") {return notesInput;}
        return null;
      }
    };
    global.window = {
      _handlers: {},
      addEventListener: (type, handler) => {
        global.window._handlers[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (global.window._handlers[type] === handler) {
          delete global.window._handlers[type];
        }
      }
    };
    cleanupTaskModalSections();
  });

  afterEach(() => {
    global.window = originalWindow;
    global.document = originalDocument;
  });

  it("resets modal sections to keep the combined setup section expanded", () => {
    resetTaskModalSections();
    assert.strictEqual(sectionA.section.dataset.collapsed, "false");
    assert.strictEqual(sectionB.section.dataset.collapsed, "true");
    assert.strictEqual(sectionC.section.dataset.collapsed, "true");
  });

  it("keeps all task properties visible when opening or focusing a section in the shared layout", () => {
    form.dataset.taskPropertyLayout = "true";
    const cleanup = initTaskModalSections();

    try {
      resetTaskModalSections();
      assert.strictEqual(expandTaskModalNotesSection(), sectionB.section);
      sectionB.toggle._handlers.click({ currentTarget: sectionB.toggle });
      sectionA.header._handlers.click({ currentTarget: sectionA.header, target: sectionA.header });

      for (const { section, content } of [sectionA, sectionB, sectionC]) {
        assert.strictEqual(section.dataset.collapsed, "false");
        assert.strictEqual(content.attributes["aria-hidden"], "false");
      }
    } finally {
      cleanup();
    }
  });

  it("closes the nested more options disclosure when modal sections reset", () => {
    const moreOptions = new FakeElement("details");
    moreOptions.setAttribute("data-test-skedpal", "task-organization-more");
    moreOptions.open = true;
    form.appendChild(moreOptions);

    resetTaskModalSections();

    assert.strictEqual(moreOptions.open, false);
  });

  it("does not expand the links section when notes already exist", () => {
    notesInput.value = "Existing notes";

    resetTaskModalSections();

    assert.strictEqual(sectionA.section.dataset.collapsed, "false");
    assert.strictEqual(sectionB.section.dataset.collapsed, "true");
    assert.strictEqual(sectionC.section.dataset.collapsed, "true");
  });

  it("expands the notes section and collapses siblings on demand", () => {
    resetTaskModalSections();

    const expanded = expandTaskModalNotesSection();

    assert.strictEqual(expanded, sectionB.section);
    assert.strictEqual(sectionA.section.dataset.collapsed, "true");
    assert.strictEqual(sectionB.section.dataset.collapsed, "false");
  });

  it("toggles section collapse and collapses siblings", () => {
    const cleanup = initTaskModalSections();

    sectionA.toggle._handlers.click({ currentTarget: sectionA.toggle });

    assert.strictEqual(sectionA.section.dataset.collapsed, "false");
    assert.strictEqual(sectionB.section.dataset.collapsed, "true");
    assert.strictEqual(sectionA.content.attributes["aria-hidden"], "false");

    cleanup();
    assert.strictEqual(sectionA.toggle._handlers.click, undefined);
  });

  it("collapses the links section when another modal section expands", () => {
    const builtLinks = buildSection("task-links", { collapsed: false });
    builtLinks.section.setAttribute("data-test-skedpal", "task-link-inline-field");
    form.appendChild(builtLinks.section);
    const cleanup = initTaskModalSections();

    sectionA.toggle._handlers.click({ currentTarget: sectionA.toggle });

    assert.strictEqual(sectionA.section.dataset.collapsed, "false");
    assert.strictEqual(builtLinks.section.dataset.collapsed, "true");
    assert.strictEqual(builtLinks.toggle.attributes["aria-expanded"], "false");

    cleanup();
  });

  it("ignores header clicks that originate from buttons", () => {
    initTaskModalSections();
    const previous = sectionB.section.dataset.collapsed;

    sectionB.header._handlers.click({
      currentTarget: sectionB.header,
      target: sectionB.toggle
    });

    assert.strictEqual(sectionB.section.dataset.collapsed, previous);
  });

  it("toggles sections when header clicks are not interactive", () => {
    initTaskModalSections();
    const previous = sectionB.section.dataset.collapsed;

    sectionB.header._handlers.click({
      currentTarget: sectionB.header,
      target: sectionB.header
    });

    assert.notStrictEqual(sectionB.section.dataset.collapsed, previous);
  });

  it("ignores header clicks that target other inputs", () => {
    initTaskModalSections();
    const input = new FakeElement("input");
    sectionB.header.appendChild(input);
    const previous = sectionB.section.dataset.collapsed;

    sectionB.header._handlers.click({
      currentTarget: sectionB.header,
      target: input
    });

    assert.strictEqual(sectionB.section.dataset.collapsed, previous);
  });

  it("cleans up when the pagehide event fires", () => {
    initTaskModalSections();

    global.window._handlers.pagehide();

    assert.strictEqual(global.window._handlers.pagehide, undefined);
    assert.strictEqual(sectionA.toggle._handlers.click, undefined);
  });

  it("returns a no-op cleanup when the form is missing", () => {
    global.document.getElementById = () => null;
    const cleanup = initTaskModalSections();
    assert.strictEqual(typeof cleanup, "function");
    assert.doesNotThrow(() => cleanup());
  });
});
