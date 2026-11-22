import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(name) {
    this.values.add(name);
  }

  toggle(name, force) {
    if (force) {
      this.values.add(name);
    } else {
      this.values.delete(name);
    }
  }

  contains(name) {
    return this.values.has(name);
  }
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.dataset = {};
    this.attributes = {};
    this.classList = new FakeClassList();
    this.style = {};
    this.value = "";
    this.textContent = "";
    this.disabled = false;
    this.focusCalls = 0;
  }

  get innerHTML() {
    return this._innerHTML || "";
  }

  set innerHTML(value) {
    this._innerHTML = String(value);
    this.children = [];
  }

  appendChild(child) {
    child.parentElement = this;
    child.parentNode = this;
    this.children.push(child);
    if (this.tagName === "SELECT" && child.selected) {
      this.value = child.value || "";
    }
    return child;
  }

  addEventListener(type, handler) {
    this.listeners[type] = this.listeners[type] || [];
    this.listeners[type].push(handler);
  }

  removeEventListener(type, handler) {
    const next = (this.listeners[type] || []).filter((entry) => entry !== handler);
    if (next.length) {
      this.listeners[type] = next;
    } else {
      delete this.listeners[type];
    }
  }

  dispatchEvent(event) {
    (this.listeners[event.type] || []).forEach((handler) => handler(event));
    return true;
  }

  trigger(type, event = {}) {
    (this.listeners[type] || []).forEach((handler) => handler(event));
  }

  focus() {
    this.focusCalls += 1;
  }

  closest(selector) {
    if (this.matches(selector)) {return this;}
    return this.parentElement?.closest?.(selector) || null;
  }

  matches(selector) {
    const attrMatch = selector?.match?.(/^\[([^=\]]+)="([^"]+)"\]$/);
    return Boolean(attrMatch && this.attributes[attrMatch[1]] === attrMatch[2]);
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = value;
    }
  }

  getAttribute(name) {
    return this.attributes[name] || null;
  }

  getBoundingClientRect() {
    return this.rect || { left: 20, top: 120, bottom: 156, width: 240 };
  }

  insertBefore(child, nextSibling) {
    child.parentElement = this;
    child.parentNode = this;
    const index = this.children.indexOf(nextSibling);
    if (index === -1) {
      this.children.push(child);
    } else {
      this.children.splice(index, 0, child);
    }
    return child;
  }
}

const elements = {};
const documentListeners = {};
const windowListeners = {};

function createOption(value, textContent, options = {}) {
  const option = new FakeElement("option");
  option.value = value;
  option.textContent = textContent;
  option.disabled = Boolean(options.disabled);
  option.selected = Boolean(options.selected);
  return option;
}

function createRefs() {
  const select = new FakeElement("select");
  select.appendChild(createOption("parent", "Non-recurring", { disabled: true }));
  select.appendChild(createOption("sub1", "-- Customer tickets", { selected: true }));
  select.appendChild(createOption("sub2", "-- Story/Bug fixes"));
  return {
    select,
    trigger: new FakeElement("button"),
    summary: new FakeElement("span"),
    panel: new FakeElement("div"),
    searchInput: new FakeElement("input"),
    clearButton: new FakeElement("button"),
    optionsWrap: new FakeElement("div")
  };
}

function installDom() {
  global.Event = class FakeEvent {
    constructor(type) {
      this.type = type;
    }
  };
  global.document = {
    body: new FakeElement("body"),
    documentElement: { clientWidth: 1024, clientHeight: 768 },
    createElement: (tagName) => new FakeElement(tagName),
    getElementById: (id) => elements[id] || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => {
      documentListeners[type] = handler;
    },
    removeEventListener: (type, handler) => {
      if (documentListeners[type] === handler) {
        delete documentListeners[type];
      }
    }
  };
  global.window = {
    innerWidth: 1024,
    innerHeight: 768,
    addEventListener: (type, handler) => {
      windowListeners[type] = handler;
    },
    removeEventListener: (type, handler) => {
      if (windowListeners[type] === handler) {
        delete windowListeners[type];
      }
    }
  };
}

installDom();
const {
  filterTaskSubsectionSelect,
  renderTaskSubsectionSearchOptions,
  resetTaskSubsectionSearch,
  setupTaskSubsectionSearch
} = await import("../src/ui/tasks/task-subsection-search.js");

