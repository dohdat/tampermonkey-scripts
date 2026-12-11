import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import {
  closeTaskActionMenus,
  handleTaskMenuPanelToggle,
  handleTaskContextMenu,
  handleTaskMenuToggle,
  keepReminderEditMenuOpen,
  openTaskActionMenu
} from "../src/ui/tasks/task-list-menu.js";
import { domRefs, TASK_DEADLINE_NOTIFICATION_SOURCE } from "../src/ui/constants.js";
import { state } from "../src/ui/state/page-state.js";
import { buildPriorityTaskMenuItem } from "../src/ui/tasks/task-action-menu-submenus.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.dataset = {};
    this.attributes = {};
    this.style = {};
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
    if (child.parentElement) {child.remove();}
    child.parentElement = this;
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  remove() {
    const parent = this.parentElement;
    parent.children.splice(parent.children.indexOf(this), 1);
    this.parentElement = null;
  }

  focus() {
    this.focused = true;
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

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  matches(selector) {
    if (!selector) {return false;}
    if (selector === "button") {return this.tagName === "BUTTON";}
    if (selector.includes(",")) {
      return selector
        .split(",")
        .some((part) => this.matches(part.trim()));
    }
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
  global.window = {
    innerWidth: 1280,
    innerHeight: 720
  };
  global.document = {
    body: root,
    createElement: (tagName) => new FakeElement(tagName),
    addEventListener: (type, handler) => {
      listeners.set(type, handler);
    },
    removeEventListener: (type, handler) => {
      if (listeners.get(type) === handler) {
        listeners.delete(type);
      }
    },
    querySelector: (selector) => root.querySelector(selector),
    querySelectorAll: (selector) => root.querySelectorAll(selector),
    documentElement: {
      clientWidth: 1280,
      clientHeight: 720
    }
  };
  return listeners;
}

function buildTaskMenuDom() {
  const root = new FakeElement("div");
  const card = new FakeElement("div");
  card.setAttribute("data-test-skedpal", "task-card");
  card.setAttribute("data-task-id", "task-1");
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
    state.taskSelectionIds = new Set();
    state.taskSelectionAnchorId = "";
    state.bulkEditActive = false;
    domRefs.taskList = null;
    domRefs.taskSelectionBanner = null;
    domRefs.taskSelectionCount = null;
  });

  afterEach(() => {
    state.taskMenuCleanup = null;
    state.taskMenuOpenId = "";
    state.taskSelectionIds = new Set();
    state.taskSelectionAnchorId = "";
    state.bulkEditActive = false;
    domRefs.taskList = null;
    domRefs.taskSelectionBanner = null;
    domRefs.taskSelectionCount = null;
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

  it("opens only the requested menu from a detail pencil and cleans up when dismissed", () => {
    const { root, card, menu: moreActions } = buildTaskMenuDom();
    const listeners = installDomStub(root);
    const originalTasks = state.tasksCache;
    const now = new Date().toISOString();
    const task = {
      id: "task-1", startFrom: now, deadline: now
    };
    state.tasksCache = [task];
    try {
      for (const [panel, pickerKey, clearKey, presets] of [
        ["start-from", "openTaskStartFromPicker", "setTaskStartFrom", ["Tomorrow", "In 3 days", "This weekend", "Next Monday", "Next week"]],
        ["due", "openTaskDeadlinePicker", "setTaskDeadline", ["Today", "Tomorrow", "In 2 days", "Next week", "In 2 weeks"]]
      ]) {
        const anchor = card.appendChild(new FakeElement("div"));
        anchor.setAttribute("data-task-detail-menu-anchor", "true");
        const pencil = anchor.appendChild(new FakeElement("button"));
        pencil.dataset.taskDetailMenu = panel;
        pencil.dataset.taskDetailMenuTaskId = task.id;
        pencil.setAttribute("aria-label", "Edit date");
        pencil.setAttribute("aria-expanded", "false");

        assert.strictEqual(handleTaskMenuToggle({}, pencil), true);
        const popup = anchor.querySelector(`[data-test-skedpal="task-menu-${panel}-panel"]`);
        const options = popup.querySelectorAll("button");
        assert.deepStrictEqual(options.map((button) => button.textContent), [...presets, "Custom...", "Delete"]);
        assert.strictEqual(options.at(-2).dataset[pickerKey], task.id);
        assert.strictEqual(options.at(-1).dataset[clearKey], task.id);
        assert.strictEqual(options[0].focused, true);
        assert.strictEqual(pencil.getAttribute("aria-expanded"), "true");
        assert.strictEqual(popup.classList.contains("hidden"), false);
        assert.strictEqual(moreActions.classList.contains("hidden"), true);

        const dismiss = { key: "Escape", target: options[0], preventDefault() {this.defaultPrevented = true;} };
        listeners.get("keydown")(dismiss);
        assert.strictEqual(dismiss.defaultPrevented, true);
        assert.strictEqual(pencil.focused, true);
        assert.strictEqual(pencil.getAttribute("aria-expanded"), "false");
        assert.deepStrictEqual(anchor.children, [pencil]);
        assert.strictEqual(listeners.size, 0);

        assert.strictEqual(handleTaskMenuToggle({}, pencil), true);
        assert.strictEqual(handleTaskMenuToggle({}, pencil), true);
        assert.deepStrictEqual(anchor.children, [pencil]);
        assert.strictEqual(listeners.size, 0);
      }
    } finally {
      closeTaskActionMenus();
      state.tasksCache = originalTasks;
    }
  });

  it("lists active editable reminders in next-occurrence order from the reminder pencil", () => {
    const { root, card } = buildTaskMenuDom();
    installDomStub(root);
    const originalTasks = state.tasksCache;
    const task = {
      id: "task-1",
      reminders: [
        { id: "later", remindAt: "2026-12-04T10:00:00Z", cadence: "repeat", days: 2, message: "Follow up" },
        { id: "deadline", remindAt: "2026-12-01T10:00:00Z", source: TASK_DEADLINE_NOTIFICATION_SOURCE },
        { id: "first", remindAt: "2026-12-02T10:00:00Z" },
        { id: "dismissed", remindAt: "2026-12-03T10:00:00Z", dismissedAt: "2026-12-04T10:00:00Z" }
      ]
    };
    state.tasksCache = [task];
    try {
      const anchor = card.appendChild(new FakeElement("div"));
      anchor.setAttribute("data-task-detail-menu-anchor", "true");
      const pencil = anchor.appendChild(new FakeElement("button"));
      pencil.dataset.taskDetailMenu = "remind";
      pencil.dataset.taskDetailMenuTaskId = task.id;
      pencil.setAttribute("aria-label", "Edit reminders");
      assert.strictEqual(handleTaskMenuToggle({}, pencil), true);
      const popup = anchor.querySelector('[data-test-skedpal="task-menu-edit-reminder-panel"]');
      const rows = popup.querySelectorAll('[data-test-skedpal="task-menu-edit-reminder-row"]');
      const options = rows.map((row) => row.querySelector('[data-test-skedpal="task-menu-edit-reminder-option"]'));
      const deleteButtons = rows.map((row) => row.querySelector('[data-test-skedpal="task-reminder-delete"]'));
      assert.deepStrictEqual(options.map((button) => button.dataset.editTaskReminderId), ["first", "later"]);
      assert.ok(options.every((button) => button.dataset.openTaskReminderPicker === task.id));
      assert.deepStrictEqual(deleteButtons.map((button) => button.dataset.deleteTaskReminderId), ["first", "later"]);
      assert.ok(deleteButtons.every((button) => button.dataset.deleteTaskReminder === task.id));
      assert.strictEqual(options[0].title, undefined);
      assert.strictEqual(options[1].title, undefined);
      const label = options[1].querySelector('[data-test-skedpal="task-menu-edit-reminder-option-label"]');
      assert.match(label.textContent, /Every 2 days.*Follow up/);
      assert.strictEqual(label.getAttribute("data-skedpal-tooltip"), label.textContent);
      assert.strictEqual(label.getAttribute("data-skedpal-tooltip-overflow-target"), "self");
      assert.strictEqual(options[0].focused, true);
    } finally {
      closeTaskActionMenus();
      state.tasksCache = originalTasks;
    }
  });

  it("keeps the menu and surviving reminder row in place during a deletion refresh", async () => {
    const { root, card } = buildTaskMenuDom();
    installDomStub(root);
    const originalTasks = state.tasksCache;
    const task = {
      id: "task-1",
      reminders: [
        { id: "remove", remindAt: "2026-12-02T10:00:00Z" },
        { id: "keep", remindAt: "2026-12-04T10:00:00Z" }
      ]
    };
    const panelSelector = '[data-test-skedpal="task-menu-edit-reminder-panel"]';
    const removeSelector = '[data-test-skedpal="task-reminder-delete"]';
    state.tasksCache = [task];
    try {
      const anchor = card.appendChild(new FakeElement("div"));
      anchor.setAttribute("data-task-detail-menu-anchor", "true");
      const pencil = anchor.appendChild(new FakeElement("button"));
      pencil.dataset.taskDetailMenu = "remind";
      pencil.dataset.taskDetailMenuTaskId = task.id;
      pencil.setAttribute("aria-label", "Edit reminders");
      assert.strictEqual(handleTaskMenuToggle({}, pencil), true);

      const panel = card.querySelector(panelSelector);
      panel.ownerDocument = document;
      panel.getBoundingClientRect = () => ({ width: 240, height: 70 });
      const position = [panel.style.left, panel.style.top];
      const [deletedButton, keptButton] = panel.querySelectorAll(removeSelector);
      document.activeElement = deletedButton;
      const replacement = new FakeElement("div");
      replacement.setAttribute("data-test-skedpal", "task-card");
      replacement.setAttribute("data-task-id", task.id);
      const newAnchor = replacement.appendChild(new FakeElement("div"));
      newAnchor.setAttribute("data-test-skedpal", "task-detail-reminders");
      const newPencil = newAnchor.appendChild(new FakeElement("button"));
      newPencil.setAttribute("data-test-skedpal", "task-reminder-edit");
      newPencil.dataset.openTaskReminderPicker = task.id;
      await keepReminderEditMenuOpen(deletedButton, async () => {
        assert.strictEqual(panel.parentElement, root);
        assert.strictEqual(panel.classList.contains("hidden"), false);
        assert.deepStrictEqual(panel.querySelectorAll(removeSelector), [keptButton]);
        card.remove();
        root.appendChild(replacement);
        state.tasksCache = [{ ...task, reminders: [task.reminders[1]] }];
      });

      const remainingPanel = newAnchor.querySelector(panelSelector);
      assert.strictEqual(remainingPanel, panel);
      assert.strictEqual(remainingPanel.style.width, "240px");
      assert.deepStrictEqual([remainingPanel.style.left, remainingPanel.style.top], position);
      assert.strictEqual(newPencil.getAttribute("aria-expanded"), "true");
      assert.deepStrictEqual(remainingPanel.querySelectorAll(removeSelector), [keptButton]);
      assert.strictEqual(remainingPanel.querySelector(removeSelector).dataset.deleteTaskReminderId, "keep");

      remainingPanel.ownerDocument = document;
      await keepReminderEditMenuOpen(remainingPanel.querySelector(removeSelector), async () => {
        closeTaskActionMenus();
      });
      assert.strictEqual(root.querySelector(panelSelector), null);
      assert.strictEqual(newPencil.getAttribute("aria-expanded"), null);
    } finally {
      closeTaskActionMenus();
      state.tasksCache = originalTasks;
    }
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

  it("cleans up when the open task card is removed", () => {
    const { root, toggle, menu } = buildTaskMenuDom();
    const listeners = installDomStub(root);
    let onMutation;
    let disconnected = false;
    menu.isConnected = true;
    menu.ownerDocument = {
      body: root,
      defaultView: {
        MutationObserver: class {
          constructor(callback) {onMutation = callback;}
          observe(target, options) {
            assert.strictEqual(target, root);
            assert.deepStrictEqual(options, { childList: true, subtree: true });
          }
          disconnect() {disconnected = true;}
        }
      }
    };

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }, toggle), true);
    onMutation();
    assert.strictEqual(state.taskMenuOpenId, "task-1");

    menu.isConnected = false;
    onMutation();
    assert.strictEqual(state.taskMenuOpenId, "");
    assert.strictEqual(listeners.size, 0);
    assert.strictEqual(toggle.attributes["aria-expanded"], "false");
    assert.strictEqual(disconnected, true);
  });

  it("positions the menu above a low toggle so actions stay visible", () => {
    const { root, toggle, menu } = buildTaskMenuDom();
    toggle.getBoundingClientRect = () => ({
      left: 440,
      right: 472,
      top: 650,
      bottom: 682,
      width: 32,
      height: 32
    });
    menu.getBoundingClientRect = () => ({
      left: 0,
      right: 224,
      top: 0,
      bottom: 300,
      width: 224,
      height: 300
    });
    installDomStub(root);

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }, toggle), true);

    assert.strictEqual(menu.style.position, "fixed");
    assert.strictEqual(menu.style.left, "440px");
    assert.strictEqual(menu.style.top, "342px");
    assert.strictEqual(menu.style.maxHeight, "704px");
    assert.strictEqual(menu.style.overflowY, "auto");

    closeTaskActionMenus();

    assert.strictEqual(menu.style.position, "");
    assert.strictEqual(menu.style.maxHeight, "");
    assert.strictEqual(menu.style.overflowY, "");
  });

  it("keeps the requested menu open when closing all except one task id", () => {
    const { root, hoverGroup, toggle, menu } = buildTaskMenuDom();
    installDomStub(root);

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }, toggle), true);
    assert.strictEqual(menu.classList.contains("hidden"), false);
    assert.strictEqual(typeof state.taskMenuCleanup, "function");

    closeTaskActionMenus("task-1");

    assert.strictEqual(menu.classList.contains("hidden"), false);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), true);
    assert.strictEqual(typeof state.taskMenuCleanup, "function");

    closeTaskActionMenus();
    assert.strictEqual(menu.classList.contains("hidden"), true);
    assert.strictEqual(state.taskMenuCleanup, null);
  });

  it("supports fallback lookup plus keyboard and outside-click dismissal", () => {
    const { root, hoverGroup, toggle, menu } = buildTaskMenuDom();
    const deleteButton = new FakeElement("button");
    deleteButton.setAttribute("data-test-skedpal", "task-menu-delete");
    const editButton = new FakeElement("button");
    editButton.setAttribute("data-test-skedpal", "task-menu-edit");
    const priorityButton = new FakeElement("button");
    priorityButton.setAttribute("data-test-skedpal", "task-menu-priority");
    const durationButton = new FakeElement("button");
    durationButton.setAttribute("data-test-skedpal", "task-menu-duration");
    const minBlockButton = new FakeElement("button");
    minBlockButton.setAttribute("data-test-skedpal", "task-menu-min-block");
    const moveButton = new FakeElement("button");
    moveButton.setAttribute("data-test-skedpal", "task-menu-move");
    menu.appendChild(editButton);
    menu.appendChild(priorityButton);
    menu.appendChild(durationButton);
    menu.appendChild(minBlockButton);
    menu.appendChild(moveButton);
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

    let plainTargetPrevented = false;
    keydownHandler({
      key: "x",
      target: {},
      preventDefault() {
        plainTargetPrevented = true;
      }
    });
    assert.strictEqual(plainTargetPrevented, true);
    assert.strictEqual(deleteButton.clickCount, 2);

    const contentEditableTarget = new FakeElement("div");
    contentEditableTarget.isContentEditable = true;
    let contentEditablePrevented = false;
    keydownHandler({
      key: "x",
      target: contentEditableTarget,
      preventDefault() {
        contentEditablePrevented = true;
      }
    });
    assert.strictEqual(contentEditablePrevented, false);
    assert.strictEqual(deleteButton.clickCount, 2);

    const editorPopover = new FakeElement("div");
    editorPopover.className = "ce-popover";
    const editorPopoverTarget = new FakeElement("button");
    editorPopover.appendChild(editorPopoverTarget);
    let editorPopoverPrevented = false;
    keydownHandler({
      key: "u",
      target: editorPopoverTarget,
      preventDefault() {
        editorPopoverPrevented = true;
      }
    });
    assert.strictEqual(editorPopoverPrevented, false);
    assert.strictEqual(durationButton.clickCount, 0);

    let bulkPrevented = false;
    keydownHandler({
      key: "b",
      target: new FakeElement("div"),
      preventDefault() {
        bulkPrevented = true;
      }
    });
    assert.strictEqual(bulkPrevented, false);
    assert.strictEqual(editButton.clickCount, 0);
    assert.strictEqual(priorityButton.clickCount, 0);
    assert.strictEqual(durationButton.clickCount, 0);
    assert.strictEqual(moveButton.clickCount, 0);
    assert.strictEqual(deleteButton.clickCount, 2);

    let priorityPrevented = false;
    keydownHandler({
      key: "p",
      target: new FakeElement("div"),
      preventDefault() {
        priorityPrevented = true;
      }
    });
    assert.strictEqual(priorityPrevented, true);
    assert.strictEqual(priorityButton.clickCount, 1);

    let durationPrevented = false;
    keydownHandler({
      key: "u",
      target: new FakeElement("div"),
      preventDefault() {
        durationPrevented = true;
      }
    });
    assert.strictEqual(durationPrevented, true);
    assert.strictEqual(durationButton.clickCount, 1);

    let minBlockPrevented = false;
    keydownHandler({
      key: "n",
      target: new FakeElement("div"),
      preventDefault() {
        minBlockPrevented = true;
      }
    });
    assert.strictEqual(minBlockPrevented, true);
    assert.strictEqual(minBlockButton.clickCount, 1);

    let movePrevented = false;
    keydownHandler({
      key: "m",
      target: new FakeElement("div"),
      preventDefault() {
        movePrevented = true;
      }
    });
    assert.strictEqual(movePrevented, true);
    assert.strictEqual(moveButton.clickCount, 1);

    keydownHandler({
      key: "q",
      target: new FakeElement("div"),
      preventDefault() {
        prevented = true;
      }
    });
    assert.strictEqual(deleteButton.clickCount, 2);
    assert.strictEqual(priorityButton.clickCount, 1);
    assert.strictEqual(durationButton.clickCount, 1);
    assert.strictEqual(minBlockButton.clickCount, 1);
    assert.strictEqual(moveButton.clickCount, 1);

    pointerdownHandler({ target: insideTarget });
    assert.strictEqual(menu.classList.contains("hidden"), false);

    pointerdownHandler({ target: toggle });
    assert.strictEqual(menu.classList.contains("hidden"), false);

    pointerdownHandler({ target: new FakeElement("div") });
    assert.strictEqual(menu.classList.contains("hidden"), true);

    keydownHandler({ key: "x", target: new FakeElement("div") });
    assert.strictEqual(deleteButton.clickCount, 2);

    handleTaskMenuToggle({ taskMenuToggleId: "task-1" });
    assert.strictEqual(menu.classList.contains("hidden"), false);
    keydownHandler({ key: "Escape", target: new FakeElement("div") });
    assert.strictEqual(menu.classList.contains("hidden"), true);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), false);
  });

  it("keeps a scoped context menu open on inside pointerdown without a toggle button", () => {
    const root = new FakeElement("div");
    const menu = new FakeElement("div");
    menu.setAttribute("data-task-menu", "task-search");
    menu.classList.add("hidden");
    const actionButton = new FakeElement("button");
    menu.appendChild(actionButton);
    root.appendChild(menu);
    const listeners = installDomStub(root);

    assert.strictEqual(openTaskActionMenu("task-search", { menu }), true);
    assert.strictEqual(menu.classList.contains("hidden"), false);

    const pointerdownHandler = listeners.get("pointerdown");
    assert.strictEqual(typeof pointerdownHandler, "function");
    pointerdownHandler({ target: actionButton });
    assert.strictEqual(menu.classList.contains("hidden"), false);

    pointerdownHandler({ target: new FakeElement("div") });
    assert.strictEqual(menu.classList.contains("hidden"), true);
  });

  it("opens one submenu panel at a time and closes it before the full menu on escape", () => {
    const { root, menu } = buildTaskMenuDom();
    const priorityButton = new FakeElement("button");
    priorityButton.setAttribute("data-test-skedpal", "task-menu-priority");
    priorityButton.setAttribute("data-task-menu-panel-toggle", "priority");
    const priorityCaret = new FakeElement("span");
    priorityCaret.setAttribute("data-task-menu-panel-caret", "true");
    priorityButton.appendChild(priorityCaret);
    const priorityPanel = new FakeElement("div");
    priorityPanel.setAttribute("data-task-menu-panel", "priority");
    priorityPanel.classList.add("hidden");
    const moveButton = new FakeElement("button");
    moveButton.setAttribute("data-test-skedpal", "task-menu-move");
    moveButton.setAttribute("data-task-menu-panel-toggle", "move");
    const moveCaret = new FakeElement("span");
    moveCaret.setAttribute("data-task-menu-panel-caret", "true");
    moveButton.appendChild(moveCaret);
    const movePanel = new FakeElement("div");
    movePanel.setAttribute("data-task-menu-panel", "move");
    movePanel.classList.add("hidden");
    const moveSearch = new FakeElement("input");
    moveSearch.setAttribute("data-test-skedpal", "task-menu-move-search");
    moveSearch.focusCount = 0;
    moveSearch.focus = () => {
      moveSearch.focusCount += 1;
    };
    movePanel.appendChild(moveSearch);
    menu.appendChild(priorityButton);
    menu.appendChild(priorityPanel);
    menu.appendChild(moveButton);
    menu.appendChild(movePanel);
    const listeners = installDomStub(root);

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }), true);
    menu.style.position = "fixed";
    menu.style.left = "980px";
    menu.style.top = "450px";
    priorityButton.getBoundingClientRect = () => ({ left: 980, top: 450, width: 180, height: 28 });
    priorityPanel.getBoundingClientRect = () => ({ width: 220, height: 180 });
    moveButton.getBoundingClientRect = () => ({ left: 520, top: 450, width: 180, height: 28 });
    movePanel.getBoundingClientRect = () => ({ width: 220, height: 180 });
    assert.strictEqual(handleTaskMenuPanelToggle({ taskMenuPanelToggleId: "priority" }, priorityButton), true);
    assert.strictEqual(priorityPanel.classList.contains("hidden"), false);
    assert.strictEqual(priorityButton.attributes["aria-expanded"], "true");
    assert.strictEqual(menu.style.left, "980px");
    assert.strictEqual(menu.style.top, "450px");
    assert.strictEqual(priorityPanel.style.position, "fixed");
    assert.strictEqual(priorityPanel.style.left, "754px");
    assert.strictEqual(priorityPanel.style.right, "auto");
    assert.strictEqual(priorityPanel.style.top, "450px");
    assert.notStrictEqual(priorityCaret.innerHTML, "");

    assert.strictEqual(handleTaskMenuPanelToggle({ taskMenuPanelToggleId: "priority" }, priorityButton), true);
    assert.strictEqual(priorityPanel.classList.contains("hidden"), true);
    assert.strictEqual(priorityButton.attributes["aria-expanded"], "false");

    assert.strictEqual(handleTaskMenuPanelToggle({ taskMenuPanelToggleId: "move" }, moveButton), true);
    assert.strictEqual(priorityPanel.classList.contains("hidden"), true);
    assert.strictEqual(movePanel.classList.contains("hidden"), false);
    assert.strictEqual(priorityButton.attributes["aria-expanded"], "false");
    assert.strictEqual(moveButton.attributes["aria-expanded"], "true");
    assert.strictEqual(movePanel.style.position, "fixed");
    assert.strictEqual(movePanel.style.left, "706px");
    assert.strictEqual(movePanel.style.right, "auto");
    assert.strictEqual(movePanel.style.top, "450px");
    assert.strictEqual(moveSearch.focusCount, 1);
    assert.notStrictEqual(priorityCaret.innerHTML, moveCaret.innerHTML);

    const keydownHandler = listeners.get("keydown");
    keydownHandler({
      key: "Escape",
      target: new FakeElement("div"),
      preventDefault() {}
    });
    assert.strictEqual(menu.classList.contains("hidden"), false);
    assert.strictEqual(movePanel.classList.contains("hidden"), true);
    assert.strictEqual(moveButton.attributes["aria-expanded"], "false");

    keydownHandler({ key: "Escape", target: new FakeElement("div") });
    assert.strictEqual(menu.classList.contains("hidden"), true);
  });

  it("returns false when a submenu toggle cannot resolve a menu panel", () => {
    const strayButton = new FakeElement("button");
    strayButton.setAttribute("data-task-menu-panel-toggle", "priority");

    assert.strictEqual(handleTaskMenuPanelToggle({}, strayButton), false);
    assert.strictEqual(
      handleTaskMenuPanelToggle({ taskMenuPanelToggleId: "priority" }, strayButton),
      false
    );
  });

  it("activates Fix grammar with G while leaving input and browser shortcuts alone", () => {
    const { root, menu } = buildTaskMenuDom();
    const action = menu.appendChild(new FakeElement("button"));
    action.setAttribute("data-test-skedpal", "task-menu-fix-grammar");
    const listeners = installDomStub(root);
    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }), true);
    const keydown = listeners.get("keydown");
    let prevented = 0;
    const event = { key: "g", target: action, preventDefault: () => { prevented += 1; } };

    keydown({ ...event, target: new FakeElement("input") });
    keydown({ ...event, ctrlKey: true });
    assert.strictEqual(action.clickCount, 0);
    assert.strictEqual(prevented, 0);

    keydown(event);
    assert.strictEqual(action.clickCount, 1);
    assert.strictEqual(prevented, 1);
  });

  it("uses 1 through 5 for the matching option only while the Priority submenu is open", () => {
    const { root, menu } = buildTaskMenuDom();
    const listeners = installDomStub(root);
    const [priorityMenu] = buildPriorityTaskMenuItem({ id: "task-1", priority: 4 });
    menu.appendChild(priorityMenu);
    const toggle = priorityMenu.querySelector('[data-task-menu-panel-toggle="priority"]');
    const panel = priorityMenu.querySelector('[data-task-menu-panel="priority"]');
    const selected = [];
    for (const option of panel.children) {
      option.listeners.click = () => selected.push(option.dataset.priorityValue);
    }
    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }), true);
    const keydown = listeners.get("keydown");
    const press = (key, options = {}) => {
      let prevented = false;
      keydown({ key, target: toggle, preventDefault() { prevented = true; }, ...options });
      return prevented;
    };

    assert.strictEqual(press("1"), false);
    assert.strictEqual(handleTaskMenuPanelToggle({}, toggle), true);
    assert.strictEqual(press("1", { target: new FakeElement("input") }), false);
    assert.strictEqual(press("1", { ctrlKey: true }), false);
    assert.strictEqual(press("2", { repeat: true }), false);
    assert.strictEqual(press("6"), false);
    assert.deepStrictEqual(selected, []);

    for (const key of ["1", "2", "3", "4", "5"]) {
      assert.strictEqual(press(key), true);
    }
    assert.deepStrictEqual(selected, ["5", "4", "3", "2", "1"]);

    panel.children[0].disabled = true;
    assert.strictEqual(press("1"), false);
    assert.strictEqual(press("Escape"), true);
    assert.strictEqual(press("2"), false);
    assert.strictEqual(selected.length, 5);
  });

  it("opens the More branch for the reminder shortcut and closes one level at a time", () => {
    const { root, menu } = buildTaskMenuDom();
    const moreToggle = menu.appendChild(new FakeElement("button"));
    moreToggle.setAttribute("data-task-menu-panel-toggle", "more");
    moreToggle.getBoundingClientRect = () => ({ left: 980, top: 450, width: 180, height: 28 });
    const morePanel = menu.appendChild(new FakeElement("div"));
    morePanel.setAttribute("data-task-menu-panel", "more");
    morePanel.classList.add("hidden");
    morePanel.getBoundingClientRect = () => ({ width: 220, height: 160 });
    const reminderToggle = morePanel.appendChild(new FakeElement("button"));
    reminderToggle.setAttribute("data-task-menu-panel-toggle", "remind");
    reminderToggle.setAttribute("data-test-skedpal", "task-menu-remind");
    reminderToggle.getBoundingClientRect = () => ({ left: 760, top: 520, width: 208, height: 28 });
    reminderToggle.listeners.click = () => handleTaskMenuPanelToggle({}, reminderToggle);
    const reminderPanel = morePanel.appendChild(new FakeElement("div"));
    reminderPanel.setAttribute("data-task-menu-panel", "remind");
    reminderPanel.classList.add("hidden");
    reminderPanel.getBoundingClientRect = () => ({ width: 220, height: 180 });
    const option = reminderPanel.appendChild(new FakeElement("button"));
    const listeners = installDomStub(root);
    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }), true);
    const keydown = listeners.get("keydown");
    const press = (key, target = option) => keydown({ key, target, preventDefault() {} });

    press("r");
    assert.strictEqual(morePanel.classList.contains("hidden"), false);
    assert.strictEqual(reminderPanel.classList.contains("hidden"), false);
    assert.strictEqual(moreToggle.getAttribute("aria-expanded"), "true");
    assert.strictEqual(reminderToggle.getAttribute("aria-expanded"), "true");
    assert.strictEqual(morePanel.style.left, "754px");
    assert.strictEqual(reminderPanel.style.left, "534px");
    listeners.get("pointerdown")({ target: option });
    assert.strictEqual(menu.classList.contains("hidden"), false);

    press("Escape");
    assert.strictEqual(morePanel.classList.contains("hidden"), false);
    assert.strictEqual(reminderPanel.classList.contains("hidden"), true);
    assert.strictEqual(reminderToggle.focused, true);
    reminderToggle.click();
    assert.strictEqual(reminderPanel.classList.contains("hidden"), false);
    assert.strictEqual(handleTaskMenuPanelToggle({}, moreToggle), true);
    assert.strictEqual(morePanel.classList.contains("hidden"), true);
    assert.strictEqual(reminderPanel.classList.contains("hidden"), true);

    press("r");
    press("Escape");
    press("Escape", reminderToggle);
    assert.strictEqual(moreToggle.focused, true);
    assert.strictEqual(menu.classList.contains("hidden"), false);
    press("Escape", moreToggle);
    assert.strictEqual(menu.classList.contains("hidden"), true);
  });

  it("returns false when a submenu toggle is inside a menu without a matching panel", () => {
    const menu = new FakeElement("div");
    menu.setAttribute("data-task-menu", "task-1");
    const toggle = new FakeElement("button");
    toggle.setAttribute("data-task-menu-panel-toggle", "priority");
    menu.appendChild(toggle);

    assert.strictEqual(
      handleTaskMenuPanelToggle({ taskMenuPanelToggleId: "priority" }, toggle),
      false
    );
  });

  it("repositions a submenu upward when the parent row is near the viewport bottom", () => {
    const { root, menu } = buildTaskMenuDom();
    const durationButton = new FakeElement("button");
    durationButton.setAttribute("data-test-skedpal", "task-menu-duration");
    durationButton.setAttribute("data-task-menu-panel-toggle", "duration");
    const durationPanel = new FakeElement("div");
    durationPanel.setAttribute("data-task-menu-panel", "duration");
    durationPanel.classList.add("hidden");
    menu.appendChild(durationButton);
    menu.appendChild(durationPanel);
    installDomStub(root);

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }), true);
    durationButton.getBoundingClientRect = () => ({ left: 320, top: 690, width: 180, height: 28 });
    durationPanel.getBoundingClientRect = () => ({ width: 220, height: 180 });

    assert.strictEqual(
      handleTaskMenuPanelToggle({ taskMenuPanelToggleId: "duration" }, durationButton),
      true
    );
    assert.strictEqual(durationPanel.style.position, "fixed");
    assert.strictEqual(durationPanel.style.left, "506px");
    assert.strictEqual(durationPanel.style.right, "auto");
    assert.strictEqual(durationPanel.style.top, "532px");
  });

  it("aligns a submenu to its row inside a fixed task menu", () => {
    const { root, menu } = buildTaskMenuDom();
    const moveButton = new FakeElement("button");
    moveButton.setAttribute("data-test-skedpal", "task-menu-move");
    moveButton.setAttribute("data-task-menu-panel-toggle", "move");
    const movePanel = new FakeElement("div");
    movePanel.setAttribute("data-task-menu-panel", "move");
    movePanel.classList.add("hidden");
    menu.appendChild(moveButton);
    menu.appendChild(movePanel);
    installDomStub(root);

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }), true);
    menu.getBoundingClientRect = () => ({
      left: 180,
      right: 404,
      top: 120,
      bottom: 420,
      width: 224,
      height: 300
    });
    moveButton.getBoundingClientRect = () => ({
      left: 196,
      right: 376,
      top: 240,
      bottom: 268,
      width: 180,
      height: 28
    });
    movePanel.getBoundingClientRect = () => ({
      left: 0,
      right: 260,
      top: 0,
      bottom: 220,
      width: 260,
      height: 220
    });

    assert.strictEqual(
      handleTaskMenuPanelToggle({ taskMenuPanelToggleId: "move" }, moveButton),
      true
    );
    assert.strictEqual(movePanel.style.position, "fixed");
    assert.strictEqual(movePanel.style.left, "382px");
    assert.strictEqual(movePanel.style.right, "auto");
    assert.strictEqual(movePanel.style.top, "240px");
  });

  it("uses submenu offset sizes when bounding rects are unavailable", () => {
    const { root, menu } = buildTaskMenuDom();
    const priorityButton = new FakeElement("button");
    priorityButton.setAttribute("data-test-skedpal", "task-menu-priority");
    priorityButton.setAttribute("data-task-menu-panel-toggle", "priority");
    const priorityPanel = new FakeElement("div");
    priorityPanel.setAttribute("data-task-menu-panel", "priority");
    priorityPanel.classList.add("hidden");
    priorityButton.getBoundingClientRect = undefined;
    priorityButton.offsetWidth = 120;
    priorityButton.offsetHeight = 24;
    priorityPanel.getBoundingClientRect = undefined;
    priorityPanel.offsetWidth = 210;
    priorityPanel.offsetHeight = 200;
    menu.appendChild(priorityButton);
    menu.appendChild(priorityPanel);
    installDomStub(root);

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }), true);
    assert.strictEqual(
      handleTaskMenuPanelToggle({ taskMenuPanelToggleId: "priority" }, priorityButton),
      true
    );
    assert.strictEqual(priorityPanel.style.position, "fixed");
    assert.strictEqual(priorityPanel.style.left, "126px");
    assert.strictEqual(priorityPanel.style.right, "auto");
    assert.strictEqual(priorityPanel.style.top, "8px");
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

  it("returns false for invalid context-menu and open-menu targets", () => {
    const { root } = buildTaskMenuDom();
    installDomStub(root);

    let prevented = false;
    state.bulkEditActive = true;
    assert.strictEqual(handleTaskContextMenu({
      target: new FakeElement("div"),
      preventDefault() {
        prevented = true;
      }
    }), false);
    assert.strictEqual(prevented, false);

    state.bulkEditActive = false;
    assert.strictEqual(handleTaskContextMenu({ target: new FakeElement("div") }), false);
    assert.strictEqual(openTaskActionMenu(""), false);

    global.document.querySelector = () => null;
    assert.strictEqual(openTaskActionMenu("task-1"), false);
  });

  it("returns false when a task card cannot resolve its menu controls on right-click", () => {
    const { root, card } = buildTaskMenuDom();
    installDomStub(root);
    card.querySelector = () => null;

    let prevented = false;
    const handled = handleTaskContextMenu({
      target: card,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
  });

  it("leaves right-clicks on a Notes image to the Notes editor", () => {
    const { root, card, menu } = buildTaskMenuDom();
    installDomStub(root);
    const notes = new FakeElement("div");
    notes.setAttribute("data-test-skedpal", "task-notes-editorjs");
    const image = new FakeElement("img");
    image.setAttribute("data-test-skedpal", "task-notes-attachment-image");
    card.appendChild(notes);
    notes.appendChild(image);

    let prevented = false;
    const handled = handleTaskContextMenu({
      target: image,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
    assert.strictEqual(menu.classList.contains("hidden"), true);
    assert.strictEqual(state.taskSelectionIds.size, 0);
  });

  it("selects the task and keeps the menu open on right-click", () => {
    const { root, card, hoverGroup, toggle, menu } = buildTaskMenuDom();
    installDomStub(root);
    domRefs.taskList = {
      querySelectorAll: (selector) => {
        if (selector === "[data-task-id]") {return [card];}
        if (selector === ".sortable-selected[data-task-id]") {
          return card.classList.contains("sortable-selected") ? [card] : [];
        }
        return [];
      }
    };

    assert.strictEqual(handleTaskMenuToggle({ taskMenuToggleId: "task-1" }, toggle), true);
    assert.strictEqual(menu.classList.contains("hidden"), false);

    let prevented = false;
    const handled = handleTaskContextMenu({
      target: card,
      clientX: 340,
      clientY: 180,
      preventDefault() {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(menu.classList.contains("hidden"), false);
    assert.strictEqual(hoverGroup.classList.contains("task-actions-menu-open"), true);
    assert.strictEqual(toggle.attributes["aria-expanded"], "true");
    assert.strictEqual(menu.style.position, "fixed");
    assert.strictEqual(menu.style.left, "344px");
    assert.strictEqual(menu.style.top, "184px");
    assert.strictEqual(menu.style.marginTop, "0");
    assert.deepStrictEqual([...state.taskSelectionIds], ["task-1"]);

    handleTaskMenuToggle({ taskMenuToggleId: "task-1" }, toggle);
    assert.strictEqual(menu.classList.contains("hidden"), true);
    assert.strictEqual(menu.style.position, "");
    assert.strictEqual(menu.style.left, "");
    assert.strictEqual(menu.style.top, "");
    assert.strictEqual(menu.style.marginTop, "");

    handleTaskMenuToggle({ taskMenuToggleId: "task-1" }, toggle);
    assert.strictEqual(menu.classList.contains("hidden"), false);
    assert.strictEqual(menu.style.position, "fixed");
    assert.strictEqual(menu.style.left, "8px");
    assert.strictEqual(menu.style.top, "8px");
    assert.strictEqual(menu.style.marginTop, "0");
  });

  it("clamps the right-click menu position to the viewport", () => {
    const { root, card, menu } = buildTaskMenuDom();
    installDomStub(root);
    menu.getBoundingClientRect = () => ({ width: 176, height: 220 });
    domRefs.taskList = {
      querySelectorAll: () => [card]
    };

    const handled = handleTaskContextMenu({
      target: card,
      clientX: 1260,
      clientY: 710,
      preventDefault() {}
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(menu.style.left, "1096px");
    assert.strictEqual(menu.style.top, "492px");
  });

  it("uses fallback viewport sizing and clamps the right-click menu to the top-left edge", () => {
    const { root, card, menu } = buildTaskMenuDom();
    installDomStub(root);
    global.window.innerWidth = 0;
    global.window.innerHeight = 0;
    global.document.documentElement.clientWidth = 0;
    global.document.documentElement.clientHeight = 0;
    menu.getBoundingClientRect = undefined;
    menu.offsetWidth = 0;
    menu.offsetHeight = 0;
    domRefs.taskList = {
      querySelectorAll: () => [card]
    };

    const handled = handleTaskContextMenu({
      target: card,
      clientX: -40,
      clientY: -25,
      preventDefault() {}
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(menu.style.left, "8px");
    assert.strictEqual(menu.style.top, "8px");
  });

  it("falls back to zero pointer coordinates when a right-click event omits them", () => {
    const { root, card, menu } = buildTaskMenuDom();
    installDomStub(root);
    menu.getBoundingClientRect = () => ({ width: 176, height: 220 });
    domRefs.taskList = {
      querySelectorAll: () => [card]
    };

    const handled = handleTaskContextMenu({
      target: card,
      preventDefault() {}
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(menu.style.left, "8px");
    assert.strictEqual(menu.style.top, "8px");
  });
});
