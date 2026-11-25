import assert from "assert";
import { clearTimeout as clearTimer, setTimeout as setTimer } from "node:timers";
import { setTimeout as wait } from "node:timers/promises";
import { beforeEach, describe, it } from "mocha";
import { CALENDAR_PATTERN_SEARCH_DEBOUNCE_MS } from "../src/core/constants.js";
import { setCalendarPatternSelectValue } from "../src/ui/tasks/task-calendar-pattern.js";

class FakeClassList {
  constructor(values = []) {
    this.values = new Set(values);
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
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.attributes = {};
    this.children = [];
    this.classList = new FakeClassList();
    this.dataset = {};
    this.listeners = {};
    this.parentNode = null;
    this.textContent = "";
    this.value = "";
    this.disabled = false;
    this.hidden = false;
  }

  set className(value) {
    this._className = String(value);
    this.classList = new FakeClassList(this._className.split(/\s+/).filter(Boolean));
  }

  get className() {
    return this._className || "";
  }

  get options() {
    return this.children.filter((child) => child.tagName === "OPTION");
  }

  get selectedOptions() {
    return this.options.filter((option) => option.value === this.value);
  }

  set textContent(value) {
    this._textContent = value;
    this.children = [];
  }

  get textContent() {
    return this._textContent;
  }

  set innerHTML(value) {
    this._innerHTML = String(value);
    this.children = [];
  }

  get innerHTML() {
    return this._innerHTML || "";
  }

