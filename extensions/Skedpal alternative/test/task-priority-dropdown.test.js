import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeClassList {
  constructor(owner) {
    this.owner = owner;
    this.tokens = new Set();
  }

  add(...tokens) {
    tokens.forEach((token) => this.tokens.add(token));
    this.owner.className = [...this.tokens].join(" ");
  }

  remove(...tokens) {
    tokens.forEach((token) => this.tokens.delete(token));
    this.owner.className = [...this.tokens].join(" ");
  }

  toggle(token, force) {
    if (force === true) {
      this.add(token);
      return true;
    }
    if (force === false) {
      this.remove(token);
      return false;
    }
    if (this.tokens.has(token)) {
      this.remove(token);
      return false;
    }
    this.add(token);
    return true;
  }

  contains(token) {
    return this.tokens.has(token);
  }
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.classList = new FakeClassList(this);
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
    this.listeners = new Map();
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (!name.startsWith("data-")) {return;}
    const key = name
      .slice(5)
      .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    this.dataset[key] = String(value);
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  addEventListener(type, handler) {
    this.listeners.set(type, handler);
  }

  removeEventListener(type) {
    this.listeners.delete(type);
  }

  dispatchEvent(event) {
    const handler = this.listeners.get(event.type);
    if (handler) {
      handler({ currentTarget: this, target: this, key: event.key });
    }
    return true;
  }

  closest(selector) {
    let current = this;
    while (current) {
      if (matchesSelector(current, selector)) {return current;}
      current = current.parentNode;
    }
    return null;
  }

  contains(target) {
    if (target === this) {return true;}
    return this.children.some((child) => child.contains?.(target));
  }

  querySelector(selector) {
    return querySelectorFrom(this, selector, true);
  }

  querySelectorAll(selector) {
    return querySelectorFrom(this, selector, false);
  }
}

function matchesSelector(element, selector) {
  if (!element || !selector) {return false;}
  const dataValueMatch = selector.match(/^\[data-value="(.+)"\]$/);
  if (dataValueMatch) {
    return element.attributes["data-value"] === dataValueMatch[1];
  }
  if (selector.startsWith(".")) {
    return element.classList.contains(selector.slice(1));
  }
  if (selector.includes(".")) {
    const [tagName, className] = selector.split(".");
    return element.tagName.toLowerCase() === tagName.toLowerCase() &&
      element.classList.contains(className);
  }
  return element.tagName.toLowerCase() === selector.toLowerCase();
}

function querySelectorFrom(root, selector, firstOnly) {
  const results = [];
  for (const child of root.children) {
    if (matchesSelector(child, selector)) {
      results.push(child);
      if (firstOnly) {return child;}
    }
    const nested = querySelectorFrom(child, selector, firstOnly);
    if (firstOnly && nested) {return nested;}
    if (!firstOnly && nested.length) {
      results.push(...nested);
    }
  }
  return firstOnly ? null : results;
}

function buildPriorityDropdownFixture() {
  const wrap = new FakeElement("div");
  wrap.classList.add("priority-dropdown");

  const trigger = new FakeElement("button");
  trigger.classList.add("priority-dropdown__trigger");
  trigger.setAttribute("aria-expanded", "false");
  const triggerIcon = new FakeElement("span");
  triggerIcon.classList.add("priority-dropdown__icon");
  const triggerLabel = new FakeElement("span");
  triggerLabel.classList.add("priority-dropdown__label");
  const triggerMeta = new FakeElement("span");
  triggerMeta.classList.add("priority-dropdown__meta");
  const triggerValue = new FakeElement("span");
  triggerValue.classList.add("priority-dropdown__value");
  trigger.appendChild(triggerIcon);
  trigger.appendChild(triggerLabel);
  trigger.appendChild(triggerMeta);
  trigger.appendChild(triggerValue);

  const menu = new FakeElement("div");
  menu.classList.add("priority-dropdown__menu");
  menu.classList.add("hidden");

  const option = new FakeElement("button");
  option.classList.add("priority-dropdown__option");
  option.dataset.value = "5";
  option.setAttribute("data-value", "5");
  const optionIcon = new FakeElement("span");
  optionIcon.classList.add("priority-dropdown__icon");
  optionIcon.innerHTML = "<svg></svg>";
  const optionLabel = new FakeElement("span");
  optionLabel.classList.add("priority-dropdown__label");
  optionLabel.textContent = "P1 - highest priority";
  const optionMeta = new FakeElement("span");
  optionMeta.classList.add("priority-dropdown__meta");
  option.appendChild(optionIcon);
  option.appendChild(optionLabel);
  option.appendChild(optionMeta);
  menu.appendChild(option);

  const select = new FakeElement("select");
  select.classList.add("priority-select");
  select.value = "5";

  wrap.appendChild(trigger);
  wrap.appendChild(menu);
  wrap.appendChild(select);

  return {
    wrap,
    trigger,
    menu,
    select,
    triggerIcon,
    optionIcon,
    triggerLabel,
    option
  };
}

function buildInvalidPriorityDropdownFixture() {
  const wrap = new FakeElement("div");
  wrap.classList.add("priority-dropdown");
  return { wrap };
}

