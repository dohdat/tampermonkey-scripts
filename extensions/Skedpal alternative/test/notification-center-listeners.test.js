import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.id = "";
    this.className = "";
    this.textContent = "";
    this.style = {};
    this._handlers = {};
    this._classSet = new Set(["hidden"]);
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classSet.has(name)) {this._classSet.delete(name);}
          else {this._classSet.add(name);}
          return;
        }
        if (force) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  replaceChildren(...children) {
    this.children = [];
    children.forEach((child) => this.appendChild(child));
  }

  matches(selector) {
    if (!selector) {return false;}
    if (selector.startsWith("#")) {
      return this.id === selector.slice(1);
    }
    if (selector.startsWith(".")) {
      return (this.className || "").split(" ").includes(selector.slice(1));
    }
    const dataAttrMatch = selector.match(/^\[([a-zA-Z0-9-]+)(?:=["'](.+)["'])?\]$/);
    if (dataAttrMatch) {
      const [, attrName, attrValue] = dataAttrMatch;
      const resolvedValue = this.attributes[attrName] ?? this.dataset?.[attrName.replace(/^data-/, "").replace(/-([a-z])/g, (_, char) => char.toUpperCase())];
      if (attrValue === undefined) {
        return resolvedValue !== undefined;
      }
      return resolvedValue === attrValue;
    }
    return this.tagName.toLowerCase() === selector;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name === "id") {
      this.id = value;
    }
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {
      delete this._handlers[type];
    }
  }

  click() {
    this.clicked = true;
  }

  contains(target) {
    if (target === this) {return true;}
    return this.children.some((child) => child.contains?.(target));
  }

  getBoundingClientRect() {
    return {
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0
    };
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches?.(selector)) {return node;}
      node = node.parentElement || null;
    }
    return null;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (node) => {
      if (node !== this && node.matches?.(selector)) {
        matches.push(node);
      }
      (node.children || []).forEach(visit);
    };
    visit(this);
    return matches;
  }
}

const elements = new Map();

function findAllInElements(selector) {
  const matches = [];
  elements.forEach((element) => {
    if (element.matches?.(selector)) {
      matches.push(element);
    }
    matches.push(...(element.querySelectorAll?.(selector) || []));
  });
  return [...new Set(matches)];
}

function installDomStubs() {
  global.document = {
    addEventListener: () => {},
    createElement: (tagName) => new FakeElement(tagName),
    getElementById: (id) => {
      if (!elements.has(id)) {
        elements.set(id, new FakeElement());
      }
      return elements.get(id);
    },
    querySelector: (selector) => findAllInElements(selector)[0] || null,
    querySelectorAll: (selector) => findAllInElements(selector),
    removeEventListener: () => {},
    documentElement: {
      clientWidth: 1024,
      clientHeight: 768
    }
  };
  global.window = {
    innerHeight: 768,
    innerWidth: 1024,
    setTimeout: () => 1,
    dispatchEvent: (event) => {
      global.__lastDispatchedEvent = event;
      return true;
    }
  };
  global.clearTimeout = () => {};
  global.CustomEvent = class CustomEvent {
    constructor(type, options = {}) {
      this.type = type;
      this.detail = options.detail;
    }
  };
}

function buildClosestTarget(matches = {}) {
  return {
    closest(selector) {
      return matches[selector] || null;
    }
  };
}

installDomStubs();

const {
  registerNotificationCenterHandlers
} = await import("../src/ui/notification-center-events.js");
const {
  dispatchNotificationCenterTaskButtonClick,
  handleNotificationCenterClick,
  handleNotificationCenterDocumentClick,
  handleNotificationCenterDoubleClick,
  handleNotificationCenterEscape,
  handleNotificationMarkAllReadClick,
  handleNotificationSelectAllClick,
  handleNotificationToggleClick,
  shouldCloseNotificationCenterForButton
} = await import("../src/ui/notification-center-listeners.js");
const { domRefs, reminderIconSvg } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const { buildTaskDragHandle } = await import("../src/ui/tasks/task-card-drag-handle.js");

