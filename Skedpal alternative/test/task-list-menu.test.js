import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import { closeTaskActionMenus, handleTaskMenuToggle } from "../src/ui/tasks/task-list-menu.js";
import { state } from "../src/ui/state/page-state.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.dataset = {};
    this.attributes = {};
    this._className = "";
    this.listeners = {};
    this.clickCount = 0;
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classSet.has(name)) {this._classSet.delete(name);}
          else {this._classSet.add(name);}
          return this._classSet.has(name);
        }
        if (force) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
        return force;
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  get className() {
    return this._className;
  }

  set className(value) {
    this._className = String(value || "");
    this._classSet = new Set(
      this._className
        .split(/\s+/)
        .filter(Boolean)
    );
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  click() {
    this.clickCount += 1;
    this.listeners.click?.();
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === "class") {
      this.className = String(value);
    }
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  matches(selector) {
    if (!selector) {return false;}
    if (selector.startsWith(".")) {
      return String(this.className || "")
        .split(/\s+/)
        .filter(Boolean)
        .includes(selector.slice(1));
    }
    const attrExistsMatch = selector.match(/^\[([^=\]]+)\]$/);
    if (attrExistsMatch) {
      return Object.prototype.hasOwnProperty.call(this.attributes, attrExistsMatch[1]);
    }
    const attrMatch = selector.match(/^\[([^=\]]+)="([^"]+)"\]$/);
    if (attrMatch) {
      return this.attributes[attrMatch[1]] === attrMatch[2];
    }
    return false;
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches?.(selector)) {return node;}
      node = node.parentElement;
    }
    return null;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector, matches = []) {
    for (const child of this.children) {
      if (child.matches?.(selector)) {
        matches.push(child);
      }
      child.querySelectorAll?.(selector, matches);
    }
    return matches;
  }

  contains(target) {
    if (target === this) {return true;}
    return this.children.some((child) => child.contains?.(target));
  }
}

function installDomStub(root) {
  const listeners = new Map();
  global.HTMLElement = FakeElement;
  global.document = {
    addEventListener: (type, handler) => {
      listeners.set(type, handler);
    },
    removeEventListener: (type, handler) => {
      if (listeners.get(type) === handler) {
        listeners.delete(type);
      }
    },
    querySelector: (selector) => root.querySelector(selector),
    querySelectorAll: (selector) => root.querySelectorAll(selector)
  };
  return listeners;
}

function buildTaskMenuDom() {
  const root = new FakeElement("div");
  const card = new FakeElement("div");
  card.setAttribute("data-test-skedpal", "task-card");
  const hoverGroup = new FakeElement("div");
  hoverGroup.className = "title-hover-group";
  const titleActions = new FakeElement("div");
  titleActions.className = "title-actions";
  const actionsWrap = new FakeElement("div");
  actionsWrap.className = "task-actions-wrap";
  const menuWrap = new FakeElement("div");
  menuWrap.className = "relative inline-flex";
  const toggle = new FakeElement("button");
  toggle.dataset.taskMenuToggle = "task-1";
  toggle.setAttribute("data-task-menu-toggle", "task-1");
  const menu = new FakeElement("div");
  menu.dataset.taskMenu = "task-1";
  menu.setAttribute("data-task-menu", "task-1");
  menu.classList.add("hidden");

  menuWrap.appendChild(toggle);
  menuWrap.appendChild(menu);
  titleActions.appendChild(menuWrap);
  hoverGroup.appendChild(titleActions);
  hoverGroup.appendChild(actionsWrap);
  card.appendChild(hoverGroup);
  root.appendChild(card);

  return { root, card, hoverGroup, titleActions, actionsWrap, toggle, menu };
}

function buildLooseTaskMenuDom() {
  const root = new FakeElement("div");
  const hoverGroup = new FakeElement("div");
  hoverGroup.className = "title-hover-group";
  const titleActions = new FakeElement("div");
  titleActions.className = "title-actions";
  const toggle = new FakeElement("button");
  toggle.dataset.taskMenuToggle = "task-2";
  toggle.setAttribute("data-task-menu-toggle", "task-2");
  const menu = new FakeElement("div");
  menu.dataset.taskMenu = "task-2";
  menu.setAttribute("data-task-menu", "task-2");
  menu.classList.add("hidden");

  titleActions.appendChild(toggle);
  titleActions.appendChild(menu);
  hoverGroup.appendChild(titleActions);
  root.appendChild(hoverGroup);

  return { root, hoverGroup, toggle, menu };
}

