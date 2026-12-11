import assert from "assert";
import { after, before, beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = String(tagName || "div").toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = null;
    this.dataset = {};
    this.attributes = {};
    this.style = {};
    this.textContent = "";
    this.isContentEditable = false;
    this.offsetWidth = 100;
    this._listeners = {};
    this._className = "";
    this._classSet = new Set();
    this._innerHTML = "";
    Object.defineProperty(this, "className", {
      enumerable: true,
      get: () => this._className,
      set: (value) => {
        this._className = String(value || "");
        this._classSet = new Set(this._className.split(/\s+/).filter(Boolean));
      }
    });
    Object.defineProperty(this, "innerHTML", {
      configurable: true,
      enumerable: true,
      get: () => this._innerHTML,
      set: (value) => {
        this._innerHTML = String(value || "");
        if (this._innerHTML === "") {
          this.children = [];
        }
      }
    });
    this.classList = {
      add: (...names) => {
        names.forEach((name) => this._classSet.add(name));
        this._syncClassNameFromSet();
      },
      remove: (...names) => {
        names.forEach((name) => this._classSet.delete(name));
        this._syncClassNameFromSet();
      },
      contains: (name) => this._classSet.has(name),
      toggle: (name, force) => {
        const shouldAdd = force === undefined ? !this._classSet.has(name) : Boolean(force);
        if (shouldAdd) {
          this._classSet.add(name);
        } else {
          this._classSet.delete(name);
        }
        this._syncClassNameFromSet();
        return shouldAdd;
      }
    };
  }

  _syncClassNameFromSet() {
    this._className = Array.from(this._classSet).join(" ");
  }

  appendChild(child) {
    if (!child) {return child;}
    if (child.parentElement) {
      child.parentElement.removeChild(child);
    }
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    this.children = this.children.filter((node) => node !== child);
    if (child?.parentElement === this) {
      child.parentElement = null;
    }
    return child;
  }

  remove() {
    this.parentElement?.removeChild(this);
  }

  replaceChildren(...children) {
    this.children = [];
    children.forEach((child) => this.appendChild(child));
  }

  setAttribute(name, value) {
    const normalized = String(value);
    this.attributes[name] = normalized;
    if (name === "class") {
      this.className = normalized;
    }
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = normalized;
    }
  }

  getAttribute(name) {
    return this.attributes[name];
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

  addEventListener(type, handler) {
    this._listeners[type] = this._listeners[type] || [];
    this._listeners[type].push(handler);
  }

  removeEventListener(type, handler) {
    this._listeners[type] = (this._listeners[type] || []).filter((fn) => fn !== handler);
  }

  dispatch(type, extra = {}) {
    const listeners = this._listeners[type] || [];
    const event = {
      currentTarget: this,
      preventDefault() {},
      ...extra
    };
    listeners.forEach((listener) => listener(event));
    return event;
  }

  getBoundingClientRect() {
    return {
      top: 0,
      left: 0,
      width: 320,
      height: 120,
      right: 320,
      bottom: 120
    };
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (node) => {
      (node.children || []).forEach((child) => {
        if (matchesSelector(child, selector)) {
          matches.push(child);
        }
        visit(child);
      });
    };
    visit(this);
    return matches;
  }

  get childElementCount() {
    return this.children.length;
  }
}