  append(...children) {
    children.forEach((child) => this.appendChild(child));
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  querySelector(selector) {
    return this.children.find((child) => child.classList.contains(selector.slice(1))) || null;
  }

  cloneNode() {
    const clone = new FakeElement(this.tagName);
    clone.className = this.className;
    clone.textContent = this.textContent;
    Object.entries(this.attributes).forEach(([name, value]) => clone.setAttribute(name, value));
    return clone;
  }

  insertBefore(child) {
    child.parentNode = this;
    this.children.unshift(child);
    return child;
  }

  replaceWith(child) {
    if (!this.parentNode) {return;}
    const index = this.parentNode.children.indexOf(this);
    if (index >= 0) {
      child.parentNode = this.parentNode;
      this.parentNode.children[index] = child;
    }
  }

  contains(target) {
    if (target === this) {return true;}
    return this.children.some((child) => child.contains?.(target));
  }

  closest(selector) {
    if (selector === ".task-custom-select__option" && this.classList.contains("task-custom-select__option")) {
      return this;
    }
    return this.parentNode?.closest?.(selector) || null;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  getAttribute(name) {
    return this.attributes[name] || null;
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  focus() {
    document.activeElement = this;
  }

  addEventListener(type, handler) {
    this.listeners[type] = this.listeners[type] || [];
    this.listeners[type].push(handler);
  }

  removeEventListener(type, handler) {
    this.listeners[type] = (this.listeners[type] || []).filter((entry) => entry !== handler);
    if (!this.listeners[type].length) {
      delete this.listeners[type];
    }
  }

  dispatchEvent(event) {
    (this.listeners[event.type] || []).forEach((handler) => handler(event));
    return true;
  }
}

let selects = [];
let querySelectorSelector = "";
const documentListeners = {};

function buildSelect() {
  const parent = new FakeElement("label");
  const select = new FakeElement("select");
  const first = new FakeElement("option");
  const second = new FakeElement("option");
  select.id = "task-repeat";
  select.value = "none";
  select.classList.add("field-input");
  select.setAttribute("data-test-skedpal", "task-repeat-select");
  first.value = "none";
  first.textContent = "Does not repeat";
  second.value = "custom";
  second.textContent = "Saved pattern";
  select.appendChild(first);
  select.appendChild(second);
  parent.appendChild(select);
  return { parent, select };
}

function installDom() {
  global.Event = class FakeEvent {
    constructor(type) {
      this.type = type;
    }
  };
  global.MutationObserver = class FakeMutationObserver {
    observe() {}
    disconnect() {}
  };
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    createElementNS: (_namespace, tagName) => new FakeElement(tagName),
    querySelectorAll: (selector) => {
      querySelectorSelector = selector;
      return selects;
    },
    addEventListener: (type, handler) => {
      documentListeners[type] = handler;
    },
    removeEventListener: (type, handler) => {
      if (documentListeners[type] === handler) {
        delete documentListeners[type];
      }
    }
  };
}

installDom();
const {
  cleanupTaskCustomSelects,
  closeTaskCustomSelectMenus,
  initTaskCustomSelects,
  refreshTaskCustomSelects,
  syncTaskCustomSelects
} = await import("../src/ui/tasks/task-custom-select.js");

describe("task custom select", () => {
  beforeEach(() => {
    cleanupTaskCustomSelects();
    selects = [];
    querySelectorSelector = "";
    Object.keys(documentListeners).forEach((key) => delete documentListeners[key]);
    installDom();
  });

  it("enhances native task modal selects with priority-style menus", () => {
    const { select } = buildSelect();
    selects = [select];
    let changeCount = 0;

    function handleSelectChange() {
      changeCount += 1;
    }

    select.addEventListener("change", handleSelectChange);

    const cleanup = initTaskCustomSelects();
    const wrap = select.parentNode;
    const trigger = wrap.children[1];
    const menu = wrap.children[2];

    assert.strictEqual(select.classList.contains("sr-only"), true);
    assert.ok(querySelectorSelector.includes(".task-modal__panel--task select.field-input:not(.sr-only)"));
    assert.ok(querySelectorSelector.includes(".subsection-modal__form select.field-input:not(.sr-only)"));
    assert.ok(querySelectorSelector.includes("#repeat-modal select.field-input:not(.sr-only)"));
    assert.ok(querySelectorSelector.includes("#settings select.field-input:not(.sr-only)"));
    assert.strictEqual(trigger.attributes["data-test-skedpal"], "task-repeat-select-custom-trigger");
    assert.strictEqual(trigger.children[0].textContent, "Does not repeat");

    trigger.listeners.click[0]();
    assert.strictEqual(trigger.attributes["aria-expanded"], "true");
    assert.strictEqual(menu.classList.contains("hidden"), false);

    menu.listeners.click[0]({ target: menu.children[1] });
    assert.strictEqual(select.value, "custom");
    assert.strictEqual(changeCount, 1);
    assert.strictEqual(trigger.children[0].textContent, "Saved pattern");
    assert.strictEqual(trigger.attributes["aria-expanded"], "false");

    cleanup();
    assert.strictEqual(select.classList.contains("sr-only"), false);
  });

  it("shows calendar swatches in the fallback menu and updates the selected swatch", () => {
    const { select } = buildSelect();
    select.id = "task-calendar-pattern";
    select.setAttribute("data-test-skedpal", "task-calendar-pattern-select");
    select.ownerDocument = document;
    select.innerHTML = "";
    const none = new FakeElement("option");
    none.textContent = "None";
    select.appendChild(none);
    setCalendarPatternSelectValue(select, "warning");
    selects = [select];
    const cleanup = initTaskCustomSelects();
    const [, trigger, menu] = select.parentNode.children;
    const [label] = trigger.children;

    assert.strictEqual(label.textContent, "Warning");
    assert.strictEqual(label.children[0].dataset.calendarPattern, "warning");
    trigger.listeners.click[0]();
    assert.strictEqual(menu.children[0].children.length, 0);
    assert.deepStrictEqual(menu.children.slice(1).map(({ children }) => children[0].dataset.calendarPattern),
      select.options.slice(1).map(({ value }) => value));

    const eating = menu.children.find(({ dataset }) => dataset.value === "eating");
    const [swatch] = eating.children;
    assert.strictEqual(swatch.getAttribute("aria-hidden"), "true");
    menu.listeners.click[0]({ target: swatch });
    assert.strictEqual(select.value, "eating");
    assert.strictEqual(label.textContent, "Eating");
    assert.strictEqual(label.children[0].dataset.calendarPattern, "eating");

    trigger.listeners.click[0]();
    menu.listeners.click[0]({ target: menu.children[0] });
    assert.strictEqual(select.value, "");
    assert.strictEqual(label.textContent, "None");
    assert.strictEqual(label.children.length, 0);
    cleanup();
  });

  it("debounces swatch search and applies the latest query for keyboard selection", async () => {
    const { select } = buildSelect();
    const { parent: nativeParent, select: nativeSelect } = buildSelect();
    select.ownerDocument = document;
    select.id = "task-calendar-pattern";
    select.setAttribute("data-test-skedpal", "task-calendar-pattern-select");
    select.setAttribute("data-task-select-search", "Search patterns");
    select.setAttribute("aria-labelledby", "task-calendar-pattern-label");
    select.innerHTML = "";
    const none = new FakeElement("option");
    none.textContent = "None";
    select.appendChild(none);
    setCalendarPatternSelectValue(select, "warning");
    selects = [nativeSelect, select];
    const originalCss = globalThis.CSS;
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    globalThis.CSS = { supports: () => true };
    globalThis.setTimeout = setTimer;
    globalThis.clearTimeout = clearTimer;

    try {
      initTaskCustomSelects();
      assert.strictEqual(nativeSelect.parentNode, nativeParent);
      const wrap = select.parentNode;
      const [, trigger, menu] = wrap.children;
      const [search, options, emptyState] = menu.children;
      trigger.listeners.click[0]();
      assert.strictEqual(document.activeElement, search);
      assert.strictEqual(search.getAttribute("aria-controls"), options.id);

      search.value = "zzz";
      search.listeners.input[0]();
      assert.ok(options.children.every((option) => !option.hidden));
      await wait(CALENDAR_PATTERN_SEARCH_DEBOUNCE_MS);
      assert.ok(options.children.every((option) => option.hidden));
      assert.strictEqual(emptyState.hidden, false);

      for (const [query, value] of [["lunch", "eating"], ["  DINNER  ", "eating"], ["groceries", "shopping"], ["road trip", "travelling"]]) {
        search.value = query;
        search.listeners.input[0]();
        wrap.listeners.keydown[0]({ key: "ArrowDown", target: search });
        assert.deepStrictEqual(options.children.filter((option) => !option.hidden).map((option) => option.dataset.value), [value]);
      }

      search.value = " SHOP ";
      search.listeners.input[0]();
      wrap.listeners.keydown[0]({ key: "ArrowDown", target: search });
      const [shopping] = options.children.filter((option) => !option.hidden);
      assert.strictEqual(shopping.dataset.value, "shopping");
      assert.strictEqual(shopping.children[0].dataset.calendarPattern, "shopping");
      assert.strictEqual(emptyState.hidden, true);
      assert.strictEqual(document.activeElement, shopping);

      search.value = "dinner";
      search.listeners.input[0]();
      const eating = options.children.find((option) => option.dataset.value === "eating");
      assert.strictEqual(eating.hidden, true);
      eating.click = () => menu.listeners.click[0]({ target: eating });
      wrap.listeners.keydown[0]({ key: "Enter", target: search, preventDefault() {}, stopPropagation() {} });
      assert.strictEqual(select.value, "eating");
      assert.strictEqual(document.activeElement, trigger);
      assert.strictEqual(trigger.getAttribute("aria-expanded"), "false");

      trigger.listeners.click[0]();
      assert.strictEqual(search.value, "");
      assert.ok(options.children.every((option) => !option.hidden));
      search.value = "zzz";
      search.listeners.input[0]();
      wrap.listeners.keydown[0]({ key: "Escape", target: search });
      await wait(CALENDAR_PATTERN_SEARCH_DEBOUNCE_MS);
      assert.strictEqual(emptyState.hidden, true);
      assert.strictEqual(document.activeElement, trigger);
      assert.strictEqual(trigger.getAttribute("aria-expanded"), "false");
      cleanupTaskCustomSelects();
      assert.strictEqual(search.listeners.input, undefined);
      assert.strictEqual(wrap.listeners.keydown, undefined);
    } finally {
      cleanupTaskCustomSelects();
      globalThis.CSS = originalCss;
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });

  it("enhances replacement Settings selects and detaches listeners from removed rows", () => {
    const { select: taskSelect } = buildSelect();
    const { select: oldCalendarSelect } = buildSelect();
    taskSelect.isConnected = true;
    oldCalendarSelect.isConnected = true;
    selects = [taskSelect, oldCalendarSelect];
    const cleanup = initTaskCustomSelects();
    const oldTrigger = oldCalendarSelect.parentNode.children[1];
    oldCalendarSelect.isConnected = false;

    const { select: reminderSelect } = buildSelect();
    reminderSelect.isConnected = true;
    reminderSelect.disabled = true;
    reminderSelect.setAttribute("aria-label", "Default reminder");
    const { select: colorSelect } = buildSelect();
    colorSelect.isConnected = true;
    colorSelect.setAttribute("aria-labelledby", "task-colors-title");
    const root = { querySelectorAll: () => [reminderSelect, colorSelect] };
    refreshTaskCustomSelects(root);

    const reminderTrigger = reminderSelect.parentNode.children[1];
    const colorTrigger = colorSelect.parentNode.children[1];
    assert.strictEqual(oldTrigger.listeners.click, undefined);
    assert.strictEqual(oldCalendarSelect.classList.contains("sr-only"), false);
    assert.strictEqual(taskSelect.classList.contains("sr-only"), true);
    assert.strictEqual(reminderTrigger.disabled, true);
    assert.strictEqual(reminderTrigger.getAttribute("aria-label"), "Default reminder, Does not repeat");
    assert.strictEqual(colorTrigger.getAttribute("aria-labelledby"), `task-colors-title ${colorTrigger.children[0].id}`);
    reminderSelect.disabled = false;
    reminderSelect.value = "custom";
    syncTaskCustomSelects();
    assert.strictEqual(reminderTrigger.disabled, false);
    assert.strictEqual(reminderTrigger.getAttribute("aria-label"), "Default reminder, Saved pattern");

    cleanup();
    assert.strictEqual(colorTrigger.listeners.click, undefined);
    assert.strictEqual(reminderSelect.classList.contains("sr-only"), false);
  });

  it("ignores unavailable or already enhanced selects", () => {
    selects = [];
    const emptyCleanup = initTaskCustomSelects();
    assert.strictEqual(typeof emptyCleanup, "function");
    emptyCleanup();

    const { select } = buildSelect();
    select.dataset.taskCustomSelectEnhanced = "true";
    selects = [select];
    const enhancedCleanup = initTaskCustomSelects();
    assert.strictEqual(typeof enhancedCleanup, "function");
    enhancedCleanup();
    assert.strictEqual(select.parentNode.classList.contains("task-custom-select"), false);
  });

  it("closes custom select menus from document interactions", () => {
    const { select } = buildSelect();
    selects = [select];
    const cleanup = initTaskCustomSelects();
    const wrap = select.parentNode;
    const trigger = wrap.children[1];

    assert.strictEqual(initTaskCustomSelects(), cleanup);

    trigger.listeners.click[0]();
    documentListeners.click({ target: trigger });
    assert.strictEqual(trigger.attributes["aria-expanded"], "true");
    documentListeners.keydown({ key: "Tab" });
    assert.strictEqual(trigger.attributes["aria-expanded"], "true");
    documentListeners.click({ target: new FakeElement("div") });
    assert.strictEqual(trigger.attributes["aria-expanded"], "false");
    trigger.listeners.click[0]();
    documentListeners.keydown({ key: "Escape" });
    assert.strictEqual(trigger.attributes["aria-expanded"], "false");

    cleanupTaskCustomSelects();
    cleanupTaskCustomSelects();
  });

  it("opens recurrence menus as popovers and closes them with the dialog or cleanup", () => {
    const { parent, select } = buildSelect();
    select.closest = (selector) => selector === "#repeat-modal" ? parent : null;
    selects = [select];
    const originalCss = globalThis.CSS;
    globalThis.CSS = { supports: (property) => property === "position-area" };
    const createElement = document.createElement;
    document.createElement = (tagName) => {
      const element = createElement(tagName);
      element.showPopover = () => { element.popoverOpen = true; };
      element.hidePopover = () => { element.popoverOpen = false; };
      element.matches = (selector) => selector === ":popover-open" && element.popoverOpen;
      return element;
    };

    try {
      initTaskCustomSelects();
      const [, trigger, menu] = select.parentNode.children;
      assert.strictEqual(menu.getAttribute("popover"), "manual");
      trigger.listeners.click[0]();
      assert.strictEqual(menu.popoverOpen, true);
      assert.strictEqual(trigger.getAttribute("aria-expanded"), "true");
      closeTaskCustomSelectMenus();
      assert.strictEqual(menu.popoverOpen, false);
      assert.strictEqual(trigger.getAttribute("aria-expanded"), "false");
      trigger.listeners.click[0]();
      cleanupTaskCustomSelects();
      assert.strictEqual(menu.popoverOpen, false);
    } finally {
      cleanupTaskCustomSelects();
      globalThis.CSS = originalCss;
    }
  });

  it("syncs visible labels after programmatic native value updates", () => {
    const { select } = buildSelect();
    selects = [select];
    const cleanup = initTaskCustomSelects();
    const trigger = select.parentNode.children[1];

    select.value = "custom";
    assert.strictEqual(trigger.children[0].textContent, "Does not repeat");
    syncTaskCustomSelects();
    assert.strictEqual(trigger.children[0].textContent, "Saved pattern");

    cleanup();
  });

  it("keeps native selects visible when their picker can be styled", () => {
    const { parent, select } = buildSelect();
    selects = [select];
    const originalCss = globalThis.CSS;
    globalThis.CSS = { supports: () => true };
    try {
      const cleanup = initTaskCustomSelects();
      assert.strictEqual(select.parentNode, parent);
      assert.strictEqual(select.classList.contains("sr-only"), false);
      cleanup();
    } finally {
      globalThis.CSS = originalCss;
    }
  });

  it("keeps value unchanged for disabled or missing menu options", () => {
    const { select } = buildSelect();
    selects = [select];
    select.children[1].disabled = true;
    const cleanup = initTaskCustomSelects();
    const menu = select.parentNode.children[2];

    menu.listeners.click[0]({ target: menu.children[1] });
    assert.strictEqual(select.value, "none");
    menu.listeners.click[0]({ target: new FakeElement("span") });
    assert.strictEqual(select.value, "none");

    cleanup();
  });

  it("omits hidden native options from custom menus", () => {
    const { select } = buildSelect();
    selects = [select];
    select.children[1].hidden = true;
    const cleanup = initTaskCustomSelects();
    const menu = select.parentNode.children[2];

    menu.classList.add("hidden");
    select.parentNode.children[1].listeners.click[0]();

    assert.strictEqual(menu.children.length, 1);
    assert.strictEqual(menu.children[0].dataset.value, "none");

    cleanup();
  });

  it("falls back when document querySelectorAll is unavailable", () => {
    global.document = {};
    const cleanup = initTaskCustomSelects();
    assert.strictEqual(typeof cleanup, "function");
    cleanup();
  });
});