describe("notification center listeners", () => {
  beforeEach(() => {
    installDomStubs();
    elements.set("notification-banner", new FakeElement());
    elements.set("notification-message", new FakeElement());
    elements.set("notification-undo", new FakeElement("button"));
    elements.set("notification-close", new FakeElement("button"));
    elements.set("notification-toggle", new FakeElement("button"));
    elements.get("notification-toggle").setAttribute("data-notification-toggle", "true");
    elements.set("notification-toggle-badge", new FakeElement("span"));
    elements.set("notification-center-panel", new FakeElement());
    elements.set("notification-center-content", new FakeElement());
    elements.set("notification-center-tab-notifications", new FakeElement("button"));
    elements.set("notification-center-tab-activities", new FakeElement("button"));
    elements.set("notification-center-select-all", new FakeElement("button"));
    elements.set("notification-center-mark-read", new FakeElement("button"));
    elements.set("report-delay-date", new FakeElement("input"));
    domRefs.reportDelayInput = elements.get("report-delay-date");
    state.notificationCenterOpen = false;
    state.notificationCenterTab = "notifications";
    state.notificationActivityItems = [];
    state.notificationReadIds = new Set();
    state.notificationSelectedReadIds = new Set();
    state.rescheduleFallbackNoticeHydrated = true;
    state.rescheduleFallbackNoticeActive = false;
    state.rescheduleFallbackNoticeCount = 0;
    state.rescheduleFallbackNoticeMessage = "";
    state.rescheduleFallbackNoticeTaskIds = [];
    state.rescheduleFallbackNoticeSignature = "";
    state.rescheduleFallbackNoticeDismissedSignature = "";
    state.needsSchedulingNoticeCount = 0;
    state.reminderBannerCount = 0;
    state.tasksCache = [];
    state.expandedTaskDetails = new Set();
    global.__lastDispatchedEvent = null;
  });

  it("opens the notification center from the toggle", () => {
    handleNotificationToggleClick();

    assert.strictEqual(state.notificationCenterOpen, true);
    assert.strictEqual(state.notificationCenterTab, "notifications");
    assert.strictEqual(
      elements.get("notification-center-panel").classList.contains("hidden"),
      false
    );

    handleNotificationToggleClick();

    assert.strictEqual(state.notificationCenterOpen, true);
    assert.strictEqual(
      elements.get("notification-center-panel").classList.contains("hidden"),
      false
    );
  });

  it("registers sidebar and header notification toggles", () => {
    const sidebarToggle = elements.get("notification-toggle");
    const selectAllButton = elements.get("notification-center-select-all");
    const markReadButton = elements.get("notification-center-mark-read");
    const headerToggle = new FakeElement("button");
    headerToggle.setAttribute("data-notification-toggle", "true");
    elements.set("notification-toggle-header", headerToggle);
    const iconSlots = [sidebarToggle, headerToggle].map((toggle) => {
      const slot = new FakeElement("span");
      slot.setAttribute("data-notification-toggle-icon", "");
      toggle.appendChild(slot);
      return slot;
    });

    const cleanup = registerNotificationCenterHandlers();
    assert.ok(iconSlots.every((slot) => slot.innerHTML === reminderIconSvg));
    sidebarToggle._handlers.click();
    assert.strictEqual(state.notificationCenterOpen, true);

    state.notificationCenterOpen = false;
    headerToggle._handlers.click();
    assert.strictEqual(state.notificationCenterOpen, true);

    cleanup();
    assert.strictEqual(sidebarToggle._handlers.click, undefined);
    assert.strictEqual(headerToggle._handlers.click, undefined);
    assert.strictEqual(selectAllButton._handlers.click, undefined);
    assert.strictEqual(markReadButton._handlers.click, undefined);
  });

  it("switches tabs only when a tab button was clicked", () => {
    handleNotificationCenterClick({ target: buildClosestTarget() });
    assert.strictEqual(state.notificationCenterTab, "notifications");

    const activitiesTab = elements.get("notification-center-tab-activities");
    activitiesTab.dataset.notificationCenterTab = "activities";
    handleNotificationCenterClick({
      target: buildClosestTarget({
        "[data-notification-center-tab]": activitiesTab
      })
    });

    assert.strictEqual(state.notificationCenterTab, "activities");
  });

  it("selects notifications before marking them read from the header action", async () => {
    let prevented = false;
    state.needsSchedulingNoticeCount = 1;

    handleNotificationToggleClick();
    assert.strictEqual(
      elements.get("notification-center-mark-read").disabled,
      true
    );

    const content = elements.get("notification-center-content");
    const selectButton = content.querySelector("[data-notification-select]");
    let selectPrevented = false;
    handleNotificationCenterClick({
      preventDefault: () => {
        selectPrevented = true;
      },
      target: selectButton
    });

    assert.strictEqual(selectPrevented, true);
    assert.strictEqual(
      elements.get("notification-center-mark-read").disabled,
      false
    );

    await handleNotificationMarkAllReadClick({
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(
      elements.get("notification-center-mark-read").disabled,
      true
    );
    assert.strictEqual(content.querySelector("[data-notification-select]"), null);
  });

  it("selects all visible notifications from the header action", () => {
    let prevented = false;
    state.needsSchedulingNoticeCount = 1;

    handleNotificationToggleClick();
    assert.strictEqual(
      elements.get("notification-center-select-all").disabled,
      false
    );

    handleNotificationSelectAllClick({
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(
      elements.get("notification-center-select-all").disabled,
      true
    );
    assert.strictEqual(
      elements.get("notification-center-mark-read").disabled,
      false
    );
  });

  it("runs activity undo actions from the notification center", async () => {
    let prevented = false;
    let undoCalled = 0;
    state.notificationCenterOpen = true;
    state.notificationActivityItems = [{
      id: "activity-undo-1",
      kind: "undo",
      message: "Codex changed: Created task.",
      createdAt: new Date().toISOString(),
      undoHandler: async () => {
        undoCalled += 1;
      }
    }];
    const undoButton = new FakeElement("button");
    undoButton.dataset.undoActivityId = "activity-undo-1";
    undoButton.setAttribute("data-undo-activity-id", "activity-undo-1");

    await handleNotificationCenterClick({
      preventDefault: () => {
        prevented = true;
      },
      target: buildClosestTarget({
        "[data-undo-activity-id]": undoButton
      })
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(undoCalled, 1);
    assert.strictEqual(state.notificationActivityItems[0].undoHandler, null);
  });

  it("opens the report delay picker from notification task rows", () => {
    const delayButton = new FakeElement("button");
    delayButton.dataset.reportDelay = "task-1";
    state.tasksCache = [{ id: "task-1", repeatAnchor: "2026-04-12T08:00:00.000Z" }];

    handleNotificationCenterClick({
      target: buildClosestTarget({
        "[data-report-delay]": delayButton
      })
    });

    const delayInput = elements.get("report-delay-date");
    assert.strictEqual(delayInput.dataset.reportDelayTask, "task-1");
    assert.strictEqual(delayInput.value, "2026-04-12");
  });

  it("toggles notification task details in place", () => {
    const detailsButton = new FakeElement("button");
    detailsButton.dataset.toggleTaskDetails = "task-2";

    handleNotificationCenterClick({
      target: buildClosestTarget({
        "[data-toggle-task-details]": detailsButton
      })
    });
    assert.strictEqual(state.expandedTaskDetails.has("task-2"), true);

    handleNotificationCenterClick({
      target: buildClosestTarget({
        "[data-toggle-task-details]": detailsButton
      })
    });
    assert.strictEqual(state.expandedTaskDetails.has("task-2"), false);
  });

  it("dismisses a fallback notification from the notification center", () => {
    state.rescheduleFallbackNoticeActive = true;
    state.rescheduleFallbackNoticeCount = 2;
    state.rescheduleFallbackNoticeMessage = "Fallback TimeMap windows were used for 2 tasks.";
    state.rescheduleFallbackNoticeSignature = "task-a|task-b";
    const dismissButton = new FakeElement("button");
    dismissButton.dataset.dismissRescheduleFallback = "true";
    dismissButton.setAttribute("data-dismiss-reschedule-fallback", "true");

    handleNotificationCenterClick({
      target: buildClosestTarget({
        "[data-dismiss-reschedule-fallback]": dismissButton
      })
    });

    assert.strictEqual(state.rescheduleFallbackNoticeActive, false);
    assert.strictEqual(state.rescheduleFallbackNoticeCount, 0);
    assert.strictEqual(state.rescheduleFallbackNoticeDismissedSignature, "task-a|task-b");
  });

  it("focuses a fallback parent task from the notification center", () => {
    state.notificationCenterOpen = true;
    const focusButton = new FakeElement("button");
    focusButton.dataset.focusNotificationTask = "task-parent";
    focusButton.dataset.taskId = "task-parent";
    focusButton.dataset.sectionId = "sec-1";
    focusButton.dataset.subsectionId = "sub-1";
    focusButton.setAttribute("data-focus-notification-task", "task-parent");

    handleNotificationCenterClick({
      target: buildClosestTarget({
        "[data-focus-notification-task]": focusButton
      })
    });

    assert.strictEqual(global.__lastDispatchedEvent?.type, "skedpal:notification-task-focus");
    assert.deepStrictEqual(global.__lastDispatchedEvent?.detail, {
      taskId: "task-parent",
      sectionId: "sec-1",
      subsectionId: "sub-1"
    });
    assert.strictEqual(state.notificationCenterOpen, false);
  });

  it("zooms from the Notifications view when the task dot is clicked", async () => {
    const originalHistory = global.history;
    const originalViews = domRefs.views;
    const originalShell = domRefs.appShell;
    const { tasksCalendarSplit, zoomFilter, navIndex, navStack } = state;
    const notificationsView = new FakeElement();
    notificationsView.id = "notifications";
    notificationsView.classList.remove("hidden");
    const tasksView = new FakeElement();
    tasksView.id = "tasks";
    domRefs.views = [notificationsView, tasksView];
    domRefs.appShell = new FakeElement();
    domRefs.appShell.dataset.activeView = "notifications";
    state.notificationCenterOpen = true;
    state.tasksCalendarSplit = false;
    window.location = { href: "https://example.test/?view=notifications" };
    const updateLocation = (_state, _title, href) => {window.location.href = href;};
    global.history = {
      pushState: updateLocation,
      replaceState: updateLocation
    };

    try {
      const button = buildTaskDragHandle({ id: "task-3", section: "sec-1", subsection: "sub-1" }, {
        zoomOnly: true
      });
      await handleNotificationCenterClick({ target: button.children[0] });

      assert.deepStrictEqual(state.zoomFilter, {
        type: "task",
        taskId: "task-3",
        sectionId: "sec-1",
        subsectionId: "sub-1"
      });
      assert.strictEqual(domRefs.appShell.dataset.activeView, "tasks");
      assert.strictEqual(state.notificationCenterOpen, false);
      assert.strictEqual(new URL(window.location.href).searchParams.get("zoom"), "task:task-3:sec-1:sub-1");
    } finally {
      global.history = originalHistory;
      domRefs.views = originalViews;
      domRefs.appShell = originalShell;
      Object.assign(state, { tasksCalendarSplit, zoomFilter, navIndex, navStack });
    }
  });

  it("dispatches a focus event and closes the center when a notification task row is double-clicked", () => {
    const card = new FakeElement("div");
    card.dataset.taskId = "task-3";
    card.dataset.sectionId = "sec-1";
    card.dataset.subsectionId = "sub-1";
    state.notificationCenterOpen = true;

    handleNotificationCenterDoubleClick({
      target: buildClosestTarget({
        "[data-test-skedpal=\"task-card\"]": card
      })
    });

    assert.strictEqual(global.__lastDispatchedEvent?.type, "skedpal:notification-task-focus");
    assert.deepStrictEqual(global.__lastDispatchedEvent?.detail, {
      taskId: "task-3",
      sectionId: "sec-1",
      subsectionId: "sub-1"
    });
    assert.strictEqual(state.notificationCenterOpen, false);
  });

  it("closes only for notification actions that focus tasks or open modals", () => {
    const editButton = new FakeElement("button");
    editButton.dataset.edit = "task-4";
    const customReminderButton = new FakeElement("button");
    customReminderButton.dataset.openTaskReminderPicker = "task-4";
    const quickReminderButton = new FakeElement("button");
    quickReminderButton.dataset.addTaskReminder = "task-4";
    const zoomButton = new FakeElement("button");
    zoomButton.dataset.zoomTask = "task-4";
    const menuToggleButton = new FakeElement("button");
    menuToggleButton.dataset.taskMenuToggle = "task-4";
    const detailsButton = new FakeElement("button");
    detailsButton.dataset.toggleTaskDetails = "task-4";
    const completeButton = new FakeElement("button");
    completeButton.dataset.completeTask = "task-4";

    assert.strictEqual(shouldCloseNotificationCenterForButton(editButton), true);
    assert.strictEqual(shouldCloseNotificationCenterForButton(customReminderButton), true);
    assert.strictEqual(shouldCloseNotificationCenterForButton(quickReminderButton), false);
    assert.strictEqual(shouldCloseNotificationCenterForButton(zoomButton), true);
    assert.strictEqual(shouldCloseNotificationCenterForButton(menuToggleButton), false);
    assert.strictEqual(shouldCloseNotificationCenterForButton(detailsButton), false);
    assert.strictEqual(shouldCloseNotificationCenterForButton(completeButton), false);
  });

  it("dispatches shared task button clicks without closing for non-modal actions", async () => {
    state.notificationCenterOpen = true;
    const neutralButton = new FakeElement("button");
    let receivedOptions = null;

    await dispatchNotificationCenterTaskButtonClick(
      { target: neutralButton },
      neutralButton,
      async (_event, options) => {
        receivedOptions = options;
      }
    );

    assert.strictEqual(state.notificationCenterOpen, true);
    assert.deepStrictEqual(receivedOptions, { switchView: false });
  });

  it("keeps a task submenu mounted when opened from Notifications", async () => {
    state.notificationCenterOpen = true;
    const content = elements.get("notification-center-content");
    const menu = new FakeElement("div");
    menu.dataset.taskMenu = "task-4";
    const toggle = new FakeElement("button");
    toggle.dataset.taskMenuPanelToggle = "priority";
    const submenu = new FakeElement("div");
    submenu.dataset.taskMenuPanel = "priority";
    menu.appendChild(toggle);
    menu.appendChild(submenu);
    content.appendChild(menu);

    await handleNotificationCenterClick({ target: toggle });

    assert.strictEqual(content.children[0], menu);
    assert.strictEqual(submenu.classList.contains("hidden"), false);
    assert.strictEqual(toggle.getAttribute("aria-expanded"), "true");
  });

  it("filters Move to destinations through a managed Notifications input listener", () => {
    const originalPanel = domRefs.notificationCenterPanel;
    const originalInput = global.HTMLInputElement;
    const panel = elements.get("notification-center-panel");
    domRefs.notificationCenterPanel = panel;
    global.HTMLInputElement = FakeElement;
    const cleanup = registerNotificationCenterHandlers();
    try {
      const moveMenu = new FakeElement("div");
      moveMenu.dataset.taskMenuPanel = "move";
      const search = new FakeElement("input");
      search.dataset.taskMenuMoveSearch = "true";
      search.value = "personal";
      moveMenu.appendChild(search);
      const options = ["work", "personal"].map((label) => {
        const option = new FakeElement("button");
        option.classList.remove("hidden");
        option.dataset.setTaskMove = "task-4";
        option.dataset.taskMenuMoveSearchText = label;
        moveMenu.appendChild(option);
        return option;
      });
      panel.appendChild(moveMenu);
      panel._handlers.input({ target: search });
      assert.strictEqual(options[0].classList.contains("hidden"), true);
      assert.strictEqual(options[1].classList.contains("hidden"), false);
    } finally {
      cleanup();
      domRefs.notificationCenterPanel = originalPanel;
      global.HTMLInputElement = originalInput;
    }
    assert.strictEqual(panel._handlers.input, undefined);
  });

  it("closes before dispatching shared task button clicks for modal actions", async () => {
    state.notificationCenterOpen = true;
    const editButton = new FakeElement("button");
    editButton.dataset.edit = "task-5";
    let callCount = 0;

    await dispatchNotificationCenterTaskButtonClick(
      { target: editButton },
      editButton,
      async () => {
        callCount += 1;
      }
    );

    assert.strictEqual(callCount, 1);
    assert.strictEqual(state.notificationCenterOpen, false);
  });

  it("opens the task actions menu from a notification row", () => {
    const panel = elements.get("notification-center-panel");
    panel.id = "notification-center-panel";
    const card = new FakeElement("div");
    card.setAttribute("data-test-skedpal", "task-card");
    const actionsWrap = new FakeElement("div");
    actionsWrap.className = "task-actions-wrap";
    const toggle = new FakeElement("button");
    toggle.dataset.taskMenuToggle = "task-4";
    toggle.setAttribute("data-task-menu-toggle", "task-4");
    toggle.getBoundingClientRect = () => ({
      left: 24,
      top: 30,
      right: 50,
      bottom: 56,
      width: 26,
      height: 26
    });
    const menu = new FakeElement("div");
    menu.dataset.taskMenu = "task-4";
    menu.setAttribute("data-task-menu", "task-4");
    actionsWrap.appendChild(toggle);
    actionsWrap.appendChild(menu);
    card.appendChild(actionsWrap);
    panel.appendChild(card);

    handleNotificationCenterClick({ target: toggle });
    assert.strictEqual(menu.classList.contains("hidden"), false);
    assert.strictEqual(actionsWrap.classList.contains("task-actions-menu-open"), true);
    assert.strictEqual(toggle.attributes["aria-expanded"], "true");
    assert.strictEqual(menu.style.position, "fixed");
    assert.strictEqual(menu.style.left, "28px");
    assert.strictEqual(menu.style.top, "60px");

    handleNotificationCenterClick({ target: toggle });
    assert.strictEqual(menu.classList.contains("hidden"), true);
    assert.strictEqual(actionsWrap.classList.contains("task-actions-menu-open"), false);
    assert.strictEqual(toggle.attributes["aria-expanded"], "false");
  });

  it("closes only for outside document clicks", () => {
    state.notificationCenterOpen = true;

    handleNotificationCenterDocumentClick({
      target: buildClosestTarget({
        "#notification-center-panel": elements.get("notification-center-panel")
      })
    });
    assert.strictEqual(state.notificationCenterOpen, true);

    handleNotificationCenterDocumentClick({
      target: buildClosestTarget({
        "[data-notification-toggle]": elements.get("notification-toggle")
      })
    });
    assert.strictEqual(state.notificationCenterOpen, true);

    handleNotificationCenterDocumentClick({
      target: buildClosestTarget()
    });
    assert.strictEqual(state.notificationCenterOpen, false);

    state.notificationCenterOpen = true;
    domRefs.appShell = { dataset: { activeView: "notifications" } };
    handleNotificationCenterDocumentClick({
      target: buildClosestTarget()
    });
    assert.strictEqual(state.notificationCenterOpen, true);
    domRefs.appShell = null;
  });

  it("handles escape only when the notification center is open", () => {
    assert.strictEqual(handleNotificationCenterEscape({ key: "Enter" }), false);

    state.notificationCenterOpen = true;
    assert.strictEqual(handleNotificationCenterEscape({ key: "Escape" }), true);
    assert.strictEqual(state.notificationCenterOpen, false);

    state.notificationCenterOpen = true;
    domRefs.appShell = { dataset: { activeView: "notifications" } };
    assert.strictEqual(handleNotificationCenterEscape({ key: "Escape" }), false);
    assert.strictEqual(state.notificationCenterOpen, true);
    domRefs.appShell = null;
  });
});
