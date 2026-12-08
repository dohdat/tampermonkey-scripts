import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { initTaskZonesSettings, renderTaskZones } from "../src/ui/task-zones.js";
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
  const closeIcon = root.create("task-zone-modal-close", "button");
  modal.closeButtons = [closeButton, closeIcon];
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

  it("shows daily and weekly limits separately with named row actions", () => {
    state.settingsCache = { zones: [
      { id: "house", name: "House work", maxHoursPerDay: 2.5 },
      { id: "office", name: "Office", maxHoursPerWeek: 15 }
    ] };
    renderTaskZones();

    const [house, office] = global.document.getElementById("task-zone-list").children;
    assert.strictEqual(house.tagName, "LI");
    const [name, limits, edit, remove] = house.children;
    assert.strictEqual(name.textContent, "House work");
    assert.deepStrictEqual(limits.children.map((limit) => limit.textContent), ["2.5 h/day", "No week cap"]);
    assert.deepStrictEqual(office.children[1].children.map((limit) => limit.textContent), ["No day cap", "15 h/week"]);
    assert.strictEqual(edit.dataset.zoneEdit, "house");
    assert.strictEqual(edit.attributes["aria-label"], "Edit zone House work");
    assert.strictEqual(remove.dataset.zoneDelete, "house");
    assert.strictEqual(remove.attributes["aria-label"], "Delete zone House work");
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

    assert.strictEqual(root.getElementById("task-zone-modal").listeners.click, undefined);
    assert.strictEqual(root.getElementById("task-zone-modal").classList.contains("hidden"), false);
    root.getElementById("task-zone-cancel").listeners.click();
    assert.strictEqual(root.getElementById("task-zone-modal").classList.contains("hidden"), true);

    root.getElementById("task-zone-new").listeners.click();
    assert.strictEqual(root.getElementById("task-zone-name").value, "");
    root.listeners.keydown({ key: "Escape", preventDefault() {}, stopPropagation() {} });
    assert.strictEqual(root.getElementById("task-zone-modal").classList.contains("hidden"), true);

    cleanup();
    assert.strictEqual(root.getElementById("task-zone-form").listeners.submit, undefined);
    assert.strictEqual(root.listeners.keydown, undefined);
  });

  for (const closeId of ["task-zone-cancel", "task-zone-modal-close"]) {
    it(`preserves Edit zone fields while closing via ${closeId}`, () => {
      const root = global.document;
      const zone = { id: "house", name: "House work", maxHoursPerDay: 2, maxHoursPerWeek: 8 };
      state.settingsCache = { zones: [zone] };
      const cleanup = initTaskZonesSettings(() => assert.fail("Dismissing Edit zone must not save"));

      const modal = root.getElementById("task-zone-modal");
      const name = root.getElementById("task-zone-name");
      const daily = root.getElementById("task-zone-max-day");
      const weekly = root.getElementById("task-zone-max-week");
      const list = root.getElementById("task-zone-list");
      const editClick = { target: { closest: () => ({ dataset: { zoneEdit: zone.id } }) } };

      try {
        list.listeners.click(editClick);
        name.value = "Draft zone name";
        daily.value = 3;
        root.getElementById(closeId).listeners.click();

        assert.strictEqual(modal.classList.contains("hidden"), true);
        assert.deepStrictEqual([name.value, daily.value, weekly.value], ["Draft zone name", 3, 8]);
        assert.deepStrictEqual(state.settingsCache.zones, [zone]);

        list.listeners.click(editClick);
        assert.deepStrictEqual([name.value, daily.value, weekly.value], ["House work", 2, 8]);
      } finally {
        cleanup();
      }
    });
  }
});