describe("task list menu", () => {
  beforeEach(() => {
    state.taskMenuCleanup = null;
    state.taskMenuOpenId = "";
  });

  it("keeps the title hover group active while the menu is open", () => {
    const { root, hoverGroup, actionsWrap, toggle, menu } = buildTaskMenuDom();
    installDomStub(root);

    const opened = handleTaskMenuToggle({ taskMenuToggleId: "task-1" }, toggle);

    assert.strictEqual(opened, true);
    assert.strictEqual(menu.classList.contains("hidden"), false);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), true);
    assert.strictEqual(actionsWrap.classList.contains("task-actions-menu-open"), false);
    assert.strictEqual(toggle.attributes["aria-expanded"], "true");

    closeTaskActionMenus();

    assert.strictEqual(menu.classList.contains("hidden"), true);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), false);
    assert.strictEqual(actionsWrap.classList.contains("task-actions-menu-open"), false);
    assert.strictEqual(toggle.attributes["aria-expanded"], "false");
  });

  it("closes when toggled a second time and rejects invalid toggle actions", () => {
    const { root, hoverGroup, toggle, menu } = buildTaskMenuDom();
    installDomStub(root);

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }, toggle), true);
    assert.strictEqual(menu.classList.contains("hidden"), false);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), true);

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }, toggle), true);
    assert.strictEqual(menu.classList.contains("hidden"), true);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), false);
    assert.strictEqual(toggle.attributes["aria-expanded"], "false");

    assert.strictEqual(handleTaskMenuToggle({}, toggle), false);
  });

  it("supports fallback lookup plus keyboard and outside-click dismissal", () => {
    const { root, hoverGroup, menu } = buildTaskMenuDom();
    const deleteButton = new FakeElement("button");
    deleteButton.setAttribute("data-test-skedpal", "task-menu-delete");
    menu.appendChild(deleteButton);
    const insideTarget = new FakeElement("span");
    menu.appendChild(insideTarget);
    const listeners = installDomStub(root);

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }), true);
    assert.strictEqual(menu.classList.contains("hidden"), false);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), true);

    const keydownHandler = listeners.get("keydown");
    const pointerdownHandler = listeners.get("pointerdown");
    assert.strictEqual(typeof keydownHandler, "function");
    assert.strictEqual(typeof pointerdownHandler, "function");

    let prevented = false;
    keydownHandler({
      key: "x",
      target: new FakeElement("div"),
      preventDefault() {
        prevented = true;
      }
    });
    assert.strictEqual(prevented, true);
    assert.strictEqual(deleteButton.clickCount, 1);

    const editableInput = new FakeElement("input");
    let editablePrevented = false;
    keydownHandler({
      key: "x",
      target: editableInput,
      preventDefault() {
        editablePrevented = true;
      }
    });
    assert.strictEqual(editablePrevented, false);
    assert.strictEqual(deleteButton.clickCount, 1);

    keydownHandler({
      key: "q",
      target: new FakeElement("div"),
      preventDefault() {
        prevented = true;
      }
    });
    assert.strictEqual(deleteButton.clickCount, 1);

    pointerdownHandler({ target: insideTarget });
    assert.strictEqual(menu.classList.contains("hidden"), false);

    pointerdownHandler({ target: new FakeElement("div") });
    assert.strictEqual(menu.classList.contains("hidden"), true);

    handleTaskMenuToggle({ taskMenuToggleId: "task-1" });
    assert.strictEqual(menu.classList.contains("hidden"), false);
    keydownHandler({ key: "Escape", target: new FakeElement("div") });
    assert.strictEqual(menu.classList.contains("hidden"), true);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), false);
  });

  it("falls back to document lookup when the toggle button is outside a task card", () => {
    const { root, hoverGroup, toggle, menu } = buildLooseTaskMenuDom();
    const listeners = installDomStub(root);

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-2" }, toggle), true);
    assert.strictEqual(menu.classList.contains("hidden"), false);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), true);

    global.document.querySelector = () => null;
    listeners.get("pointerdown")({ target: new FakeElement("div") });

    assert.strictEqual(menu.classList.contains("hidden"), true);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), false);
  });
});
