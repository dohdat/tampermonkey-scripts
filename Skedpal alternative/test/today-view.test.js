import assert from "assert";
import { describe, it, beforeEach } from "mocha";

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

  setAttribute(name, value) {
    this.attributes[name] = value;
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

const todayList = new FakeElement("div");

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    querySelectorAll: () => [],
    getElementById: (id) => (id === "today-list" ? todayList : null)
  };
}

installDomStubs();

const { domRefs } = await import("../src/ui/constants.js");
const {
  CALENDAR_EVENTS_CACHE_PREFIX,
  CALENDAR_EXTERNAL_BUFFER_HOURS,
  MS_PER_HOUR
} = await import("../src/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const {
  refreshTodayView,
  renderTodayView
} = await import("../src/ui/tasks/today-view.js");
const { removeExternalEventsCacheEntry } = await import("../src/ui/calendar-external.js");

function buildRangeKey(range, viewMode, calendarIds) {
  const idsKey = Array.isArray(calendarIds)
    ? calendarIds.filter(Boolean).sort().join(",") || "none"
    : "all";
  return `${CALENDAR_EVENTS_CACHE_PREFIX}${viewMode}:${range.start.toISOString()}_${range.end.toISOString()}_${idsKey}`;
}

describe("today view", () => {
  beforeEach(async () => {
    installDomStubs();
    domRefs.todayList = todayList;
    todayList.children = [];
    todayList.attributes = {};
    state.settingsCache = { ...state.settingsCache, sections: [], subsections: {} };
    state.calendarExternalEvents = [];
    state.calendarExternalRange = null;
    state.calendarExternalRangeKey = "";
    const baseRange = {
      start: new Date(2026, 0, 6, 0, 0, 0, 0),
      end: new Date(2026, 0, 6, 23, 59, 59, 999),
      days: 1
    };
    const bufferedRange = {
      start: new Date(baseRange.start.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      end: new Date(baseRange.end.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      days: 1
    };
    await removeExternalEventsCacheEntry(
      buildRangeKey(bufferedRange, "day", state.settingsCache.googleCalendarIds)
    );
  });

  it("renders tasks scheduled for today", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const tasks = [
      {
        id: "t1",
        title: "Today",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        scheduleStatus: "scheduled",
        scheduledInstances: [{ start: new Date(2026, 0, 6, 10, 0).toISOString() }]
      },
      {
        id: "t2",
        title: "Tomorrow",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        scheduleStatus: "scheduled",
        scheduledStart: new Date(2026, 0, 7, 10, 0).toISOString()
      }
    ];
    const timeMaps = [{ id: "tm-1", name: "Focus" }];

    renderTodayView(tasks, timeMaps, { now });

    const card = findByTestAttr(todayList, "task-card");
    assert.ok(card);
    assert.strictEqual(findByTestAttr(todayList, "today-empty"), null);
  });

  it("shows empty state when nothing is scheduled today", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const tasks = [];
    renderTodayView(tasks, [], { now });
    assert.ok(findByTestAttr(todayList, "today-empty"));
  });

  it("renders external events scheduled for today", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const dayStart = new Date(2026, 0, 6, 0, 0);
    const dayEnd = new Date(2026, 0, 6, 23, 59, 59, 999);
    const bufferedRange = {
      start: new Date(dayStart.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      end: new Date(dayEnd.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      days: 1
    };
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      "day",
      state.settingsCache.googleCalendarIds
    );
    state.calendarExternalEvents = [
      {
        id: "evt-1",
        calendarId: "cal-1",
        title: "Standup",
        link: "https://calendar.google.com/event?eid=evt-1",
        start: new Date(2026, 0, 6, 10, 0),
        end: new Date(2026, 0, 6, 10, 30),
        source: "external"
      }
    ];

    renderTodayView([], [], { now });

    assert.ok(findByTestAttr(todayList, "today-external-card"));
    assert.strictEqual(findByTestAttr(todayList, "today-empty"), null);
  });

  it("renders external events without links", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const dayStart = new Date(2026, 0, 6, 0, 0);
    const dayEnd = new Date(2026, 0, 6, 23, 59, 59, 999);
    const bufferedRange = {
      start: new Date(dayStart.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      end: new Date(dayEnd.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      days: 1
    };
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      "day",
      state.settingsCache.googleCalendarIds
    );
    state.calendarExternalEvents = [
      {
        id: "evt-2",
        calendarId: "cal-1",
        title: "Overnight",
        link: "",
        start: new Date(2026, 0, 5, 23, 0),
        end: new Date(2026, 0, 6, 1, 0),
        source: "external"
      }
    ];

    renderTodayView([], [], { now });

    assert.ok(findByTestAttr(todayList, "today-external-title"));
    assert.strictEqual(findByTestAttr(todayList, "today-external-title-link"), null);
  });

  it("uses scheduled start when no instance is in range", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const tasks = [
      {
        id: "t3",
        title: "Fallback",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        scheduleStatus: "scheduled",
        scheduledInstances: [{ start: new Date(2026, 0, 7, 10, 0).toISOString() }],
        scheduledStart: new Date(2026, 0, 6, 12, 0).toISOString()
      }
    ];

    renderTodayView(tasks, [{ id: "tm-1", name: "Focus" }], { now });

    assert.ok(findByTestAttr(todayList, "task-card"));
  });

  it("uses URLs in titles and strips UIDs for external events", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const dayStart = new Date(2026, 0, 6, 0, 0);
    const dayEnd = new Date(2026, 0, 6, 23, 59, 59, 999);
    const bufferedRange = {
      start: new Date(dayStart.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      end: new Date(dayEnd.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      days: 1
    };
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      "day",
      state.settingsCache.googleCalendarIds
    );
    state.calendarExternalEvents = [
      {
        id: "evt-3",
        calendarId: "cal-1",
        title: "Sync https://example.com #UID:abc",
        link: "",
        start: new Date(2026, 0, 6, 10, 0),
        end: new Date(2026, 0, 6, 10, 30),
        source: "external"
      }
    ];

    renderTodayView([], [], { now });

    const link = findByTestAttr(todayList, "today-external-title-link");
    assert.ok(link);
    assert.strictEqual(link.textContent, "Sync");
    assert.ok(findByTestAttr(todayList, "today-external-title-link-icon"));
  });

  it("applies external badge colors when provided", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const dayStart = new Date(2026, 0, 6, 0, 0);
    const dayEnd = new Date(2026, 0, 6, 23, 59, 59, 999);
    const bufferedRange = {
      start: new Date(dayStart.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      end: new Date(dayEnd.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      days: 1
    };
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      "day",
      state.settingsCache.googleCalendarIds
    );
    state.calendarExternalEvents = [
      {
        id: "evt-4",
        calendarId: "cal-2",
        title: "Color",
        link: "",
        colorHex: "#ff0000",
        start: new Date(2026, 0, 6, 14, 0),
        end: new Date(2026, 0, 6, 14, 30),
        source: "external"
      }
    ];

    renderTodayView([], [], { now });

    const badge = findByTestAttr(todayList, "today-external-badge");
    assert.ok(badge);
    assert.strictEqual(badge.style.borderColor, "#ff0000");
  });

  it("refreshes today view external events on demand", async () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const previousChrome = global.chrome;
    global.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_message, callback) => callback({ ok: true, events: [] })
      }
    };

    try {
      const updated = await refreshTodayView([], [], { now });
      assert.strictEqual(updated, true);
      assert.ok(state.calendarExternalRange);
    } finally {
      if (previousChrome === undefined) {
        delete global.chrome;
      } else {
        global.chrome = previousChrome;
      }
    }
  });

  it("returns false when external events cannot refresh", async () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const previousChrome = global.chrome;
    delete global.chrome;

    try {
      const updated = await refreshTodayView([], [], { now });
      assert.strictEqual(updated, false);
    } finally {
      if (previousChrome !== undefined) {
        global.chrome = previousChrome;
      }
    }
  });

  it("handles null task lists and missing list containers", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const originalList = domRefs.todayList;
    domRefs.todayList = null;
    assert.doesNotThrow(() => renderTodayView(null, [], { now }));
    domRefs.todayList = originalList;

    renderTodayView(null, [], { now });
    assert.ok(findByTestAttr(todayList, "today-empty"));
  });

  it("filters invalid scheduled instances and falls back to scheduled start", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const tasks = [
      {
        id: "t4",
        title: "Fallback",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        scheduleStatus: "scheduled",
        scheduledInstances: [{ start: "" }, {}],
        scheduledStart: new Date(2026, 0, 6, 12, 0).toISOString()
      }
    ];

    renderTodayView(tasks, [{ id: "tm-1", name: "Focus" }], { now });

    assert.ok(findByTestAttr(todayList, "task-card"));
  });

  it("renders nested tasks with computed depths", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const parentStart = new Date(2026, 0, 6, 9, 30).toISOString();
    const childStart = new Date(2026, 0, 6, 9, 0).toISOString();
    const tasks = [
      {
        id: "parent",
        title: "Parent",
        durationMin: 60,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        scheduleStatus: "scheduled",
        scheduledStart: parentStart
      },
      {
        id: "child",
        title: "Child",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        scheduleStatus: "scheduled",
        scheduledStart: childStart,
        subtaskParentId: "parent"
      }
    ];

    renderTodayView(tasks, [{ id: "tm-1", name: "Focus" }], { now });

    const cards = todayList.children.filter(
      (child) => child.attributes?.["data-test-skedpal"] === "task-card"
    );
    assert.strictEqual(cards.length, 2);
  });

  it("uses fallback titles and dataset defaults for external events", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const dayStart = new Date(2026, 0, 6, 0, 0);
    const dayEnd = new Date(2026, 0, 6, 23, 59, 59, 999);
    const bufferedRange = {
      start: new Date(dayStart.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      end: new Date(dayEnd.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
      days: 1
    };
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      "day",
      state.settingsCache.googleCalendarIds
    );
    state.calendarExternalEvents = [
      {
        title: "",
        link: "",
        start: new Date(2026, 0, 6, 22, 30),
        end: new Date(2026, 0, 7, 1, 0),
        source: "external"
      }
    ];

    renderTodayView([], [], { now });

    const card = findByTestAttr(todayList, "today-external-card");
    const title = findByTestAttr(todayList, "today-external-title");
    assert.ok(card);
    assert.strictEqual(card.dataset.eventId, "");
    assert.strictEqual(card.dataset.calendarId, "");
    assert.strictEqual(title.textContent, "(No title)");
  });

  it("honors expanded task details state", () => {
    const now = new Date(2026, 0, 6, 9, 0);
    const tasks = [
      {
        id: "t1",
        title: "Today",
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"],
        priority: 2,
        scheduleStatus: "scheduled",
        scheduledStart: new Date(2026, 0, 6, 10, 0).toISOString()
      }
    ];
    const timeMaps = [{ id: "tm-1", name: "Focus" }];

    renderTodayView(tasks, timeMaps, {
      now,
      expandedTaskDetails: new Set(["t1"])
    });

    assert.ok(findByTestAttr(todayList, "task-meta"));
  });
});