describe("task priority dropdown", () => {
  beforeEach(() => {
    const fixture = buildPriorityDropdownFixture();
    const documentListeners = new Map();
    const windowListeners = new Map();
    global.document = {
      querySelectorAll: (selector) => (selector === ".priority-dropdown" ? [fixture.wrap] : []),
      addEventListener: (type, handler) => documentListeners.set(type, handler),
      removeEventListener: (type) => documentListeners.delete(type)
    };
    global.window = {
      addEventListener: (type, handler) => windowListeners.set(type, handler),
      removeEventListener: (type) => windowListeners.delete(type)
    };
    global.Event = class {
      constructor(type, init = {}) {
        this.type = type;
        this.key = init.key;
      }
    };
    global.__priorityDropdownFixture = fixture;
    global.__priorityDropdownDocumentListeners = documentListeners;
    global.__priorityDropdownWindowListeners = windowListeners;
  });

  it("normalizes priority dropdown icons to the filled flag style", async () => {
    const fixture = global.__priorityDropdownFixture;
    const { cleanupTaskPriorityDropdown, initTaskPriorityDropdown } =
      await import("../src/ui/tasks/task-priority-dropdown.js");

    cleanupTaskPriorityDropdown();
    initTaskPriorityDropdown();

    assert.ok(fixture.optionIcon.innerHTML.includes('fill="currentColor"'));
    assert.ok(fixture.optionIcon.innerHTML.includes('width="16"'));
    assert.ok(fixture.triggerIcon.innerHTML.includes('fill="currentColor"'));
    assert.strictEqual(fixture.triggerLabel.textContent, "P1");
    assert.strictEqual(fixture.option.getAttribute("aria-selected"), "true");
  });

  it("opens, selects, and closes the dropdown through shared handlers", async () => {
    const fixture = global.__priorityDropdownFixture;
    const documentListeners = global.__priorityDropdownDocumentListeners;
    const { cleanupTaskPriorityDropdown, initTaskPriorityDropdown } =
      await import("../src/ui/tasks/task-priority-dropdown.js");

    cleanupTaskPriorityDropdown();
    initTaskPriorityDropdown();

    fixture.trigger.dispatchEvent(new Event("click"));
    assert.strictEqual(fixture.trigger.getAttribute("aria-expanded"), "true");
    assert.strictEqual(fixture.menu.classList.contains("hidden"), false);

    fixture.option.dispatchEvent(new Event("click"));
    assert.strictEqual(fixture.select.value, "5");
    assert.strictEqual(fixture.trigger.getAttribute("aria-expanded"), "false");
    assert.strictEqual(fixture.menu.classList.contains("hidden"), true);

    fixture.trigger.dispatchEvent(new Event("click"));
    documentListeners.get("keydown")({ key: "Escape" });
    assert.strictEqual(fixture.menu.classList.contains("hidden"), true);

    fixture.trigger.dispatchEvent(new Event("click"));
    documentListeners.get("click")({ target: new FakeElement("div") });
    assert.strictEqual(fixture.menu.classList.contains("hidden"), true);
  });

  it("anchors the menu in the top layer and dismisses it without closing its dialog", async () => {
    const { menu, trigger, wrap } = global.__priorityDropdownFixture;
    const { cleanupTaskPriorityDropdown, initTaskPriorityDropdown } =
      await import("../src/ui/tasks/task-priority-dropdown.js");
    const originalCss = globalThis.CSS;
    cleanupTaskPriorityDropdown();
    globalThis.CSS = { supports: (name) => name === "anchor-scope" };
    let open = false;
    menu.showPopover = () => { open = true; };
    menu.hidePopover = () => { open = false; };
    menu.matches = (selector) => selector === ":popover-open" && open;
    menu.removeAttribute = (name) => { delete menu.attributes[name]; };
    try {
      initTaskPriorityDropdown();
      trigger.dispatchEvent(new Event("click"));
      assert.strictEqual(open, true);
      let stopped = false;
      wrap.listeners.get("keydown")({ key: "Escape", stopPropagation: () => { stopped = true; } });
      assert.strictEqual(open, false);
      assert.strictEqual(stopped, true);
      trigger.dispatchEvent(new Event("click"));
      cleanupTaskPriorityDropdown();
      assert.strictEqual(open, false);
      assert.strictEqual(menu.getAttribute("popover"), undefined);
    } finally {
      cleanupTaskPriorityDropdown();
      globalThis.CSS = originalCss;
    }
  });

  it("reuses cleanup while initialized and supports fallback metadata helpers", async () => {
    const fixture = global.__priorityDropdownFixture;
    const windowListeners = global.__priorityDropdownWindowListeners;
    const {
      cleanupTaskPriorityDropdown,
      getPriorityLabel,
      getPriorityMeta,
      getPriorityShortLabel,
      initTaskPriorityDropdown
    } = await import("../src/ui/tasks/task-priority-dropdown.js");

    cleanupTaskPriorityDropdown();
    const cleanup = initTaskPriorityDropdown();
    assert.strictEqual(initTaskPriorityDropdown(), cleanup);
    assert.strictEqual(getPriorityMeta("missing").label, "P3 - medium priority");
    assert.strictEqual(getPriorityLabel("4"), "P2 - high priority");
    assert.strictEqual(getPriorityShortLabel("missing"), "P3");

    windowListeners.get("pagehide")();
    assert.strictEqual(fixture.menu.classList.contains("hidden"), true);
    cleanupTaskPriorityDropdown();
  });

  it("returns a no-op cleanup when no dropdowns are mounted", async () => {
    global.document = {
      querySelectorAll: () => [],
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    const { cleanupTaskPriorityDropdown, initTaskPriorityDropdown } =
      await import("../src/ui/tasks/task-priority-dropdown.js");

    cleanupTaskPriorityDropdown();
    const cleanup = initTaskPriorityDropdown();

    assert.strictEqual(typeof cleanup, "function");
    cleanup();
    cleanupTaskPriorityDropdown();
  });

  it("ignores malformed dropdown wraps and non-escape key presses", async () => {
    const validFixture = buildPriorityDropdownFixture();
    const invalidFixture = buildInvalidPriorityDropdownFixture();
    const documentListeners = new Map();

    global.document = {
      querySelectorAll: (selector) => (
        selector === ".priority-dropdown" ? [invalidFixture.wrap, validFixture.wrap] : []
      ),
      addEventListener: (type, handler) => documentListeners.set(type, handler),
      removeEventListener: (type) => documentListeners.delete(type)
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    const { cleanupTaskPriorityDropdown, initTaskPriorityDropdown } =
      await import("../src/ui/tasks/task-priority-dropdown.js");

    cleanupTaskPriorityDropdown();
    initTaskPriorityDropdown();

    validFixture.trigger.dispatchEvent(new Event("click"));
    documentListeners.get("keydown")({ key: "Enter" });
    assert.strictEqual(validFixture.menu.classList.contains("hidden"), false);
  });

  it("returns no dropdowns when querySelectorAll is unavailable", async () => {
    global.document = {
      removeEventListener: () => {}
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    const { cleanupTaskPriorityDropdown, initTaskPriorityDropdown } =
      await import("../src/ui/tasks/task-priority-dropdown.js");

    cleanupTaskPriorityDropdown();
    const cleanup = initTaskPriorityDropdown();

    assert.strictEqual(typeof cleanup, "function");
  });

  it("keeps the menu open on inside clicks and defaults empty selects to priority 3", async () => {
    const fixture = buildPriorityDropdownFixture();
    fixture.select.value = "";
    const documentListeners = new Map();
    global.document = {
      querySelectorAll: (selector) => (selector === ".priority-dropdown" ? [fixture.wrap] : []),
      addEventListener: (type, handler) => documentListeners.set(type, handler),
      removeEventListener: (type) => documentListeners.delete(type)
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    const { cleanupTaskPriorityDropdown, initTaskPriorityDropdown } =
      await import("../src/ui/tasks/task-priority-dropdown.js");

    cleanupTaskPriorityDropdown();
    initTaskPriorityDropdown();

    assert.strictEqual(fixture.wrap.dataset.priority, "3");
    fixture.trigger.dispatchEvent(new Event("click"));
    documentListeners.get("click")({ target: fixture.option });
    assert.strictEqual(fixture.menu.classList.contains("hidden"), false);
  });

  it("falls back to the full priority label when short labels are unavailable", async () => {
    const module = await import("../src/ui/tasks/task-priority-dropdown.js");
    const originalShortLabel = module.getPriorityMeta("3").shortLabel;

    module.getPriorityMeta("3").shortLabel = "";
    assert.strictEqual(module.getPriorityShortLabel("3"), "P3 - medium priority");
    module.getPriorityMeta("3").shortLabel = originalShortLabel;
  });

  it("ignores option clicks without a priority value", async () => {
    const fixture = buildPriorityDropdownFixture();
    global.document = {
      querySelectorAll: (selector) => (selector === ".priority-dropdown" ? [fixture.wrap] : []),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    const { cleanupTaskPriorityDropdown, initTaskPriorityDropdown } =
      await import("../src/ui/tasks/task-priority-dropdown.js");

    cleanupTaskPriorityDropdown();
    initTaskPriorityDropdown();
    fixture.option.dataset.value = "";

    fixture.option.dispatchEvent(new Event("click"));

    assert.strictEqual(fixture.select.value, "5");
  });

  it("ignores select changes after the select is detached from the dropdown", async () => {
    const fixture = buildPriorityDropdownFixture();
    global.document = {
      querySelectorAll: (selector) => (selector === ".priority-dropdown" ? [fixture.wrap] : []),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    const { cleanupTaskPriorityDropdown, initTaskPriorityDropdown } =
      await import("../src/ui/tasks/task-priority-dropdown.js");

    cleanupTaskPriorityDropdown();
    initTaskPriorityDropdown();
    fixture.select.parentNode = null;

    fixture.select.dispatchEvent(new Event("change"));

    assert.strictEqual(fixture.triggerLabel.textContent, "P1");
  });
});