describe("task subsection search", () => {
  beforeEach(() => {
    installDom();
    Object.keys(elements).forEach((key) => delete elements[key]);
    Object.keys(documentListeners).forEach((key) => delete documentListeners[key]);
    Object.keys(windowListeners).forEach((key) => delete windowListeners[key]);
  });

  it("renders options in a dropdown panel with the selected subsection summary", () => {
    const refs = createRefs();

    renderTaskSubsectionSearchOptions(refs);

    assert.strictEqual(refs.summary.textContent, "Customer tickets");
    assert.strictEqual(refs.optionsWrap.children.length, 3);
    assert.strictEqual(refs.optionsWrap.children[0].disabled, true);
    assert.strictEqual(refs.optionsWrap.children[1].textContent, "Customer tickets");
    assert.strictEqual(refs.optionsWrap.children[1].classList.contains("task-subsection-search-option--active"), true);
  });

  it("filters the custom dropdown options to matching labels", () => {
    const refs = createRefs();
    renderTaskSubsectionSearchOptions(refs);

    filterTaskSubsectionSelect(refs, "story");

    assert.strictEqual(refs.optionsWrap.children[0].classList.contains("hidden"), true);
    assert.strictEqual(refs.optionsWrap.children[0].hidden, true);
    assert.strictEqual(refs.optionsWrap.children[0].attributes["aria-hidden"], "true");
    assert.strictEqual(refs.optionsWrap.children[1].classList.contains("hidden"), true);
    assert.strictEqual(refs.optionsWrap.children[1].hidden, true);
    assert.strictEqual(refs.optionsWrap.children[2].classList.contains("hidden"), false);
    assert.strictEqual(refs.optionsWrap.children[2].hidden, false);
    assert.strictEqual(refs.optionsWrap.children[2].attributes["aria-hidden"], "false");
  });

  it("selects a subsection and dispatches the native select change", () => {
    const refs = createRefs();
    let changeCount = 0;

    function handleChange() {
      changeCount += 1;
    }

    refs.select.addEventListener("change", handleChange);
    const cleanup = setupTaskSubsectionSearch(refs);

    refs.trigger.trigger("click");
    refs.optionsWrap.trigger("click", { target: refs.optionsWrap.children[0] });
    refs.optionsWrap.trigger("click", { target: new FakeElement("span") });
    assert.strictEqual(refs.select.value, "sub1");
    assert.strictEqual(changeCount, 0);
    refs.optionsWrap.trigger("click", { target: refs.optionsWrap.children[2] });

    assert.strictEqual(refs.select.value, "sub2");
    assert.strictEqual(refs.summary.textContent, "Story/Bug fixes");
    assert.strictEqual(changeCount, 1);
    assert.strictEqual(refs.panel.classList.contains("hidden"), true);

    cleanup();
  });

  it("clears the search input, closes the panel, and restores all options", () => {
    const refs = createRefs();
    renderTaskSubsectionSearchOptions(refs);
    refs.searchInput.value = "missing";
    refs.clearButton.classList.toggle("hidden", false);
    filterTaskSubsectionSelect(refs, refs.searchInput.value);

    resetTaskSubsectionSearch(refs);

    assert.strictEqual(refs.searchInput.value, "");
    assert.strictEqual(refs.panel.classList.contains("hidden"), true);
    assert.strictEqual(refs.clearButton.classList.contains("hidden"), true);
    assert.deepStrictEqual(
      refs.optionsWrap.children.map((option) => option.classList.contains("hidden")),
      [false, false, false]
    );
    assert.deepStrictEqual(
      refs.optionsWrap.children.map((option) => option.hidden),
      [false, false, false]
    );
  });

  it("clears the typed subsection search without closing the panel", () => {
    const refs = createRefs();
    const cleanup = setupTaskSubsectionSearch(refs);
    refs.trigger.trigger("click");

    refs.searchInput.value = "story";
    refs.searchInput.trigger("input");
    assert.strictEqual(refs.clearButton.classList.contains("hidden"), false);
    assert.strictEqual(refs.optionsWrap.children[1].classList.contains("hidden"), true);
    assert.strictEqual(refs.optionsWrap.children[2].classList.contains("hidden"), false);

    refs.clearButton.trigger("click", { preventDefault: () => {} });

    assert.strictEqual(refs.searchInput.value, "");
    assert.strictEqual(refs.clearButton.classList.contains("hidden"), true);
    assert.strictEqual(refs.panel.classList.contains("hidden"), false);
    assert.deepStrictEqual(
      refs.optionsWrap.children.map((option) => option.classList.contains("hidden")),
      [false, false, false]
    );
    assert.deepStrictEqual(
      refs.optionsWrap.children.map((option) => option.hidden),
      [false, false, false]
    );
    assert.strictEqual(refs.searchInput.focusCalls, 2);

    cleanup();
  });

  it("keeps Enter in the subsection search from submitting the task form", () => {
    const refs = createRefs();
    const cleanup = setupTaskSubsectionSearch(refs);
    let preventDefaultCalls = 0;
    let stopPropagationCalls = 0;

    refs.searchInput.trigger("keydown", {
      key: "Enter",
      preventDefault() {
        preventDefaultCalls += 1;
      },
      stopPropagation() {
        stopPropagationCalls += 1;
      }
    });

    assert.strictEqual(preventDefaultCalls, 1);
    assert.strictEqual(stopPropagationCalls, 1);

    cleanup();
  });

  it("floats the subsection panel outside the modal clipping container while open", () => {
    const refs = createRefs();
    const wrap = new FakeElement("div");
    wrap.appendChild(refs.panel);
    refs.trigger.rect = { left: 180, top: 690, bottom: 726, width: 220 };
    const cleanup = setupTaskSubsectionSearch(refs);

    refs.trigger.trigger("click");

    assert.strictEqual(refs.panel.parentNode, document.body);
    assert.strictEqual(refs.panel.classList.contains("task-subsection-search-panel--floating"), true);
    assert.strictEqual(refs.panel.style.left, "180px");
    assert.strictEqual(refs.panel.style.width, "220px");
    assert.strictEqual(refs.panel.style.maxHeight, "260px");

    refs.trigger.trigger("click");

    assert.strictEqual(refs.panel.parentNode, wrap);
    assert.strictEqual(refs.panel.classList.contains("task-subsection-search-panel--floating"), false);
    assert.strictEqual(refs.panel.style.left, "");
    assert.strictEqual(refs.panel.style.maxHeight, "");

    cleanup();
  });

  it("caps long menus and keeps keyboard navigation within the selectable results", () => {
    const refs = createRefs();
    refs.emptyState = new FakeElement("p");
    const cleanup = setupTaskSubsectionSearch(refs);
    refs.trigger.trigger("click");
    assert.strictEqual(refs.panel.style.maxHeight, "260px");
    const [parent, first, second] = refs.optionsWrap.children;
    assert.strictEqual(first.getAttribute("aria-selected"), "true");
    refs.panel.trigger("keydown", { key: "ArrowDown", target: refs.searchInput });
    assert.strictEqual(parent.focusCalls, 0);
    assert.strictEqual(first.focusCalls, 1);
    refs.panel.trigger("keydown", { key: "ArrowDown", target: first });
    assert.strictEqual(second.focusCalls, 1);
    refs.panel.trigger("keydown", { key: "Home", target: second });
    assert.strictEqual(first.focusCalls, 2);
    refs.panel.trigger("keydown", { key: "End", target: first });
    assert.strictEqual(second.focusCalls, 2);
    refs.panel.trigger("keydown", { key: "ArrowUp", target: second });
    assert.strictEqual(first.focusCalls, 3);
    refs.searchInput.value = "No matching result";
    refs.searchInput.trigger("input");
    assert.strictEqual(refs.emptyState.classList.contains("hidden"), false);
    refs.panel.trigger("keydown", { key: "Escape", target: refs.searchInput });
    assert.strictEqual(refs.trigger.getAttribute("aria-expanded"), "false");
    assert.strictEqual(refs.trigger.focusCalls, 1);
    cleanup();
  });

  it("handles optional subsection dropdown values", () => {
    const refs = createRefs();
    const bareButton = new FakeElement("button");
    bareButton.dataset = undefined;
    refs.optionsWrap.appendChild(bareButton);
    refs.select.value = "";

    assert.strictEqual(filterTaskSubsectionSelect(refs, "story"), true);

    const cleanup = setupTaskSubsectionSearch(refs);
    refs.searchInput.value = undefined;
    refs.searchInput.trigger("input");
    refs.optionsWrap.trigger("click", {
      target: {
        closest: () => ({
          dataset: undefined,
          disabled: false
        })
      }
    });

    assert.strictEqual(refs.select.value, "");

    cleanup();
  });

  it("resolves default DOM refs and cleans up listeners", () => {
    const refs = createRefs();
    elements["task-subsection"] = refs.select;
    elements["task-subsection-trigger"] = refs.trigger;
    elements["task-subsection-summary"] = refs.summary;
    elements["task-subsection-panel"] = refs.panel;
    elements["task-subsection-search"] = refs.searchInput;
    elements["task-subsection-search-clear"] = refs.clearButton;
    elements["task-subsection-options"] = refs.optionsWrap;

    const cleanup = setupTaskSubsectionSearch();

    refs.trigger.trigger("click");
    assert.strictEqual(refs.searchInput.focusCalls, 1);
    assert.strictEqual(refs.panel.classList.contains("hidden"), false);
    refs.trigger.trigger("click");
    assert.strictEqual(refs.panel.classList.contains("hidden"), true);
    refs.trigger.trigger("click");
    refs.searchInput.value = "bug";
    refs.searchInput.trigger("input");
    assert.strictEqual(refs.optionsWrap.children[2].classList.contains("hidden"), false);
    windowListeners["skedpal:task-subsection-options-updated"]();
    documentListeners.mousedown({ target: { closest: () => refs.panel } });
    assert.strictEqual(refs.panel.classList.contains("hidden"), false);
    documentListeners.mousedown({ target: { closest: () => null } });
    assert.strictEqual(refs.panel.classList.contains("hidden"), true);

    cleanup();
    assert.strictEqual(refs.trigger.listeners.click, undefined);
    assert.strictEqual(refs.searchInput.listeners.input, undefined);
    assert.strictEqual(refs.clearButton.listeners.click, undefined);
    assert.strictEqual(documentListeners.mousedown, undefined);
    assert.strictEqual(windowListeners["skedpal:task-subsection-options-updated"], undefined);
    assert.strictEqual(windowListeners.resize, undefined);
    assert.strictEqual(windowListeners.scroll, undefined);
  });

  it("returns false when required dropdown refs are unavailable", () => {
    assert.strictEqual(filterTaskSubsectionSelect({}, "story"), false);
    assert.strictEqual(renderTaskSubsectionSearchOptions({}), false);
  });
});
