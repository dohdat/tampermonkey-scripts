import "fake-indexeddb/auto.js";
import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";
import {
  CALENDAR_EVENTS_CACHE_PREFIX,
  CALENDAR_EXTERNAL_BUFFER_HOURS,
  MS_PER_HOUR
} from "../src/constants.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this._innerHTML = "";
    this.style = {
      setProperty: () => {}
    };
    this.scrollTop = 0;
    this._rectTop = 0;
    this._rectHeight = 0;
    this._handlers = {};
    this._classSet = new Set();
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
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  prepend(child) {
    child.parentElement = this;
    this.children.unshift(child);
    return child;
  }

  get innerHTML() {
    return this._innerHTML;
  }

  set innerHTML(value) {
    this._innerHTML = value;
    this.children = [];
  }

  remove() {
    if (!this.parentElement) {return;}
    this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
    this.parentElement = null;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, idx) => (idx === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      this.dataset[key] = String(value);
    }
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type) {
    delete this._handlers[type];
  }

  contains(node) {
    return Boolean(findFirst(this, (child) => child === node));
  }

  focus() {
    this.focused = true;
  }

  getBoundingClientRect() {
    return {
      top: this._rectTop,
      height: this._rectHeight
    };
  }

  querySelector(selector) {
    const match = findFirst(this, (node) => matchesSelector(node, selector));
    return match || null;
  }

  querySelectorAll(selector) {
    const results = [];
    walk(this, (node) => {
      if (matchesSelector(node, selector)) {
        results.push(node);
      }
    });
    return results;
  }
}

function walk(root, visitor) {
  visitor(root);
  (root.children || []).forEach((child) => walk(child, visitor));
}

function findFirst(root, predicate) {
  if (predicate(root)) {return root;}
  for (const child of root.children || []) {
    const match = findFirst(child, predicate);
    if (match) {return match;}
  }
  return null;
}

function matchesSelector(node, selector) {
  if (!selector || !node?.attributes) {return false;}
  const presentAttribute = selector.match(/^\[(data-[\w-]+)\]$/);
  if (presentAttribute) {return Object.hasOwn(node.attributes, presentAttribute[1]);}
  const dataMatch = selector.match(/^\[data-([^=]+)="([^"]+)"\]$/);
  if (dataMatch) {
    const attr = `data-${dataMatch[1]}`;
    return node.attributes[attr] === dataMatch[2];
  }
  if (selector.startsWith("[data-event-task-id=")) {
    const taskId = selector.split('"')[1];
    return node.attributes["data-event-task-id"] === taskId || node.dataset.eventTaskId === taskId;
  }
  if (selector.startsWith("[data-day=")) {
    const day = selector.split('"')[1];
    return node.attributes["data-day"] === day;
  }
  return false;
}

const elements = new Map();
elements.set("calendar-grid", new FakeElement("div"));
elements.set("calendar-title", new FakeElement("div"));
elements.set("calendar-prev", new FakeElement("button"));
elements.set("calendar-next", new FakeElement("button"));
elements.set("calendar-range-picker", new FakeElement("button"));
elements.set("tasks-calendar-split", new FakeElement("div"));
elements.set("app-header", new FakeElement("div"));
elements.set("app-shell", new FakeElement("div"));
elements.get("calendar-grid").setAttribute("data-test-skedpal", "calendar-grid");
elements.get("calendar-title").setAttribute("data-test-skedpal", "calendar-title");
elements.get("calendar-prev").setAttribute("data-test-skedpal", "calendar-prev");
elements.get("calendar-next").setAttribute("data-test-skedpal", "calendar-next");
elements.get("tasks-calendar-split").setAttribute("data-test-skedpal", "tasks-calendar-split");
elements.get("app-header").setAttribute("data-test-skedpal", "app-header");
elements.get("app-shell").setAttribute("data-test-skedpal", "app-shell");

function installDomStubs() {
  global.document = {
    documentElement: { clientWidth: 1400 },
    createElement: (tag) => new FakeElement(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: text }),
    getElementById: (id) => elements.get(id) || null,
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: () => {},
    removeEventListener: () => {}
  };
}

installDomStubs();
const { domRefs } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const { getCalendarRange } = await import("../src/ui/calendar-utils.js");
const { getSettings, saveSettings, saveCalendarCacheEntry } = await import("../src/data/db.js");
domRefs.calendarGrid = elements.get("calendar-grid");
domRefs.calendarTitle = elements.get("calendar-title");
domRefs.calendarPrevBtn = elements.get("calendar-prev");
domRefs.calendarNextBtn = elements.get("calendar-next");
domRefs.calendarRangePicker = elements.get("calendar-range-picker");
domRefs.tasksCalendarSplitWrap = elements.get("tasks-calendar-split");
domRefs.appHeader = elements.get("app-header");
domRefs.appShell = elements.get("app-shell");

