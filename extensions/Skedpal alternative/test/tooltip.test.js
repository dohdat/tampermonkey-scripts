import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = null;
    this.attributes = {};
    this.dataset = {};
    this.textContent = "";
    this.className = "";
    this.style = {
      setProperty: (name, value) => {
        this.style[name] = value;
      }
    };
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name)
    };
    this.offsetWidth = 140;
    this.offsetHeight = 38;
    this.clientWidth = 140;
    this.clientHeight = 38;
    this._rect = {
      left: 100,
      top: 60,
      width: 32,
      height: 32,
      right: 132,
      bottom: 92
    };
  }

  appendChild(child) {
    child.parentElement?.removeChild(child);
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    this.children = this.children.filter((node) => node !== child);
    if (child.parentElement === this) {
      child.parentElement = null;
    }
    return child;
  }

  remove() {
    this.parentElement?.removeChild(this);
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === "class") {
      this.className = String(value);
      this._classSet = new Set(String(value).split(/\s+/).filter(Boolean));
    }
    if (name === "id") {
      this.id = String(value);
    }
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }

  removeAttribute(name) {
    delete this.attributes[name];
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      delete this.dataset[key];
    }
  }

  getBoundingClientRect() {
    return { ...this._rect };
  }

  querySelectorAll(selector) {
    assert.strictEqual(selector, "[title]");
    return this.children.flatMap((child) => [
      ...(child.getAttribute("title") !== null ? [child] : []),
      ...child.querySelectorAll(selector)
    ]);
  }
}

function createDocumentStub() {
  const body = new FakeElement("body");
  const elementsById = new Map();
  const handlers = {};
  const doc = {
    body,
    _handlers: handlers,
    createElement: (tagName) => {
      const element = new FakeElement(tagName);
      element.ownerDocument = doc;
      return element;
    },
    addEventListener: (type, handler) => {
      handlers[type] = handlers[type] || [];
      handlers[type].push(handler);
    },
    removeEventListener: (type, handler) => {
      handlers[type] = (handlers[type] || []).filter((fn) => fn !== handler);
    },
    _dispatch: (type, event) => {
      (handlers[type] || []).forEach((handler) => handler(event));
    },
    getElementById: (id) => elementsById.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => []
  };
  body.ownerDocument = doc;
  const originalAppendChild = body.appendChild.bind(body);
  body.appendChild = (child) => {
    const appended = originalAppendChild(child);
    if (child.id) {
      elementsById.set(child.id, child);
    }
    return appended;
  };
  const originalRemoveChild = body.removeChild.bind(body);
  body.removeChild = (child) => {
    if (child.id) {
      elementsById.delete(child.id);
    }
    return originalRemoveChild(child);
  };
  return doc;
}

function createWindowStub() {
  const handlers = {};
  return {
    innerWidth: 1280,
    innerHeight: 720,
    _handlers: handlers,
    addEventListener: (type, handler) => {
      handlers[type] = handlers[type] || [];
      handlers[type].push(handler);
    },
    removeEventListener: (type, handler) => {
      handlers[type] = (handlers[type] || []).filter((fn) => fn !== handler);
    },
    _dispatch: (type, event = {}) => {
      (handlers[type] || []).forEach((handler) => handler(event));
    }
  };
}

