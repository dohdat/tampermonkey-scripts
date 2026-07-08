import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { initTaskZonesSettings } from "../src/ui/task-zones.js";
import { state } from "../src/ui/state/page-state.js";

class FakeClassList {
  constructor(initial = "") {
    this.values = new Set(String(initial).split(/\s+/).filter(Boolean));
  }

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  contains(name) {
    return this.values.has(name);
  }

  toggle(name, force) {
    const shouldAdd = force === undefined ? !this.contains(name) : Boolean(force);
    if (shouldAdd) {
      this.add(name);
    } else {
      this.values.delete(name);
    }
    return shouldAdd;
  }
}

class FakeElement {
  constructor(tagName = "div", id = "") {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.children = [];
    this.listeners = {};
    this.attributes = {};
    this.dataset = {};
    this.value = "";
    this.textContent = "";
    this.focused = false;
    this.classList = new FakeClassList();
    this.closeButtons = [];
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  querySelectorAll(selector) {
    return selector === "[data-task-zone-modal-close]" ? this.closeButtons : [];
  }

  focus() {
    this.focused = true;
  }
}

class FakeDocument {
  constructor() {
    this.elements = new Map();
    this.body = new FakeElement("body");
    this.listeners = {};
  }

  createElement(tagName) {
    return new FakeElement(tagName);
  }

  create(id, tagName = "div") {
    const element = new FakeElement(tagName, id);
    this.elements.set(id, element);
    return element;
  }

  getElementById(id) {
    return this.elements.get(id) || null;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }
}

const originalDocument = global.document;
const originalSettings = state.settingsCache;

function buildRefs() {
  const root = new FakeDocument();
  root.create("task-zone-list");
  const modal = root.create("task-zone-modal");
  modal.classList.add("hidden");
  root.create("task-zone-form", "form");
  root.create("task-zone-modal-title");
  root.create("task-zone-id", "input");
  root.create("task-zone-name", "input");
  root.create("task-zone-max-day", "input");
  root.create("task-zone-max-week", "input");
  root.create("task-zone-save", "button");
  root.create("task-zone-new", "button");
  root.create("task-zone", "select");
  root.create("subsection-task-zone", "select");
  const closeButton = root.create("task-zone-cancel", "button");
  modal.closeButtons = [closeButton];
  return root;
}

describe("task zone modal", () => {
  beforeEach(() => {
    global.document = buildRefs();
    state.settingsCache = { zones: [] };
  });

  afterEach(() => {
    global.document = originalDocument;
    state.settingsCache = originalSettings;
  });

  it("opens add and edit flows in a modal", () => {
    const root = global.document;
    const cleanup = initTaskZonesSettings(() => Promise.resolve());

    root.getElementById("task-zone-new").listeners.click();
    assert.strictEqual(root.getElementById("task-zone-modal").classList.contains("hidden"), false);
    assert.strictEqual(root.getElementById("task-zone-modal").attributes["aria-hidden"], "false");
    assert.strictEqual(root.getElementById("task-zone-modal-title").textContent, "Add zone");
    assert.strictEqual(root.getElementById("task-zone-name").focused, true);
    assert.strictEqual(root.body.classList.contains("modal-open"), true);

    root.getElementById("task-zone-name").value = "Draft";
    root.getElementById("task-zone-cancel").listeners.click();
    assert.strictEqual(root.getElementById("task-zone-modal").classList.contains("hidden"), true);
    assert.strictEqual(root.getElementById("task-zone-name").value, "");

    state.settingsCache = {
      zones: [{ id: "zone-house", name: "House work", maxHoursPerDay: 2, maxHoursPerWeek: null }]
    };
    root.getElementById("task-zone-list").listeners.click({
      target: { closest: () => ({ dataset: { zoneEdit: "zone-house" } }) }
    });
    assert.strictEqual(root.getElementById("task-zone-modal-title").textContent, "Edit zone");
    assert.strictEqual(root.getElementById("task-zone-id").value, "zone-house");
    assert.strictEqual(root.getElementById("task-zone-name").value, "House work");
    assert.strictEqual(root.getElementById("task-zone-max-day").value, 2);

    root.getElementById("task-zone-modal").listeners.click({ target: root.getElementById("task-zone-form") });
    assert.strictEqual(root.getElementById("task-zone-modal").classList.contains("hidden"), false);
    root.getElementById("task-zone-modal").listeners.click({ target: root.getElementById("task-zone-modal") });
    assert.strictEqual(root.getElementById("task-zone-modal").classList.contains("hidden"), true);

    root.getElementById("task-zone-new").listeners.click();
    root.listeners.keydown({ key: "Escape", preventDefault() {}, stopPropagation() {} });
    assert.strictEqual(root.getElementById("task-zone-modal").classList.contains("hidden"), true);

    cleanup();
    assert.strictEqual(root.getElementById("task-zone-form").listeners.submit, undefined);
    assert.strictEqual(root.listeners.keydown, undefined);
  });
});