const calendar = await import("../src/ui/calendar.js");
const {
  focusCalendarNow,
  focusCalendarEvent,
  renderCalendar,
  initCalendarView,
  cleanupCalendarView,
  releaseCalendarFrame,
  syncCalendarViewRuntime
} = calendar;
const { ensureExternalEvents } = await import("../src/ui/calendar-external.js");
const { updateCalendarPastEventStates } = await import("../src/ui/calendar-event-state.js");
const { buildCalendarRenderSignature } = await import("../src/ui/calendar-frame.js");
const {
  animateCalendarGridTransition,
  clearCalendarViewModeAnimation,
  getActiveCalendarViewMode,
  getCalendarViewStep,
  updateCalendarTitle
} = await import("../src/ui/calendar-view-ui.js");

function addRangeMenuElement(parent, tagName, testId) {
  const element = new FakeElement(tagName);
  element.setAttribute("data-test-skedpal", testId);
  return parent.appendChild(element);
}

function installRangeMenuStubs() {
  const trigger = domRefs.calendarRangePicker;
  trigger.children = [];
  addRangeMenuElement(trigger, "span", "calendar-range-label");
  addRangeMenuElement(trigger, "span", "calendar-range-caret");
  trigger.getBoundingClientRect = () => ({ bottom: 60, right: 1240 });
  const menu = new FakeElement("div");
  menu.hidePopover = () => menu._handlers.beforetoggle?.({ newState: "closed" });
  for (const mode of ["day", "three", "week", "month"]) {
    const button = addRangeMenuElement(menu, "button", `calendar-view-${mode}`);
    button.setAttribute("data-calendar-range", mode);
  }
  const toggle = addRangeMenuElement(menu, "button", "calendar-view-settings-toggle");
  addRangeMenuElement(toggle, "span", "calendar-view-settings-caret");
  const panel = addRangeMenuElement(menu, "div", "calendar-view-settings-panel");
  const weekends = addRangeMenuElement(panel, "input", "calendar-view-setting-weekends");
  weekends.setAttribute("data-calendar-view-setting", "showWeekends");
  return menu;
}

function selectRange(viewMode) {
  const menu = domRefs.calendarRangeMenu;
  const button = menu.querySelector(`[data-calendar-range="${viewMode}"]`);
  button.closest = () => button;
  menu._handlers.click({ target: button });
}

