import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { createTippyStub } from "./support/tippy-stub.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = null;
    this.attributes = {};
    this.dataset = {};
    this.clientWidth = 140;
    this.clientHeight = 38;
    this._rect = { left: 100, top: 60, width: 32, height: 32, right: 132, bottom: 92 };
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
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    pointerTarget: null,
    elementFromPoint: () => doc.pointerTarget,
    _movePointer: (target) => {
      doc.pointerTarget = target;
      doc._dispatch("mousemove", { target, movementX: 1, movementY: 0, clientX: 110, clientY: 72 });
    },
    _focusWithKeyboard: (target) => {
      doc._dispatch("keydown", { key: "Tab" });
      doc._dispatch("focusin", { target });
      doc._dispatch("keyup", { key: "Tab" });
    }
  };
  body.ownerDocument = doc;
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
  let renderer;

  beforeEach(async () => {
    renderer = createTippyStub();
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
    const tooltipModule = await import("../src/ui/tooltip.js");
    cleanupTooltipController = tooltipModule.cleanupTooltipController;
    initTooltipController = () => tooltipModule.initTooltipController(renderer.create);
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
    assert.strictEqual(button.getAttribute("title"), null);
    assert.strictEqual(button.dataset.skedpalTooltipTitle, "Previous week");

    for (const exit of ["mouseout", "keydown", "pointerdown"]) {
      global.document._movePointer(button);
      assert.strictEqual(renderer.visible, false);
      assert.strictEqual(button.getAttribute("title"), null);
      flushTimers();
      assert.strictEqual(renderer.content, "Previous week");
      assert.strictEqual(renderer.visible, true);
      global.document._dispatch(exit, { target: button, key: "Escape", relatedTarget: null });
      flushTimers();
      assert.strictEqual(renderer.visible, false);
      assert.strictEqual(button.getAttribute("title"), null);
    }

    global.document._dispatch("keydown", { key: "Tab" });
    global.document._dispatch("focusin", { target: button });
    assert.strictEqual(renderer.content, "Previous week");
    global.window._dispatch("blur");
    assert.strictEqual(renderer.visible, false);
    cleanup();
    assert.strictEqual(button.getAttribute("title"), null);
  });

  it("previews the upcoming flame in the pinned streak tooltip until the final milestone", async () => {
    const { buildPinnedStreaks } = await import("../src/ui/sidebar-pinned-streaks.js");
    const now = new Date(2026, 11, 10, 12);
    const task = {
      id: "workout",
      title: "Workout",
      streakEnabled: true,
      streakPinned: true,
      repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
      completedOccurrences: Array.from({ length: 1000 }, (_, offset) =>
        new Date(2026, 11, 10 - offset, 12).toISOString())
    };
    const cases = [
      { count: 0, current: "0", upcoming: "3" },
      { count: 3, current: "3", upcoming: "10" },
      { count: 999, current: "800", upcoming: "1000" },
      { count: 1000, current: "1000", upcoming: null }
    ];
    initTooltipController();
    for (const { count, current, upcoming } of cases) {
      const pinned = global.document.body.appendChild(buildPinnedStreaks([{
        ...task, completedOccurrences: task.completedOccurrences.slice(0, count)
      }], now));
      const [button] = pinned.children[0].children[0].children;
      const badge = button.children[1];
      assert.strictEqual(badge.children[1].dataset.streakMilestone, current);
      global.document._movePointer(button);
      flushTimers();
      assert.strictEqual(renderer.visible, true);
      assert.strictEqual(renderer.latest.props.allowHTML, false);
      if (upcoming) {
        const [label, icon] = renderer.content.children;
        assert.ok(label.textContent.endsWith(`Next flame at ${upcoming}`));
        assert.strictEqual(icon.dataset.testSkedpal, "sidebar-pinned-streak-next-icon");
        assert.strictEqual(icon.dataset.streakMilestone, upcoming);
        assert.strictEqual(icon.getAttribute("aria-hidden"), "true");
        assert.match(icon.innerHTML, /streak-badge-flame-svg/);
      } else {
        assert.match(renderer.content, /Highest flame level$/);
      }
      pinned.remove();
    }
  });

  it("uses Tippy's manual trigger and promotes tooltips above native popovers", () => {
    const { body } = global.document;
    const panel = body.appendChild(global.document.createElement("div"));
    const addLink = panel.appendChild(global.document.createElement("button"));
    addLink.setAttribute("aria-label", "Add link");
    addLink.closest = (selector) => selector === ":popover-open, dialog:modal" ? panel : null;
    initTooltipController();
    global.document._movePointer(addLink);
    flushTimers();

    const { props } = renderer.latest;
    assert.equal(props.trigger, "manual");
    assert.equal(props.animation, "shift-away-subtle");
    assert.equal(props.allowHTML, false);
    assert.equal(props.appendTo(), panel);

    const popper = global.document.createElement("div");
    const label = global.document.createElement("div");
    popper.querySelector = () => label;
    popper.matches = () => false;
    popper.showPopover = () => { assert.equal(popper.getAttribute("popover"), "manual"); };
    let updates = 0;
    const popperInstance = { forceUpdate: () => { updates += 1; } };
    props.onCreate({ popper });
    props.onMount({ popper, popperInstance });
    assert.equal(popper.getAttribute("data-test-skedpal"), "ui-tooltip");
    assert.equal(label.getAttribute("data-test-skedpal"), "ui-tooltip-label");
    assert.equal(updates, 1);
    props.onHidden({ popper });
    assert.equal(popper.getAttribute("popover"), null);

    const editTask = body.appendChild(global.document.createElement("button"));
    editTask.setAttribute("aria-label", "Edit task");
    const first = renderer.latest;
    global.document._focusWithKeyboard(editTask);
    assert.equal(first.destroyed, true);
    assert.equal(renderer.latest.props.appendTo(), body);
    renderer.latest.props.onMount({ popper, popperInstance });
    assert.equal(updates, 1);
    assert.equal(renderer.content, "Edit task");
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
    global.document._focusWithKeyboard(button);
    assert.strictEqual(renderer.content, "Copy");

    const updateTitle = (title) => {
      button.setAttribute("title", title);
      observer.deliver([{ type: "attributes", target: button }]);
    };
    updateTitle("Copied");
    assert.strictEqual(button.getAttribute("title"), null);
    assert.strictEqual(renderer.content, "Copied");
    updateTitle("");
    assert.strictEqual(button.getAttribute("data-skedpal-tooltip-title"), null);
    assert.strictEqual(renderer.visible, false);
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

    global.document._focusWithKeyboard(button);
    assert.strictEqual(renderer.content, "Current label");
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

    global.document._focusWithKeyboard(button);

    assert.strictEqual(renderer.content, "Next period");

    global.document._dispatch("focusout", {
      target: button,
      relatedTarget: null
    });

    assert.strictEqual(renderer.visible, false);
  });

  it("does not show a focus tooltip immediately after clicking a control", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("aria-label", "Sort tasks");
    global.document.body.appendChild(button);

    global.document._dispatch("pointerdown", { target: button });
    global.document._dispatch("focusin", { target: button });
    global.document._dispatch("click", { target: button });

    assert.strictEqual(renderer.visible, false);

    global.document._dispatch("keydown", { key: "Tab" });
    global.document._dispatch("focusin", { target: button });

    assert.strictEqual(renderer.content, "Sort tasks");
    assert.strictEqual(renderer.visible, true);
  });

  it("restores focus without showing a tooltip until pointer movement or Tab", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("aria-label", "Open search");
    global.document.body.appendChild(button);

    button.focus = (options) => {
      assert.deepStrictEqual(options, { preventScroll: true });
      global.document._dispatch("focusin", { target: button });
    };
    restoreFocusWithoutTooltip(button);
    global.document._dispatch("mouseover", { target: button });
    flushTimers();
    assert.strictEqual(renderer.visible, false);

    global.document._movePointer(button);
    flushTimers();
    assert.strictEqual(renderer.visible, true);

    dismissTooltipUntilInteraction(button);
    global.document._dispatch("keydown", { key: "Tab" });
    global.document._dispatch("focusin", { target: button });
    assert.strictEqual(renderer.visible, true);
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

    assert.strictEqual(renderer.content, "Sets the zone for new tasks.");
    assert.strictEqual(renderer.visible, true);

    global.document._dispatch("focusout", { target: button, relatedTarget: null });
    assert.strictEqual(renderer.visible, false);
    cleanup();
    global.document._dispatch("click", { target: icon });
    assert.equal(renderer.latest.destroyed, true);
  });

  it("shows tooltips only after intentional keyboard focus navigation", () => {
    initTooltipController();
    const plain = global.document.createElement("div");
    const button = global.document.createElement("button");
    button.setAttribute("aria-label", "Edit task");
    global.document.body.appendChild(plain);
    global.document.body.appendChild(button);

    global.document._dispatch("pointerdown", { target: plain });
    global.document._dispatch("focusin", { target: plain });
    global.document._dispatch("focusin", { target: button });

    assert.strictEqual(renderer.visible, false);
    global.document._dispatch("keydown", { key: "Tab", altKey: true });
    global.document._dispatch("focusin", { target: button });
    assert.strictEqual(renderer.visible, false);
    global.document._focusWithKeyboard(button);
    assert.strictEqual(renderer.content, "Edit task");
    assert.strictEqual(renderer.visible, true);
  });

  it("supports explicit data tooltips on nested non-interactive targets", () => {
    initTooltipController();
    const card = global.document.createElement("div");
    const icon = global.document.createElement("span");
    card.setAttribute("data-skedpal-tooltip", "Open quick actions");
    card.appendChild(icon);
    global.document.body.appendChild(card);

    global.document._movePointer(icon);
    flushTimers();

    assert.strictEqual(renderer.content, "Open quick actions");
    assert.strictEqual(renderer.visible, true);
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

    global.document._movePointer(title);
    flushTimers();

    assert.strictEqual(renderer.visible, false);

    title.scrollWidth = 180;
    global.document._movePointer(title);
    flushTimers();

    assert.strictEqual(renderer.content, "Planning");
    assert.strictEqual(renderer.visible, true);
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

    global.document._movePointer(badge);
    flushTimers();

    assert.strictEqual(renderer.content, "Long badge label");
    assert.strictEqual(renderer.visible, true);
  });

  it("suppresses fallback tooltips when the overflow target cannot be measured", () => {
    initTooltipController();
    const card = global.document.createElement("div");
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", "Standup. 9:00 AM - 9:30 AM.");
    card.setAttribute("data-skedpal-tooltip", "Standup");
    card.setAttribute("data-skedpal-tooltip-overflow-target", "[data-test-skedpal='missing']");
    global.document.body.appendChild(card);

    global.document._focusWithKeyboard(card);

    assert.strictEqual(renderer.visible, false);
  });

  it("keeps the tooltip hidden when delayed hover payload is removed", () => {
    initTooltipController();
    const label = global.document.createElement("span");
    label.setAttribute("data-skedpal-tooltip", "Temporary label");
    global.document.body.appendChild(label);

    global.document._movePointer(label);
    label.removeAttribute("data-skedpal-tooltip");
    flushTimers();

    assert.strictEqual(renderer.visible, false);
  });

  it("ignores aria-label tooltips for text inputs but allows role buttons", () => {
    initTooltipController();
    const textInput = global.document.createElement("input");
    textInput.setAttribute("type", "text");
    textInput.setAttribute("aria-label", "Zone name");
    global.document.body.appendChild(textInput);

    global.document._focusWithKeyboard(textInput);

    assert.strictEqual(renderer.visible, false);

    const pseudoButton = global.document.createElement("div");
    pseudoButton.setAttribute("role", "button");
    pseudoButton.setAttribute("aria-label", "Role button");
    global.document.body.appendChild(pseudoButton);

    global.document._focusWithKeyboard(pseudoButton);

    assert.strictEqual(renderer.content, "Role button");
    assert.strictEqual(renderer.visible, true);
  });

  it("skips tooltip rendering for inputs that opt out via data-skedpal-tooltip-ignore", () => {
    initTooltipController();
    const input = global.document.createElement("input");
    input.setAttribute("aria-label", "Type to search destinations");
    input.setAttribute("data-skedpal-tooltip-ignore", "true");
    global.document.body.appendChild(input);

    global.document._focusWithKeyboard(input);

    assert.strictEqual(renderer.visible, false);
  });

  it("suppresses the task title tooltip until inline editing ends", () => {
    initTooltipController();
    const title = document.createElement("div");
    const input = document.createElement("input");
    title.setAttribute("data-skedpal-tooltip", "Install the stairs guard rail");
    title.dataset.inlineEditing = "true";
    title.appendChild(input);
    document.body.appendChild(title);

    document._movePointer(input);
    flushTimers();
    assert.strictEqual(renderer.visible, false);
    document._focusWithKeyboard(input);
    assert.strictEqual(renderer.visible, false);

    delete title.dataset.inlineEditing;
    input.remove();
    document._movePointer(title);
    flushTimers();
    assert.strictEqual(renderer.visible, true);
    assert.strictEqual(renderer.content, "Install the stairs guard rail");
  });

  it("skips tooltip rendering inside an ignored container", () => {
    initTooltipController();
    const container = global.document.createElement("div");
    const button = global.document.createElement("button");
    container.setAttribute("data-skedpal-tooltip-ignore", "true");
    button.setAttribute("data-skedpal-tooltip", "Move event");
    container.appendChild(button);
    global.document.body.appendChild(container);

    global.document._movePointer(button);
    flushTimers();

    assert.strictEqual(renderer.visible, false);
  });

  it("supports aria-label tooltips on links with href values", () => {
    initTooltipController();
    const link = global.document.createElement("a");
    link.setAttribute("href", "https://example.com");
    link.setAttribute("aria-label", "Open example");
    global.document.body.appendChild(link);

    global.document._focusWithKeyboard(link);

    assert.strictEqual(renderer.content, "Open example");
    assert.strictEqual(renderer.visible, true);
  });

  it("keeps the tooltip open while the pointer moves within the same target", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    const child = global.document.createElement("span");
    button.setAttribute("data-skedpal-tooltip", "Create event");
    button.appendChild(child);
    global.document.body.appendChild(button);

    global.document._movePointer(button);
    flushTimers();


    global.document._dispatch("mouseout", {
      target: button,
      relatedTarget: child
    });
    global.document._movePointer(child);

    assert.strictEqual(renderer.visible, true);
  });

  it("retargets an already visible tooltip immediately when hovering the next item", () => {
    initTooltipController();
    const first = global.document.createElement("button");
    first.setAttribute("data-skedpal-tooltip", "First action");
    const second = global.document.createElement("button");
    second.setAttribute("data-skedpal-tooltip", "Second action");
    global.document.body.appendChild(first);
    global.document.body.appendChild(second);

    global.document._movePointer(first);
    flushTimers();

    assert.strictEqual(renderer.content, "First action");
    assert.strictEqual(renderer.visible, true);

    global.document._dispatch("mouseout", {
      target: first,
      relatedTarget: second
    });
    assert.strictEqual(renderer.visible, true);
    assert.strictEqual(renderer.content, "First action");

    global.document._movePointer(second);

    assert.strictEqual(renderer.visible, true);
    assert.strictEqual(renderer.content, "Second action");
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

    global.document._movePointer(card);
    flushTimers();

    assert.strictEqual(renderer.content, "Calendar title");
    assert.strictEqual(renderer.visible, true);

    global.document._movePointer(link);

    assert.strictEqual(renderer.content, "Open in new tab");
    assert.strictEqual(renderer.visible, true);
  });

  it("dismisses a new-tab link tooltip on click and keeps it closed when focus returns", () => {
    initTooltipController();
    const link = global.document.createElement("a");
    link.setAttribute("href", "https://example.com");
    link.setAttribute("target", "_blank");
    link.setAttribute("data-skedpal-tooltip", "Open in new tab");
    const icon = link.appendChild(global.document.createElement("span"));
    global.document.body.appendChild(link);

    global.document._focusWithKeyboard(link);
    assert.strictEqual(renderer.visible, true);
    global.document._dispatch("click", { target: icon });
    assert.strictEqual(renderer.visible, false);
    global.window._dispatch("blur");
    global.document._dispatch("focusin", { target: link });
    global.document._dispatch("mouseover", { target: icon });
    global.document._dispatch("mousemove", { target: icon, movementX: 0, movementY: 0 });
    flushTimers();
    assert.strictEqual(renderer.visible, false);

    global.document._movePointer(icon);
    flushTimers();
    assert.strictEqual(renderer.visible, true);
  });

  it("hides and cancels hover tooltips when the browser tab loses focus", () => {
    const cleanup = initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("data-skedpal-tooltip", "Open task");
    global.document.body.appendChild(button);

    global.document._movePointer(button);
    global.document.hidden = true;
    global.document._dispatch("visibilitychange", {});
    flushTimers();
    assert.strictEqual(renderer.visible, false);
    global.document.hidden = false;
    global.document._dispatch("visibilitychange", {});
    global.document._dispatch("focusin", { target: button });
    assert.strictEqual(renderer.visible, false);

    global.document._movePointer(button);
    global.window._dispatch("blur");
    flushTimers();
    assert.strictEqual(renderer.visible, false);

    global.document._movePointer(button);
    flushTimers();
    assert.strictEqual(renderer.visible, true);
    global.window._dispatch("blur");
    assert.strictEqual(renderer.visible, false);
    cleanup();
    assert.strictEqual(global.window._handlers.blur.length, 0);
    assert.strictEqual(global.document._handlers.visibilitychange.length, 0);
  });

  it("checks the current hit target before showing a delayed hover tooltip", () => {
    initTooltipController();
    const button = global.document.body.appendChild(global.document.createElement("button"));
    button.setAttribute("data-skedpal-tooltip", "Previous attachment");
    global.document._movePointer(button);
    global.document.pointerTarget = global.document.body;
    flushTimers();

    assert.strictEqual(renderer.visible, false);
  });

  it("keeps the tooltip visible briefly while moving between list items", () => {
    initTooltipController();
    const first = global.document.createElement("div");
    first.setAttribute("data-skedpal-tooltip", "First task");
    const second = global.document.createElement("div");
    second.setAttribute("data-skedpal-tooltip", "Second task");
    global.document.body.appendChild(first);
    global.document.body.appendChild(second);

    global.document._movePointer(first);
    flushTimers();

    assert.strictEqual(renderer.content, "First task");
    assert.strictEqual(renderer.visible, true);

    global.document._dispatch("mouseout", {
      target: first,
      relatedTarget: null
    });

    assert.strictEqual(renderer.visible, true);

    global.document._movePointer(second);
    flushTimers();

    assert.strictEqual(renderer.visible, true);
    assert.strictEqual(renderer.content, "Second task");
  });

  it("hides the tooltip after the pointer exit grace period", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("data-skedpal-tooltip", "Create task");
    global.document.body.appendChild(button);

    global.document._movePointer(button);
    flushTimers();

    assert.strictEqual(renderer.visible, true);

    global.document._dispatch("mouseout", {
      target: button,
      relatedTarget: null
    });
    flushTimers();

    assert.strictEqual(renderer.visible, false);
  });

  it("hides stale pointer tooltips when the pointer moves onto a non-tooltip target", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    const plain = global.document.createElement("div");
    button.setAttribute("data-skedpal-tooltip", "Close bulk edit");
    global.document.body.appendChild(button);
    global.document.body.appendChild(plain);

    global.document._movePointer(button);
    flushTimers();

    assert.strictEqual(renderer.content, "Close bulk edit");
    assert.strictEqual(renderer.visible, true);

    global.document._movePointer(plain);

    assert.strictEqual(renderer.visible, false);
  });

  it("hides the tooltip on escape, pointerdown, and when the anchor is removed", () => {
    initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("title", "Open notifications");
    global.document.body.appendChild(button);

    global.document._movePointer(button);
    flushTimers();

    global.document._dispatch("keydown", { key: "Escape" });
    assert.strictEqual(renderer.visible, false);

    global.document._movePointer(button);
    flushTimers();
    global.document._dispatch("pointerdown", { target: button });
    assert.strictEqual(renderer.visible, false);

    global.document._movePointer(button);
    flushTimers();
    global.document.body.removeChild(button);
    global.window._dispatch("scroll");
    assert.strictEqual(renderer.visible, false);
  });

  it("ignores non-tooltip targets and inert viewport events", () => {
    initTooltipController();
    const plain = global.document.createElement("div");
    global.document.body.appendChild(plain);

    global.document._movePointer(plain);
    global.document._dispatch("focusin", { target: plain });
    global.document._dispatch("mouseout", { target: plain, relatedTarget: null });
    global.document._dispatch("focusout", { target: plain, relatedTarget: null });
    global.window._dispatch("resize");

    assert.strictEqual(renderer.visible, false);
  });

  it("destroys the Tippy instance and removes delegated listeners on cleanup", () => {
    const cleanup = initTooltipController();
    const button = global.document.createElement("button");
    button.setAttribute("title", "Notifications");
    global.document.body.appendChild(button);

    global.document._movePointer(button);
    flushTimers();

    assert.ok(renderer.latest);

    cleanup();

    assert.equal(renderer.latest.destroyed, true);
    assert.strictEqual((global.document._handlers.mousemove || []).length, 0);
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

    global.document._movePointer(button);
    global.document._dispatch("mouseout", {
      target: button,
      relatedTarget: null
    });
    flushTimers();

    assert.strictEqual(renderer.visible, false);
  });

  it("uses a virtual reference for a disabled control", () => {
    const button = global.document.createElement("button");
    button.setAttribute("disabled", "");
    button.setAttribute("aria-label", "Complete every checklist item first");
    global.document.body.appendChild(button);
    initTooltipController();

    global.document._movePointer(button);
    flushTimers();
    const { reference, props } = renderer.latest;
    assert.notEqual(reference, button);
    assert.equal(props.getReferenceClientRect.contextElement, button);
    assert.deepEqual(props.getReferenceClientRect(), button.getBoundingClientRect());
    assert.equal(renderer.visible, true);
  });

  it("respects the animation setting when showing and reusing a tooltip", () => {
    const button = global.document.body.appendChild(global.document.createElement("button"));
    button.setAttribute("aria-label", "Previous attachment");
    global.document.documentElement = { dataset: { animationsEnabled: "false" } };
    initTooltipController();
    global.document._focusWithKeyboard(button);
    assert.equal(renderer.latest.props.duration, 0);

    global.document.documentElement.dataset.animationsEnabled = "true";
    global.document._dispatch("focusout", { target: button });
    global.document._focusWithKeyboard(button);
    assert.ok(renderer.latest.props.duration > 0);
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

    const tooltipModule = await import("../src/ui/tooltip.js");
    const cleanup = tooltipModule.initTooltipController(renderer.create);

    assert.strictEqual(typeof cleanup, "function");
    assert.doesNotThrow(() => cleanup());

    global.document = originalTestDocument;
    global.window = originalTestWindow;
  });
});