describe("tooltip controller", () => {
  const originalDocument = global.document;
  const originalWindow = global.window;
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  let cleanupTooltipController = null;
  let initTooltipController = null;
  let dismissTooltipUntilInteraction = null;
  let restoreFocusWithoutTooltip = null;
  let flushTimers = null;

  beforeEach(async () => {
    global.document = createDocumentStub();
    global.window = createWindowStub();
    let nextTimerId = 0;
    const timerQueue = new Map();
    global.setTimeout = (handler) => {
      nextTimerId += 1;
      timerQueue.set(nextTimerId, handler);
      return nextTimerId;
    };
    global.clearTimeout = (timerId) => {
      timerQueue.delete(timerId);
    };
    flushTimers = () => {
      const pending = [...timerQueue.entries()];
      timerQueue.clear();
      pending.forEach(([, handler]) => handler());
    };
    const tooltipModule = await import(`../src/ui/tooltip.js?test=${Date.now()}`);
    cleanupTooltipController = tooltipModule.cleanupTooltipController;
    initTooltipController = tooltipModule.initTooltipController;
    dismissTooltipUntilInteraction = tooltipModule.dismissTooltipUntilInteraction;
    restoreFocusWithoutTooltip = tooltipModule.restoreFocusWithoutTooltip;
  });

  afterEach(() => {
    cleanupTooltipController();
    global.document = originalDocument;
    global.window = originalWindow;
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  });

  it("converts existing title attributes before hover and keeps them suppressed through repeated mouse and focus changes", () => {
    const button = global.document.createElement("button");
    button.setAttribute("title", "Previous week");
    global.document.body.appendChild(button);
    const cleanup = initTooltipController();
    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.strictEqual(button.getAttribute("title"), null);
    assert.strictEqual(button.dataset.skedpalTooltipTitle, "Previous week");

    for (const exit of ["mouseout", "keydown", "pointerdown"]) {
      global.document._dispatch("mousemove", { target: button });
      assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
      assert.strictEqual(button.getAttribute("title"), null);
      flushTimers();
      assert.strictEqual(tooltip.children[0].textContent, "Previous week");
      assert.strictEqual(tooltip.classList.contains("ui-tooltip--visible"), true);
      global.document._dispatch(exit, { target: button, key: "Escape", relatedTarget: null });
      flushTimers();
      assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
      assert.strictEqual(button.getAttribute("title"), null);
    }

    global.document._dispatch("keydown", { key: "Tab" });
    global.document._dispatch("focusin", { target: button });
    assert.strictEqual(tooltip.children[0].textContent, "Previous week");
    global.window._dispatch("blur");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
    cleanup();
    assert.strictEqual(button.getAttribute("title"), null);
  });

  it("promotes tooltips inside a native popover and restores ordinary tooltips after dismissal", () => {
    const { body } = global.document;
    const panel = body.appendChild(global.document.createElement("div"));
    const addLink = panel.appendChild(global.document.createElement("button"));
    const editTask = body.appendChild(global.document.createElement("button"));
    addLink.setAttribute("aria-label", "Add link");
    editTask.setAttribute("aria-label", "Edit task");
    addLink.closest = (selector) => selector === ":popover-open, dialog:modal" ? panel : null;
    editTask.closest = () => null;
    initTooltipController();
    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    let open = false;
    tooltip.matches = (selector) => selector === ":popover-open" && open;
    tooltip.showPopover = () => {
      assert.equal(tooltip.getAttribute("popover"), "manual");
      assert.equal(tooltip.parentElement, panel);
      open = true;
    };
    tooltip.hidePopover = () => { open = false; };

    global.document._dispatch("mousemove", { target: addLink });
    flushTimers();
    assert.equal(tooltip.children[0].textContent, "Add link");
    assert.equal(open, true);
    global.document._dispatch("mouseout", { target: addLink, relatedTarget: null });
    flushTimers();
    assert.equal(open, false);
    assert.equal(tooltip.getAttribute("aria-hidden"), "true");

    global.document._dispatch("focusin", { target: editTask });
    assert.equal(tooltip.children[0].textContent, "Edit task");
    assert.equal(tooltip.parentElement, body);
    assert.equal(tooltip.getAttribute("popover"), null);
    assert.equal(tooltip.getAttribute("aria-hidden"), "false");
  });

  it("converts titles on inserted controls and updates a visible tooltip when its title changes", () => {
    let observer;
    global.window.MutationObserver = class {
      constructor(callback) { this.deliver = callback; observer = this; }
      observe(root, options) { this.root = root; this.options = options; }
      disconnect() { this.disconnected = true; }
    };
    const cleanup = initTooltipController();
    const root = global.document.body;
    assert.strictEqual(observer.root, root);
    assert.deepStrictEqual(observer.options, { subtree: true, childList: true, attributeFilter: ["title"] });

    const container = root.appendChild(global.document.createElement("div"));
    const button = container.appendChild(global.document.createElement("button"));
    button.setAttribute("title", "Copy");
    observer.deliver([{ type: "childList", addedNodes: [container] }]);
    assert.strictEqual(button.getAttribute("title"), null);
    global.document._dispatch("focusin", { target: button });
    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.strictEqual(tooltip.children[0].textContent, "Copy");

    const updateTitle = (title) => {
      button.setAttribute("title", title);
      observer.deliver([{ type: "attributes", target: button }]);
    };
    updateTitle("Copied");
    assert.strictEqual(button.getAttribute("title"), null);
    assert.strictEqual(tooltip.children[0].textContent, "Copied");
    updateTitle("");
    assert.strictEqual(button.getAttribute("data-skedpal-tooltip-title"), null);
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
    cleanup();
    assert.strictEqual(observer.disconnected, true);
  });

  it("preserves semantic titles and prefers explicit tooltip text over migrated titles", () => {
    const root = global.document.body;
    const iframe = root.appendChild(global.document.createElement("iframe"));
    iframe.setAttribute("title", "Embedded preview");
    const abbr = root.appendChild(global.document.createElement("abbr"));
    abbr.setAttribute("title", "Estimated time of arrival");
    const button = root.appendChild(global.document.createElement("button"));
    button.setAttribute("title", "Old label");
    button.setAttribute("data-skedpal-tooltip", "Current label");
    initTooltipController();

    global.document._dispatch("focusin", { target: button });
    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.strictEqual(tooltip.children[0].textContent, "Current label");
    assert.strictEqual(button.getAttribute("title"), null);
    assert.strictEqual(iframe.getAttribute("title"), "Embedded preview");
    assert.strictEqual(abbr.getAttribute("title"), "Estimated time of arrival");
  });

  it("falls back to aria-label for interactive controls without title", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("aria-label", "Next period");
    button.textContent = ">";
    global.document.body.appendChild(button);

    global.document._dispatch("focusin", { target: button });

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.children[0].textContent, "Next period");
    assert.strictEqual(tooltip.dataset.placement, "top");

    global.document._dispatch("focusout", {
      target: button,
      relatedTarget: null
    });

    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
  });

  it("does not show a focus tooltip immediately after clicking a control", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("aria-label", "Sort tasks");
    global.document.body.appendChild(button);

    global.document._dispatch("pointerdown", { target: button });
    global.document._dispatch("focusin", { target: button });
    global.document._dispatch("click", { target: button });

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");

    global.document._dispatch("keydown", { key: "Tab" });
    global.document._dispatch("focusin", { target: button });

    assert.strictEqual(tooltip.children[0].textContent, "Sort tasks");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("restores focus without showing a tooltip until pointer movement or Tab", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("aria-label", "Open search");
    global.document.body.appendChild(button);
    const tooltip = global.document.getElementById("skedpal-ui-tooltip");

    button.focus = (options) => {
      assert.deepStrictEqual(options, { preventScroll: true });
      global.document._dispatch("focusin", { target: button });
    };
    restoreFocusWithoutTooltip(button);
    global.document._dispatch("mouseover", { target: button });
    flushTimers();
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");

    global.document._dispatch("mousemove", { target: button });
    flushTimers();
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");

    dismissTooltipUntilInteraction(button);
    global.document._dispatch("keydown", { key: "Tab" });
    global.document._dispatch("focusin", { target: button });
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("shows click-enabled help after pointer focus suppression and hides it on blur", () => {
    const cleanup = initTooltipController();
    const button = global.document.createElement("button");
    const icon = global.document.createElement("span");
    button.setAttribute("data-skedpal-tooltip", "Sets the zone for new tasks.");
    button.setAttribute("data-skedpal-tooltip-on-click", "true");
    button.appendChild(icon);
    global.document.body.appendChild(button);
    global.document._dispatch("pointerdown", { target: icon });
    global.document._dispatch("focusin", { target: button });
    global.document._dispatch("click", { target: icon });

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.strictEqual(tooltip.children[0].textContent, "Sets the zone for new tasks.");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");

    global.document._dispatch("focusout", { target: button, relatedTarget: null });
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
    cleanup();
    global.document._dispatch("click", { target: icon });
    assert.strictEqual(global.document.getElementById("skedpal-ui-tooltip"), null);
  });

  it("clears click focus suppression when focus lands on a non-tooltip target", () => {
    initTooltipController();
    const plain = global.document.createElement("div");
    const button = global.document.createElement("button");
    button.setAttribute("aria-label", "Edit task");
    global.document.body.appendChild(plain);
    global.document.body.appendChild(button);

    global.document._dispatch("pointerdown", { target: plain });
    global.document._dispatch("focusin", { target: plain });
    global.document._dispatch("focusin", { target: button });

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.children[0].textContent, "Edit task");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("supports explicit data tooltips on nested non-interactive targets", () => {
    initTooltipController();
    const card = global.document.createElement("div");
    const icon = global.document.createElement("span");
    card.setAttribute("data-skedpal-tooltip", "Open quick actions");
    card.appendChild(icon);
    global.document.body.appendChild(card);

    global.document._dispatch("mouseover", { target: icon });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.children[0].textContent, "Open quick actions");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("only shows overflow-gated tooltips when the measured target is clipped", () => {
    initTooltipController();
    const card = global.document.createElement("div");
    const title = global.document.createElement("span");
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", "Planning. 9:00 AM - 10:00 AM.");
    card.setAttribute("data-skedpal-tooltip", "Planning");
    card.setAttribute("data-skedpal-tooltip-overflow-target", "[data-test-skedpal='title']");
    title.setAttribute("data-test-skedpal", "title");
    title.clientWidth = 120;
    title.scrollWidth = 120;
    title.clientHeight = 20;
    title.scrollHeight = 20;
    card.querySelector = () => title;
    card.appendChild(title);
    global.document.body.appendChild(card);

    global.document._dispatch("mouseover", { target: title });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");

    title.scrollWidth = 180;
    global.document._dispatch("mouseover", { target: title });
    flushTimers();

    assert.strictEqual(tooltip.children[0].textContent, "Planning");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("supports self overflow targets for clipped tooltip anchors", () => {
    initTooltipController();
    const badge = global.document.createElement("span");
    badge.setAttribute("data-skedpal-tooltip", "Long badge label");
    badge.setAttribute("data-skedpal-tooltip-overflow-target", "self");
    badge.clientWidth = 80;
    badge.scrollWidth = 80;
    badge.clientHeight = 20;
    badge.scrollHeight = 36;
    global.document.body.appendChild(badge);

    global.document._dispatch("mouseover", { target: badge });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.children[0].textContent, "Long badge label");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("suppresses fallback tooltips when the overflow target cannot be measured", () => {
    initTooltipController();
    const card = global.document.createElement("div");
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", "Standup. 9:00 AM - 9:30 AM.");
    card.setAttribute("data-skedpal-tooltip", "Standup");
    card.setAttribute("data-skedpal-tooltip-overflow-target", "[data-test-skedpal='missing']");
    global.document.body.appendChild(card);

    global.document._dispatch("focusin", { target: card });

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
  });

  it("still shows tooltip text when an anchor cannot be positioned", () => {
    initTooltipController();
    const label = global.document.createElement("span");
    label.setAttribute("data-skedpal-tooltip", "Static label");
    label.getBoundingClientRect = null;
    global.document.body.appendChild(label);

    global.document._dispatch("mouseover", { target: label });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.children[0].textContent, "Static label");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("keeps the tooltip hidden when delayed hover payload is removed", () => {
    initTooltipController();
    const label = global.document.createElement("span");
    label.setAttribute("data-skedpal-tooltip", "Temporary label");
    global.document.body.appendChild(label);

    global.document._dispatch("mouseover", { target: label });
    label.removeAttribute("data-skedpal-tooltip");
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
  });

  it("ignores aria-label tooltips for text inputs but allows role buttons", () => {
    initTooltipController();
    const textInput = global.document.createElement("input");
    textInput.setAttribute("type", "text");
    textInput.setAttribute("aria-label", "Zone name");
    global.document.body.appendChild(textInput);

    global.document._dispatch("focusin", { target: textInput });

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");

    const pseudoButton = global.document.createElement("div");
    pseudoButton.setAttribute("role", "button");
    pseudoButton.setAttribute("aria-label", "Role button");
    global.document.body.appendChild(pseudoButton);

    global.document._dispatch("focusin", { target: pseudoButton });

    assert.strictEqual(tooltip.children[0].textContent, "Role button");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("skips tooltip rendering for inputs that opt out via data-skedpal-tooltip-ignore", () => {
    initTooltipController();
    const input = global.document.createElement("input");
    input.setAttribute("aria-label", "Type to search destinations");
    input.setAttribute("data-skedpal-tooltip-ignore", "true");
    global.document.body.appendChild(input);

    global.document._dispatch("focusin", { target: input });

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
  });

  it("skips tooltip rendering inside an ignored container", () => {
    initTooltipController();
    const container = global.document.createElement("div");
    const button = global.document.createElement("button");
    container.setAttribute("data-skedpal-tooltip-ignore", "true");
    button.setAttribute("data-skedpal-tooltip", "Move event");
    container.appendChild(button);
    global.document.body.appendChild(container);

    global.document._dispatch("mouseover", { target: button });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
  });

  it("supports aria-label tooltips on links with href values", () => {
    initTooltipController();
    const link = global.document.createElement("a");
    link.setAttribute("href", "https://example.com");
    link.setAttribute("aria-label", "Open example");
    global.document.body.appendChild(link);

    global.document._dispatch("focusin", { target: link });

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.children[0].textContent, "Open example");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("keeps the tooltip open while the pointer moves within the same target", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    const child = global.document.createElement("span");
    button.setAttribute("data-skedpal-tooltip", "Create event");
    button.appendChild(child);
    global.document.body.appendChild(button);

    global.document._dispatch("mouseover", { target: button });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    const initialLeft = tooltip.style.left;
    button._rect.left = 180;
    button._rect.right = 212;

    global.document._dispatch("mouseout", {
      target: button,
      relatedTarget: child
    });
    global.document._dispatch("mouseover", { target: child });

    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
    assert.notStrictEqual(tooltip.style.left, initialLeft);
  });

  it("retargets an already visible tooltip immediately when hovering the next item", () => {
    initTooltipController();
    const first = global.document.createElement("button");
    first.setAttribute("data-skedpal-tooltip", "First action");
    first._rect = {
      left: 100,
      top: 60,
      width: 32,
      height: 32,
      right: 132,
      bottom: 92
    };
    const second = global.document.createElement("button");
    second.setAttribute("data-skedpal-tooltip", "Second action");
    second._rect = {
      left: 220,
      top: 60,
      width: 32,
      height: 32,
      right: 252,
      bottom: 92
    };
    global.document.body.appendChild(first);
    global.document.body.appendChild(second);

    global.document._dispatch("mouseover", { target: first });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    const initialLeft = tooltip.style.left;
    assert.strictEqual(tooltip.children[0].textContent, "First action");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");

    global.document._dispatch("mouseout", {
      target: first,
      relatedTarget: second
    });
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
    assert.strictEqual(tooltip.children[0].textContent, "First action");

    global.document._dispatch("mouseover", { target: second });

    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
    assert.strictEqual(tooltip.children[0].textContent, "Second action");
    assert.notStrictEqual(tooltip.style.left, initialLeft);
  });

  it("retargets nested action link tooltips on pointer movement", () => {
    initTooltipController();
    const card = global.document.createElement("div");
    const link = global.document.createElement("a");
    card.setAttribute("data-skedpal-tooltip", "Calendar title");
    link.setAttribute("href", "https://example.com");
    link.setAttribute("data-skedpal-tooltip", "Open in new tab");
    card.appendChild(link);
    global.document.body.appendChild(card);

    global.document._dispatch("mouseover", { target: card });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.strictEqual(tooltip.children[0].textContent, "Calendar title");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");

    global.document._dispatch("mousemove", { target: link });

    assert.strictEqual(tooltip.children[0].textContent, "Open in new tab");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("dismisses a new-tab link tooltip on click and keeps it closed when focus returns", () => {
    initTooltipController();
    const link = global.document.createElement("a");
    link.setAttribute("href", "https://example.com");
    link.setAttribute("target", "_blank");
    link.setAttribute("data-skedpal-tooltip", "Open in new tab");
    const icon = link.appendChild(global.document.createElement("span"));
    global.document.body.appendChild(link);
    const tooltip = global.document.getElementById("skedpal-ui-tooltip");

    global.document._dispatch("focusin", { target: link });
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
    global.document._dispatch("click", { target: icon });
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
    global.window._dispatch("blur");
    global.document._dispatch("focusin", { target: link });
    global.document._dispatch("mouseover", { target: icon });
    flushTimers();
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");

    global.document._dispatch("mousemove", { target: icon });
    flushTimers();
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
  });

  it("hides and cancels hover tooltips when the browser tab loses focus", () => {
    const cleanup = initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("data-skedpal-tooltip", "Open task");
    global.document.body.appendChild(button);
    const tooltip = global.document.getElementById("skedpal-ui-tooltip");

    global.document._dispatch("mouseover", { target: button });
    global.window._dispatch("blur");
    flushTimers();
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");

    global.document._dispatch("mousemove", { target: button });
    flushTimers();
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
    global.window._dispatch("blur");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
    cleanup();
    assert.strictEqual(global.window._handlers.blur.length, 0);
  });

  it("keeps the tooltip visible briefly while moving between list items", () => {
    initTooltipController();
    const first = global.document.createElement("div");
    first.setAttribute("data-skedpal-tooltip", "First task");
    const second = global.document.createElement("div");
    second.setAttribute("data-skedpal-tooltip", "Second task");
    second._rect = {
      left: 100,
      top: 108,
      width: 32,
      height: 32,
      right: 132,
      bottom: 140
    };
    global.document.body.appendChild(first);
    global.document.body.appendChild(second);

    global.document._dispatch("mouseover", { target: first });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.strictEqual(tooltip.children[0].textContent, "First task");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");

    global.document._dispatch("mouseout", {
      target: first,
      relatedTarget: null
    });

    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");

    global.document._dispatch("mouseover", { target: second });
    flushTimers();

    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");
    assert.strictEqual(tooltip.children[0].textContent, "Second task");
  });

  it("hides the tooltip after the pointer exit grace period", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("data-skedpal-tooltip", "Create task");
    global.document.body.appendChild(button);

    global.document._dispatch("mouseover", { target: button });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");

    global.document._dispatch("mouseout", {
      target: button,
      relatedTarget: null
    });
    flushTimers();

    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
  });

  it("hides stale pointer tooltips when the pointer moves onto a non-tooltip target", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    const plain = global.document.createElement("div");
    button.setAttribute("data-skedpal-tooltip", "Close bulk edit");
    global.document.body.appendChild(button);
    global.document.body.appendChild(plain);

    global.document._dispatch("mouseover", { target: button });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.strictEqual(tooltip.children[0].textContent, "Close bulk edit");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "false");

    global.document._dispatch("mousemove", { target: plain });

    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
  });

  it("hides the tooltip on escape, pointerdown, and when the anchor is removed", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("title", "Open notifications");
    global.document.body.appendChild(button);

    global.document._dispatch("mouseover", { target: button });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    global.document._dispatch("keydown", { key: "Escape" });
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");

    global.document._dispatch("mouseover", { target: button });
    flushTimers();
    global.document._dispatch("pointerdown", { target: button });
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");

    global.document._dispatch("mouseover", { target: button });
    flushTimers();
    global.document.body.removeChild(button);
    global.window._dispatch("scroll");
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
  });

  it("uses fallback sizing and bottom placement near the viewport edge", () => {
    initTooltipController();
    global.window.innerWidth = 100;
    global.window.innerHeight = 100;

    const button = global.document.createElement("button");
    button.setAttribute("title", "Short");
    button._rect = {
      left: 12,
      top: 4,
      width: 20,
      height: 20,
      right: 32,
      bottom: 24
    };
    global.document.body.appendChild(button);

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    tooltip.offsetWidth = 0;
    tooltip.offsetHeight = 0;
    tooltip.clientWidth = 0;
    tooltip.clientHeight = 0;

    global.document._dispatch("mouseover", { target: button });
    flushTimers();

    assert.strictEqual(tooltip.dataset.placement, "bottom");
    assert.strictEqual(tooltip.style.left, "8px");
    assert.ok(tooltip.style.top.endsWith("px"));
  });

  it("ignores non-tooltip targets and inert viewport events", () => {
    initTooltipController();
    const plain = global.document.createElement("div");
    global.document.body.appendChild(plain);

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    global.document._dispatch("mouseover", { target: plain });
    global.document._dispatch("focusin", { target: plain });
    global.document._dispatch("mouseout", { target: plain, relatedTarget: null });
    global.document._dispatch("focusout", { target: plain, relatedTarget: null });
    global.window._dispatch("resize");

    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
  });

  it("repositions on viewport changes and fully cleans up listeners and tooltip DOM", () => {
    const cleanup = initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("title", "Notifications");
    button._rect = {
      left: 20,
      top: 12,
      width: 32,
      height: 32,
      right: 52,
      bottom: 44
    };
    global.document.body.appendChild(button);

    global.document._dispatch("mouseover", { target: button });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    global.window._dispatch("resize");
    assert.ok(typeof tooltip.style.left === "string");
    assert.ok(typeof tooltip.style.top === "string");

    cleanup();

    assert.strictEqual(global.document.getElementById("skedpal-ui-tooltip"), null);
    assert.strictEqual((global.document._handlers.mouseover || []).length, 0);
    assert.strictEqual((global.window._handlers.resize || []).length, 0);
  });

  it("allows cleanup calls before initialization", () => {
    assert.doesNotThrow(() => cleanupTooltipController());
  });

  it("cancels delayed hover tooltips when the pointer leaves early", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("title", "Previous week");
    global.document.body.appendChild(button);

    global.document._dispatch("mouseover", { target: button });
    global.document._dispatch("mouseout", {
      target: button,
      relatedTarget: null
    });
    flushTimers();

    const tooltip = global.document.getElementById("skedpal-ui-tooltip");
    assert.ok(tooltip);
    assert.strictEqual(tooltip.attributes["aria-hidden"], "true");
  });

  it("returns a no-op initializer when the document cannot host a tooltip", async () => {
    const originalTestDocument = global.document;
    const originalTestWindow = global.window;
    global.document = {
      body: null,
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.window = createWindowStub();

    const tooltipModule = await import(`../src/ui/tooltip.js?empty=${Date.now()}`);
    const cleanup = tooltipModule.initTooltipController();

    assert.strictEqual(typeof cleanup, "function");
    assert.doesNotThrow(() => cleanup());

    global.document = originalTestDocument;
    global.window = originalTestWindow;
  });
});