function withCalendarTimerStubs(run) {
  const originalWindow = globalThis.window;
  const originalSetInterval = globalThis.setInterval;
  const originalClearInterval = globalThis.clearInterval;
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const timeoutFns = [];

  globalThis.window = globalThis.window || globalThis;
  const windowHandlers = {};
  globalThis.window.addEventListener = (type, handler) => { windowHandlers[type] = handler; };
  globalThis.window.removeEventListener = (type) => { delete windowHandlers[type]; };
  globalThis.setInterval = () => 1;
  globalThis.clearInterval = () => {};
  globalThis.setTimeout = (handler) => {
    timeoutFns.push(handler);
    return timeoutFns.length;
  };
  globalThis.clearTimeout = () => {};
  globalThis.window.setInterval = globalThis.setInterval;
  globalThis.window.clearInterval = globalThis.clearInterval;
  globalThis.window.setTimeout = globalThis.setTimeout;
  globalThis.window.clearTimeout = globalThis.clearTimeout;

  try {
    run(timeoutFns, windowHandlers);
  } finally {
    cleanupCalendarView();
    globalThis.window = originalWindow;
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
}

function buildBufferedRange(range) {
  return {
    start: new Date(range.start.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
    end: new Date(range.end.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
    days: range.days
  };
}

function buildRangeKey(range, viewMode, calendarIds) {
  const idsKey = Array.isArray(calendarIds)
    ? calendarIds.filter(Boolean).sort().join(",") || "none"
    : "all";
  return `${CALENDAR_EVENTS_CACHE_PREFIX}${viewMode}:${range.start.toISOString()}_${range.end.toISOString()}_${idsKey}`;
}

describe("calendar view", () => {
  let originalRangeMenu;

  beforeEach(() => {
    installDomStubs();
    globalThis.window = globalThis.window || {};
    globalThis.window.location = globalThis.window.location || { href: "https://example.com/" };
    globalThis.window.history = globalThis.window.history || {
      replaceState: () => {},
      pushState: () => {}
    };
    globalThis.history = globalThis.window.history;
    globalThis.window.setTimeout = globalThis.setTimeout;
    globalThis.window.clearTimeout = globalThis.clearTimeout;
    globalThis.window.addEventListener = globalThis.window.addEventListener || (() => {});
    globalThis.window.removeEventListener = globalThis.window.removeEventListener || (() => {});
    domRefs.calendarGrid = elements.get("calendar-grid");
    domRefs.calendarTitle = elements.get("calendar-title");
    domRefs.calendarPrevBtn = elements.get("calendar-prev");
    domRefs.calendarNextBtn = elements.get("calendar-next");
    domRefs.calendarRangePicker = elements.get("calendar-range-picker");
    domRefs.tasksCalendarSplitWrap = elements.get("tasks-calendar-split");
    domRefs.appShell = elements.get("app-shell");
    domRefs.calendarGrid.children = [];
    domRefs.calendarGrid._handlers = {};
    domRefs.calendarGrid._classSet = new Set();
    delete domRefs.calendarGrid.dataset.viewTransitionDirection;
    delete domRefs.calendarGrid.dataset.calendarScrolling;
    domRefs.calendarGrid.querySelectorAll = FakeElement.prototype.querySelectorAll;
    domRefs.calendarGrid.querySelector = FakeElement.prototype.querySelector;
    domRefs.calendarRangePicker._handlers = {};
    domRefs.calendarPrevBtn._handlers = {};
    domRefs.calendarPrevBtn._classSet = new Set();
    domRefs.calendarNextBtn._handlers = {};
    domRefs.calendarNextBtn._classSet = new Set();
    domRefs.tasksCalendarSplitWrap.dataset.split = "false";
    domRefs.appHeader = elements.get("app-header");
    domRefs.appShell.dataset.activeView = "tasks";
    state.calendarAnchorDate = new Date(2026, 0, 6);
    state.calendarViewMode = "week";
    state.calendarViewAnimationTimeout = null;
    state.tasksTimeMapsCache = [];
    state.calendarExternalEvents = [];
    state.calendarExternalRangeKey = "";
    state.calendarExternalRange = null;
    state.calendarExternalPendingKey = "";
    state.calendarFocusTaskId = "";
    state.calendarFocusBehavior = "auto";
    state.calendarFocusClearTimer = null;
    cleanupCalendarView();
    originalRangeMenu = domRefs.calendarRangeMenu;
    domRefs.calendarRangeMenu = installRangeMenuStubs();
  });

  afterEach(() => {
    cleanupCalendarView();
    domRefs.calendarRangeMenu = originalRangeMenu;
  });

  it("opens the settings submenu and persists the selected calendar view options", async () => {
    const originalSettings = state.settingsCache;
    const storedSettings = await getSettings();
    const menu = domRefs.calendarRangeMenu;
    const toggle = menu.querySelector('[data-test-skedpal="calendar-view-settings-toggle"]');
    const panel = menu.querySelector('[data-test-skedpal="calendar-view-settings-panel"]');
    const weekends = panel.children[0];
    state.settingsCache = {};
    try {
      await initCalendarView("week");
      menu._handlers.beforetoggle({ newState: "open" });
      assert.strictEqual(panel.hidden, true);
      assert.strictEqual(weekends.checked, true);
      menu._handlers.click({ target: toggle });
      assert.strictEqual(panel.hidden, false);
      assert.strictEqual(toggle.attributes["aria-expanded"], "true");
      weekends.checked = false;
      menu._handlers.change({ target: weekends });
      await state.pendingSettingsSave;
      assert.strictEqual((await getSettings()).calendarViewSettings.showWeekends, false);
      assert.strictEqual(domRefs.calendarGrid.querySelectorAll('[data-test-skedpal="calendar-day-col"]').length, 5);
      assert.strictEqual(panel.hidden, false);
      menu._handlers.keydown({ key: "Escape", preventDefault() {} });
      assert.strictEqual(panel.hidden, true);
      assert.strictEqual(toggle.focused, true);
    } finally {
      cleanupCalendarView();
      state.settingsCache = originalSettings;
      await saveSettings(storedSettings);
    }
    assert.deepStrictEqual(menu._handlers, {});
  });

  it("tracks the full-calendar toolbar height through wrapping and layout changes", () => {
    const previousResizeObserver = globalThis.ResizeObserver;
    const previousToolbar = domRefs.calendarToolbar;
    const grid = domRefs.calendarGrid;
    const previousStyle = grid.style;
    const toolbar = new FakeElement("div");
    const styles = new Map();
    const property = "--calendar-toolbar-height";
    const callbacks = [];
    let disconnects = 0;
    toolbar._rectHeight = 56;
    domRefs.calendarToolbar = toolbar;
    grid.style = { setProperty: styles.set.bind(styles), removeProperty: styles.delete.bind(styles) };
    globalThis.ResizeObserver = class {
      constructor(callback) { this.callback = callback; }
      observe(target, options) {
        assert.strictEqual(target, toolbar);
        assert.deepStrictEqual(options, { box: "border-box" });
        callbacks.push(this.callback);
      }
      disconnect() { disconnects += 1; }
    };

    try {
      withCalendarTimerStubs(() => {
        domRefs.appShell.dataset.activeView = "calendar";
        initCalendarView();
        syncCalendarViewRuntime();
        assert.strictEqual(callbacks.length, 1);
        assert.strictEqual(styles.get(property), "56px");

        toolbar._rectHeight = 100.375;
        callbacks[0]();
        assert.strictEqual(styles.get(property), "100.375px");
        toolbar._rectHeight = 0;
        callbacks[0]();
        assert.strictEqual(styles.get(property), "100.375px");

        domRefs.appShell.dataset.activeView = "tasks";
        domRefs.tasksCalendarSplitWrap.dataset.split = "true";
        syncCalendarViewRuntime();
        assert.strictEqual(disconnects, 1);
        assert.strictEqual(styles.has(property), false);

        domRefs.appShell.dataset.activeView = "calendar";
        domRefs.tasksCalendarSplitWrap.dataset.split = "false";
        toolbar._rectHeight = 56;
        syncCalendarViewRuntime();
        assert.strictEqual(callbacks.length, 2);
        assert.strictEqual(styles.get(property), "56px");
      });
      assert.strictEqual(disconnects, 2);
      assert.strictEqual(styles.has(property), false);
    } finally {
      globalThis.ResizeObserver = previousResizeObserver;
      domRefs.calendarToolbar = previousToolbar;
      grid.style = previousStyle;
    }
  });

  it("returns false when no grid is available for focus", () => {
    domRefs.calendarGrid = null;
    assert.strictEqual(focusCalendarNow(), false);
  });

  it("returns false when no indicator exists", () => {
    const result = focusCalendarNow();
    assert.strictEqual(result, false);
  });

  it("scrolls to the now indicator from the top of the standalone calendar", () => {
    const indicator = new FakeElement("div");
    indicator.setAttribute("data-test-skedpal", "calendar-now-indicator");
    let scrollOptions;
    indicator.scrollIntoView = (options) => { scrollOptions = options; };
    domRefs.calendarGrid.appendChild(indicator);
    const result = focusCalendarNow();
    assert.strictEqual(result, true);
    assert.deepStrictEqual(scrollOptions, { block: "start", inline: "nearest", behavior: "auto" });
  });

  it("scrolls within the grid for split view with an offset", () => {
    domRefs.tasksCalendarSplitWrap.dataset.split = "true";
    const indicator = new FakeElement("div");
    indicator.setAttribute("data-test-skedpal", "calendar-now-indicator");
    indicator._rectTop = 400;
    domRefs.calendarGrid._rectTop = 100;
    domRefs.calendarGrid.scrollTop = 0;
    domRefs.calendarGrid.appendChild(indicator);
    const result = focusCalendarNow({ offsetPx: 20 });
    assert.strictEqual(result, true);
    assert.strictEqual(domRefs.calendarGrid.scrollTop, 280);
  });

  it("uses the app header height for split view offset", () => {
    domRefs.tasksCalendarSplitWrap.dataset.split = "true";
    domRefs.appHeader._rectHeight = 40;
    const indicator = new FakeElement("div");
    indicator.setAttribute("data-test-skedpal", "calendar-now-indicator");
    indicator._rectTop = 500;
    domRefs.calendarGrid._rectTop = 100;
    domRefs.calendarGrid.scrollTop = 10;
    domRefs.calendarGrid.appendChild(indicator);
    const result = focusCalendarNow();
    assert.strictEqual(result, true);
    assert.strictEqual(domRefs.calendarGrid.scrollTop, 354);
  });

  it("returns false when the indicator cannot scroll", () => {
    const indicator = new FakeElement("div");
    indicator.setAttribute("data-test-skedpal", "calendar-now-indicator");
    domRefs.calendarGrid.appendChild(indicator);
    const result = focusCalendarNow({ behavior: "auto", block: "center" });
    assert.strictEqual(result, false);
  });

  it("returns false when focusing without a task id", () => {
    assert.strictEqual(focusCalendarEvent(""), false);
  });

  it("returns false when no calendar grid exists", () => {
    domRefs.calendarGrid = null;
    assert.strictEqual(focusCalendarEvent("task-1"), false);
  });

  it("focuses a calendar event block when present", () => {
    const block = new FakeElement("div");
    block.setAttribute("data-event-task-id", "task-1");
    block.setAttribute("data-test-skedpal", "calendar-event-block");
    block.scrollIntoView = () => {};
    domRefs.calendarGrid.appendChild(block);
    const result = focusCalendarEvent("task-1", { behavior: "auto" });
    assert.strictEqual(result, true);
  });

  it("returns false when no calendar event block matches", () => {
    const result = focusCalendarEvent("missing-task", { behavior: "auto" });
    assert.strictEqual(result, false);
  });

  it("returns false when event blocks cannot scroll into view", () => {
    const block = new FakeElement("div");
    block.setAttribute("data-event-task-id", "task-2");
    block.setAttribute("data-test-skedpal", "calendar-event-block");
    domRefs.calendarGrid.appendChild(block);
    const result = focusCalendarEvent("task-2", { behavior: "auto" });
    assert.strictEqual(result, false);
  });

  it("renders an empty state when no events exist", async () => {
    await renderCalendar([]);
    const empty = domRefs.calendarGrid.querySelector('[data-test-skedpal="calendar-empty"]');
    assert.ok(empty);
  });

  it("renders the calendar frame synchronously before async hydration settles", async () => {
    state.calendarViewMode = "week";
    domRefs.appShell.dataset.activeView = "calendar";

    const renderPromise = renderCalendar([]);

    assert.ok(domRefs.calendarGrid.children.length > 0);
    assert.strictEqual(domRefs.calendarTitle.textContent.includes("2026"), true);
    assert.strictEqual(domRefs.calendarRangePicker.value, "week");

    await renderPromise;
  });

  it("skips rebuilding the calendar grid when hydration does not change the visible frame", async () => {
    state.calendarViewMode = "week";
    domRefs.appShell.dataset.activeView = "calendar";
    state.settingsCache = { ...state.settingsCache, googleCalendarIds: [] };
    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    const cacheKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );
    await saveCalendarCacheEntry({
      key: cacheKey,
      viewMode: state.calendarViewMode,
      calendarIdsKey: "none",
      range: {
        start: bufferedRange.start.toISOString(),
        end: bufferedRange.end.toISOString()
      },
      events: [],
      syncTokensByCalendar: {},
      updatedAt: new Date().toISOString()
    });
    state.calendarExternalRangeKey = "stale-key";
    state.calendarExternalRange = null;
    state.calendarExternalEvents = [];

    const renderPromise = renderCalendar([]);
    const initialChild = domRefs.calendarGrid.children[0];

    await renderPromise;

    assert.ok(initialChild);
    assert.strictEqual(domRefs.calendarGrid.children[0], initialChild);
  });

  it("reuses the split grid on a quick return after cleaning up its runtime", async () => {
    domRefs.tasksCalendarSplitWrap.dataset.split = "true";
    state.tasksCache = [];
    await initCalendarView("day");
    const first = domRefs.calendarGrid.children[0];
    assert.ok(first);

    cleanupCalendarView();
    await initCalendarView("day", { reuseSplitFrame: true });
    assert.strictEqual(domRefs.calendarGrid.children[0], first);

    domRefs.tasksCalendarSplitWrap.dataset.splitLayout = "true";
    releaseCalendarFrame();
    assert.strictEqual(domRefs.calendarGrid.children.length, 0);
    assert.strictEqual(domRefs.tasksCalendarSplitWrap.dataset.splitLayout, undefined);
    await initCalendarView("day", { reuseSplitFrame: true });
    assert.notStrictEqual(domRefs.calendarGrid.children[0], first);
    assert.ok(domRefs.calendarGrid.children[0]);
  });

  it("rebuilds the retained split grid for changed events or dates", async () => {
    domRefs.tasksCalendarSplitWrap.dataset.split = "true";
    state.tasksCache = [];
    await initCalendarView("day");
    const first = domRefs.calendarGrid.children[0];

    const start = new Date(2026, 0, 6, 10);
    const end = new Date(2026, 0, 6, 11);
    state.calendarExternalEvents = [{ id: "new-external", source: "external", title: "New event", start, end }];
    cleanupCalendarView();
    await initCalendarView("day", { reuseSplitFrame: true });
    const changedEventsFrame = domRefs.calendarGrid.children[0];
    assert.notStrictEqual(changedEventsFrame, first);
    assert.ok(domRefs.calendarGrid.querySelector('[data-test-skedpal="calendar-event"]'));

    state.calendarAnchorDate = new Date(2026, 0, 7);
    cleanupCalendarView();
    await initCalendarView("day", { reuseSplitFrame: true });
    assert.notStrictEqual(domRefs.calendarGrid.children[0], changedEventsFrame);
    assert.strictEqual(domRefs.calendarGrid.querySelector('[data-test-skedpal="calendar-event"]'), null);
  });

  it("builds a fallback render signature without a full range", () => {
    assert.strictEqual(buildCalendarRenderSignature("day", null, true), "day::split");
    assert.strictEqual(buildCalendarRenderSignature("", null, false), "week::full");
  });

  it("shows the current time in the hour gutter while keeping the line in today's timed column", async () => {
    state.calendarViewMode = "day";
    state.calendarAnchorDate = new Date();
    const dayStart = new Date(state.calendarAnchorDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    state.calendarExternalEvents = [
      {
        id: "ext-all-day",
        calendarId: "cal-1",
        title: "All-day event",
        start: dayStart,
        end: dayEnd,
        allDay: true,
        source: "external"
      }
    ];

    await renderCalendar([]);

    const indicator = domRefs.calendarGrid.querySelector(
      '[data-test-skedpal="calendar-now-indicator"]'
    );
    assert.ok(indicator);
    assert.strictEqual(indicator.parentElement?.className, "calendar-day-col");

    const [badge] = domRefs.calendarGrid.querySelectorAll('[data-test-skedpal="calendar-now-time"]');
    assert.strictEqual(badge.tagName, "TIME");
    assert.strictEqual(badge.parentElement?.className, "calendar-time-col");
    const time = new Date(badge.attributes.datetime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    assert.strictEqual(badge.textContent, time);
    assert.strictEqual(badge.attributes["aria-label"], `Current time ${time}`);

    await renderCalendar([]);
    assert.strictEqual(domRefs.calendarGrid.querySelectorAll('[data-test-skedpal="calendar-now-time"]').length, 1);
    state.calendarAnchorDate = dayEnd;
    await renderCalendar([]);
    assert.strictEqual(domRefs.calendarGrid.querySelector('[data-test-skedpal="calendar-now-time"]'), null);
    assert.strictEqual(domRefs.calendarGrid.querySelector('[data-test-skedpal="calendar-now-indicator"]'), null);
  });

  it("updates stale past event classes without rerendering the calendar", () => {
    const pastBlock = new FakeElement("div");
    pastBlock.setAttribute("data-test-skedpal", "calendar-event");
    pastBlock.dataset.eventEnd = "2026-01-06T08:00:00.000Z";
    const futureBlock = new FakeElement("div");
    futureBlock.setAttribute("data-test-skedpal", "calendar-event");
    futureBlock.dataset.eventEnd = "2026-01-06T10:00:00.000Z";
    futureBlock.classList.add("calendar-event--past");
    domRefs.calendarGrid.appendChild(pastBlock);
    domRefs.calendarGrid.appendChild(futureBlock);

    updateCalendarPastEventStates(new Date("2026-01-06T09:00:00.000Z"));

    assert.strictEqual(pastBlock.classList.contains("calendar-event--past"), true);
    assert.strictEqual(futureBlock.classList.contains("calendar-event--past"), false);
  });

  it("skips past event updates when inputs are not usable", () => {
    const block = new FakeElement("div");
    block.setAttribute("data-test-skedpal", "calendar-event");
    block.dataset.eventEnd = "2026-01-06T08:00:00.000Z";
    domRefs.calendarGrid.appendChild(block);

    updateCalendarPastEventStates("not a date");
    updateCalendarPastEventStates(new Date("2026-01-06T09:00:00.000Z"), null);

    assert.strictEqual(block.classList.contains("calendar-event--past"), false);
  });

  it("renders with a scheduled event and split view", async () => {
    domRefs.tasksCalendarSplitWrap.dataset.split = "true";
    const anchor = new Date(2026, 0, 10, 12, 0, 0, 0);
    state.calendarAnchorDate = new Date(anchor);
    const now = new Date(anchor);
    const task = {
      id: "task-3",
      title: "Scheduled",
      scheduledInstances: [
        { start: new Date(now.getTime() - 30 * 60000).toISOString(), end: now.toISOString() }
      ],
      scheduleStatus: "scheduled"
    };
    const overlapping = {
      id: "task-4",
      title: "Overlap",
      scheduledInstances: [
        { start: new Date(now.getTime() - 20 * 60000).toISOString(), end: now.toISOString() }
      ],
      scheduleStatus: "scheduled"
    };
    await renderCalendar([task, overlapping]);
    const empty = domRefs.calendarGrid.querySelector('[data-test-skedpal="calendar-empty"]');
    assert.strictEqual(Boolean(empty), false);
    const blocks = domRefs.calendarGrid.querySelectorAll('[data-test-skedpal="calendar-event"]');
    assert.ok(blocks.length >= 2);
  });

  it("applies focus state while rendering scheduled events", async () => {
    state.calendarViewMode = "day";
    state.calendarFocusTaskId = "task-focus";
    const anchor = new Date(2026, 0, 10, 12, 0, 0, 0);
    state.calendarAnchorDate = new Date(anchor);
    const task = {
      id: "task-focus",
      title: "Focused",
      scheduledInstances: [
        { start: new Date(anchor.getTime() - 30 * 60000).toISOString(), end: anchor.toISOString() }
      ],
      scheduleStatus: "scheduled"
    };

    await renderCalendar([task]);

    const blocks = domRefs.calendarGrid.querySelectorAll('[data-test-skedpal="calendar-event"]');
    assert.strictEqual(blocks.length > 0, true);
  });

  it("rerenders when external fetch signals updates", async () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    const originalChrome = globalThis.chrome;
    globalThis.chrome = {
      runtime: {
        sendMessage: (_payload, callback) => callback({ ok: false, error: "bad" })
      }
    };
    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    await ensureExternalEvents(range, state.calendarViewMode);
    assert.strictEqual(state.calendarExternalPendingKey, "");
    globalThis.chrome = originalChrome;
    console.warn = originalWarn;
  });

  it("animates the calendar grid when switching view modes", () => {
    withCalendarTimerStubs((timeoutFns) => {
      initCalendarView();
      selectRange("week");

      assert.strictEqual(domRefs.calendarGrid.classList.contains("calendar-grid--view-transition"), true);
      assert.strictEqual(domRefs.calendarGrid.dataset.viewTransitionDirection, "forward");
      assert.strictEqual(timeoutFns.length, 1);

      timeoutFns[0]();

      assert.strictEqual(domRefs.calendarGrid.classList.contains("calendar-grid--view-transition"), false);
      assert.strictEqual(domRefs.calendarGrid.dataset.viewTransitionDirection, undefined);
    });
  });

  it("animates the calendar grid when navigating to previous and next ranges", () => {
    withCalendarTimerStubs((timeoutFns) => {
      state.calendarViewMode = "week";
      initCalendarView();
      domRefs.calendarNextBtn._handlers.click();

      assert.strictEqual(domRefs.calendarGrid.dataset.viewTransitionDirection, "forward");
      assert.strictEqual(domRefs.calendarGrid.classList.contains("calendar-grid--view-transition"), true);

      timeoutFns.shift()();
      domRefs.calendarPrevBtn._handlers.click();

      assert.strictEqual(domRefs.calendarGrid.dataset.viewTransitionDirection, "backward");
      assert.strictEqual(domRefs.calendarGrid.classList.contains("calendar-grid--view-transition"), true);
    });
  });

  it("updates the anchor date through the wired navigation click handlers", () => {
    withCalendarTimerStubs(() => {
      state.calendarViewMode = "week";
      state.calendarAnchorDate = new Date(2026, 0, 6);
      initCalendarView();

      const initialTime = state.calendarAnchorDate.getTime();
      domRefs.calendarNextBtn._handlers.click();
      const afterNext = state.calendarAnchorDate.getTime();
      domRefs.calendarPrevBtn._handlers.click();
      const afterPrev = state.calendarAnchorDate.getTime();

      assert.strictEqual(afterNext > initialTime, true);
      assert.strictEqual(afterPrev, initialTime);
    });
  });

  it("covers calendar view helper branches", () => {
    assert.strictEqual(getCalendarViewStep("day"), 1);
    assert.strictEqual(getCalendarViewStep("three"), 3);
    assert.strictEqual(getCalendarViewStep("week"), 7);
    assert.strictEqual(getCalendarViewStep("month"), 7);
    state.calendarViewMode = "";
    assert.strictEqual(getActiveCalendarViewMode(false), "three");
    assert.strictEqual(getActiveCalendarViewMode(true), "day");
    domRefs.calendarTitle = null;
    updateCalendarTitle("day");
  });

  it("clears pending animation timers and respects split mode", () => {
    let clearedTimeoutId = null;
    const originalClearTimeout = globalThis.clearTimeout;
    globalThis.clearTimeout = (timeoutId) => {
      clearedTimeoutId = timeoutId;
    };

    state.calendarViewAnimationTimeout = 42;
    clearCalendarViewModeAnimation();
    assert.strictEqual(clearedTimeoutId, 42);
    assert.strictEqual(state.calendarViewAnimationTimeout, null);

    domRefs.calendarGrid.offsetWidth = 12;
    animateCalendarGridTransition("forward", true);
    assert.strictEqual(domRefs.calendarGrid.classList.contains("calendar-grid--view-transition"), false);

    globalThis.clearTimeout = originalClearTimeout;
  });

  it("skips calendar grid transitions when animations are disabled in settings", () => {
    const originalDocument = globalThis.document;
    const originalSetTimeout = globalThis.setTimeout;
    let didScheduleTimeout = false;

    globalThis.document = {
      ...originalDocument,
      documentElement: {
        dataset: { animationsEnabled: "false" }
      }
    };
    globalThis.setTimeout = () => {
      didScheduleTimeout = true;
      return 1;
    };

    try {
      animateCalendarGridTransition("forward", false);

      assert.strictEqual(domRefs.calendarGrid.classList.contains("calendar-grid--view-transition"), false);
      assert.strictEqual(domRefs.calendarGrid.dataset.viewTransitionDirection, undefined);
      assert.strictEqual(state.calendarViewAnimationTimeout, null);
      assert.strictEqual(didScheduleTimeout, false);
    } finally {
      globalThis.document = originalDocument;
      globalThis.setTimeout = originalSetTimeout;
    }
  });

  it("initializes the calendar view once", () => {
    const originalWindow = globalThis.window;
    const originalSetInterval = globalThis.setInterval;
    const originalClearInterval = globalThis.clearInterval;
    globalThis.window = globalThis.window || globalThis;
    globalThis.window.addEventListener = () => {};
    globalThis.window.removeEventListener = () => {};
    globalThis.setInterval = () => 1;
    globalThis.clearInterval = () => {};
    globalThis.window.setInterval = globalThis.setInterval;
    globalThis.window.clearInterval = globalThis.clearInterval;
    initCalendarView();
    initCalendarView();
    globalThis.window = originalWindow;
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
  });

  it("defaults standalone calendar to three-day view on init", () => {
    const originalWindow = globalThis.window;
    const originalSetInterval = globalThis.setInterval;
    const originalClearInterval = globalThis.clearInterval;
    globalThis.window = {
      location: { href: "https://example.com/?view=calendar&calendarView=week" },
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    globalThis.setInterval = () => 1;
    globalThis.clearInterval = () => {};
    globalThis.window.setInterval = globalThis.setInterval;
    globalThis.window.clearInterval = globalThis.clearInterval;
    domRefs.appShell.dataset.activeView = "calendar";
    state.calendarViewMode = "week";

    try {
      initCalendarView();
      assert.strictEqual(state.calendarViewMode, "three");
      assert.strictEqual(domRefs.calendarRangePicker.value, "three");
    } finally {
      cleanupCalendarView();
      globalThis.window = originalWindow;
      globalThis.setInterval = originalSetInterval;
      globalThis.clearInterval = originalClearInterval;
    }
  });

  it("tears down calendar runtime listeners when the view becomes hidden", () => {
    const originalWindow = globalThis.window;
    const originalSetInterval = globalThis.setInterval;
    const originalClearInterval = globalThis.clearInterval;
    const intervalIds = [];
    const clearedIds = [];

    globalThis.window = {
      location: { href: "https://example.com/?view=calendar&calendarView=week" },
      listeners: {},
      addEventListener(type, handler) {
        this.listeners[type] = handler;
      },
      removeEventListener(type, handler) {
        if (this.listeners[type] === handler) {
          delete this.listeners[type];
        }
      }
    };
    globalThis.setInterval = () => {
      const nextId = intervalIds.length + 1;
      intervalIds.push(nextId);
      return nextId;
    };
    globalThis.clearInterval = (intervalId) => {
      clearedIds.push(intervalId);
    };
    globalThis.window.setInterval = globalThis.setInterval;
    globalThis.window.clearInterval = globalThis.clearInterval;
    domRefs.appShell.dataset.activeView = "calendar";

    try {
      initCalendarView();

      assert.strictEqual(typeof globalThis.window.listeners.pointermove, "function");
      assert.strictEqual(intervalIds.length > 0, true);

      domRefs.appShell.dataset.activeView = "tasks";
      syncCalendarViewRuntime();

      assert.strictEqual(globalThis.window.listeners.pointermove, undefined);
      assert.strictEqual(globalThis.window.listeners.pointerup, undefined);
      assert.strictEqual(globalThis.window.listeners.pointercancel, undefined);
      assert.strictEqual(domRefs.calendarGrid._handlers.scroll, undefined);
      assert.strictEqual(clearedIds.length > 0, true);
    } finally {
      cleanupCalendarView();
      globalThis.window = originalWindow;
      globalThis.setInterval = originalSetInterval;
      globalThis.clearInterval = originalClearInterval;
    }
  });

  it("switches to month view through the range picker", () => {
    withCalendarTimerStubs(() => {
      initCalendarView();
      selectRange("month");

      assert.strictEqual(state.calendarViewMode, "month");
      assert.strictEqual(domRefs.calendarRangePicker.value, "month");
      assert.strictEqual(domRefs.calendarGrid.children[0].attributes["data-test-skedpal"], "calendar-month-weekdays");
      assert.strictEqual(domRefs.calendarGrid.children[1].attributes["data-test-skedpal"], "calendar-month-grid");
    });
  });

  it("focuses the current time after switching from month to day view", async () => {
    const originalWindow = globalThis.window;
    const originalSetInterval = globalThis.setInterval;
    const originalClearInterval = globalThis.clearInterval;
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    const originalScrollIntoView = FakeElement.prototype.scrollIntoView;
    const focusCalls = [];

    globalThis.window = {
      location: { href: "https://example.com/?view=calendar&calendarView=month" },
      history: { replaceState: () => {}, pushState: () => {} },
      addEventListener: () => {},
      removeEventListener: () => {},
      requestAnimationFrame: (callback) => {
        callback();
        return 1;
      }
    };
    globalThis.setInterval = () => 1;
    globalThis.clearInterval = () => {};
    globalThis.setTimeout = () => 1;
    globalThis.clearTimeout = () => {};
    globalThis.window.setInterval = globalThis.setInterval;
    globalThis.window.clearInterval = globalThis.clearInterval;
    globalThis.window.setTimeout = globalThis.setTimeout;
    globalThis.window.clearTimeout = globalThis.clearTimeout;
    FakeElement.prototype.scrollIntoView = function scrollIntoView(options) {
      if (this.attributes?.["data-test-skedpal"] === "calendar-now-indicator") {
        focusCalls.push(options);
      }
    };

    try {
      domRefs.appShell.dataset.activeView = "calendar";
      state.calendarAnchorDate = new Date();
      await initCalendarView();
      selectRange("month");
      focusCalls.length = 0;

      selectRange("day");
      await Promise.resolve();

      assert.strictEqual(state.calendarViewMode, "day");
      assert.strictEqual(focusCalls.length > 0, true);
      assert.deepStrictEqual(focusCalls[0], {
        block: "start",
        inline: "nearest",
        behavior: "auto"
      });
    } finally {
      cleanupCalendarView();
      globalThis.window = originalWindow;
      globalThis.setInterval = originalSetInterval;
      globalThis.clearInterval = originalClearInterval;
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
      if (originalScrollIntoView) {
        FakeElement.prototype.scrollIntoView = originalScrollIntoView;
      } else {
        delete FakeElement.prototype.scrollIntoView;
      }
    }
  });

  it("marks the full calendar grid while the viewport scrolls and clears it after idle", () => {
    domRefs.appShell.dataset.activeView = "calendar";

    withCalendarTimerStubs((timeoutFns, windowHandlers) => {
      initCalendarView();

      assert.strictEqual(typeof windowHandlers.scroll, "function");

      windowHandlers.scroll();

      assert.strictEqual(domRefs.calendarGrid.dataset.calendarScrolling, "true");
      assert.strictEqual(timeoutFns.length > 0, true);

      timeoutFns[timeoutFns.length - 1]();

      assert.strictEqual(domRefs.calendarGrid.dataset.calendarScrolling, undefined);

      windowHandlers.scroll();
      cleanupCalendarView();

      assert.strictEqual(windowHandlers.scroll, undefined);
      assert.strictEqual(domRefs.calendarGrid.dataset.calendarScrolling, undefined);

      domRefs.tasksCalendarSplitWrap.dataset.split = "true";
      initCalendarView();

      assert.strictEqual(typeof domRefs.calendarGrid._handlers.scroll, "function");

      domRefs.calendarGrid._handlers.scroll();

      assert.strictEqual(domRefs.calendarGrid.dataset.calendarScrolling, "true");
      cleanupCalendarView();
      assert.strictEqual(domRefs.calendarGrid._handlers.scroll, undefined);
    });
  });
});
