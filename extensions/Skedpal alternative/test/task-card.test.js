import "fake-indexeddb/auto";
import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
    this._classSet = new Set();
    this.listeners = {};
    this.classList = {
      add: (...names) => names.forEach((n) => this._classSet.add(n)),
      remove: (...names) => names.forEach((n) => this._classSet.delete(n)),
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
    this.children.push(child);
    return child;
  }

  querySelector(selector) {
    const match = selector.match(/^\[data-test-skedpal="(.+)"\]$/);
    if (!match) {return null;}
    return this.children.map((child) => findByTestAttr(child, match[1])).find(Boolean) || null;
  }

  replaceChildren(...children) {
    this.children = children;
  }

  remove() {
    this.removed = true;
  }

  focus() {
    this.focused = true;
  }

  select() {
    this.selected = true;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  dispatchEvent(event) {
    const handler = this.listeners[event.type];
    if (handler) {
      handler(event);
    }
    return true;
  }
}

function findByTestAttr(root, value) {
  if (!root) {return null;}
  if (root.attributes?.["data-test-skedpal"] === value) {return root;}
  for (const child of root.children || []) {
    const found = findByTestAttr(child, value);
    if (found) {return found;}
  }
  return null;
}

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  global.window = {
    dispatchEvent: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: global.setTimeout,
    clearTimeout: global.clearTimeout
  };
}

installDomStubs();

const { initTaskTitleActions, mountTaskTitleActions } = await import("../src/ui/tasks/task-title-actions.js");
const {
  buildTaskViewportRow, destroyTaskViewportRows, flushTaskViewportRows, shouldUseTaskViewportRows
} = await import("../src/ui/tasks/task-viewport-rows.js");
const { renderTaskCard } = await import("../src/ui/tasks/task-card.js");
const { buildTaskActionsMenu, mountTaskActionMenuItems } = await import("../src/ui/tasks/task-card-actions-menu.js");
const { closeTaskActionMenus, openTaskActionMenu } = await import("../src/ui/tasks/task-list-menu.js");
const { drainTaskDetailCleanupMap } = await import("../src/ui/tasks/task-card-details-panel.js");
const { updateTaskDetailField } = await import("../src/ui/tasks/task-detail-updates.js");
const {
  caretRightIconSvg, domRefs,
  EXTERNAL_CALENDAR_TIMEMAP_PREFIX,
  reminderIconSvg,
  SUBSECTION_HOLD_UNTIL_RELEASE,
  TASK_DEADLINE_NOTIFICATION_SOURCE,
  TASK_VIEWPORT_VISITED_ROW_LIMIT
} = await import("../src/ui/constants.js");
const { themeColors } = await import("../src/ui/theme.js");
const { formatCalendarEventDateTime } = await import("../src/ui/calendar-event-formatting.js");
const { parseLocalDateInput } = await import("../src/ui/utils.js");
const { buildSequentialFutureBlockedReasonMap } = await import("../src/ui/report-sequential.js");
const { saveTask, getAllTasks } = await import("../src/data/db.js");
const { state } = await import("../src/ui/state/page-state.js");
const { createTaskTemplatePanelSync } = await import("../src/ui/task-template-panel.js");

function openCardMenu(card) {
  mountTaskTitleActions(card);
  const menu = findByTestAttr(card, "task-actions-menu");
  const toggleBtn = findByTestAttr(card, "task-actions-menu-toggle");
  assert.strictEqual(menu.children.length, 0);
  assert.strictEqual(openTaskActionMenu(menu.dataset.taskMenu, { menu, toggleBtn }), true);
}