function matchesSelector(node, selector) {
  if (!node) {return false;}
  if (selector === ".sortable-selected[data-task-id]") {
    return node.classList?.contains?.("sortable-selected") && Boolean(node.dataset?.taskId);
  }
  const testAttrMatch = selector.match(/^\[data-test-skedpal=['"](.+)['"]\]$/);
  if (testAttrMatch) {
    return node.attributes["data-test-skedpal"] === testAttrMatch[1];
  }
  return false;
}

function createButton(viewId) {
  const button = new FakeElement("button");
  button.dataset.view = viewId;
  return button;
}

describe("navigation", () => {
  const originalWindow = global.window;
  const originalDocument = global.document;
  const originalHistory = global.history;
  const originalRequestAnimationFrame = global.requestAnimationFrame;
  const originalCancelAnimationFrame = global.cancelAnimationFrame;

  const elementsById = new Map();
  const historyCalls = [];
  const scrollCalls = [];
  const dispatchedEvents = [];
  let windowStub;
  let documentStub;
  let domRefs;
  let state;
  let navigation;
  let viewRetention;
  let releaseDelay;
  let buildTaskViewRenderSignature;
  let taskListElement;

  function registerElement(id, element) {
    elementsById.set(id, element);
    element.ownerDocument = documentStub;
    return element;
  }

  function resetTaskListElement() {
    taskListElement.innerHTML = "";
    taskListElement.textContent = "";
    taskListElement.dataset = {};
  }

  function setupNavDom(currentView = "tasks") {
    const tasksView = new FakeElement("section");
    tasksView.id = "tasks";
    const calendarView = new FakeElement("section");
    calendarView.id = "calendar";
    calendarView.classList.add("hidden");
    const reportView = new FakeElement("section");
    reportView.id = "report";
    reportView.classList.add("hidden");
    const settingsView = new FakeElement("section");
    settingsView.id = "settings";
    settingsView.classList.add("hidden");

    if (currentView === "calendar") {
      tasksView.classList.add("hidden");
      calendarView.classList.remove("hidden");
    } else if (currentView === "report") {
      tasksView.classList.add("hidden");
      reportView.classList.remove("hidden");
    } else if (currentView === "settings") {
      tasksView.classList.add("hidden");
      settingsView.classList.remove("hidden");
    }

    const tasksButton = createButton("tasks");
    const calendarButton = createButton("calendar");
    const reportButton = createButton("report");
    const settingsButton = createButton("settings");

    const appShell = new FakeElement("div");
    const tasksCalendarSplitWrap = new FakeElement("div");
    tasksCalendarSplitWrap.dataset.split = "false";
    const tasksCalendarToggleBtn = new FakeElement("button");
    const appHeader = new FakeElement("div");
    const appMainContent = new FakeElement("div");
    const calendarViewDayOnly = new FakeElement("div");
    const floatingActions = new FakeElement("div");
    const navBreadcrumb = new FakeElement("nav");
    const sidebarToggleBtn = new FakeElement("button");
    const appHeaderSidebarToggleSlot = new FakeElement("div");
    const calendarSidebarToggleSlot = new FakeElement("div");
    const calendarSplitToggleSlot = new FakeElement("div");
    const floatingRescheduleBtn = new FakeElement("button");
    const calendarRescheduleSlot = new FakeElement("div");
    const taskFloatingPanels = new FakeElement("div");
    const sidebarFavorites = new FakeElement("ul");

    appHeaderSidebarToggleSlot.appendChild(sidebarToggleBtn);
    floatingActions.appendChild(tasksCalendarToggleBtn);
    floatingActions.appendChild(floatingRescheduleBtn);

    domRefs.views = [tasksView, calendarView, reportView, settingsView];
    domRefs.navButtons = [tasksButton, calendarButton, reportButton, settingsButton];
    domRefs.appShell = appShell;
    domRefs.tasksCalendarSplitWrap = tasksCalendarSplitWrap;
    domRefs.tasksCalendarToggleBtn = tasksCalendarToggleBtn;
    domRefs.appHeader = appHeader;
    domRefs.appMainContent = appMainContent;
    domRefs.calendarViewDayOnly = calendarViewDayOnly;
    domRefs.floatingActions = floatingActions;
    domRefs.navBreadcrumb = navBreadcrumb;
    domRefs.sidebarToggleBtn = sidebarToggleBtn;
    domRefs.appHeaderSidebarToggleSlot = appHeaderSidebarToggleSlot;
    domRefs.calendarSidebarToggleSlot = calendarSidebarToggleSlot;
    domRefs.calendarSplitToggleSlot = calendarSplitToggleSlot;
    domRefs.calendarGrid = null;
    domRefs.floatingRescheduleBtn = floatingRescheduleBtn;
    domRefs.calendarRescheduleSlot = calendarRescheduleSlot;
    domRefs.taskFloatingPanels = taskFloatingPanels;
    domRefs.sidebarFavorites = sidebarFavorites;
    domRefs.tasksView = tasksView;
    domRefs.taskList = taskListElement;

    return {
      tasksView,
      calendarView,
      reportView,
      settingsView,
      tasksButton,
      reportButton,
      settingsButton,
      appShell,
      tasksCalendarSplitWrap,
      tasksCalendarToggleBtn,
      calendarViewDayOnly,
      floatingActions,
      navBreadcrumb,
      sidebarToggleBtn,
      appHeaderSidebarToggleSlot,
      calendarSidebarToggleSlot,
      floatingRescheduleBtn,
      calendarRescheduleSlot,
      sidebarFavorites
    };
  }

  function resetState() {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [],
      subsections: {}
    };
    state.pendingSettingsSave = null;
    state.tasksTimeMapsCache = [];
    state.tasksCache = [];
    state.zoomFilter = null;
    state.collapsedTasks = new Set();
    state.navStack = [];
    state.navIndex = -1;
    state.tasksCalendarSplit = false;
    state.tasksViewNeedsRender = false;
    state.tasksViewRenderSignature = "";
    state.tasksViewPendingSignature = "";
    state.calendarAnchorDate = new Date("2026-04-20T12:00:00.000Z");
    state.taskSelectionIds = new Set();
    state.taskSelectionAnchorId = "";
  }

  before(async () => {
    documentStub = {
      body: new FakeElement("body"),
      head: new FakeElement("head"),
      documentElement: new FakeElement("html"),
      createElement(tagName) {
        const element = new FakeElement(tagName);
        element.ownerDocument = documentStub;
        return element;
      },
      createDocumentFragment() {
        const fragment = new FakeElement("fragment");
        fragment.ownerDocument = documentStub;
        return fragment;
      },
      getElementById(id) {
        return elementsById.get(id) || null;
      },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
      addEventListener() {},
      removeEventListener() {}
    };
    documentStub.body.ownerDocument = documentStub;
    documentStub.head.ownerDocument = documentStub;
    documentStub.documentElement.ownerDocument = documentStub;
    taskListElement = registerElement("task-list", new FakeElement("div"));

    windowStub = {
      location: { href: "https://example.test/?view=tasks" },
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent(event) {
        dispatchedEvents.push(event);
      },
      requestAnimationFrame(callback) {
        callback();
        return 1;
      },
      cancelAnimationFrame() {},
      scrollTo(args) {
        this.scrollY = args.top;
        scrollCalls.push(args);
      },
      innerWidth: 1280,
      innerHeight: 800,
      getComputedStyle() {
        return { rowGap: "8px", gap: "8px" };
      }
    };

    global.document = documentStub;
    global.window = windowStub;
    global.history = {
      state: null,
      replaceState(nextState, _title, url) {
        this.state = nextState;
        historyCalls.push({ method: "replaceState", url: String(url), state: nextState });
        windowStub.location.href = String(url);
      },
      pushState(nextState, _title, url) {
        this.state = nextState;
        historyCalls.push({ method: "pushState", url: String(url) });
        windowStub.location.href = String(url);
      }
    };
    global.requestAnimationFrame = windowStub.requestAnimationFrame;
    global.cancelAnimationFrame = windowStub.cancelAnimationFrame;

    ({ domRefs, INACTIVE_VIEW_RELEASE_DELAY_MS: releaseDelay } = await import("../src/ui/constants.js"));
    ({ state } = await import("../src/ui/state/page-state.js"));
    navigation = await import("../src/ui/navigation.js");
    viewRetention = await import("../src/ui/navigation-view-retention.js");
    ({ buildTaskViewRenderSignature } = await import("../src/ui/tasks/task-view-signature.js"));
  });

  after(() => {
    viewRetention.clearViewRetention();
    global.window = originalWindow;
    global.document = originalDocument;
    global.history = originalHistory;
    global.requestAnimationFrame = originalRequestAnimationFrame;
    global.cancelAnimationFrame = originalCancelAnimationFrame;
  });

  beforeEach(() => {
    viewRetention.clearViewRetention();
    historyCalls.length = 0;
    scrollCalls.length = 0;
    dispatchedEvents.length = 0;
    history.state = null;
    windowStub.scrollY = 0;
    windowStub.location.href = "https://example.test/?view=tasks";
    resetTaskListElement();
    resetState();
    setupNavDom("tasks");
  });

  it("pushes navigation snapshots and truncates forward history", () => {
    state.navStack = [null, { type: "section", sectionId: "stale" }];
    state.navIndex = 0;

    navigation.pushNavigation({ type: "section", sectionId: "section-1" });

    assert.deepStrictEqual(state.navStack, [null, { type: "section", sectionId: "section-1" }]);
    assert.strictEqual(state.navIndex, 1);
  });

  it("keeps only the latest 50 task navigation entries", () => {
    for (let i = 0; i < 60; i += 1) {
      navigation.pushNavigation({ type: "section", sectionId: `section-${i}` });
    }

    assert.strictEqual(state.navStack.length, 50);
    assert.strictEqual(state.navStack[0].sectionId, "section-10");
    assert.strictEqual(state.navStack[state.navIndex].sectionId, "section-59");
    assert.strictEqual(state.navIndex, 49);
  });

  it("switches from calendar to tasks and resets scroll", () => {
    const refs = setupNavDom("calendar");

    navigation.switchView("tasks");

    assert.strictEqual(refs.tasksView.classList.contains("hidden"), false);
    assert.strictEqual(refs.tasksView.dataset.viewAnimation, "none");
    assert.strictEqual(refs.calendarView.classList.contains("hidden"), true);
    assert.strictEqual(refs.appShell.dataset.activeView, "tasks");
    assert.strictEqual(refs.tasksButton.classList.contains("is-active"), true);
    assert.strictEqual(refs.tasksButton.getAttribute("aria-current"), "page");
    assert.strictEqual(refs.tasksCalendarSplitWrap.dataset.split, "false");
    assert.strictEqual(refs.tasksCalendarToggleBtn.classList.contains("hidden"), false);
    assert.strictEqual(refs.calendarViewDayOnly.classList.contains("hidden"), true);
    assert.deepStrictEqual(scrollCalls, [{ top: 0, left: 0, behavior: "auto" }]);
    assert.strictEqual(windowStub.location.href, "https://example.test/?view=tasks");
  });

  it("restores the standard Tasks entry animation when returning from another workspace", () => {
    const refs = setupNavDom("calendar");

    navigation.switchView("tasks");
    navigation.switchView("settings");
    navigation.switchView("tasks");

    assert.strictEqual(refs.tasksView.dataset.viewAnimation, undefined);
  });

  it("dismisses the calendar event modal before switching views", () => {
    navigation.switchView("settings", { updateUrl: false });

    assert.strictEqual(
      dispatchedEvents.some((event) => event.type === "skedpal:calendar-event-modal-navigation"),
      true
    );
  });

  it("resets calendar scroll before changing task shell layout", () => {
    const refs = setupNavDom("calendar");
    const originalScrollTo = windowStub.scrollTo;
    let scrollSnapshot = null;
    windowStub.scrollTo = (args) => {
      scrollCalls.push(args);
      scrollSnapshot = {
        activeView: refs.appShell.dataset.activeView || "",
        calendarHidden: refs.calendarView.classList.contains("hidden"),
        split: refs.tasksCalendarSplitWrap.dataset.split
      };
    };

    try {
      navigation.switchView("tasks", { updateUrl: false });

      assert.deepStrictEqual(scrollSnapshot, {
        activeView: "",
        calendarHidden: false,
        split: "false"
      });
    } finally {
      windowStub.scrollTo = originalScrollTo;
    }
  });

  it("guards page overflow while switching from calendar to tasks", () => {
    const originalWindowRaf = windowStub.requestAnimationFrame;
    const originalGlobalRaf = global.requestAnimationFrame;
    const frames = [];
    windowStub.requestAnimationFrame = (callback) => {
      frames.push(callback);
      return frames.length;
    };
    global.requestAnimationFrame = windowStub.requestAnimationFrame;
    setupNavDom("calendar");

    try {
      navigation.switchView("tasks", { updateUrl: false });

      assert.ok(documentStub.body.dataset.skedpalViewSwitching);
      assert.strictEqual(
        documentStub.documentElement.dataset.skedpalViewSwitching,
        documentStub.body.dataset.skedpalViewSwitching
      );
      frames.shift()();
      assert.ok(documentStub.body.dataset.skedpalViewSwitching);
      frames.shift()();
      assert.ok(documentStub.documentElement.dataset.skedpalViewSwitching);
      frames.shift()();
      assert.ok(documentStub.body.dataset.skedpalViewSwitching);
      frames.shift()();
      assert.strictEqual(documentStub.body.dataset.skedpalViewSwitching, undefined);
      assert.strictEqual(documentStub.documentElement.dataset.skedpalViewSwitching, undefined);
    } finally {
      windowStub.requestAnimationFrame = originalWindowRaf;
      global.requestAnimationFrame = originalGlobalRaf;
      delete documentStub.body.dataset.skedpalViewSwitching;
      delete documentStub.documentElement.dataset.skedpalViewSwitching;
    }
  });

  it("switches to the standalone calendar view and docks calendar controls", () => {
    const refs = setupNavDom("tasks");

    navigation.switchView("calendar", { focusCalendar: false });

    assert.strictEqual(refs.calendarView.classList.contains("hidden"), false);
    assert.strictEqual(refs.tasksView.classList.contains("hidden"), true);
    assert.strictEqual(refs.calendarViewDayOnly.classList.contains("hidden"), false);
    assert.strictEqual(refs.floatingActions.classList.contains("hidden"), true);
    assert.strictEqual(refs.navBreadcrumb.classList.contains("hidden"), true);
    assert.strictEqual(refs.sidebarToggleBtn.parentElement, refs.calendarSidebarToggleSlot);
    assert.strictEqual(refs.floatingRescheduleBtn.parentElement, refs.calendarRescheduleSlot);
    assert.strictEqual(refs.tasksCalendarToggleBtn.parentElement, refs.floatingActions);
    assert.ok(refs.tasksCalendarToggleBtn.innerHTML.includes('data-test-skedpal="view-calendar-icon"'));
    assert.ok(refs.tasksCalendarToggleBtn.innerHTML.includes('rect x="2.75" y="3" width="14.5" height="14" rx="3.5"'));
    assert.ok(refs.tasksCalendarToggleBtn.innerHTML.includes("m10.8 7.2 3.1 2.8-3.1 2.8"));
    assert.strictEqual(refs.tasksCalendarToggleBtn.getAttribute("aria-label"), "Show split calendar");
    assert.strictEqual(refs.tasksCalendarToggleBtn.getAttribute("data-skedpal-tooltip"), "Show split calendar");
    assert.strictEqual(refs.tasksCalendarToggleBtn.getAttribute("title"), undefined);
    assert.strictEqual(refs.calendarView.dataset.viewAnimation, "none");
    assert.strictEqual(windowStub.location.href, "https://example.test/?view=calendar");
  });

  it("returns the Calendar shortcut to today while keeping the saved timed range", () => {
    setupNavDom("calendar");
    state.calendarViewMode = "week";
    state.calendarAnchorDate = new Date(2000, 0, 1);
    navigation.switchView("settings");

    const before = Date.now();
    navigation.switchView("calendar", { resetCalendarToNow: true });

    assert.ok(state.calendarAnchorDate.getTime() >= before);
    assert.strictEqual(state.calendarViewMode, "week");
  });

  it("returns to a timed range when the Calendar shortcut is clicked from month view", () => {
    setupNavDom("calendar");
    state.calendarViewMode = "month";
    state.calendarAnchorDate = new Date(2000, 0, 1);

    const before = Date.now();
    navigation.switchView("calendar", { resetCalendarToNow: true });

    assert.ok(state.calendarAnchorDate.getTime() >= before);
    assert.strictEqual(state.calendarViewMode, "three");
  });

  it("promotes the split calendar to full three-day calendar without hiding it first", () => {
    const refs = setupNavDom("tasks");
    state.tasksCalendarSplit = true;
    state.calendarViewMode = "day";
    refs.tasksCalendarSplitWrap.dataset.split = "true";
    refs.calendarView.classList.remove("hidden");

    navigation.switchView("calendar", { focusCalendar: false, updateUrl: false });

    assert.strictEqual(refs.calendarView.classList.contains("hidden"), false);
    assert.strictEqual(refs.tasksView.classList.contains("hidden"), true);
    assert.strictEqual(refs.tasksCalendarSplitWrap.dataset.split, "false");
    assert.strictEqual(refs.calendarViewDayOnly.classList.contains("hidden"), false);
    assert.strictEqual(state.calendarViewMode, "three");
  });

  it("fades in the standalone calendar on entry from a favorite", () => {
    const refs = setupNavDom("tasks");
    state.zoomFilter = { type: "subsection", sectionId: "section-1", subsectionId: "sub-1" };

    navigation.switchView("calendar", { resetCalendarToNow: true, focusCalendar: false });

    assert.strictEqual(refs.calendarView.dataset.viewAnimation, "calendar-from-zoom");
    assert.strictEqual(refs.calendarView.classList.contains("hidden"), false);
    assert.strictEqual(state.zoomFilter, null);

    navigation.switchView("calendar", { focusCalendar: false });
    assert.strictEqual(refs.calendarView.dataset.viewAnimation, "calendar-from-zoom");
    navigation.switchView("settings");
    assert.strictEqual(refs.calendarView.dataset.viewAnimation, undefined);
  });

  it("applies the fade without hiding the split calendar first", () => {
    const refs = setupNavDom("tasks");
    state.zoomFilter = { type: "subsection", sectionId: "section-1", subsectionId: "sub-1" };
    state.tasksCalendarSplit = true;
    refs.tasksCalendarSplitWrap.dataset.split = "true";
    refs.calendarView.classList.remove("hidden");
    navigation.switchView("calendar", { resetCalendarToNow: true, focusCalendar: false });

    assert.strictEqual(refs.calendarView.dataset.viewAnimation, "calendar-from-zoom");
    assert.strictEqual(refs.calendarView.classList.contains("hidden"), false);
    assert.strictEqual(refs.tasksCalendarSplitWrap.dataset.split, "false");
  });

  it("switches into split tasks mode and keeps the calendar visible", () => {
    const refs = setupNavDom("report");
    const originalAnchorTime = state.calendarAnchorDate.getTime();
    state.tasksCalendarSplit = true;

    navigation.switchView("tasks", { focusCalendar: false, updateUrl: false });

    assert.strictEqual(refs.tasksView.classList.contains("hidden"), false);
    assert.strictEqual(refs.reportView.classList.contains("hidden"), true);
    assert.strictEqual(refs.calendarView.classList.contains("hidden"), false);
    assert.strictEqual(refs.tasksCalendarSplitWrap.dataset.split, "true");
    assert.strictEqual(refs.tasksCalendarToggleBtn.parentElement, refs.floatingActions);
    assert.strictEqual(refs.tasksCalendarToggleBtn.classList.contains("hidden"), false);
    assert.ok(refs.tasksCalendarToggleBtn.innerHTML.includes('data-test-skedpal="view-calendar-icon"'));
    assert.ok(refs.tasksCalendarToggleBtn.innerHTML.includes("m13.2 7.2-3.1 2.8 3.1 2.8"));
    assert.strictEqual(refs.tasksCalendarToggleBtn.getAttribute("aria-label"), "Hide split calendar");
    assert.strictEqual(refs.tasksCalendarToggleBtn.getAttribute("data-skedpal-tooltip"), "Hide split calendar");
    assert.strictEqual(refs.tasksCalendarToggleBtn.getAttribute("title"), undefined);
    assert.strictEqual(refs.calendarViewDayOnly.classList.contains("hidden"), true);
    assert.strictEqual(refs.floatingActions.classList.contains("hidden"), false);
    assert.notStrictEqual(state.calendarAnchorDate.getTime(), originalAnchorTime);
    assert.strictEqual(windowStub.location.href, "https://example.test/?view=tasks");
  });

  it("focuses the current time when returning to split calendar from another view", () => {
    const refs = setupNavDom("tasks");
    const calendarGrid = new FakeElement("div");
    state.tasksCalendarSplit = true;
    refs.tasksCalendarSplitWrap.dataset.split = "true";
    refs.calendarView.classList.remove("hidden");
    domRefs.calendarGrid = calendarGrid;

    navigation.switchView("calendar", { focusCalendar: false, updateUrl: false });
    const indicator = new FakeElement("div");
    indicator.setAttribute("data-test-skedpal", "calendar-now-indicator");
    indicator.getBoundingClientRect = () => ({ top: 420, height: 0 });
    calendarGrid.getBoundingClientRect = () => ({ top: 100, height: 400 });
    calendarGrid.querySelector = (selector) => (
      selector === '[data-test-skedpal="calendar-now-indicator"]' ? indicator : null
    );
    navigation.switchView("tasks", { updateUrl: false });

    assert.ok(calendarGrid.scrollTop > 0);
  });

  it("keeps the split layout inert while another workspace is visible", () => {
    const refs = setupNavDom("report");
    const { tasksCalendarSplitWrap } = refs;
    state.tasksCalendarSplit = true;

    navigation.switchView("tasks", { focusCalendar: false, updateUrl: false });
    assert.strictEqual(tasksCalendarSplitWrap.dataset.splitLayout, "true");
    assert.strictEqual(tasksCalendarSplitWrap.inert, false);

    navigation.switchView("report", { focusCalendar: false, updateUrl: false });
    assert.strictEqual(tasksCalendarSplitWrap.dataset.split, "false");
    assert.strictEqual(tasksCalendarSplitWrap.dataset.splitLayout, "true");
    assert.strictEqual(tasksCalendarSplitWrap.inert, true);

    navigation.switchView("calendar", { focusCalendar: false, updateUrl: false });
    assert.strictEqual(tasksCalendarSplitWrap.dataset.splitLayout, undefined);
    assert.strictEqual(tasksCalendarSplitWrap.inert, false);
  });

  it("suspends a tall split workspace without keeping its scroll area", () => {
    const refs = setupNavDom("report");
    const { tasksCalendarSplitWrap } = refs;
    state.tasksCalendarSplit = true;
    tasksCalendarSplitWrap.ownerDocument = { defaultView: { innerHeight: 900, scrollY: 200 } };
    tasksCalendarSplitWrap.getBoundingClientRect = () => ({ bottom: 850 });

    navigation.switchView("tasks", { focusCalendar: false, updateUrl: false });
    assert.strictEqual(tasksCalendarSplitWrap.dataset.splitLayout, "true");

    navigation.switchView("report", { focusCalendar: false, updateUrl: false });
    assert.strictEqual(tasksCalendarSplitWrap.inert, true);
    assert.strictEqual(tasksCalendarSplitWrap.dataset.splitLayout, undefined);
  });

  it("focuses calendar now on the next frame and after render settles", async () => {
    const calls = [];
    const renderPromise = Promise.resolve();

    navigation.focusCalendarNowAfterRender(renderPromise, {
      focusFn: () => calls.push("focused"),
      scheduleFrameFn: (callback) => {
        callback();
        return 1;
      }
    });
    await renderPromise;

    assert.deepStrictEqual(calls, ["focused", "focused"]);
  });

  it("keeps a warm task list for quick switches and releases it after the grace period", function () {
    const refs = setupNavDom("tasks");
    taskListElement.appendChild(new FakeElement("div"));
    state.tasksViewRenderSignature = buildTaskViewRenderSignature([], []);
    const realSetTimeout = global.setTimeout;
    const realClearTimeout = global.clearTimeout;
    const timers = new Map();
    global.setTimeout = (callback, delay, ...args) => {
      if (delay !== releaseDelay) {return realSetTimeout(callback, delay, ...args);}
      const timer = Symbol();
      timers.set(timer, callback);
      return timer;
    };
    global.clearTimeout = (timer) => {
      if (!timers.delete(timer)) {realClearTimeout(timer);}
    };
    try {
      navigation.switchView("settings", { updateUrl: false });
      assert.strictEqual(taskListElement.childElementCount, 1);
      navigation.switchView("tasks", { updateUrl: false });
      assert.strictEqual(timers.size, 0);
      assert.strictEqual(taskListElement.childElementCount, 1);

      navigation.switchView("calendar", { focusCalendar: false, updateUrl: false });
      assert.strictEqual(refs.tasksView.classList.contains("hidden"), true);
      assert.strictEqual(taskListElement.childElementCount, 1);
      assert.strictEqual(timers.size, 1);
      [...timers.values()].forEach((callback) => callback());
      timers.clear();
      assert.strictEqual(taskListElement.childElementCount, 0);
      assert.strictEqual(state.tasksViewNeedsRender, true);

      navigation.switchView("tasks", { focusCalendar: false, updateUrl: false });
      assert.strictEqual(refs.tasksView.classList.contains("hidden"), false);
      assert.ok(taskListElement.childElementCount > 0 || taskListElement.innerHTML !== "");
      assert.strictEqual(state.tasksViewNeedsRender, false);
    } finally {
      viewRetention.clearViewRetention();
      global.setTimeout = realSetTimeout;
      global.clearTimeout = realClearTimeout;
    }
  });

  it("switches to report and replays tasks view entry rendering when needed", () => {
    const refs = setupNavDom("report");
    refs.tasksView.classList.remove("hidden");
    domRefs.views = [refs.reportView, refs.calendarView, refs.tasksView];
    state.tasksViewNeedsRender = true;
    state.zoomFilter = { type: "section", sectionId: "section-1" };

    navigation.switchView("tasks");

    assert.strictEqual(refs.tasksView.classList.contains("hidden"), false);
    assert.strictEqual(refs.reportView.classList.contains("hidden"), true);
    assert.strictEqual(refs.tasksView.style.animation, "");
    assert.strictEqual(state.zoomFilter?.type, "section");
    assert.strictEqual(state.tasksViewNeedsRender, false);
    assert.notStrictEqual(taskListElement.innerHTML, "");
    assert.ok(refs.navBreadcrumb.childElementCount > 0);
  });

  it("builds zoom labels for sections, subsections, tasks, and missing lookups", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{ id: "sub-1", name: "Planning", parentId: "" }]
      }
    };
    state.tasksCache = [{ id: "task-1", title: "Draft plan" }];

    state.zoomFilter = { type: "section", sectionId: "section-1" };
    assert.strictEqual(navigation.getZoomLabel(), 'section "Work"');

    state.zoomFilter = { type: "subsection", sectionId: "section-1", subsectionId: "sub-1" };
    assert.strictEqual(navigation.getZoomLabel(), 'subsection "Planning"');

    state.zoomFilter = { type: "task", taskId: "task-1" };
    assert.strictEqual(navigation.getZoomLabel(), 'task "Draft plan"');

    state.zoomFilter = { type: "task", taskId: "missing" };
    assert.strictEqual(navigation.getZoomLabel(), "task");
  });

  it("navigates to a zoom filter from another view and updates the URL", () => {
    const refs = setupNavDom("report");

    navigation.navigateToZoomFilter({ type: "section", sectionId: "section-1" });

    assert.strictEqual(refs.tasksView.classList.contains("hidden"), false);
    assert.strictEqual(refs.reportView.classList.contains("hidden"), true);
    assert.deepStrictEqual(state.zoomFilter, { type: "section", sectionId: "section-1" });
    assert.deepStrictEqual(state.navStack, [{ type: "section", sectionId: "section-1" }]);
    assert.strictEqual(state.navIndex, 0);
    assert.strictEqual(
      windowStub.location.href,
      "https://example.test/?view=tasks&zoom=section%3Asection-1"
    );
    assert.deepStrictEqual(
      historyCalls.map((entry) => entry.method),
      ["pushState", "replaceState"]
    );
  });

  it("opens a task from the Organization streak list", async () => {
    const { handleReportTaskClick } = await import("../src/ui/report-task-navigation.js");
    const refs = setupNavDom("report");
    state.tasksCache = [{ id: "task-1", title: "Draft plan", section: "section-1", subsection: "sub-1" }];
    const row = { dataset: { reportStreakTask: "task-1" } };
    const target = {
      closest: (selector) => selector.includes("[data-report-streak-task]") ? row : null
    };

    assert.strictEqual(handleReportTaskClick({ target }), true);
    assert.strictEqual(refs.tasksView.classList.contains("hidden"), false);
    assert.strictEqual(refs.reportView.classList.contains("hidden"), true);
    assert.deepStrictEqual(state.zoomFilter, {
      type: "task",
      taskId: "task-1",
      sectionId: "section-1",
      subsectionId: "sub-1"
    });
  });

  it("clears task selection highlights when zooming into a task", () => {
    setupNavDom("tasks");
    const selectedCard = new FakeElement("div");
    selectedCard.dataset.taskId = "task-1";
    selectedCard.classList.add("sortable-selected");
    taskListElement.appendChild(selectedCard);
    state.taskSelectionIds = new Set(["task-1"]);
    state.taskSelectionAnchorId = "task-1";

    navigation.setZoomFilter({
      type: "task",
      taskId: "task-1",
      sectionId: "section-1",
      subsectionId: "sub-1"
    }, { updateUrl: false });

    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(state.taskSelectionAnchorId, "");
    assert.strictEqual(selectedCard.classList.contains("sortable-selected"), false);
  });

  it("applies favorite zoom before entering tasks from calendar", () => {
    const refs = setupNavDom("calendar");
    const favoriteButton = new FakeElement("button");
    favoriteButton.dataset.favButton = "true";
    favoriteButton.dataset.favKey = "section:section-1";
    refs.sidebarFavorites.appendChild(favoriteButton);
    state.tasksViewNeedsRender = false;
    state.tasksViewRenderSignature = buildTaskViewRenderSignature([], []);

    navigation.navigateToZoomFilter({ type: "section", sectionId: "section-1" });

    assert.strictEqual(refs.tasksView.classList.contains("hidden"), false);
    assert.strictEqual(refs.calendarView.classList.contains("hidden"), true);
    assert.deepStrictEqual(state.zoomFilter, { type: "section", sectionId: "section-1" });
    assert.strictEqual(state.tasksViewNeedsRender, false);
    assert.strictEqual(
      windowStub.location.href,
      "https://example.test/?view=tasks&zoom=section%3Asection-1"
    );
    assert.deepStrictEqual(state.navStack, [{ type: "section", sectionId: "section-1" }]);
    assert.strictEqual(favoriteButton.classList.contains("is-active"), true);
    assert.strictEqual(favoriteButton.getAttribute("aria-current"), "page");
  });

  it("reuses a current task zoom without rebuilding its DOM or adding a history entry", () => {
    setupNavDom("tasks");
    const filter = { type: "task", sectionId: "section-1", taskId: "task-1" };
    const rendered = new FakeElement("div");
    taskListElement.appendChild(rendered);
    state.zoomFilter = filter;
    state.tasksViewRenderSignature = buildTaskViewRenderSignature();
    const historyCount = historyCalls.length;

    navigation.navigateToZoomFilter({ ...filter }, { deferRender: false });
    assert.equal(taskListElement.children[0], rendered);
    assert.equal(historyCalls.length, historyCount);
    assert.equal(state.navStack.length, 0);

    state.tasksViewNeedsRender = true;
    navigation.navigateToZoomFilter({ ...filter }, { deferRender: false });
    assert.notEqual(taskListElement.children[0], rendered);
    assert.deepEqual(state.navStack, [filter]);
  });

  it("keeps the mounted list when reopening the same favorite subsection", () => {
    setupNavDom("tasks");
    const filter = { type: "subsection", sectionId: "section-1", subsectionId: "sub-1" };
    const rendered = new FakeElement("div");
    taskListElement.appendChild(rendered);
    state.zoomFilter = filter;
    state.tasksViewRenderSignature = buildTaskViewRenderSignature();
    const historyCount = historyCalls.length;

    navigation.navigateToZoomFilter({ ...filter }, { deferRender: false });

    assert.equal(taskListElement.children[0], rendered);
    assert.equal(historyCalls.length, historyCount);
  });

  it("renders only the latest favorite when two subsection jumps arrive before the next frame", () => {
    setupNavDom("tasks");
    const first = { type: "subsection", sectionId: "section-1", subsectionId: "sub-1" };
    const second = { ...first, subsectionId: "sub-2" };
    const rendered = new FakeElement("div");
    taskListElement.appendChild(rendered);
    const frames = [];
    const previousRaf = global.requestAnimationFrame;
    global.requestAnimationFrame = (callback) => frames.push(callback);

    try {
      navigation.navigateToZoomFilter(first, { deferRender: true });
      navigation.navigateToZoomFilter(second, { deferRender: true });

      frames.shift()();
      assert.equal(taskListElement.children[0], rendered);
      frames.shift()();
      assert.notEqual(taskListElement.children[0], rendered);
      assert.deepEqual(state.navStack, [first, second]);
    } finally {
      global.requestAnimationFrame = previousRaf;
    }
  });

  it("returns directly to the previous Calendar position on Back after task zoom", () => {
    const refs = setupNavDom("tasks");
    const subsection = { type: "subsection", sectionId: "section-1", subsectionId: "sub-1" };
    const task = { ...subsection, type: "task", taskId: "task-1" };
    navigation.navigateToZoomFilter(subsection);
    navigation.switchView("calendar", { focusCalendar: false });
    const calendarUrl = windowStub.location.href;
    const anchorDate = state.calendarAnchorDate.getTime();
    state.calendarViewMode = "week";
    state.tasksCalendarSplit = true;
    windowStub.scrollY = 1120;
    navigation.navigateToZoomFilter(task);
    const taskUrl = windowStub.location.href;
    const taskEntry = history.state;

    assert.deepStrictEqual(state.navStack, [subsection, task]);
    assert.deepStrictEqual(historyCalls.slice(-4).map(({ method }) => method), [
      "pushState", "replaceState", "pushState", "replaceState"
    ]);
    const savedCalendarEntry = historyCalls.at(-3);
    assert.strictEqual(savedCalendarEntry.url, calendarUrl);
    assert.deepStrictEqual(savedCalendarEntry.state.calendarViewport, {
      scrollTop: 1120, anchorDate, viewMode: "week"
    });
    assert.strictEqual(windowStub.scrollY, 0);
    assert.notStrictEqual(state.calendarAnchorDate.getTime(), anchorDate);

    const restoreBrowserEntry = (url, entry) => {
      windowStub.location.href = url;
      history.state = entry;
      navigation.applyNavigationFromUrl();
    };
    history.back = () => restoreBrowserEntry(calendarUrl, savedCalendarEntry.state);
    history.forward = () => restoreBrowserEntry(taskUrl, taskEntry);
    const backMouse = {
      button: 3,
      target: new FakeElement("div"),
      prevented: false,
      preventDefault() { this.prevented = true; }
    };
    const forwardKey = { ...backMouse, key: "BrowserForward" };

    try {
      navigation.handleNavigationMouseButtons(backMouse);
      assert.strictEqual(backMouse.prevented, true);
      assert.strictEqual(refs.appShell.dataset.activeView, "calendar");
      assert.strictEqual(state.zoomFilter, null);
      assert.strictEqual(windowStub.scrollY, 1120);
      assert.strictEqual(state.calendarAnchorDate.getTime(), anchorDate);
      assert.strictEqual(state.calendarViewMode, "week");

      navigation.handleNavigationShortcuts(forwardKey);
      assert.strictEqual(forwardKey.prevented, true);
      assert.strictEqual(refs.appShell.dataset.activeView, "tasks");
      assert.deepStrictEqual(state.zoomFilter, task);
    } finally {
      delete history.back;
      delete history.forward;
    }
  });

  it("highlights the selected favorite shortcut", () => {
    const refs = setupNavDom("tasks");
    const sectionButton = new FakeElement("button");
    sectionButton.dataset.favButton = "true";
    sectionButton.dataset.favKey = "section:section-1";
    const otherButton = new FakeElement("button");
    otherButton.dataset.favButton = "true";
    otherButton.dataset.favKey = "subsection:section-1:sub-1";
    refs.sidebarFavorites.appendChild(sectionButton);
    refs.sidebarFavorites.appendChild(otherButton);

    navigation.navigateToZoomFilter({ type: "section", sectionId: "section-1" }, { updateUrl: false });

    assert.strictEqual(sectionButton.classList.contains("is-active"), true);
    assert.strictEqual(sectionButton.getAttribute("aria-current"), "page");
    assert.strictEqual(otherButton.classList.contains("is-active"), false);

    navigation.navigateToZoomFilter(
      { type: "subsection", sectionId: "section-1", subsectionId: "sub-1" },
      { updateUrl: false }
    );

    assert.strictEqual(sectionButton.classList.contains("is-active"), false);
    assert.strictEqual(sectionButton.getAttribute("aria-current"), "false");
    assert.strictEqual(otherButton.classList.contains("is-active"), true);
    assert.strictEqual(otherButton.getAttribute("aria-current"), "page");
  });

  it("keeps the current favorite DOM until the next frame when switching favorites", () => {
    setupNavDom("tasks");
    const originalRaf = global.requestAnimationFrame;
    let queuedFrame = null;
    global.requestAnimationFrame = (callback) => {
      queuedFrame = callback;
      return 1;
    };
    state.zoomFilter = { type: "section", sectionId: "section-1" };
    taskListElement.innerHTML = "section one";

    try {
      navigation.navigateToZoomFilter({ type: "section", sectionId: "section-2" });
      assert.deepStrictEqual(state.zoomFilter, { type: "section", sectionId: "section-2" });
      assert.strictEqual(taskListElement.innerHTML, "section one");
      assert.strictEqual(typeof queuedFrame, "function");
      queuedFrame();
      assert.notStrictEqual(taskListElement.innerHTML, "section one");
    } finally {
      global.requestAnimationFrame = originalRaf;
    }
  });

  it("falls back to tasks and skips rerendering when the task view signature is unchanged", () => {
    const refs = setupNavDom("report");
    domRefs.views = [refs.reportView, refs.calendarView, refs.tasksView];
    taskListElement.appendChild(new FakeElement("div"));
    state.tasksViewNeedsRender = true;
    state.tasksViewRenderSignature = buildTaskViewRenderSignature([], []);
    windowStub.location.href = "https://example.test/?view=report";

    navigation.switchView("missing-view", { updateUrl: false });

    assert.strictEqual(refs.tasksView.classList.contains("hidden"), false);
    assert.strictEqual(refs.reportView.classList.contains("hidden"), true);
    assert.strictEqual(state.tasksViewNeedsRender, false);
    assert.strictEqual(state.tasksViewPendingSignature, state.tasksViewRenderSignature);
    assert.strictEqual(windowStub.location.href, "https://example.test/?view=report");
  });

  it("handles missing navigation refs by falling back to empty collections", () => {
    domRefs.views = null;
    domRefs.navButtons = null;
    domRefs.appShell = null;
    domRefs.taskList = null;
    domRefs.tasksCalendarSplitWrap = null;
    domRefs.tasksCalendarToggleBtn = null;
    domRefs.appHeader = null;
    domRefs.appMainContent = null;
    domRefs.calendarViewDayOnly = null;
    domRefs.floatingActions = null;
    domRefs.navBreadcrumb = null;
    domRefs.sidebarToggleBtn = null;

    navigation.switchView("calendar", { focusCalendar: false, updateUrl: false });

    assert.strictEqual(state.zoomFilter, null);
    assert.strictEqual(windowStub.location.href, "https://example.test/?view=tasks");
  });

  it("skips task rerendering when task list and optional controls are unavailable", () => {
    const refs = setupNavDom("calendar");
    const originalScrollTo = windowStub.scrollTo;
    state.tasksViewNeedsRender = true;
    domRefs.taskList = null;
    domRefs.tasksCalendarToggleBtn = null;
    domRefs.appHeader = null;
    domRefs.appMainContent = null;
    domRefs.calendarViewDayOnly = null;
    domRefs.floatingActions = null;
    domRefs.navBreadcrumb = null;
    domRefs.sidebarToggleBtn = null;
    windowStub.scrollTo = undefined;

    navigation.switchView("tasks", { updateUrl: false });

    assert.strictEqual(refs.tasksView.classList.contains("hidden"), false);
    assert.strictEqual(state.tasksViewNeedsRender, true);
    assert.deepStrictEqual(scrollCalls, []);

    windowStub.scrollTo = originalScrollTo;
  });

  it("clears the active zoom filter when leaving tasks for another view", () => {
    const refs = setupNavDom("tasks");
    state.zoomFilter = { type: "section", sectionId: "section-1" };
    taskListElement.innerHTML = "zoomed section task list";
    windowStub.location.href = "https://example.test/?view=tasks&zoom=section%3Asection-1";

    navigation.switchView("report");

    assert.strictEqual(refs.reportView.classList.contains("hidden"), false);
    assert.strictEqual(state.zoomFilter, null);
    assert.strictEqual(state.tasksViewNeedsRender, true);
    assert.strictEqual(taskListElement.innerHTML, "zoomed section task list");
    assert.strictEqual(windowStub.location.href, "https://example.test/?view=report");
  });

  it("clears, applies, and traverses navigation entries", () => {
    state.navStack = [null, { type: "section", sectionId: "section-1" }];
    state.navIndex = 1;
    state.zoomFilter = { type: "section", sectionId: "section-1" };

    assert.strictEqual(navigation.goBackInNavigation(), true);
    assert.strictEqual(state.zoomFilter, null);
    assert.strictEqual(navigation.goBackInNavigation(), false);

    assert.strictEqual(navigation.goForwardInNavigation(), true);
    assert.deepStrictEqual(state.zoomFilter, { type: "section", sectionId: "section-1" });
    assert.strictEqual(navigation.goForwardInNavigation(), false);

    navigation.applyNavEntry(null);
    assert.strictEqual(state.zoomFilter, null);
    navigation.applyNavEntry({ type: "section", sectionId: "section-2" });
    assert.deepStrictEqual(state.zoomFilter, { type: "section", sectionId: "section-2" });
  });

  it("zooms out one level from task to subsection to section to home", () => {
    state.zoomFilter = {
      type: "task",
      taskId: "task-1",
      sectionId: "section-1",
      subsectionId: "sub-1"
    };

    navigation.zoomOutOneLevel();
    assert.deepStrictEqual(state.zoomFilter, {
      type: "subsection",
      sectionId: "section-1",
      subsectionId: "sub-1"
    });

    navigation.zoomOutOneLevel();
    assert.deepStrictEqual(state.zoomFilter, {
      type: "section",
      sectionId: "section-1"
    });

    navigation.zoomOutOneLevel();
    assert.strictEqual(state.zoomFilter, null);
  });

  it("renders breadcrumb crumbs and handles click navigation", () => {
    const refs = setupNavDom("tasks");
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{ id: "sub-1", name: "Planning", parentId: "" }]
      }
    };
    state.tasksCache = [{ id: "task-1", title: "Draft plan" }];
    state.zoomFilter = {
      type: "task",
      taskId: "task-1",
      sectionId: "section-1",
      subsectionId: "sub-1"
    };

    navigation.renderBreadcrumb();

    const buttons = refs.navBreadcrumb.querySelectorAll("[data-test-skedpal='breadcrumb-link']");
    assert.strictEqual(buttons.length, 4);
    assert.strictEqual(buttons[0].dataset.crumbIndex, "0");
    buttons[1].dispatch("click");
    assert.deepStrictEqual(state.zoomFilter, { type: "section", sectionId: "section-1" });

    buttons[0].dispatch("click");
    assert.strictEqual(state.zoomFilter, null);
  });

  it("handles subsection and task breadcrumb clicks plus missing task fallback crumbs", () => {
    const refs = setupNavDom("tasks");
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{ id: "sub-1", name: "Planning", parentId: "" }]
      }
    };
    state.tasksCache = [{ id: "task-1", title: "Draft plan" }];
    state.zoomFilter = {
      type: "task",
      taskId: "task-1",
      sectionId: "section-1",
      subsectionId: "sub-1"
    };

    navigation.renderBreadcrumb();

    let buttons = refs.navBreadcrumb.querySelectorAll("[data-test-skedpal='breadcrumb-link']");
    buttons[2].dispatch("click");
    assert.deepStrictEqual(state.zoomFilter, {
      type: "subsection",
      sectionId: "section-1",
      subsectionId: "sub-1"
    });

    state.zoomFilter = {
      type: "task",
      taskId: "task-1",
      sectionId: "section-1",
      subsectionId: "sub-1"
    };
    navigation.renderBreadcrumb();
    buttons = refs.navBreadcrumb.querySelectorAll("[data-test-skedpal='breadcrumb-link']");
    buttons[3].dispatch("click");
    assert.deepStrictEqual(state.zoomFilter, {
      type: "task",
      taskId: "task-1",
      sectionId: "section-1",
      subsectionId: "sub-1"
    });

    state.zoomFilter = {
      type: "task",
      taskId: "missing",
      sectionId: "",
      subsectionId: ""
    };
    navigation.renderBreadcrumb();
    buttons = refs.navBreadcrumb.querySelectorAll("[data-test-skedpal='breadcrumb-link']");
    assert.strictEqual(buttons.length, 2);
  });

  it("applies navigation state from the URL and can initialize the starting view", () => {
    const refs = setupNavDom("report");
    windowStub.location.href = "https://example.test/?view=tasks&zoom=subsection%3Asection-1%3Asub-1";

    navigation.applyNavigationFromUrl();

    assert.strictEqual(refs.tasksView.classList.contains("hidden"), false);
    assert.deepStrictEqual(state.zoomFilter, {
      type: "subsection",
      sectionId: "section-1",
      subsectionId: "sub-1"
    });

    windowStub.location.href = "https://example.test/?view=report";
    navigation.initViewFromUrl(() => "report");
    assert.strictEqual(refs.reportView.classList.contains("hidden"), false);
    assert.strictEqual(refs.tasksView.classList.contains("hidden"), true);
    assert.ok(refs.navBreadcrumb.childElementCount > 0);

    windowStub.location.href = "https://example.test/?view=settings";
    navigation.initViewFromUrl(() => "settings");
    assert.strictEqual(refs.settingsView.classList.contains("hidden"), false);
    assert.strictEqual(refs.reportView.classList.contains("hidden"), true);
    assert.ok(refs.navBreadcrumb.childElementCount > 0);
  });

  it("rebuilds released Tasks once with the history entry's zoom already applied", () => {
    const refs = setupNavDom("calendar");
    const filter = { type: "subsection", sectionId: "section-1", subsectionId: "sub-1" };
    const original = Object.getOwnPropertyDescriptor(taskListElement, "innerHTML");
    const renders = [];
    Object.defineProperty(taskListElement, "innerHTML", {
      ...original,
      set(value) {
        if (value === "") {renders.push(state.zoomFilter);}
        original.set.call(this, value);
      }
    });
    state.tasksViewNeedsRender = true;
    windowStub.location.href = "https://example.test/?view=tasks&zoom=subsection%3Asection-1%3Asub-1";

    try {
      navigation.applyNavigationFromUrl();

      assert.deepStrictEqual(renders, [filter]);
      assert.deepStrictEqual(state.zoomFilter, filter);
      assert.strictEqual(refs.appShell.dataset.activeView, "tasks");
      assert.strictEqual(state.tasksViewNeedsRender, false);
      assert.deepStrictEqual(historyCalls, []);
    } finally {
      Object.defineProperty(taskListElement, "innerHTML", original);
    }
  });

  it("reuses a retained unfiltered task list when restoring its history entry", () => {
    setupNavDom("calendar");
    const retained = new FakeElement("div");
    taskListElement.appendChild(retained);
    state.tasksViewRenderSignature = buildTaskViewRenderSignature();

    navigation.applyNavigationFromUrl();

    assert.ok(taskListElement.children[0] === retained, "expected the retained list to keep its original DOM");
    assert.strictEqual(state.zoomFilter, null);
    assert.deepStrictEqual(historyCalls, []);
  });

  it("focuses the current time when a Calendar history entry has no stored scroll position", () => {
    const calendarGrid = new FakeElement("div");
    const focusCalls = [];
    const indicator = { scrollIntoView: (options) => focusCalls.push(options) };
    calendarGrid.querySelector = (selector) => (
      selector === '[data-test-skedpal="calendar-now-indicator"]' ? indicator : null
    );
    domRefs.calendarGrid = calendarGrid;
    windowStub.location.href = "https://example.test/?view=calendar";

    navigation.applyNavigationFromUrl();

    assert.deepStrictEqual(focusCalls, [{ block: "start", inline: "nearest", behavior: "auto" }]);
  });

  it("clears URL-derived zoom state when no zoom is present or the URL targets another view", () => {
    setupNavDom("tasks");
    state.zoomFilter = { type: "section", sectionId: "section-1" };

    windowStub.location.href = "https://example.test/?view=tasks";
    navigation.applyNavigationFromUrl();
    assert.strictEqual(state.zoomFilter, null);

    state.zoomFilter = { type: "section", sectionId: "section-1" };
    windowStub.location.href = "https://example.test/?view=report";
    navigation.applyNavigationFromUrl();
    assert.strictEqual(state.zoomFilter, null);
  });

  it("handles browser shortcut and mouse navigation buttons", () => {
    state.navStack = [null, { type: "section", sectionId: "section-1" }];
    state.navIndex = 1;
    state.zoomFilter = { type: "section", sectionId: "section-1" };

    const backShortcut = {
      key: "BrowserBack",
      target: new FakeElement("div"),
      prevented: false,
      preventDefault() {
        this.prevented = true;
      }
    };
    navigation.handleNavigationShortcuts(backShortcut);
    assert.strictEqual(backShortcut.prevented, true);
    assert.strictEqual(state.zoomFilter, null);

    const forwardMouse = {
      button: 4,
      target: new FakeElement("div"),
      prevented: false,
      preventDefault() {
        this.prevented = true;
      }
    };
    navigation.handleNavigationMouseButtons(forwardMouse);
    assert.strictEqual(forwardMouse.prevented, true);
    assert.deepStrictEqual(state.zoomFilter, { type: "section", sectionId: "section-1" });

    const typingShortcut = {
      key: "BrowserBack",
      target: new FakeElement("input"),
      prevented: false,
      preventDefault() {
        this.prevented = true;
      }
    };
    navigation.handleNavigationShortcuts(typingShortcut);
    assert.strictEqual(typingShortcut.prevented, false);
  });

  it("handles forward keyboard navigation and back mouse navigation", () => {
    state.navStack = [null, { type: "section", sectionId: "section-1" }];
    state.navIndex = 0;
    state.zoomFilter = null;

    const forwardShortcut = {
      key: "BrowserForward",
      target: new FakeElement("div"),
      prevented: false,
      preventDefault() {
        this.prevented = true;
      }
    };
    navigation.handleNavigationShortcuts(forwardShortcut);
    assert.strictEqual(forwardShortcut.prevented, true);
    assert.deepStrictEqual(state.zoomFilter, { type: "section", sectionId: "section-1" });

    state.navIndex = 1;
    const backMouse = {
      button: 3,
      target: new FakeElement("div"),
      prevented: false,
      preventDefault() {
        this.prevented = true;
      }
    };
    navigation.handleNavigationMouseButtons(backMouse);
    assert.strictEqual(backMouse.prevented, true);
    assert.strictEqual(state.zoomFilter, null);
  });

  it("zooms out from task filters without a subsection and clears orphaned task zooms", () => {
    state.zoomFilter = {
      type: "task",
      taskId: "task-1",
      sectionId: "section-1"
    };

    navigation.zoomOutOneLevel();
    assert.deepStrictEqual(state.zoomFilter, {
      type: "section",
      sectionId: "section-1"
    });

    state.zoomFilter = {
      type: "task",
      taskId: "task-2"
    };
    navigation.zoomOutOneLevel();
    assert.strictEqual(state.zoomFilter, null);
  });
});