describe("task card", () => {
  beforeEach(() => {
    installDomStubs();
  });
  afterEach(() => closeTaskActionMenus());
  it("puts Fix grammar immediately below Edit when grammar fixes are enabled", () => {
    const previousSettings = state.settingsCache;
    const menu = buildTaskActionsMenu({ id: "menu-grammar", title: "Task title" });
    try {
      state.settingsCache = { ...previousSettings, fixGrammarEnabled: false };
      const unmount = mountTaskActionMenuItems(menu);
      assert.equal(findByTestAttr(menu, "task-menu-fix-grammar"), null);
      unmount();

      state.settingsCache.fixGrammarEnabled = true;
      mountTaskActionMenuItems(menu);
      const action = findByTestAttr(menu, "task-menu-fix-grammar");
      assert.equal(action.dataset.fixTaskGrammar, "menu-grammar");
      assert.equal(action.attributes.role, "menuitem");
      assert.equal(action.attributes["aria-keyshortcuts"], "G");
      assert.equal(findByTestAttr(action, "task-menu-fix-grammar-shortcut")?.textContent, "G");
      assert.match(action.innerHTML, /Fix grammar/);
      assert.equal(menu.children[menu.children.indexOf(action) - 1].attributes["data-test-skedpal"], "task-menu-edit");
    } finally {
      state.settingsCache = previousSettings;
    }
  });
  it("renders core task fields and duration", () => {
    const task = {
      id: "t1",
      title: "Write tests",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduleStatus: "unscheduled",
      scheduleGroupId: "bathroom",
      scheduleGroupName: "Bathroom"
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(card.attributes["data-test-skedpal"], "task-card");
    assert.strictEqual(card.dataset.taskId, "t1");
    const duration = findByTestAttr(card, "task-duration");
    const dragHandle = findByTestAttr(card, "task-drag-handle");
    const surface = findByTestAttr(card, "task-card-surface");
    const titleCluster = findByTestAttr(card, "task-title-cluster");
    const actionsWrap = findByTestAttr(card, "task-actions-wrap");
    const titleActions = findByTestAttr(card, "task-title-actions");
    const titleWrap = findByTestAttr(card, "task-title-wrap");
    const scheduleGroupBadge = findByTestAttr(card, "task-schedule-group-badge");
    const completeIconDefault = findByTestAttr(card, "task-complete-icon-default");
    const completeIconHover = findByTestAttr(card, "task-complete-icon-hover");
    assert.ok(dragHandle);
    assert.ok(surface);
    assert.strictEqual(dragHandle.dataset.taskDragHandle, "t1");
    assert.strictEqual(dragHandle.dataset.zoomTask, "t1");
    assert.strictEqual(dragHandle.dataset.zoomSection, "");
    assert.strictEqual(dragHandle.dataset.zoomSubsection, "");
    assert.strictEqual(dragHandle.attributes["aria-label"], "Zoom into task or drag task");
    assert.ok(findByTestAttr(card, "task-drag-handle-dot"));
    assert.strictEqual(duration.textContent, "30m");
    assert.strictEqual(actionsWrap.style.flexWrap, undefined);
    assert.strictEqual(actionsWrap.style.flex, undefined);
    assert.ok(completeIconDefault);
    assert.ok(completeIconHover);
    assert.strictEqual(scheduleGroupBadge, null);
    assert.strictEqual(card.children[0], dragHandle);
    assert.strictEqual(card.children[1], surface);
    assert.strictEqual(surface.children[0].children[0], titleCluster);
    assert.strictEqual(titleCluster.children[0], titleWrap);
    assert.strictEqual(titleCluster.children[1], duration);
    assert.strictEqual(titleCluster.children[2], titleActions);
    assert.strictEqual(surface.children[0].children[1], actionsWrap);
  });

  it("buffers viewport rows and keeps their shell and height through drag", () => {
    const originalObserver = global.IntersectionObserver;
    const previousDraggingTask = state.draggingTaskId;
    let notify;
    let observed;
    let disconnected = false;
    global.IntersectionObserver = class {
      constructor(callback) {notify = callback;}
      observe(node) {observed = node;}
      disconnect() {disconnected = true;}
    };
    const task = { id: "viewport-task", title: "Task", durationMin: 15 };
    const context = {
      tasks: [task], timeMapById: new Map(), computeTotalDuration: () => 15,
      getTaskDepthById: () => 0
    };
    try {
      assert.strictEqual(shouldUseTaskViewportRows(12), false);
      assert.strictEqual(shouldUseTaskViewportRows(13), true);
      const card = buildTaskViewportRow(task, context);
      card.isConnected = true;
      card.matches = () => false;
      const surface = card.children[0];
      surface.getBoundingClientRect = () => ({ height: 30 });
      assert.strictEqual(observed, card);
      assert.strictEqual(card.dataset.taskViewportPlaceholder, "true");
      assert.strictEqual(findByTestAttr(card, "task-title-row"), null);

      card.hidden = true;
      notify([{ target: card, isIntersecting: true }]);
      assert.strictEqual(findByTestAttr(card, "task-title-row"), null);
      card.hidden = false;
      notify([{ target: card, isIntersecting: true }]);
      assert.ok(findByTestAttr(card, "task-title-row"));

      state.draggingTaskId = task.id;
      notify([{ target: card, isIntersecting: false }]);
      flushTaskViewportRows();
      assert.ok(findByTestAttr(card, "task-title-row"));
      state.draggingTaskId = null;
      flushTaskViewportRows();
      assert.strictEqual(card.children[0], surface);
      assert.strictEqual(surface.style.minHeight, "30px");
      assert.strictEqual(findByTestAttr(card, "task-title-row"), null);
      assert.strictEqual(card.dataset.taskViewportPlaceholder, "true");

      notify([{ target: card, isIntersecting: true }]);
      assert.ok(findByTestAttr(card, "task-title-row"));
      assert.strictEqual(surface.style.minHeight, "");
      destroyTaskViewportRows();
      assert.strictEqual(disconnected, true);
    } finally {
      destroyTaskViewportRows();
      global.IntersectionObserver = originalObserver;
      state.draggingTaskId = previousDraggingTask;
    }
  });

  it("retains visited rows and reclaims unused prefetches after scrolling pauses", () => {
    const originalObserver = globalThis.IntersectionObserver;
    const { setTimeout: originalSetTimeout, clearTimeout: originalClearTimeout } = globalThis;
    const tasks = ["first", "second", "third"].map((id) => ({ id, title: id, durationMin: 15 }));
    const context = {
      tasks, timeMapById: new Map(), computeTotalDuration: () => 15, getTaskDepthById: () => 0
    };
    let notify;
    let cleanup;
    globalThis.IntersectionObserver = class {
      constructor(callback) {notify = callback;}
      observe() {}
      disconnect() {}
    };
    globalThis.setTimeout = (callback) => {cleanup = callback; return 1;};
    globalThis.clearTimeout = () => {cleanup = undefined;};
    try {
      const [first, second, third] = tasks.map((task) => {
        const card = buildTaskViewportRow(task, context);
        card.isConnected = true;
        card.matches = () => false;
        card.children[0].getBoundingClientRect = () => ({ height: 40 });
        return card;
      });
      first.nextElementSibling = second;
      second.nextElementSibling = third;
      notify([{ target: first, isIntersecting: true, rootBounds: { top: 0, height: 100 },
        boundingClientRect: { top: 80, height: 40 } }]);
      const prefetchedHeader = findByTestAttr(second, "task-title-row");
      const firstHeader = findByTestAttr(first, "task-title-row");
      assert.ok(prefetchedHeader);
      assert.ok(firstHeader);
      assert.ok(findByTestAttr(third, "task-title-row"));

      notify([{ target: first, isIntersecting: false }, { target: second, isIntersecting: true }]);
      assert.ok(findByTestAttr(first, "task-title-row"));
      assert.strictEqual(findByTestAttr(second, "task-title-row"), prefetchedHeader);
      cleanup();
      assert.strictEqual(findByTestAttr(first, "task-title-row"), firstHeader);
      assert.strictEqual(findByTestAttr(second, "task-title-row"), prefetchedHeader);
      assert.strictEqual(findByTestAttr(third, "task-title-row"), null);
      assert.strictEqual(third.children[0].style.minHeight, "40px");

      notify([{ target: first, isIntersecting: true }]);
      assert.strictEqual(findByTestAttr(first, "task-title-row"), firstHeader);

      destroyTaskViewportRows();
      assert.strictEqual(cleanup, undefined);
    } finally {
      destroyTaskViewportRows();
      globalThis.IntersectionObserver = originalObserver;
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });

  it("evicts older offscreen rows once the visited row limit is exceeded", () => {
    const originalObserver = globalThis.IntersectionObserver;
    let notify;
    globalThis.IntersectionObserver = class {
      constructor(callback) {notify = callback;}
      observe() {}
      disconnect() {}
    };
    const tasks = Array.from({ length: TASK_VIEWPORT_VISITED_ROW_LIMIT + 2 }, (_, index) => ({
      id: `visited-${index}`, title: `Task ${index}`, durationMin: 15
    }));
    const context = {
      tasks, timeMapById: new Map(), computeTotalDuration: () => 15, getTaskDepthById: () => 0
    };
    try {
      const cards = tasks.map((task) => {
        const card = buildTaskViewportRow(task, context);
        card.isConnected = true;
        card.matches = () => false;
        return card;
      });
      cards[0].matches = () => true;
      for (const card of cards) {
        notify([{ target: card, isIntersecting: true }]);
        notify([{ target: card, isIntersecting: false, boundingClientRect: { height: 40 } }]);
      }
      assert.ok(findByTestAttr(cards[0], "task-title-row"));
      assert.strictEqual(cards[1].dataset.taskViewportPlaceholder, "true");
      assert.strictEqual(cards[1].children[0].style.minHeight, "40px");
      assert.ok(findByTestAttr(cards[2], "task-title-row"));
      assert.ok(findByTestAttr(cards.at(-1), "task-title-row"));
    } finally {
      destroyTaskViewportRows();
      globalThis.IntersectionObserver = originalObserver;
    }
  });

  it("mounts title actions on focus and releases them after leaving the card", async () => {
    const root = new FakeElement();
    const task = { id: "focused-task", title: "Task", durationMin: 15 };
    const card = renderTaskCard(task, {
      tasks: [task], timeMapById: new Map(), computeTotalDuration: () => 15,
      deferTitleActions: true, collapsedTasks: new Set(), expandedTaskDetails: new Set(), getTaskDepthById: () => 0
    });
    const header = findByTestAttr(card, "task-title-row");
    card.closest = () => card;
    header.closest = (selector) => selector.includes("task-title-row") ? header : card;
    header.contains = () => false;
    header.matches = () => false;
    const cleanup = initTaskTitleActions(root);
    try {
      assert.strictEqual(findByTestAttr(card, "task-title-hover-actions"), null);
      root.dispatchEvent({ type: "pointerover", target: header });
      const actions = findByTestAttr(card, "task-title-hover-actions");
      assert.ok(actions);
      const slot = findByTestAttr(card, "task-title-actions");
      actions.remove = () => slot.replaceChildren();
      root.dispatchEvent({ type: "pointerout", target: header });
      await Promise.resolve();
      assert.strictEqual(findByTestAttr(card, "task-title-hover-actions"), null);
      root.dispatchEvent({ type: "focusin", target: card });
      assert.ok(findByTestAttr(card, "task-title-hover-actions"));
    } finally {
      cleanup();
    }
    assert.deepStrictEqual(root.listeners, {});
  });

  it("defers wheel-driven hover changes and restores actions after scrolling or pointer movement", () => {
    const root = new FakeElement();
    const tasks = ["start", "under-pointer", "focused"].map((id) => ({ id, title: id, durationMin: 15 }));
    const titles = tasks.map(task => {
      const card = renderTaskCard(task, {
        tasks, timeMapById: new Map(), computeTotalDuration: () => 15,
        deferTitleActions: true, collapsedTasks: new Set(), expandedTaskDetails: new Set(), getTaskDepthById: () => 0
      });
      const title = findByTestAttr(card, "task-title-row");
      title.closest = selector => {
        if (selector === "#task-list") {return root;}
        return selector.includes("task-title-row") ? title : card;
      };
      title.contains = () => false;
      title.matches = () => false;
      return title;
    });
    const [start, underPointer, focused] = titles;
    const getActions = (title) => findByTestAttr(title, "task-title-hover-actions");
    const { setTimeout: originalSetTimeout, clearTimeout: originalClearTimeout } = globalThis;
    let timer;
    globalThis.setTimeout = callback => {timer = callback; return 1;};
    globalThis.clearTimeout = () => {timer = undefined;};
    root.elementFromPoint = () => underPointer;
    const cleanup = initTaskTitleActions(root);
    const point = { clientX: 120, clientY: 180 };
    try {
      root.dispatchEvent({ type: "pointerover", target: start });
      const actions = getActions(start);
      assert.ok(actions);
      actions.remove = () => findByTestAttr(start, "task-title-actions").replaceChildren();

      root.dispatchEvent({ type: "wheel", target: start, deltaY: 24, ...point });
      root.dispatchEvent({ type: "pointerout", target: start, relatedTarget: underPointer });
      root.dispatchEvent({ type: "pointerover", target: underPointer, relatedTarget: start, ...point });
      root.dispatchEvent({ type: "pointermove", target: underPointer, movementX: 0, movementY: 0 });
      assert.strictEqual(getActions(start), actions);
      assert.strictEqual(getActions(underPointer), null);

      root.dispatchEvent({ type: "focusin", target: focused });
      assert.ok(getActions(focused));
      root.dispatchEvent({ type: "scroll" });
      timer();
      assert.strictEqual(getActions(start), null);
      assert.ok(getActions(underPointer));

      root.dispatchEvent({ type: "wheel", target: underPointer, deltaY: 24, ...point });
      root.dispatchEvent({ type: "pointermove", target: start, movementX: 3, movementY: 0 });
      assert.ok(getActions(start));
      assert.strictEqual(timer, undefined);
      root.dispatchEvent({ type: "wheel", target: start, deltaY: 24, ...point });
      assert.ok(timer);
    } finally {
      cleanup();
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    }
    assert.strictEqual(timer, undefined);
    assert.deepStrictEqual(root.listeners, {});
  });

  it("mounts the templates panel on entry and releases it when left", () => {
    const savedRefs = { list: domRefs.taskTemplateList, shell: domRefs.appShell, wrap: domRefs.taskTemplateListWrap };
    const templates = state.taskTemplatesCache;
    const section = state.settingsActiveSection;
    const shell = new FakeElement();
    const list = { innerHTML: "" };
    const wrap = new FakeElement();
    const syncPanel = createTaskTemplatePanelSync(
      () => {list.innerHTML = "mounted";},
      () => {teardowns += 1;}
    );
    let teardowns = 0;
    domRefs.taskTemplateList = list;
    domRefs.appShell = shell;
    domRefs.taskTemplateListWrap = wrap;
    const initialTemplates = [{ id: "template-1" }];
    try {
      state.taskTemplatesCache = initialTemplates;
      state.settingsActiveSection = "templates";
      shell.dataset.activeView = "tasks";
      syncPanel();
      assert.strictEqual(list.innerHTML, "");

      shell.dataset.activeView = "settings";
      syncPanel();
      assert.strictEqual(list.innerHTML, "mounted");
      list.innerHTML = "focused";
      syncPanel();
      assert.strictEqual(list.innerHTML, "focused");

      state.taskTemplatesCache = [{ id: "updated" }];
      syncPanel();
      assert.strictEqual(list.innerHTML, "mounted");

      state.settingsActiveSection = "general";
      syncPanel();
      assert.strictEqual(list.innerHTML, "");
      assert.strictEqual(teardowns, 1);

      state.settingsActiveSection = "templates";
      syncPanel();
      assert.strictEqual(list.innerHTML, "mounted");
      wrap.classList.add("hidden");
      syncPanel();
      assert.strictEqual(list.innerHTML, "");
      assert.strictEqual(teardowns, 2);
    } finally {
      domRefs.taskTemplateList = savedRefs.list;
      domRefs.appShell = savedRefs.shell;
      domRefs.taskTemplateListWrap = savedRefs.wrap;
      state.taskTemplatesCache = templates;
      state.settingsActiveSection = section;
    }
  });

  it("renders an attachment button when the task has stored images", () => {
    const task = {
      id: "t-attachments",
      title: "With attachment",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      imageIds: ["img-1"],
      completed: false,
      scheduleStatus: "unscheduled"
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      deferTitleActions: true, collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const attachmentsBtn = findByTestAttr(card, "task-attachments-btn");
    const attachmentsCount = findByTestAttr(card, "task-attachments-count");
    const titleActions = findByTestAttr(card, "task-title-actions");
    assert.strictEqual(findByTestAttr(card, "task-title-hover-actions"), null);
    mountTaskTitleActions(card);
    const hoverActions = findByTestAttr(card, "task-title-hover-actions");
    assert.ok(attachmentsBtn);
    assert.ok(attachmentsCount);
    assert.ok(titleActions);
    assert.ok(hoverActions);
    assert.strictEqual(attachmentsBtn.dataset.viewTaskAttachments, task.id);
    assert.strictEqual(attachmentsCount.textContent, "1");
    assert.strictEqual(titleActions.children[0], attachmentsBtn);
    assert.strictEqual(titleActions.children[1], hoverActions);
  });

  it("shows the paperclip for files embedded in Notes and counts each file once", async () => {
    const { syncTaskAttachmentsButton } = await import("../src/ui/tasks/task-attachments-button.js");
    const actions = document.createElement("div");
    const file = { type: "attachment", data: { id: "notes-attachment:row-image", name: "diagram.png" } };
    const task = { id: "task-note-with-file", notes: JSON.stringify({ blocks: [file, file] }) };
    syncTaskAttachmentsButton(actions, task);
    const badge = findByTestAttr(actions, "task-attachments-btn");
    assert.equal(badge.dataset.viewTaskAttachments, task.id);
    assert.equal(badge.attributes["aria-label"], "View 1 attachment");
    syncTaskAttachmentsButton(actions, { ...task, imageIds: ["legacy"] });
    assert.equal(findByTestAttr(actions, "task-attachments-btn"), badge);
    assert.equal(badge.attributes["aria-label"], "View 2 attachments");
    syncTaskAttachmentsButton(actions, { ...task, notes: "" });
    assert.equal(badge.removed, true);
  });

  it("renders a notes button when the task has notes", () => {
    const task = {
      id: "t-notes",
      title: "With notes",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      timeMapOverrides: { "tm-1": { rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }] } },
      notes: "Remember the edge cases",
      completed: false,
      scheduleStatus: "unscheduled"
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      deferTitleActions: true, collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const notesBtn = findByTestAttr(card, "task-notes-btn");
    const notesIcon = findByTestAttr(card, "task-notes-icon");
    const titleActions = findByTestAttr(card, "task-title-actions");
    const titleWrap = findByTestAttr(card, "task-title-wrap");
    const timeMapIcon = findByTestAttr(card, "task-title-modified-timemap");
    assert.strictEqual(findByTestAttr(card, "task-title-hover-actions"), null);
    mountTaskTitleActions(card);
    const hoverActions = findByTestAttr(card, "task-title-hover-actions");

    assert.ok(notesBtn);
    assert.ok(notesIcon);
    assert.ok(titleActions);
    assert.ok(hoverActions);
    assert.strictEqual(notesBtn.dataset.toggleTaskDetails, task.id);
    assert.strictEqual(notesBtn.attributes["aria-label"], "Show notes");
    assert.strictEqual(notesBtn.attributes["aria-pressed"], "false");
    assert.ok(timeMapIcon);
    assert.deepStrictEqual(titleWrap.children.slice(-2), [timeMapIcon, notesBtn]);
    assert.strictEqual(titleActions.children[0], hoverActions);

    const checklistOnlyCard = renderTaskCard({ ...task, notes: "[ ] Verify edge cases" }, context);
    assert.ok(findByTestAttr(checklistOnlyCard, "task-title-checklist"));
    assert.strictEqual(findByTestAttr(checklistOnlyCard, "task-notes-btn"), null);
    mountTaskTitleActions(checklistOnlyCard);
    assert.ok(findByTestAttr(checklistOnlyCard, "task-details-toggle"));
  });

  it("keeps the notes button pressed when details are expanded", () => {
    const task = {
      id: "t-notes-open",
      title: "Expanded notes",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      notes: "Already expanded",
      completed: false,
      scheduleStatus: "unscheduled"
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set([task.id]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const notesBtn = findByTestAttr(card, "task-notes-btn");

    assert.ok(notesBtn);
    assert.strictEqual(notesBtn.attributes["aria-label"], "Hide notes");
    assert.strictEqual(notesBtn.attributes["aria-pressed"], "true");
  });

  it("keeps action buttons accessible without native title tooltips", () => {
    const task = {
      id: "t-actions",
      title: "Actionable task",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduleStatus: "unscheduled"
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    mountTaskTitleActions(card);
    const menuToggle = findByTestAttr(card, "task-actions-menu-toggle");
    const detailsToggle = findByTestAttr(card, "task-details-toggle");
    const completeBtn = findByTestAttr(card, "task-complete-btn");

    assert.ok(menuToggle);
    assert.ok(detailsToggle);
    assert.ok(completeBtn);
    assert.strictEqual(menuToggle.title || "", "");
    assert.strictEqual(detailsToggle.title || "", "");
    assert.strictEqual(completeBtn.title || "", "");
    assert.strictEqual(menuToggle.attributes["aria-label"], "More actions");
    assert.strictEqual(detailsToggle.attributes["aria-label"], "Show details");
    assert.strictEqual(detailsToggle.innerHTML, caretRightIconSvg);
    assert.strictEqual(completeBtn.attributes["aria-label"], "Mark completed");
    assert.strictEqual(completeBtn.attributes["data-skedpal-tooltip"], "Mark completed");
  });

  it("marks completed tasks visually", () => {
    const task = {
      id: "t2",
      title: "Done",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      completed: true,
      scheduleStatus: "completed"
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const title = findByTestAttr(card, "task-title");
    const completeBtn = findByTestAttr(card, "task-complete-btn");
    const checkedIcon = findByTestAttr(card, "task-complete-icon-checked");
    assert.strictEqual(card.classList.contains("task-card--completed"), true);
    assert.strictEqual(title.classList.contains("task-title-text--completed"), true);
    assert.strictEqual(completeBtn.classList.contains("task-complete-btn--checked"), true);
    assert.ok(checkedIcon);
    assert.strictEqual(findByTestAttr(card, "task-complete-icon-hover"), null);
  });

  it("handles empty task titles without expanding the card", () => {
    const task = {
      id: "t-empty-title",
      title: "",
      durationMin: 20,
      minBlockMin: 20,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduleStatus: "unscheduled"
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const title = findByTestAttr(card, "task-title");
    assert.strictEqual(title.attributes.title, undefined);
    assert.strictEqual(title.attributes["data-skedpal-tooltip"], undefined);
    assert.strictEqual(title.textContent, "");
  });

  it("dims tasks when start-from is in the future", () => {
    const task = {
      id: "t-start",
      title: "Future task",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduleStatus: "unscheduled",
      startFrom: parseLocalDateInput("2099-01-01")
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(card.classList.contains("task-card--start-from-not-today"), true);
    assert.strictEqual(card.attributes["data-skedpal-tooltip"], undefined);
  });

  it("dims a scheduled task whose start-from is later today", () => {
    const startFrom = new Date(Date.now() + 60 * 1000);
    const scheduledStart = new Date(startFrom.getTime() + 30 * 60 * 1000);
    const task = {
      id: "t-scheduled-start-later",
      title: "Scheduled later today",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduleStatus: "scheduled",
      startFrom: startFrom.toISOString(),
      scheduledStart: scheduledStart.toISOString()
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);

    assert.strictEqual(card.classList.contains("task-card--start-from-not-today"), true);
  });

  it("dims a parent when one active subtask starts later", () => {
    const parent = {
      id: "parent-start-later",
      title: "Parent",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduleStatus: "scheduled"
    };
    const tasks = [
      parent,
      {
        id: "child-now",
        title: "Child now",
        subtaskParentId: parent.id,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        completed: false
      },
      {
        id: "child-later",
        title: "Child later",
        subtaskParentId: parent.id,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        completed: false,
        startFrom: parseLocalDateInput("2099-01-01")
      }
    ];
    const context = {
      tasks,
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 60,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(parent, context);
    const futureStartIcon = findByTestAttr(card, "task-summary-future-start");

    assert.strictEqual(card.classList.contains("task-card--start-from-not-today"), true);
    assert.ok(futureStartIcon);
    assert.ok(futureStartIcon.attributes["data-skedpal-tooltip"].startsWith("Some subtasks start later."));
  });

  it("dims subtasks blocked by an earlier sequential one-at-a-time sibling", () => {
    const tasks = [
      { id: "interview-parent", title: "Interview Tasks", subtaskScheduleMode: "sequential-single" },
      {
        id: "check-date",
        title: "Check with Sofi to confirm interview date",
        subtaskParentId: "interview-parent",
        order: 1,
        startFrom: "2099-01-01T00:00:00.000Z"
      },
      {
        id: "prep-parent",
        title: "Prep for Sofi interview",
        subtaskParentId: "interview-parent",
        order: 2,
        durationMin: 120,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        completed: false,
        scheduleStatus: "unscheduled"
      }
    ];
    const task = tasks[2];
    const context = {
      tasks,
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 1,
      sequentialFutureBlockedReasonByTaskId: buildSequentialFutureBlockedReasonMap(
        tasks,
        new Date("2026-04-29T12:00:00.000Z")
      ),
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(card.classList.contains("task-card--start-from-not-today"), true);
    assert.strictEqual(card.attributes["data-skedpal-tooltip"], undefined);
  });

  it("does not dim sequential subtasks when the earlier sibling is available", () => {
    const tasks = [
      { id: "interview-parent", title: "Interview Tasks", subtaskScheduleMode: "sequential-single" },
      {
        id: "check-date",
        title: "Check with Sofi to confirm interview date",
        subtaskParentId: "interview-parent",
        order: 1,
        startFrom: null
      },
      {
        id: "prep-parent",
        title: "Prep for Sofi interview",
        subtaskParentId: "interview-parent",
        order: 2,
        durationMin: 120,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        completed: false,
        scheduleStatus: "unscheduled"
      }
    ];
    const task = tasks[2];
    const context = {
      tasks,
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 1,
      sequentialFutureBlockedReasonByTaskId: buildSequentialFutureBlockedReasonMap(
        tasks,
        new Date("2026-04-29T12:00:00.000Z")
      ),
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(card.classList.contains("task-card--start-from-not-today"), false);
  });

  it("dims regular sequential subtasks behind an earlier future-start sibling", () => {
    const tasks = [
      { id: "interview-parent", title: "Interview Tasks", subtaskScheduleMode: "sequential" },
      {
        id: "check-date",
        title: "Check with Sofi to confirm interview date",
        subtaskParentId: "interview-parent",
        order: 1,
        startFrom: "2099-01-01T00:00:00.000Z"
      },
      {
        id: "prep-parent",
        title: "Prep for Sofi interview",
        subtaskParentId: "interview-parent",
        order: 2,
        durationMin: 120,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        completed: false,
        scheduleStatus: "unscheduled"
      }
    ];
    const task = tasks[2];
    const context = {
      tasks,
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 1,
      sequentialFutureBlockedReasonByTaskId: buildSequentialFutureBlockedReasonMap(
        tasks,
        new Date("2026-04-29T12:00:00.000Z")
      ),
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(card.classList.contains("task-card--start-from-not-today"), true);
    assert.strictEqual(card.attributes["data-skedpal-tooltip"], undefined);
  });

  it("does not dim tasks with past start-from dates", () => {
    const task = {
      id: "t-past",
      title: "Past task",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduleStatus: "unscheduled",
      startFrom: parseLocalDateInput("2000-01-01")
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(card.classList.contains("task-card--start-from-not-today"), false);
  });

  it("does not dim tasks with invalid start-from", () => {
    const task = {
      id: "t-invalid",
      title: "Bad date",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduleStatus: "unscheduled",
      startFrom: "not-a-date"
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(card.classList.contains("task-card--start-from-not-today"), false);
  });

  it("shows collapse toggle and aggregates child duration", () => {
    const parent = {
      id: "p1",
      title: "Parent",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      completed: false
    };
    const child = {
      id: "c1",
      title: "Child",
      durationMin: 60,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      subtaskParentId: "p1",
      completed: false
    };
    const context = {
      tasks: [parent, child],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 90,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(parent, context);
    const surface = findByTestAttr(card, "task-card-surface");
    assert.ok(findByTestAttr(card, "task-collapse-btn"));
    assert.strictEqual(card.classList.contains("task-card-shell--has-collapse"), true);
    assert.strictEqual(findByTestAttr(surface, "task-collapse-btn"), null);
    const duration = findByTestAttr(card, "task-duration");
    assert.strictEqual(duration.textContent, "1.5h");
  });

  it("renders priority select and clear buttons in details", () => {
    const task = {
      id: "t-detail-edit",
      title: "Details edit",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduledStart: new Date(2026, 0, 1, 9, 0).toISOString(),
      scheduledEnd: new Date(2026, 0, 1, 10, 0).toISOString(),
      deadline: new Date(2026, 0, 2, 12, 0).toISOString(),
      startFrom: new Date(2026, 0, 1, 0, 0).toISOString(),
      priority: 3,
      repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [1, 3] }
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus", color: "#22c55e" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(["t-detail-edit"]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.ok(findByTestAttr(card, "task-detail-priority-select"));
    assert.ok(findByTestAttr(card, "task-detail-duration-select"));
    assert.ok(findByTestAttr(card, "task-detail-timemap-select"));
    assert.ok(findByTestAttr(card, "task-start-from-edit"));
    assert.ok(findByTestAttr(card, "task-deadline-edit"));
    assert.ok(findByTestAttr(card, "task-repeat-clear"));
  });

  it("keeps detail listeners intact when rendering in measurement mode", () => {
    const task = {
      id: "t-detail-measure",
      title: "Measurement safe",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: ["tm-1"],
      completed: false,
      priority: 2,
      deadline: new Date(2026, 0, 2, 12, 0).toISOString(),
      startFrom: new Date(2026, 0, 1, 8, 0).toISOString()
    };
    state.expandedTaskDetails = new Set([task.id]);
    state.taskDetailCleanup = new Map();
    const baseContext = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus", color: "#22c55e" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: state.expandedTaskDetails,
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, baseContext);
    const prioritySelect = findByTestAttr(card, "task-detail-priority-select");
    assert.ok(prioritySelect.listeners.change);

    const changeHandler = prioritySelect.listeners.change;
    let cleanupCalled = false;
    const cleanupSpy = () => {
      cleanupCalled = true;
      prioritySelect.removeEventListener("change", changeHandler);
    };
    state.taskDetailCleanup.set(task.id, cleanupSpy);

    const measureContext = { ...baseContext, disableTaskDetailInteractions: true };
    renderTaskCard(task, measureContext);

    assert.strictEqual(cleanupCalled, false);
    assert.strictEqual(state.taskDetailCleanup.get(task.id), cleanupSpy);
    assert.ok(prioritySelect.listeners.change);
  });

  it("replaces existing detail cleanup handlers during interactive renders", () => {
    const task = {
      id: "t-detail-cleanup-replace",
      title: "Cleanup replace",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: ["tm-1"],
      completed: false,
      priority: 2,
      deadline: new Date(2026, 0, 2, 12, 0).toISOString(),
      startFrom: new Date(2026, 0, 1, 8, 0).toISOString()
    };
    state.expandedTaskDetails = new Set([task.id]);
    let cleanupCalled = false;
    const cleanupSpy = () => {
      cleanupCalled = true;
    };
    state.taskDetailCleanup = new Map([[task.id, cleanupSpy]]);

    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus", color: "#22c55e" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: state.expandedTaskDetails,
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    renderTaskCard(task, context);

    assert.strictEqual(cleanupCalled, true);
    assert.notStrictEqual(state.taskDetailCleanup.get(task.id), cleanupSpy);
  });

  it("drains all task detail cleanup handlers before a full rerender", () => {
    const cleanupCalls = [];
    const cleanupMap = new Map([
      ["task-1", () => cleanupCalls.push("task-1")],
      ["task-2", () => cleanupCalls.push("task-2")]
    ]);

    drainTaskDetailCleanupMap(cleanupMap);

    assert.deepStrictEqual(cleanupCalls, ["task-1", "task-2"]);
    assert.strictEqual(cleanupMap.size, 0);
  });

  it("clears inherited start-from values for child tasks", async () => {
    const parent = {
      id: "t-clear-parent",
      title: "Parent",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: [],
      completed: false,
      startFrom: parseLocalDateInput("2026-01-15")
    };
    const child = {
      id: "t-clear-child",
      title: "Child",
      durationMin: 15,
      minBlockMin: 10,
      timeMapIds: [],
      completed: false,
      subtaskParentId: parent.id,
      startFrom: parent.startFrom
    };
    state.tasksCache = [parent, child];
    await saveTask(parent);
    await saveTask(child);

    await updateTaskDetailField(parent, { startFrom: null });

    const tasks = await getAllTasks();
    const updatedChild = tasks.find((task) => task.id === child.id);
    assert.strictEqual(updatedChild?.startFrom, null);
  });

  it("renders expanded details and styles subtasks", () => {
    const task = {
      id: "t3",
      title: "Details",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduledStart: new Date(2026, 0, 1, 9, 0).toISOString(),
      scheduledEnd: new Date(2026, 0, 1, 10, 0).toISOString(),
      deadline: new Date(2026, 0, 2, 12, 0).toISOString(),
      startFrom: new Date(2026, 0, 1, 0, 0).toISOString(),
      createdAt: new Date(2025, 11, 31, 8, 15).toISOString(),
      priority: 2,
      section: "s1",
      subsection: "ss1",
      link: "https://example.com"
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus", color: "#22c55e" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(["t3"]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 1,
      getSectionName: () => "Section",
      getSubsectionName: () => "Subsection"
    };

    const card = renderTaskCard(task, context);
    const surface = findByTestAttr(card, "task-card-surface");
    assert.strictEqual(card.style.marginLeft, state.tasksCalendarSplit ? "6px" : "10px");
    assert.strictEqual(surface.style.borderStyle, "dashed");
    const scheduleText = findByTestAttr(card, "task-detail-schedule-value")?.textContent || "";
    assert.match(scheduleText, / · /);
    assert.doesNotMatch(scheduleText, /->|:\d{2}:\d{2}/);
    assert.ok(findByTestAttr(card, "task-start-from"));
    assert.match(findByTestAttr(card, "task-created-helper")?.textContent || "", /^Created /);
    const details = findByTestAttr(card, "task-details");
    const detailOrder = details.children.map((child) => child.attributes?.["data-test-skedpal"]);
    assert.deepStrictEqual(detailOrder, [
      "task-meta",
      "task-notes-details",
      "task-created-helper"
    ]);
    const repeatScheduleRow = findByTestAttr(card, "task-status-details");
    assert.ok(findByTestAttr(findByTestAttr(card, "task-meta"), "task-status-details"));
    assert.deepStrictEqual(
      repeatScheduleRow.children.map((child) => child.attributes?.["data-test-skedpal"]),
      ["task-detail-repeat", "task-detail-schedule"]
    );
  });

  it("renders derived child start in expanded parent details", () => {
    const futureEarlierStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const futureLaterStart = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const parent = {
      id: "parent-derived-start",
      title: "Parent",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: ["tm-1"],
      completed: false,
      priority: 2
    };
    const children = [
      {
        id: "child-later",
        title: "Child later",
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        completed: false,
        subtaskParentId: parent.id,
        startFrom: futureLaterStart.toISOString(),
        scheduledStart: new Date(futureLaterStart.getTime() + 60 * 60 * 1000).toISOString()
      },
      {
        id: "child-earlier",
        title: "Child earlier",
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: ["tm-1"],
        completed: false,
        subtaskParentId: parent.id,
        startFrom: futureEarlierStart.toISOString()
      }
    ];
    const context = {
      tasks: [parent, ...children],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus", color: "#22c55e" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set([parent.id]),
      computeTotalDuration: () => 60,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(parent, context);
    const start = findByTestAttr(card, "task-start-from");
    const value = findByTestAttr(card, "task-start-from-value");

    assert.ok(findByTestAttr(card, "task-summary-future-start"));
    assert.ok(start);
    assert.ok(value.textContent.includes(String(futureEarlierStart.getFullYear())));
    assert.strictEqual(findByTestAttr(card, "task-start-from-edit"), null);
  });

  it("uses priority colors for task backgrounds when selected", () => {
    const previousMode = state.settingsCache.taskBackgroundMode;
    state.settingsCache.taskBackgroundMode = "priority";
    const task = {
      id: "t-priority",
      title: "Priority task",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      priority: 4
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus", color: "#22c55e" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    try {
      const card = renderTaskCard(task, context);
      const surface = findByTestAttr(card, "task-card-surface");
      assert.match(surface.style.backgroundColor, /^var\(--calendar-priority-4-fill,/);
    } finally {
      state.settingsCache.taskBackgroundMode = previousMode;
    }
  });

  it("uses slate background for no-color mode", () => {
    const previousMode = state.settingsCache.taskBackgroundMode;
    state.settingsCache.taskBackgroundMode = "none";
    const task = {
      id: "t-none",
      title: "No background",
      durationMin: 25,
      timeMapIds: ["tm-1"],
      completed: false,
      priority: 2
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus", color: "#22c55e" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    try {
      const card = renderTaskCard(task, context);
      const surface = findByTestAttr(card, "task-card-surface");
      assert.strictEqual(surface.style.backgroundColor, `color-mix(in srgb, ${themeColors.slate400} var(--calendar-event-tint, 12%), var(--color-slate-800))`);
    } finally {
      state.settingsCache.taskBackgroundMode = previousMode;
    }
  });

  it("renders link markup, repeat summary, and unknown timemap names", () => {
    const task = {
      id: "t4",
      title: "Link task <example>",
      durationMin: 45,
      timeMapIds: ["missing"],
      completed: false,
      link: "https://example.com",
      repeat: { type: "custom", unit: "week", interval: 2, weeklyDays: [1, 3] }
    };
    const context = {
      tasks: [task],
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(["t4"]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const title = findByTestAttr(card, "task-title");
    assert.strictEqual(title.attributes.title, undefined);
    assert.strictEqual(title.attributes["data-skedpal-tooltip"], task.title);
    assert.ok(title.innerHTML.includes('href="https://example.com"'));
    assert.ok(title.innerHTML.includes('class="task-title-link-text"'));
    assert.ok(title.innerHTML.includes("Link task &lt;example&gt;"));
    assert.ok(title.innerHTML.includes('data-test-skedpal="task-title-link-icon"'));
    const repeat = findByTestAttr(card, "task-detail-repeat-select");
    const timeMaps = findByTestAttr(card, "task-timemaps");
    const unknownOption = findByTestAttr(card, "task-detail-timemap-option-missing");
    assert.ok(repeat);
    assert.ok(timeMaps);
    assert.ok(unknownOption);
    assert.ok(repeat.children.some((option) => option.value === "__current__" && option.textContent.includes("Every 2 weeks")));
    assert.ok(unknownOption.textContent.includes("Unknown"));
  });

  it("renders one link icon by default and individual icons when open-all is off", () => {
    const task = {
      id: "t-multiple-links",
      title: "Multiple links task",
      durationMin: 45,
      minBlockMin: 30,
      timeMapIds: [],
      completed: false,
      link: "https://first.example\nhttps://second.example",
      repeat: { type: "none" }
    };
    const context = {
      tasks: [task],
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(["t-multiple-links"]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const groupedTitle = findByTestAttr(renderTaskCard(task, context), "task-title");
    assert.ok(groupedTitle.innerHTML.includes('data-test-skedpal="task-title-link-icon"'));
    assert.ok(!groupedTitle.innerHTML.includes("task-title-extra-link-icon"));
    assert.strictEqual(groupedTitle.attributes["data-task-link-group"], "true");

    const title = findByTestAttr(renderTaskCard({ ...task, openAllLinks: false }, context), "task-title");

    assert.ok(title.innerHTML.includes('href="https://first.example"'));
    assert.ok(title.innerHTML.includes('data-test-skedpal="task-title-link-set"'));
    assert.ok(!title.innerHTML.includes('data-test-skedpal="task-title-link-count"'));
    assert.ok(title.innerHTML.includes('aria-label="Open https://first.example in new tab"'));
    assert.ok(title.innerHTML.includes('data-skedpal-tooltip="Open https://first.example in new tab"'));
    assert.ok(title.innerHTML.includes('data-test-skedpal="task-link-open-1"'));
    assert.ok(title.innerHTML.includes('href="https://second.example"'));
    assert.ok(title.innerHTML.includes('data-task-title-open-link="true"'));
    assert.ok(title.innerHTML.includes('aria-label="Open https://second.example in new tab"'));
    assert.ok(title.innerHTML.includes('data-skedpal-tooltip="Open https://second.example in new tab"'));
    assert.ok(title.innerHTML.includes('data-test-skedpal="task-title-extra-link-icon-1"'));
    assert.ok(!title.innerHTML.includes("task-title-extra-link-index"));
  });

  it("keeps the original primary link tooltip behavior for single-link tasks", () => {
    const task = {
      id: "t-single-link",
      title: "Single link task",
      durationMin: 45,
      minBlockMin: 30,
      timeMapIds: [],
      completed: false,
      link: "https://only.example",
      repeat: { type: "none" }
    };
    const context = {
      tasks: [task],
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(["t-single-link"]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const title = findByTestAttr(card, "task-title");

    assert.ok(title.innerHTML.includes('href="https://only.example"'));
    assert.ok(!title.innerHTML.includes('aria-label="Open https://only.example in new tab"'));
    assert.ok(!title.innerHTML.includes('data-skedpal-tooltip="Open https://only.example in new tab"'));
    assert.strictEqual(title.attributes["data-skedpal-tooltip"], task.title);
  });

  it("renders the notes editor directly in expanded details", () => {
    const task = {
      id: "t-notes",
      title: "Notes task",
      notes: "First line\nSecond line",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      completed: false
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(["t-notes"]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const notesPanel = findByTestAttr(card, "task-notes-details");
    const toggle = findByTestAttr(card, "task-notes-section-toggle");
    const body = findByTestAttr(card, "task-notes-section-body");
    const editorHolder = findByTestAttr(card, "task-notes-editorjs");

    assert.ok(notesPanel);
    assert.strictEqual(toggle, null);
    assert.ok(body);
    assert.ok(editorHolder);
    assert.strictEqual(body.children.length, 2);
    assert.ok(findByTestAttr(card, "task-notes-actions"));
    assert.ok(findByTestAttr(card, "task-notes-copy"));
    assert.strictEqual(findByTestAttr(card, "task-notes-edit"), null);
    assert.ok(findByTestAttr(card, "task-notes-clear"));
  });

  it("mounts the inline Editor.js notes holder from the notes section", () => {
    const task = {
      id: "t-notes-editor",
      title: "Editor notes task",
      notes: "<p>Edit me</p>",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: [],
      completed: false
    };
    const context = {
      tasks: [task],
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set([task.id]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const toggle = findByTestAttr(card, "task-notes-section-toggle");
    const editorHolder = findByTestAttr(card, "task-notes-editorjs");

    assert.strictEqual(toggle, null);
    assert.ok(editorHolder);
    assert.strictEqual(editorHolder.dataset.notesEmpty, "false");
    assert.strictEqual(editorHolder.dataset.editorState, "ready");
    drainTaskDetailCleanupMap();
  });

  it("uses custom tooltips for task-card title and related controls", () => {
    const task = {
      id: "t-tooltips",
      title: "Tooltip task",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      imageIds: ["img-1"],
      completed: false,
      scheduleStatus: "unscheduled"
    };
    const childTask = {
      id: "t-tooltips-child",
      subtaskParentId: task.id,
      title: "Child task",
      durationMin: 15,
      minBlockMin: 15,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduleStatus: "unscheduled"
    };
    const context = {
      tasks: [task, childTask],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 1,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const title = findByTestAttr(card, "task-title");
    const collapseBtn = findByTestAttr(card, "task-collapse-btn");
    const attachmentBtn = findByTestAttr(card, "task-attachments-btn");
    openCardMenu(card);
    const menuDeleteBtn = findByTestAttr(card, "task-menu-delete");

    assert.ok(title);
    assert.ok(collapseBtn);
    assert.ok(attachmentBtn);
    assert.ok(menuDeleteBtn);
    assert.strictEqual(title.attributes.title, undefined);
    assert.strictEqual(title.attributes["data-skedpal-tooltip"], "Tooltip task");
    assert.strictEqual(collapseBtn.title || "", "");
    assert.strictEqual(collapseBtn.attributes["data-skedpal-tooltip"], "Collapse subtasks");
    assert.strictEqual(attachmentBtn.title || "", "");
    assert.strictEqual(attachmentBtn.attributes["data-skedpal-tooltip"], "View 1 attachment");
    assert.strictEqual(menuDeleteBtn.title || "", "");
    assert.strictEqual(menuDeleteBtn.attributes["data-skedpal-tooltip"], "Delete");
    assert.strictEqual(menuDeleteBtn.attributes["aria-keyshortcuts"], "X");
    assert.ok(!findByTestAttr(menuDeleteBtn, "task-menu-delete-shortcut"));
    const addSubtaskBtn = findByTestAttr(card, "task-menu-add-subtask");
    assert.strictEqual(addSubtaskBtn.attributes["data-skedpal-tooltip"], "Add subtask (A)");
    assert.strictEqual(findByTestAttr(addSubtaskBtn, "task-menu-add-subtask-shortcut")?.textContent, "A");
  });

  it("shows a repeat streak badge and streak detail for active repeating tasks", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate("2026-04-12T09:00:00.000Z");
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const task = {
        id: "t-streak",
        title: "Daily workout",
        durationMin: 45,
        timeMapIds: ["tm-1"],
        completed: false,
        streakEnabled: true,
        repeatAnchor: "2026-04-10T08:00:00.000Z",
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: ["2026-04-10", "2026-04-11"]
      };
      const context = {
        tasks: [task],
        timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
        collapsedTasks: new Set(),
        expandedTaskDetails: new Set([task.id]),
        computeTotalDuration: () => 0,
        getTaskDepthById: () => 0,
        getSectionName: () => "",
        getSubsectionName: () => ""
      };

      const card = renderTaskCard(task, context);
      const badge = findByTestAttr(card, "task-repeat-streak");
      const value = findByTestAttr(card, "task-repeat-streak-value");
      const detail = findByTestAttr(card, "task-streak");
      const titleCluster = findByTestAttr(card, "task-title-cluster");
      const duration = findByTestAttr(card, "task-duration");

      assert.ok(badge);
      assert.strictEqual(value.textContent, "2");
      assert.ok(detail);
      assert.ok(detail.textContent.includes("Current 2"));
      assert.strictEqual(titleCluster.children[1], duration);
      assert.strictEqual(titleCluster.children[2], badge);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("hides streak UI for repeating tasks when streak tracking is disabled", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate("2026-04-12T09:00:00.000Z");
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const task = {
        id: "t-streak-disabled",
        title: "Daily workout",
        durationMin: 45,
        timeMapIds: ["tm-1"],
        completed: false,
        streakEnabled: false,
        repeatAnchor: "2026-04-10T08:00:00.000Z",
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: ["2026-04-10", "2026-04-11"]
      };
      const context = {
        tasks: [task],
        timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
        collapsedTasks: new Set(),
        expandedTaskDetails: new Set([task.id]),
        computeTotalDuration: () => 0,
        getTaskDepthById: () => 0,
        getSectionName: () => "",
        getSubsectionName: () => ""
      };

      const card = renderTaskCard(task, context);

      assert.strictEqual(findByTestAttr(card, "task-repeat-streak"), null);
      assert.strictEqual(findByTestAttr(card, "task-streak"), null);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("renders custom duration options and multi-timemap indicator", () => {
    const task = {
      id: "t-multi",
      title: "Multiple timemaps",
      durationMin: 95,
      timeMapIds: ["tm-1", "tm-2"],
      completed: false,
      repeat: { type: "custom", unit: "week", interval: 1 }
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([
        ["tm-1", { id: "tm-1", name: "Focus" }],
        ["tm-2", { id: "tm-2", name: "Admin" }]
      ]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(["t-multi"]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.ok(findByTestAttr(card, "task-detail-duration-option-custom"));
    assert.ok(findByTestAttr(card, "task-detail-timemap-option-multiple"));
  });

  it("renders the custom duration entry for edge cases", () => {
    const baseContext = {
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };
    const tasks = [
      { id: "t-zero", title: "Zero", durationMin: 0, timeMapIds: [], completed: false },
      { id: "t-short", title: "Short", durationMin: 50, timeMapIds: [], completed: false },
      { id: "t-hours", title: "Hours", durationMin: 240, timeMapIds: [], completed: false }
    ];
    tasks.forEach((task) => {
      const context = {
        ...baseContext,
        tasks: [task],
        expandedTaskDetails: new Set([task.id])
      };
      const card = renderTaskCard(task, context);
      assert.ok(findByTestAttr(card, "task-detail-duration-option-custom"));
    });
  });

  it("shows external timemap labels in the selector", () => {
    const externalId = `${EXTERNAL_CALENDAR_TIMEMAP_PREFIX}demo`;
    const task = {
      id: "t-external",
      title: "External timemap",
      durationMin: 30,
      timeMapIds: [externalId],
      completed: false
    };
    const context = {
      tasks: [task],
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set([task.id]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const option = findByTestAttr(card, "task-detail-timemap-option-external-calendar-demo");
    assert.ok(option);
    assert.ok(option.textContent.includes("demo"));
  });

  it("shows scheduled summary row and collapsed caret when configured", () => {
    const task = {
      id: "t5",
      title: "Scheduled",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduledStart: new Date(2026, 0, 1, 9, 15).toISOString()
    };
    const context = {
      tasks: [task, { id: "child", title: "Child", timeMapIds: ["tm-1"], subtaskParentId: "t5" }],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(["t5"]),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 30,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const summary = findByTestAttr(card, "task-summary-row");
    const scheduledTime = findByTestAttr(card, "task-summary-scheduled-time");
    const collapseBtn = findByTestAttr(card, "task-collapse-btn");
    assert.ok(summary);
    assert.ok(scheduledTime);
    assert.ok(scheduledTime.textContent.length > 0);
    assert.strictEqual(collapseBtn.innerHTML, caretRightIconSvg);
  });

  it("shows a modified TimeMap indicator next to the task title", () => {
    const task = {
      id: "t-modified-timemap",
      title: "Modified availability",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      timeMapOverrides: {
        "tm-1": { rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }] }
      },
      completed: false
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const summary = findByTestAttr(card, "task-summary-row");
    const indicator = findByTestAttr(card, "task-title-modified-timemap");
    const titleWrap = findByTestAttr(card, "task-title-wrap");
    assert.strictEqual(summary, null);
    assert.ok(indicator);
    assert.ok(titleWrap);
    assert.strictEqual(titleWrap.children[titleWrap.children.length - 1], indicator);
    assert.strictEqual(indicator.className, "custom-timemap-indicator");
    assert.strictEqual(indicator.attributes["data-skedpal-tooltip"], "This task uses a custom TimeMap");
  });

  it("shows a bell beside the TimeMap clock only for active task reminders", () => {
    const task = {
      id: "t-title-reminder",
      title: "Review work",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      timeMapOverrides: {
        "tm-1": { rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }] }
      }
    };
    const context = {
      tasks: [task],
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };
    const once = { id: "once", days: 1, remindAt: "2027-02-01T12:00:00.000Z" };
    const repeat = { ...once, cadence: "repeat" };
    const render = (overrides) => renderTaskCard({ ...task, ...overrides }, context);
    [once, repeat].forEach((reminder) => {
      const card = render({ reminders: [reminder] });
      const titleWrap = findByTestAttr(card, "task-title-wrap");
      const clock = findByTestAttr(card, "task-title-modified-timemap");
      const bell = findByTestAttr(card, "task-title-reminder");
      assert.deepStrictEqual(titleWrap.children.slice(-2), [clock, bell]);
      assert.strictEqual(bell.innerHTML, reminderIconSvg);
      assert.strictEqual(bell.attributes["aria-label"], "This task has reminders");
      assert.strictEqual(bell.attributes["data-skedpal-tooltip"], "This task has reminders");
    });
    [
      {},
      { reminders: [{ ...once, dismissedAt: once.remindAt }] },
      { reminders: [{ ...once, source: TASK_DEADLINE_NOTIFICATION_SOURCE }] },
      { reminders: [{ ...once, remindAt: "invalid" }] },
      { reminders: [once], completed: true }
    ].forEach((overrides) => {
      assert.strictEqual(findByTestAttr(render(overrides), "task-title-reminder"), null);
    });
  });

  it("shows out-of-range indicator in the summary row", () => {
    const task = {
      id: "t7",
      title: "Repeat outside horizon",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduledStart: new Date(2026, 0, 1, 9, 15).toISOString(),
      repeat: { type: "custom", unit: "month", interval: 1 }
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => "",
      firstOccurrenceOutOfRangeByTaskId: new Map([["t7", true]])
    };

    const card = renderTaskCard(task, context);
    const summary = findByTestAttr(card, "task-summary-row");
    const indicator = findByTestAttr(card, "task-summary-out-of-range");
    assert.ok(summary);
    assert.ok(indicator);
    assert.ok(indicator.className.includes("task-summary-status-icon"));
  });

  it("prioritizes summary indicators when multiple are true", () => {
    const task = {
      id: "t7-priority",
      title: "Repeat warning",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      repeat: { type: "custom", unit: "week", interval: 1 }
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => "",
      firstOccurrenceOutOfRangeByTaskId: new Map([["t7-priority", true]]),
      firstOccurrenceUnscheduledByTaskId: new Map([["t7-priority", true]])
    };

    const card = renderTaskCard(task, context);
    const outOfRange = findByTestAttr(card, "task-summary-out-of-range");
    const unscheduled = findByTestAttr(card, "task-summary-unscheduled");
    const futureStart = findByTestAttr(card, "task-summary-future-start");
    assert.ok(outOfRange);
    assert.strictEqual(unscheduled, null);
    assert.strictEqual(futureStart, null);
  });

  it("hides summary indicators for repeating parent tasks", () => {
    const task = {
      id: "t7-parent",
      title: "Repeat parent",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      repeat: { type: "custom", unit: "month", interval: 1 }
    };
    const child = {
      id: "t7-child",
      title: "Child task",
      durationMin: 15,
      timeMapIds: ["tm-1"],
      completed: false,
      subtaskParentId: "t7-parent"
    };
    const context = {
      tasks: [task, child],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => "",
      firstOccurrenceOutOfRangeByTaskId: new Map([["t7-parent", true]]),
      firstOccurrenceUnscheduledByTaskId: new Map([["t7-parent", true]])
    };

    const card = renderTaskCard(task, context);
    const summary = findByTestAttr(card, "task-summary-row");
    const outOfRange = findByTestAttr(card, "task-summary-out-of-range");
    const unscheduled = findByTestAttr(card, "task-summary-unscheduled");
    assert.strictEqual(summary, null);
    assert.strictEqual(outOfRange, null);
    assert.strictEqual(unscheduled, null);
  });

  it("shows unscheduled indicator in the summary row", () => {
    const task = {
      id: "t8",
      title: "Repeat unscheduled",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      scheduledStart: new Date(2026, 0, 1, 9, 15).toISOString(),
      repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [1] }
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => "",
      firstOccurrenceUnscheduledByTaskId: new Map([["t8", true]]),
      firstOccurrenceUnscheduledOccurrenceDateByTaskId: new Map([
        ["t8", new Date(2026, 0, 5, 9, 15)]
      ])
    };

    const card = renderTaskCard(task, context);
    const summary = findByTestAttr(card, "task-summary-row");
    const indicator = findByTestAttr(card, "task-summary-unscheduled");
    assert.ok(summary);
    assert.ok(indicator);
    assert.strictEqual(
      indicator.attributes["data-skedpal-tooltip"],
      "No available time slot on Mon, Jan 5, 2026"
    );
  });

  it("shows future start indicator in the summary row", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(Date.UTC(2026, 0, 5, 12, 0, 0));
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };
    try {
      const task = {
        id: "t8-future",
        title: "Future start",
        durationMin: 30,
        timeMapIds: ["tm-1"],
        completed: false,
        startFrom: "2026-02-10T12:00:00.000Z"
      };
      const context = {
        tasks: [task],
        timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
        collapsedTasks: new Set(),
        expandedTaskDetails: new Set(),
        computeTotalDuration: () => 0,
        getTaskDepthById: () => 0,
        getSectionName: () => "",
        getSubsectionName: () => ""
      };

      const card = renderTaskCard(task, context);
      const summary = findByTestAttr(card, "task-summary-row");
      const indicator = findByTestAttr(card, "task-summary-future-start");
      assert.ok(summary);
      assert.ok(indicator);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("shows reminder controls and overdue indicator", () => {
    const past = new Date(Date.now() - 86400000).toISOString();
    const task = {
      id: "t9",
      title: "Reminder",
      durationMin: 20,
      timeMapIds: ["tm-1"],
      completed: false,
      reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: "" }]
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    openCardMenu(card);
    const remindBtn = findByTestAttr(card, "task-menu-remind");
    const remindPanel = findByTestAttr(card, "task-menu-remind-panel");
    const priorityBtn = findByTestAttr(card, "task-menu-priority");
    const priorityPanel = findByTestAttr(card, "task-menu-priority-panel");
    const durationBtn = findByTestAttr(card, "task-menu-duration");
    const durationPanel = findByTestAttr(card, "task-menu-duration-panel");
    const minBlockBtn = findByTestAttr(card, "task-menu-min-block");
    const minBlockPanel = findByTestAttr(card, "task-menu-min-block-panel");
    const startFromBtn = findByTestAttr(card, "task-menu-start-from");
    const startFromPanel = findByTestAttr(card, "task-menu-start-from-panel");
    const dueBtn = findByTestAttr(card, "task-menu-due");
    const duePanel = findByTestAttr(card, "task-menu-due-panel");
    const moveBtn = findByTestAttr(card, "task-menu-move");
    const movePanel = findByTestAttr(card, "task-menu-move-panel");
    const moveSearch = findByTestAttr(card, "task-menu-move-search");
    const moreBtn = findByTestAttr(card, "task-menu-more");
    const morePanel = findByTestAttr(card, "task-menu-more-panel");
    const holdBtn = findByTestAttr(card, "task-menu-hold");
    const completionModalBtn = findByTestAttr(card, "task-menu-completion-modal");
    const menu = findByTestAttr(card, "task-actions-menu");
    assert.ok(remindBtn);
    assert.strictEqual(remindBtn.dataset.taskMenuPanelToggle, "remind");
    assert.ok(remindBtn.innerHTML.includes(">One-time</span>"));
    assert.deepStrictEqual(
      Array.from(remindPanel.children).filter((node) => node.dataset.addTaskReminder).map((node) => [node.textContent, node.dataset.reminderOffsetDays]),
      [["Today", "0"], ["Tomorrow", "1"], ["In 2 days", "2"], ["Next week", "7"], ["In 2 weeks", "14"]]
    );
    assert.strictEqual(findByTestAttr(remindPanel, "task-menu-remind-option-picker").dataset.openTaskReminderPicker, task.id);
    assert.strictEqual(findByTestAttr(remindPanel, "task-menu-remind-manage"), null);
    const deleteReminders = findByTestAttr(remindPanel, "task-menu-remind-option-clear");
    assert.strictEqual(deleteReminders.textContent, "Delete reminders");
    assert.strictEqual(deleteReminders.dataset.preserveDeadlineReminders, "true");
    assert.ok(priorityBtn);
    assert.ok(priorityPanel);
    assert.ok(durationBtn);
    assert.ok(durationPanel);
    assert.ok(minBlockBtn);
    assert.ok(minBlockPanel);
    assert.ok(startFromBtn);
    assert.ok(startFromPanel);
    assert.ok(dueBtn);
    assert.ok(duePanel);
    assert.ok(moveBtn);
    assert.ok(movePanel);
    assert.ok(moveSearch);
    assert.ok(moreBtn);
    assert.ok(morePanel);
    assert.ok(holdBtn);
    assert.ok(completionModalBtn);
    assert.ok(menu);
    const editMenuBtn = findByTestAttr(card, "task-menu-edit");
    const favoriteMenuBtn = findByTestAttr(morePanel, "task-menu-favorite");
    assert.strictEqual(priorityBtn.dataset.taskMenuPanelToggle, "priority");
    assert.strictEqual(priorityBtn.className.includes("task-action-menu-item"), true);
    assert.strictEqual(durationBtn.dataset.taskMenuPanelToggle, "duration");
    assert.strictEqual(minBlockBtn.dataset.taskMenuPanelToggle, "min-block");
    assert.strictEqual(startFromBtn.dataset.taskMenuPanelToggle, "start-from");
    assert.strictEqual(dueBtn.dataset.taskMenuPanelToggle, "due");
    assert.strictEqual(moveBtn.dataset.taskMenuPanelToggle, "move");
    assert.strictEqual(moreBtn.dataset.taskMenuPanelToggle, "more");
    assert.strictEqual(holdBtn.dataset.setTaskHold, task.id);
    assert.strictEqual(holdBtn.dataset.taskHoldActive, "false");
    assert.ok(holdBtn.innerHTML.includes("Put on hold"));
    assert.strictEqual(completionModalBtn.dataset.openCompletionModal, task.id);
    assert.strictEqual(favoriteMenuBtn.dataset.favoriteTask, task.id);
    assert.strictEqual(favoriteMenuBtn.className.includes("task-action-menu-item"), true);
    assert.strictEqual(holdBtn.className.includes("task-action-menu-item"), true);
    assert.match(favoriteMenuBtn.innerHTML, />Add to favorites</);
    assert.strictEqual(editMenuBtn.style.color, undefined);
    assert.strictEqual(editMenuBtn.attributes["aria-keyshortcuts"], "E");
    assert.strictEqual(findByTestAttr(editMenuBtn, "task-menu-edit-shortcut")?.textContent, "E");
    assert.deepStrictEqual(
      Array.from(menu.children).map((node) => node.attributes?.["data-test-skedpal"]),
      [
        "task-menu-add-subtask",
        "task-menu-edit",
        "task-menu-priority-wrap",
        "task-menu-start-from-wrap",
        "task-menu-due-wrap",
        "task-menu-duration-wrap",
        "task-menu-min-block-wrap",
        "task-menu-move-wrap",
        "task-menu-more-wrap",
        "task-menu-delete-divider",
        "task-menu-delete"
      ]
    );
    assert.deepStrictEqual(
      Array.from(morePanel.children).map((node) => node.attributes?.["data-test-skedpal"]),
      [
        "task-menu-hold",
        "task-menu-completion-modal",
        "task-menu-duplicate",
        "task-menu-favorite",
        "task-menu-remind-wrap"
      ]
    );
    assert.strictEqual(card.classList.contains("task-card--reminder-alert"), true);
    closeTaskActionMenus();
    assert.strictEqual(menu.children.length, 0);
    openCardMenu(card);
    assert.notStrictEqual(findByTestAttr(card, "task-menu-edit"), editMenuBtn);
  });

  it("renders release hold action for individually held tasks", () => {
    const task = {
      id: "task-held",
      title: "Held",
      durationMin: 20,
      timeMapIds: [],
      completed: false,
      schedulingHoldUntil: SUBSECTION_HOLD_UNTIL_RELEASE
    };
    const context = {
      tasks: [task],
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      schedulingOnHoldTaskInfoById: new Map([
        ["task-held", {
          holdUntil: SUBSECTION_HOLD_UNTIL_RELEASE,
          sourceTaskId: "task-held"
        }]
      ]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    openCardMenu(card);
    const holdBtn = findByTestAttr(card, "task-menu-hold");
    assert.strictEqual(holdBtn.dataset.setTaskHold, task.id);
    assert.strictEqual(holdBtn.dataset.taskHoldActive, "true");
    assert.strictEqual(holdBtn.dataset.taskHoldUntil, SUBSECTION_HOLD_UNTIL_RELEASE);
    assert.strictEqual(holdBtn.style.color, themeColors.lime400);
    assert.ok(holdBtn.innerHTML.includes("Release hold"));
    const holdSummary = findByTestAttr(card, "task-summary-on-hold");
    assert.strictEqual(holdSummary.tagName, "BUTTON");
    assert.strictEqual(holdSummary.dataset.setTaskHold, task.id);
    assert.strictEqual(holdSummary.dataset.taskHoldActive, "true");
    assert.ok(holdSummary.className.includes("task-summary-status-icon--action"));
    assert.strictEqual(holdSummary.attributes["aria-label"], "Release hold: On hold until release");
    assert.strictEqual(
      holdSummary.attributes["data-skedpal-tooltip"],
      "On hold until release"
    );
    assert.strictEqual(holdSummary.style.cursor, "pointer");
  });

  it("renders release hold action for subsection-held tasks", () => {
    const task = {
      id: "task-subsection-held",
      title: "Subsection held",
      durationMin: 20,
      timeMapIds: [],
      completed: false
    };
    const context = {
      tasks: [task],
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      schedulingOnHoldTaskInfoById: new Map([
        ["task-subsection-held", {
          holdUntil: SUBSECTION_HOLD_UNTIL_RELEASE,
          sourceSubsectionId: "held-subsection",
          sourceSectionId: "section-1"
        }]
      ]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const holdSummary = findByTestAttr(card, "task-summary-on-hold");
    assert.strictEqual(holdSummary.tagName, "BUTTON");
    assert.strictEqual(holdSummary.dataset.setTaskHold, undefined);
    assert.strictEqual(holdSummary.dataset.parentSection, "section-1");
    assert.strictEqual(holdSummary.dataset.holdSubsection, "held-subsection");
    assert.strictEqual(holdSummary.dataset.holdActive, "true");
    assert.ok(holdSummary.className.includes("task-summary-status-icon--action"));
    assert.strictEqual(holdSummary.attributes["aria-label"], "Release hold: On hold until release");
    assert.strictEqual(
      holdSummary.attributes["data-skedpal-tooltip"],
      "On hold until release"
    );
    assert.strictEqual(holdSummary.style.cursor, "pointer");
  });

  it("shows missed task badge in the title cluster", () => {
    const task = {
      id: "t-missed",
      title: "Missed task",
      durationMin: 20,
      timeMapIds: ["tm-1"],
      completed: false
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      missedTaskRowById: new Map([
        ["t-missed", { id: "t-missed", expectedCount: 3, missedLastRun: 1 }]
      ]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const badge = findByTestAttr(card, "task-missed-badge");
    const label = findByTestAttr(card, "task-missed-badge-label");

    assert.ok(badge);
    assert.strictEqual(badge.attributes["data-skedpal-tooltip"], "Missed 1 of 3");
    assert.strictEqual(label.textContent, "Missed 1 of 3");
  });

  it("hides missed task badge when the due reminder badge is visible", () => {
    const task = {
      id: "t-missed-due",
      title: "Missed task with new due date",
      durationMin: 20,
      timeMapIds: ["tm-1"],
      completed: false,
      deadline: new Date(Date.now() + 86400000).toISOString()
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      missedTaskRowById: new Map([
        ["t-missed-due", { id: "t-missed-due", missedCount: 3 }]
      ]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);

    assert.ok(findByTestAttr(card, "task-due-reminder"));
    assert.strictEqual(findByTestAttr(card, "task-missed-badge"), null);
  });

  it("renders move submenu checkmarks and disables parent subsection destinations", () => {
    const previousSettings = state.settingsCache;
    state.settingsCache = {
      ...previousSettings,
      sections: [{ id: "section-a", name: "Work" }],
      subsections: {
        "section-a": [
          { id: "sub-parent", name: "Projects", parentId: "" },
          { id: "sub-leaf", name: "Planning", parentId: "sub-parent" }
        ]
      }
    };
    const task = {
      id: "t-move-menu",
      title: "Move menu",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      completed: false,
      section: "section-a",
      subsection: "sub-leaf"
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    try {
      const card = renderTaskCard(task, context);
      openCardMenu(card);
      const moveBtn = findByTestAttr(card, "task-menu-move");
      const firstMoveSubsection = findByTestAttr(card, "task-bulk-edit-move-to-option-subsection");
      const currentMoveCheck = findByTestAttr(card, "task-bulk-edit-move-to-option-subsection-check");
      assert.ok(moveBtn);
      assert.ok(!moveBtn.innerHTML.includes("Work / Projects / Planning"));
      assert.ok(firstMoveSubsection);
      assert.strictEqual(firstMoveSubsection.disabled, true);
      assert.ok(currentMoveCheck);
    } finally {
      state.settingsCache = previousSettings;
    }
  });

  it("keeps move rows summary-free and exposes custom duration edit actions", () => {
    const task = {
      id: "t-custom-duration",
      title: "Custom duration",
      durationMin: 25,
      timeMapIds: ["tm-1"],
      completed: false,
      section: "",
      subsection: ""
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    openCardMenu(card);
    const moveBtn = findByTestAttr(card, "task-menu-move");
    const durationPanel = findByTestAttr(card, "task-menu-duration-panel");
    const minBlockPanel = findByTestAttr(card, "task-menu-min-block-panel");
    const customDurationOption = findByTestAttr(card, "task-menu-duration-option-custom");
    const minBlockOption = findByTestAttr(card, "task-menu-min-block-option-custom");

    assert.ok(moveBtn);
    assert.ok(!moveBtn.innerHTML.includes("No section"));
    assert.strictEqual(customDurationOption.textContent, "Custom...");
    assert.strictEqual(customDurationOption.dataset.openTaskDurationEditor, "t-custom-duration");
    assert.strictEqual(durationPanel.children[6], customDurationOption);
    assert.strictEqual(minBlockOption.textContent, "Custom...");
    assert.strictEqual(minBlockOption.dataset.openTaskMinBlockEditor, "t-custom-duration");
    assert.strictEqual(minBlockPanel.children[6], minBlockOption);
    assert.strictEqual(findByTestAttr(card, "task-menu-duration-option-25"), null);
    assert.strictEqual(findByTestAttr(card, "task-menu-min-block-option-25"), null);
  });

  it("hides reminder alert when dismissed", () => {
    const past = new Date(Date.now() - 86400000).toISOString();
    const task = {
      id: "t10",
      title: "Reminder",
      durationMin: 20,
      timeMapIds: ["tm-1"],
      completed: false,
      reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: past }]
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(card.classList.contains("task-card--reminder-alert"), false);
  });

  it("skips reminder alerts for completed tasks", () => {
    const past = new Date(Date.now() - 86400000).toISOString();
    const task = {
      id: "t11",
      title: "Completed reminder",
      durationMin: 20,
      timeMapIds: ["tm-1"],
      completed: true,
      reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: "" }]
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(card.classList.contains("task-card--reminder-alert"), false);
  });

  it("skips details when not expanded", () => {
    const task = {
      id: "t6",
      title: "No details",
      durationMin: 15,
      timeMapIds: ["tm-1"],
      completed: false
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(findByTestAttr(card, "task-meta"), null);
    assert.strictEqual(findByTestAttr(card, "task-status-details"), null);
  });

  it("hides the creation helper when a task creation time was not recorded", () => {
    const task = {
      id: "t-old",
      title: "Older task",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: [],
      completed: false
    };
    const context = {
      tasks: [task],
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set([task.id]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    assert.strictEqual(findByTestAttr(card, "task-created-helper"), null);
  });

  it("shows reminders in details when expanded", () => {
    const future = new Date(Date.now() + 86400000).toISOString();
    const task = {
      id: "t12",
      title: "Reminder details",
      durationMin: 15,
      timeMapIds: ["tm-1"],
      completed: false,
      reminders: [
        { id: "r1", days: 1, remindAt: future, dismissedAt: "" },
        { id: "r2", days: 2, remindAt: future, dismissedAt: future }
      ]
    };
    const context = {
      tasks: [task],
      timeMapById: new Map([["tm-1", { id: "tm-1", name: "Focus" }]]),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set([task.id]),
      computeTotalDuration: () => 0,
      getTaskDepthById: () => 0,
      getSectionName: () => "",
      getSubsectionName: () => ""
    };

    const card = renderTaskCard(task, context);
    const reminders = findByTestAttr(card, "task-reminders");
    const acceptBtn = findByTestAttr(card, "task-reminder-accept");
    const editBtn = findByTestAttr(card, "task-reminder-edit");
    const reminderLabel = findByTestAttr(card, "task-reminders-label");
    assert.ok(reminders);
    assert.strictEqual(acceptBtn, null);
    assert.ok(editBtn);
    assert.strictEqual(editBtn.dataset.openTaskReminderPicker, task.id);
    assert.strictEqual(editBtn.dataset.editTaskReminderId, "r1");
    assert.strictEqual(findByTestAttr(card, "task-reminder-clear"), null);
    assert.ok(reminderLabel);
    assert.strictEqual(reminderLabel.textContent, formatCalendarEventDateTime(new Date(future)));
  });
});
