import "fake-indexeddb/auto";
import assert from "assert";
import { describe, it, beforeEach } from "mocha";
import { handleCalendarOverflowToggle } from "../src/ui/calendar-overflow-content.js";
import { getDeletedCalendarEvents } from "../src/ui/calendar-deleted-events.js";

let state = null;
let getCalendarRange = null;
let buildHolidayDateRangeKeys = null;
let buildHolidayDateRangeUpdate = null;
let normalizeHolidayDates = null;
let renderCalendar = null;
let CALENDAR_EVENTS_CACHE_PREFIX = "";
let CALENDAR_EXTERNAL_BUFFER_HOURS = 0;
let MS_PER_HOUR = 0;

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.href = "";
    this.target = "";
    this.rel = "";
    this._innerHTML = "";
    this.style = {
      setProperty: (name, value) => {
        this.style[name] = value;
      }
    };
    this.classList = {
      add: (...names) => {
        const current = new Set(this.className.split(" ").filter(Boolean));
        names.forEach((name) => current.add(name));
        this.className = Array.from(current).join(" ");
      },
      remove: (...names) => {
        const current = new Set(this.className.split(" ").filter(Boolean));
        names.forEach((name) => current.delete(name));
        this.className = Array.from(current).join(" ");
      },
      toggle: (name, force) => {
        const current = new Set(this.className.split(" ").filter(Boolean));
        const shouldAdd = typeof force === "boolean" ? force : !current.has(name);
        if (shouldAdd) {
          current.add(name);
        } else {
          current.delete(name);
        }
        this.className = Array.from(current).join(" ");
      }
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

  prepend(child) {
    child.parentElement = this;
    this.children.unshift(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  querySelector() {
    return null;
  }

  querySelectorAll() {
    return [];
  }

  remove() {
    if (!this.parentElement) {return;}
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
  }

  get innerHTML() {
    return this._innerHTML;
  }

  get childElementCount() {
    return this.children.length;
  }

  set innerHTML(value) {
    this._innerHTML = value;
    this.children = [];
  }
}

function findByTestId(root, testId) {
  const matches = [];
  const visit = (node) => {
    if (node?.attributes?.["data-test-skedpal"] === testId) {
      matches.push(node);
    }
    (node?.children || []).forEach(visit);
  };
  visit(root);
  return matches;
}

async function installDomStubs() {
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    createTextNode: (textContent) => ({ textContent }),
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
    body: new FakeElement("body")
  };
  global.window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (callback) => setTimeout(callback, 0),
    cancelAnimationFrame: clearTimeout
  };
  global.Element = FakeElement;
  ({ state } = await import("../src/ui/state/page-state.js"));
  ({ getCalendarRange } = await import("../src/ui/calendar-utils.js"));
  ({
    CALENDAR_EVENTS_CACHE_PREFIX,
    CALENDAR_EXTERNAL_BUFFER_HOURS,
    MS_PER_HOUR
  } = await import("../src/constants.js"));
  const { domRefs } = await import("../src/ui/constants.js");
  ({ renderCalendar } = await import("../src/ui/calendar.js"));
  ({
    buildHolidayDateRangeKeys,
    buildHolidayDateRangeUpdate,
    normalizeHolidayDates
  } = await import("../src/ui/calendar-holidays.js"));
  domRefs.calendarGrid = new FakeElement("div");
  domRefs.calendarTitle = new FakeElement("h3");
  domRefs.calendarRangePicker = new FakeElement("select");
  return { domRefs, renderCalendar };
}

function buildRangeKey(range, viewMode, calendarIds) {
  const idsKey = Array.isArray(calendarIds)
    ? calendarIds.filter(Boolean).sort().join(",") || "none"
    : "all";
  return `${CALENDAR_EVENTS_CACHE_PREFIX}${viewMode}:${range.start.toISOString()}_${range.end.toISOString()}_${idsKey}`;
}

function buildBufferedRange(range) {
  return {
    start: new Date(range.start.getTime() - CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
    end: new Date(range.end.getTime() + CALENDAR_EXTERNAL_BUFFER_HOURS * MS_PER_HOUR),
    days: range.days
  };
}

describe("calendar render", () => {
  let testRefs = null;
  beforeEach(() => {
    return installDomStubs().then(({ domRefs, renderCalendar }) => {
      state.calendarViewMode = "day";
      state.calendarAnchorDate = new Date(2026, 0, 6, 0, 0, 0);
      state.settingsCache = { ...state.settingsCache, googleCalendarIds: [] };
      state.calendarExternalEvents = [];
      state.calendarExternalRangeKey = "";
      state.calendarExternalRange = null;
      domRefs.calendarToolbarTitleWrap = null;
      domRefs.calendarSplitHolidayToggle = null;
      testRefs = { domRefs, renderCalendar };
    });
  });

  it("aligns weekday columns, week numbers and all-day events when weekends are hidden", async () => {
    const { domRefs, renderCalendar } = testRefs;
    state.calendarViewMode = "week";
    const originalSettings = state.settingsCache;
    state.settingsCache = {
      ...originalSettings, calendarViewSettings: { showWeekends: false, showWeekNumbers: true }
    };
    state.calendarExternalEvents = [
      { id: "sun", calendarId: "cal", source: "external", title: "Sunday", allDay: true,
        start: new Date(2026, 0, 4), end: new Date(2026, 0, 5) },
      { id: "mon", calendarId: "cal", source: "external", title: "Monday", allDay: true,
        start: new Date(2026, 0, 5), end: new Date(2026, 0, 6) }
    ];
    try {
      await renderCalendar([]);
      const grid = domRefs.calendarGrid;
      assert.strictEqual(findByTestId(grid, "calendar-day-col").length, 5);
      assert.strictEqual(findByTestId(grid, "calendar-day-header").length, 5);
      assert.strictEqual(findByTestId(grid, "calendar-week-number")[0].textContent, "Week 2");
      const [event] = findByTestId(grid, "calendar-event");
      assert.strictEqual(findByTestId(grid, "calendar-event").length, 1);
      assert.strictEqual(event.style.gridColumn, "2 / 3");
      state.calendarViewMode = "month";
      await renderCalendar([]);
      assert.strictEqual(findByTestId(grid, "calendar-month-weekday").length, 5);
      assert.strictEqual(findByTestId(grid, "calendar-week-number").length, 6);
      assert.strictEqual(findByTestId(grid, "calendar-month-day").length, 30);
    } finally {
      state.settingsCache = originalSettings;
    }
  });

  it("renders only retained deleted events as read-only snapshots when enabled", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const originalSettings = state.settingsCache;
    const originalActivities = state.notificationActivityItems;
    const deletedEvent = {
      id: "event-1",
      calendarId: "cal",
      title: "Removed meeting",
      link: "https://example.com",
      start: new Date(2026, 0, 6, 9).toISOString(),
      end: new Date(2026, 0, 6, 10).toISOString()
    };
    const undoAction = { type: "external-calendar-delete", deleteKey: "cal:event-1", removed: { event: deletedEvent } };
    const activity = { createdAt: new Date().toISOString(), undoAction };
    const grid = domRefs.calendarGrid;
    try {
      state.settingsCache = { ...originalSettings, calendarViewSettings: { showDeletedEvents: false } };
      state.calendarExternalEvents = [{
        ...deletedEvent, source: "external", start: new Date(deletedEvent.start), end: new Date(deletedEvent.end)
      }];
      await renderCalendar([]);
      const [liveEvent] = findByTestId(grid, "calendar-event");
      state.calendarExternalEvents = [];
      state.notificationActivityItems = [activity];
      await renderCalendar([]);
      assert.strictEqual(findByTestId(grid, "calendar-event").length, 0);
      state.settingsCache.calendarViewSettings.showDeletedEvents = true;
      await renderCalendar([]);
      const [event] = findByTestId(grid, "calendar-event");
      assert.strictEqual(event.dataset.calendarDeleted, "true");
      assert.match(event.attributes["aria-label"], /Deleted event: Removed meeting/);
      assert.strictEqual(findByTestId(event, "calendar-event-resize-handle").length, 0);
      const [actions] = findByTestId(event, "calendar-event-title-actions");
      assert.strictEqual(actions.inert, true);
      assert.strictEqual(findByTestId(event, "calendar-event-title")[0].className,
        findByTestId(liveEvent, "calendar-event-title")[0].className);
      assert.strictEqual(findByTestId(event, "calendar-event-time")[0].textContent,
        findByTestId(liveEvent, "calendar-event-time")[0].textContent);
      assert.deepStrictEqual([event.style.top, event.style.height], [liveEvent.style.top, liveEvent.style.height]);
      state.notificationActivityItems = [{ ...activity, undoAction: null }];
      await renderCalendar([]);
      assert.strictEqual(findByTestId(grid, "calendar-event").length, 0);
      assert.deepStrictEqual(getDeletedCalendarEvents([activity], [deletedEvent]), []);
      assert.deepStrictEqual(getDeletedCalendarEvents([{ ...activity, createdAt: "2020-01-01" }], []), []);
      assert.deepStrictEqual(getDeletedCalendarEvents([{ ...activity, undoAction: { ...undoAction, locallyHidden: true } }], []), []);
      assert.strictEqual(getDeletedCalendarEvents([activity, activity], []).length, 1);
    } finally {
      state.settingsCache = originalSettings;
      state.notificationActivityItems = originalActivities;
    }
  });

  it("renders scheduled events with metadata", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 9, 0, 0);
    const end = new Date(2026, 0, 6, 10, 0, 0);
    const tasks = [
      {
        id: "task-1",
        title: "Focus block",
        link: "https://example.com",
        scheduleStatus: "scheduled",
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            timeMapId: "tm-1",
            occurrenceId: "occ-1"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-1", color: "#22c55e" }];
    state.settingsCache.taskBackgroundMode = "timemap";

    await renderCalendar(tasks);

    assert.ok(domRefs.calendarTitle.textContent.includes("2026"));
    assert.strictEqual(domRefs.calendarRangePicker.value, "day");
    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    assert.strictEqual(events[0].dataset.eventTaskId, "task-1");
    assert.strictEqual(events[0].dataset.eventOccurrenceId, "occ-1");
    assert.strictEqual(events[0].attributes["data-skedpal-tooltip"], "Focus block");
    assert.strictEqual(
      events[0].attributes["data-skedpal-tooltip-overflow-target"],
      '[data-test-skedpal="calendar-event-title"]'
    );
    assert.strictEqual(events[0].attributes.role, "button");
    assert.strictEqual(events[0].attributes.tabindex, "0");
    assert.strictEqual(events[0].attributes["aria-label"], "Focus block. 9:00 AM - 10:00 AM.");
    assert.strictEqual(events[0].attributes.title, undefined);
    assert.strictEqual(events[0].style["--calendar-event-accent-color"], "#22c55e");
    const resizeHandles = findByTestId(events[0], "calendar-event-resize-handle");
    assert.strictEqual(resizeHandles.length, 1);
    const titles = findByTestId(events[0], "calendar-event-title");
    assert.strictEqual(titles.length, 1);
    const linkText = findByTestId(events[0], "calendar-event-title-link-text");
    assert.strictEqual(linkText.length, 1);
    assert.strictEqual(linkText[0].textContent, "Focus block");
    const links = findByTestId(events[0], "calendar-event-title-link");
    assert.strictEqual(links.length, 1);
    assert.strictEqual(links[0].href, "https://example.com");
    assert.strictEqual(links[0].target, "_blank");
    assert.strictEqual(links[0].textContent, "");
    assert.strictEqual(links[0].attributes["data-skedpal-tooltip"], "Open in new tab");
    assert.strictEqual(links[0].attributes.title, undefined);
  });

  it("renders and clears the selected calendar pattern on an existing scheduled task", async () => {
    const { domRefs, renderCalendar } = testRefs;
    state.settingsCache.taskBackgroundMode = "timemap";
    state.tasksTimeMapsCache = [{ id: "travel-map", color: "#22c55e" }];
    const task = {
      id: "pattern-task",
      title: "Head to the office",
      scheduleStatus: "scheduled",
      scheduledInstances: [{
        start: new Date(2026, 0, 6, 9).toISOString(),
        end: new Date(2026, 0, 6, 10).toISOString(),
        timeMapId: "travel-map"
      }]
    };
    const getEvent = () => findByTestId(domRefs.calendarGrid, "calendar-event")[0];

    await renderCalendar([task]);
    assert.strictEqual(getEvent().dataset.calendarPattern, undefined);

    const patternedTask = { ...task, calendarPattern: "travelling" };
    await renderCalendar([patternedTask]);
    const event = getEvent();
    assert.strictEqual(event.dataset.calendarPattern, "travelling");
    assert.match(event.style.backgroundColor, /#22c55e/);
    assert.strictEqual(event.style["--calendar-pattern-base-fill"], event.style.backgroundColor);
    const [pattern] = findByTestId(event, "calendar-event-pattern");
    assert.strictEqual(pattern.attributes["aria-hidden"], "true");
    const readMotifLayout = (card) => findByTestId(card, "calendar-event-pattern-motif").map(({ style }) => ({
      scale: Number(style["--calendar-pattern-motif-scale"]),
      offset: Number(style["--calendar-pattern-motif-offset"]),
      position: style["--calendar-pattern-sprite-position"]
    }));
    const baseLayout = readMotifLayout(event);
    assert.strictEqual(baseLayout.length, 6);
    const tallTask = {
      ...patternedTask,
      scheduledInstances: [{
        ...task.scheduledInstances[0],
        end: new Date(2026, 0, 6, 14).toISOString()
      }]
    };
    await renderCalendar([tallTask]);
    const tallEvent = getEvent();
    const layout = readMotifLayout(tallEvent);
    assert.strictEqual(layout.length, 24);
    assert.deepStrictEqual(layout.slice(0, 6), baseLayout);
    assert.ok(new Set(layout.map(({ scale }) => scale)).size > 1);
    assert.ok(layout.some(({ offset }) => offset < 0));
    assert.ok(layout.some(({ offset }) => offset > 0));
    assert.strictEqual(new Set(layout.map(({ position }) => position)).size, 3);
    const extraMotifs = findByTestId(tallEvent, "calendar-event-pattern-motif")
      .filter(({ className }) => className.includes("calendar-event-pattern-motif--extra"));
    const tierCounts = { tall: 3, "very-tall": 3, long: 6, "very-long": 6 };
    for (const [tier, count] of Object.entries(tierCounts)) {
      assert.strictEqual(extraMotifs.filter(({ attributes }) => attributes["data-calendar-pattern-extra-tier"] === tier).length, count);
    }
    const nearbySlots = [1, 3, 5, 0, 2, 4];
    extraMotifs.forEach(({ style }) => {
      const inlineFraction = Number(style["--calendar-pattern-motif-inline-fraction"]);
      assert.ok(inlineFraction > 0 && inlineFraction < 1);
    });
    nearbySlots.forEach((slot, index) => {
      const [opposite, firstInner, secondInner] = extraMotifs.slice(index * 3, index * 3 + 3)
        .map(({ style }) => Number(style["--calendar-pattern-motif-offset"]));
      const original = layout[slot].offset;
      const firstProgress = (firstInner - original) / (opposite - original);
      const secondProgress = (secondInner - original) / (opposite - original);
      assert.ok(original * opposite < 0);
      assert.ok(firstProgress > 0 && firstProgress < secondProgress && secondProgress < 1);
    });

    const { expandCalendarEventPatternForResize } = await import("../src/ui/calendar-event-pattern.js");
    event.querySelector = (selector) => selector === '[data-test-skedpal="calendar-event-pattern"]' ? pattern : null;
    expandCalendarEventPatternForResize(event, 120, 16);
    assert.deepStrictEqual(readMotifLayout(event), baseLayout);
    expandCalendarEventPatternForResize(event, 150, 16);
    expandCalendarEventPatternForResize(event, 160, 16);
    assert.deepStrictEqual(readMotifLayout(event), layout);

    const { buildAllDayEventBlock } = await import("../src/ui/calendar-render.js");
    const allDayEvent = buildAllDayEventBlock({
      taskId: task.id,
      title: task.title,
      calendarPattern: "travelling",
      allDay: true,
      start: new Date(task.scheduledInstances[0].start),
      end: new Date(tallTask.scheduledInstances[0].end)
    }, new Map());
    assert.deepStrictEqual(readMotifLayout(allDayEvent), baseLayout);

    state.calendarViewMode = "month";
    await renderCalendar([tallTask]);
    const [monthEvent] = findByTestId(domRefs.calendarGrid, "calendar-month-event");
    assert.strictEqual(monthEvent.dataset.calendarPattern, "travelling");
    assert.deepStrictEqual(readMotifLayout(monthEvent), baseLayout);

    for (const calendarPattern of ["church", "cleaning", "shopping", "meeting-prep"]) {
      await renderCalendar([{ ...patternedTask, calendarPattern }]);
      const [patternedMonthEvent] = findByTestId(domRefs.calendarGrid, "calendar-month-event");
      assert.strictEqual(patternedMonthEvent.dataset.calendarPattern, calendarPattern);
      assert.strictEqual(readMotifLayout(patternedMonthEvent).length, baseLayout.length);
    }

    await renderCalendar([{ ...patternedTask, calendarPattern: "important" }]);
    const [importantMonthEvent] = findByTestId(domRefs.calendarGrid, "calendar-month-event");
    assert.strictEqual(importantMonthEvent.dataset.calendarPattern, "important");
    assert.deepStrictEqual(readMotifLayout(importantMonthEvent), []);

    await renderCalendar([{ ...patternedTask, calendarPattern: "" }]);
    const [clearedMonthEvent] = findByTestId(domRefs.calendarGrid, "calendar-month-event");
    assert.strictEqual(clearedMonthEvent.dataset.calendarPattern, undefined);
    assert.deepStrictEqual(findByTestId(clearedMonthEvent, "calendar-event-pattern"), []);
  });

  it("uses the earlier Shopping breakpoint and accounts for the root font size", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const task = {
      id: "shopping-task",
      title: "Groceries",
      scheduleStatus: "scheduled",
      calendarPattern: "shopping",
      scheduledInstances: [{
        start: new Date(2026, 0, 6, 9).toISOString(),
        end: new Date(2026, 0, 6, 10).toISOString()
      }]
    };
    const countMotifs = () => findByTestId(domRefs.calendarGrid, "calendar-event-pattern-motif").length;
    await renderCalendar([task]);
    assert.strictEqual(countMotifs(), 24);

    global.document.defaultView = { getComputedStyle: () => ({ fontSize: "20px" }) };
    const resizedFontTask = { ...task, title: "Food shopping" };
    await renderCalendar([resizedFontTask]);
    assert.strictEqual(countMotifs(), 6);
  });

  it("tracks the calendar pattern scale without repeatedly reading computed style", async () => {
    const { trackCalendarPatternRemSize, getCalendarPatternRemSize } = await import("../src/ui/calendar-event-pattern.js");
    let reads = 0;
    let notify;
    let watched;
    let disconnected = false;
    document.defaultView = {
      getComputedStyle() {
        reads += 1;
        return { fontSize: "18px" };
      },
      ResizeObserver: class {
        constructor(callback) { notify = callback; }
        observe(element) { watched = element; }
        disconnect() { disconnected = true; }
      }
    };
    const cleanup = trackCalendarPatternRemSize();
    try {
      assert.strictEqual(getCalendarPatternRemSize(), 18);
      assert.strictEqual(getCalendarPatternRemSize(), 18);
      watched.isConnected = true;
      notify([{ contentRect: { width: 20 } }]);
      assert.strictEqual(getCalendarPatternRemSize(), 20);
      assert.strictEqual(reads, 1);
    } finally {
      cleanup();
    }
    assert.strictEqual(disconnected, true);
    assert.strictEqual(document.body.children.includes(watched), false);
  });

  it("keeps the browser's localized labels when reusing the event time formatter", async () => {
    const { formatCompactEventTimeRange, formatEventStartTime, formatEventTimeRange } = await import("../src/ui/calendar-event-formatting.js");
    const start = new Date(2026, 0, 6, 9, 15);
    const end = new Date(2026, 0, 6, 14, 5);
    const nativeLabel = (date) => date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    assert.strictEqual(formatEventStartTime(start), nativeLabel(start));
    assert.strictEqual(formatEventStartTime(new Date(NaN)), nativeLabel(new Date(NaN)));
    assert.strictEqual(formatEventTimeRange(start, end), `${nativeLabel(start)} - ${nativeLabel(end)}`);
    const tomorrow = new Date(2026, 0, 7, 1, 30);
    assert.strictEqual(formatCompactEventTimeRange(start, tomorrow), formatEventTimeRange(start, tomorrow));
  });

  it("uses an inline start time for task cards shorter than 30 minutes", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 9, 0, 0);
    const end = new Date(2026, 0, 6, 9, 15, 0);
    const longStart = new Date(2026, 0, 6, 10, 0, 0);
    const longEnd = new Date(2026, 0, 6, 10, 30, 0);
    const tasks = [{
      id: "task-short",
      title: "Short task",
      link: "[Notebook](https://notebook.example)\nideas.example/podcast",
      scheduleStatus: "scheduled",
      scheduledInstances: [{
        start: start.toISOString(),
        end: end.toISOString(),
        timeMapId: "tm-short",
        occurrenceId: "occ-short"
      }]
    }, {
      id: "task-long",
      title: "Long task",
      scheduleStatus: "scheduled",
      scheduledInstances: [{
        start: longStart.toISOString(),
        end: longEnd.toISOString(),
        timeMapId: "tm-short",
        occurrenceId: "occ-long"
      }]
    }];
    state.tasksTimeMapsCache = [{ id: "tm-short", color: "#22c55e" }];

    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.equal(Number(domRefs.calendarGrid.style["--calendar-visible-day-count"]), findByTestId(domRefs.calendarGrid, "calendar-day-col").length);
    const rows = findByTestId(events[0], "calendar-event-task-row");
    const title = findByTestId(events[0], "calendar-event-title")[0];
    const time = findByTestId(events[0], "calendar-event-time")[0];
    const longRows = findByTestId(events[1], "calendar-event-task-row");
    const longTitle = findByTestId(events[1], "calendar-event-title")[0];
    const longTime = findByTestId(events[1], "calendar-event-time")[0];
    assert.ok(events[0].className.includes("calendar-event--inline-task"));
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].children[0], title);
    assert.strictEqual(rows[0].children[1], time);
    assert.strictEqual(time.textContent, "9:00 AM");
    const links = findByTestId(title, "calendar-event-title-link");
    assert.deepStrictEqual(links.map((link) => link.href), ["https://notebook.example/"]);
    const linkLabels = ["Open all task links"];
    assert.deepStrictEqual(links.map((link) => link.attributes["aria-label"]), linkLabels);
    assert.deepStrictEqual(links.map((link) => link.attributes["data-skedpal-tooltip"]), linkLabels);
    const [titleText] = findByTestId(title, "calendar-event-title-link-text");
    assert.strictEqual(titleText.tagName, "SPAN");
    assert.strictEqual(titleText.attributes["data-task-link-group"], undefined);
    assert.ok(links.every((link) => link.target === "_blank" && link.rel === "noopener noreferrer"));
    assert.strictEqual(longRows.length, 0);
    assert.strictEqual(longTitle.parentElement, events[1]);
    assert.strictEqual(longTime.parentElement, events[1]);
    assert.strictEqual(longTime.textContent, "10:00–10:30 AM");
  });

  it("renders holiday toggle state in the day header", async () => {
    const { domRefs, renderCalendar } = testRefs;
    state.settingsCache = {
      ...state.settingsCache,
      holidayDates: ["2026-01-06"]
    };

    await renderCalendar([]);

    const headers = findByTestId(domRefs.calendarGrid, "calendar-day-header");
    const toggles = findByTestId(domRefs.calendarGrid, "calendar-holiday-toggle");
    assert.strictEqual(headers.length, 1);
    assert.strictEqual(toggles.length, 1);
    assert.ok(headers[0].className.includes("calendar-day-header--holiday"));
    assert.strictEqual(headers[0].attributes["aria-label"], "Tue, Jan 6, holiday");
    const headerTexts = findByTestId(domRefs.calendarGrid, "calendar-day-header-text");
    assert.strictEqual(headerTexts[0].textContent, "🌴 Tue 6 · Holiday");
    assert.ok(headerTexts[0].className.includes("calendar-day-header__text--holiday"));
    assert.strictEqual(toggles[0].dataset.holidayRangeTrigger, "2026-01-06");
    assert.strictEqual(toggles[0].attributes["aria-pressed"], "true");
    assert.strictEqual(toggles[0].attributes["data-skedpal-tooltip"], "Holiday options");
  });

  it("renders the same holiday control in the split calendar toolbar", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const titleWrap = new FakeElement("div");
    titleWrap.appendChild(domRefs.calendarTitle);
    domRefs.calendarToolbarTitleWrap = titleWrap;
    domRefs.calendarSplitHolidayToggle = null;
    state.settingsCache = {
      ...state.settingsCache,
      holidayDates: ["2026-01-06"]
    };
    state.tasksCalendarSplit = true;

    await renderCalendar([]);

    const toggles = findByTestId(titleWrap, "calendar-split-holiday-toggle");
    assert.strictEqual(toggles.length, 1);
    assert.strictEqual(toggles[0].dataset.holidayRangeTrigger, "2026-01-06");
    assert.strictEqual(toggles[0].attributes["aria-pressed"], "true");
    assert.strictEqual(toggles[0].attributes["data-skedpal-tooltip"], "Holiday options");
    assert.ok(toggles[0].className.includes("calendar-split-holiday-toggle--active"));

    await renderCalendar([]);
    assert.strictEqual(findByTestId(titleWrap, "calendar-split-holiday-toggle").length, 1);

    state.settingsCache = { ...state.settingsCache, holidayDates: [] };
    await renderCalendar([]);
    assert.strictEqual(toggles[0].attributes["aria-pressed"], "false");
    assert.strictEqual(toggles[0].className.includes("calendar-split-holiday-toggle--active"), false);
  });

  it("marks a single holiday when the range dates match", () => {
    assert.deepStrictEqual(
      normalizeHolidayDates(["2026-01-06", "bad", "", null]),
      ["2026-01-06"]
    );
    assert.deepStrictEqual(
      buildHolidayDateRangeUpdate({ holidayDates: ["2026-01-06"] }, "2026-01-07", "2026-01-07").holidayDates,
      ["2026-01-06", "2026-01-07"]
    );
    assert.deepStrictEqual(
      buildHolidayDateRangeUpdate({ holidayDates: ["2026-01-06"] }, "2026-01-06", "2026-01-06").holidayDates,
      ["2026-01-06"]
    );
  });

  it("builds holiday date range updates", () => {
    assert.deepStrictEqual(
      buildHolidayDateRangeKeys("2026-01-09", "2026-01-06"),
      ["2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"]
    );
    assert.deepStrictEqual(
      buildHolidayDateRangeKeys("2026-01-09", "2026-01-12", { weekdaysOnly: true }),
      ["2026-01-09", "2026-01-12"]
    );
    assert.deepStrictEqual(
      buildHolidayDateRangeUpdate(
        { holidayDates: ["2026-01-06", "2026-01-10"] },
        "2026-01-07",
        "2026-01-09",
        { action: "mark" }
      ).holidayDates,
      ["2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-10"]
    );
    assert.deepStrictEqual(
      buildHolidayDateRangeUpdate(
        { holidayDates: ["2026-01-06", "2026-01-07", "2026-01-08"] },
        "2026-01-07",
        "2026-01-08",
        { action: "unmark" }
      ).holidayDates,
      ["2026-01-06"]
    );
  });

  it("renders a notes icon for task events that have notes", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 9, 0, 0);
    const end = new Date(2026, 0, 6, 10, 0, 0);
    const tasks = [
      {
        id: "task-notes",
        title: "Prep brief",
        notes: "<p>Bring agenda</p>",
        scheduleStatus: "scheduled",
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            timeMapId: "tm-1",
            occurrenceId: "occ-notes"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-1", color: "#22c55e" }];
    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const noteIcons = findByTestId(events[0], "calendar-event-notes-icon");
    assert.strictEqual(noteIcons.length, 1);
    assert.strictEqual(noteIcons[0].attributes["data-skedpal-tooltip"], "Task has notes");
  });

  it("renders due reminder badges for scheduled task events", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const start = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      9,
      0,
      0
    );
    const end = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      10,
      0,
      0
    );
    state.calendarAnchorDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      0,
      0,
      0
    );
    const tasks = [
      {
        id: "task-due-calendar",
        title: "Due task",
        deadline: tomorrow.toISOString(),
        scheduleStatus: "scheduled",
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            timeMapId: "tm-1",
            occurrenceId: "occ-due-calendar"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-1", color: "#22c55e" }];

    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const dueBadges = findByTestId(events[0], "calendar-event-due-reminder");
    assert.strictEqual(dueBadges.length, 1);
    assert.strictEqual(dueBadges[0].attributes["data-skedpal-tooltip"], "Due tomorrow");
    const timeLabels = findByTestId(events[0], "calendar-event-time");
    assert.strictEqual(timeLabels.length, 1);
    assert.strictEqual(dueBadges[0].parentElement, timeLabels[0]);
    const dueLabels = findByTestId(events[0], "calendar-event-due-reminder-label");
    assert.strictEqual(dueLabels.length, 1);
    assert.strictEqual(dueLabels[0].textContent, "Due tomorrow");
  });

  it("renders a modified TimeMap icon for task events with an override", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 9, 0, 0);
    const end = new Date(2026, 0, 6, 10, 0, 0);
    const tasks = [
      {
        id: "task-modified-timemap",
        title: "Custom availability",
        link: "https://default.example",
        openAllLinks: false,
        scheduleStatus: "scheduled",
        timeMapOverrides: {
          "tm-1": { rules: [{
            day: 2, startTime: "09:00", endTime: "10:00", titleOverride: "Custom hours",
            linkOverride: "[Custom](https://custom.example)\nhttps://second.example"
          }] }
        },
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            timeMapId: "tm-1",
            occurrenceId: "occ-modified-timemap"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-1", color: "#22c55e" }];

    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const modifiedIcons = findByTestId(events[0], "calendar-event-modified-timemap-icon");
    const titleOverrideIcons = findByTestId(events[0], "calendar-event-title-override-icon");
    const statusWrap = findByTestId(events[0], "calendar-event-status-wrap");
    const titleMain = findByTestId(events[0], "calendar-event-title-main");
    assert.strictEqual(modifiedIcons.length, 1);
    assert.strictEqual(modifiedIcons[0].className, "custom-timemap-indicator");
    assert.strictEqual(titleOverrideIcons.length, 1);
    assert.strictEqual(
      titleOverrideIcons[0].attributes["data-skedpal-tooltip"],
      "This task uses a custom calendar title."
    );
    assert.strictEqual(statusWrap.length, 0);
    assert.strictEqual(titleMain.length, 1);
    assert.strictEqual(titleMain[0].children[1], modifiedIcons[0]);
    assert.deepStrictEqual(findByTestId(events[0], "calendar-event-title-link").map((link) => link.href), [
      "https://custom.example", "https://second.example"
    ]);
    assert.strictEqual(
      modifiedIcons[0].attributes["data-skedpal-tooltip"],
      "This task uses a custom TimeMap"
    );
  });

  it("renders a hover-only complete control for task events", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 11, 0, 0);
    const end = new Date(2026, 0, 6, 12, 0, 0);
    const tasks = [
      {
        id: "task-complete",
        title: "Finish report",
        scheduleStatus: "scheduled",
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            timeMapId: "tm-quick"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-quick", color: "#22c55e" }];

    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const completes = findByTestId(events[0], "calendar-event-complete");
    assert.strictEqual(completes.length, 1);
    assert.strictEqual(completes[0].dataset.calendarEventCompletionBlocked, undefined);
    assert.strictEqual(completes[0].attributes["data-skedpal-tooltip"], "Mark completed");
    assert.strictEqual(completes[0].attributes.title, undefined);
    const defaultIcons = findByTestId(events[0], "calendar-event-complete-icon-default");
    const hoverIcons = findByTestId(events[0], "calendar-event-complete-icon-hover");
    assert.strictEqual(defaultIcons.length, 1);
    assert.strictEqual(hoverIcons.length, 1);
    assert.ok(defaultIcons[0].className.includes("calendar-event-complete__icon--default"));
    assert.ok(hoverIcons[0].className.includes("calendar-event-complete__icon--hover"));
    assert.match(hoverIcons[0].innerHTML, /<circle\b/);
    assert.ok(events[0].className.includes("calendar-event--task"));
  });

  it("renders a checklist opener when unchecked items block quick completion", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 11, 0, 0);
    const end = new Date(2026, 0, 6, 12, 0, 0);
    const tasks = [{
      id: "task-incomplete-checklist",
      title: "Finish report",
      notes: "[ ] Gather data",
      scheduleStatus: "scheduled",
      scheduledInstances: [{ start: start.toISOString(), end: end.toISOString(), timeMapId: "tm-quick" }]
    }];
    state.tasksTimeMapsCache = [{ id: "tm-quick", color: "#22c55e" }];

    await renderCalendar(tasks);

    const complete = findByTestId(domRefs.calendarGrid, "calendar-event-complete")[0];
    const indicator = findByTestId(domRefs.calendarGrid, "calendar-event-checklist")[0];
    assert.strictEqual(indicator.attributes["data-checklist-status"], "open");
    assert.strictEqual(findByTestId(indicator, "calendar-event-checklist-count")[0].textContent, "0");
    assert.strictEqual(findByTestId(indicator, "calendar-event-checklist-total")[0].textContent, "/1");
    assert.match(findByTestId(domRefs.calendarGrid, "calendar-event")[0].attributes["aria-label"], /Checklist: 0 of 1 checked/u);
    assert.strictEqual(findByTestId(domRefs.calendarGrid, "task-checklist-title-suffix").length, 0);
    assert.strictEqual(findByTestId(domRefs.calendarGrid, "calendar-event-notes-icon").length, 0);
    assert.ok(!complete.disabled);
    assert.strictEqual(complete.dataset.calendarEventCompletionBlocked, "true");
    assert.strictEqual(complete.attributes["aria-haspopup"], "dialog");
    assert.match(complete.attributes["aria-label"], /^Open checklist for Finish report\b/u);
    assert.strictEqual(complete.attributes["data-skedpal-tooltip"], "Complete every checklist item first");
    const hoverIcon = findByTestId(complete, "calendar-event-complete-icon-hover")[0];
    assert.match(hoverIcon.innerHTML, /data-test-skedpal="checkbox-blocked-icon"/);
    assert.match(hoverIcon.innerHTML, /<circle\b[^>]*><\/circle><path d="M5 15L15 5"/);

    await renderCalendar([{ ...tasks[0], notes: "[ ] Gather data\n\nBring the draft." }]);
    assert.strictEqual(findByTestId(domRefs.calendarGrid, "calendar-event-checklist").length, 1);
    assert.strictEqual(findByTestId(domRefs.calendarGrid, "calendar-event-notes-icon").length, 1);
  });

  it("links same-day schedule group events with card-edge connectors", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const tasks = [
      {
        id: "task-grouped-a",
        title: "Pay parents",
        scheduleStatus: "scheduled",
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        scheduleGroupMode: "same-day",
        scheduledInstances: [
          {
            start: new Date(2026, 0, 6, 11, 0, 0).toISOString(),
            end: new Date(2026, 0, 6, 11, 30, 0).toISOString(),
            timeMapId: "tm-quick"
          }
        ]
      },
      {
        id: "task-grouped-b",
        title: "Get a haircut",
        scheduleStatus: "scheduled",
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        scheduleGroupMode: "same-day",
        scheduledInstances: [
          {
            start: new Date(2026, 0, 6, 11, 30, 0).toISOString(),
            end: new Date(2026, 0, 6, 12, 30, 0).toISOString(),
            timeMapId: "tm-quick"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-quick", color: "#22c55e" }];
    state.calendarExternalEvents = [
      {
        id: "ext-overlap",
        calendarId: "cal-overlap",
        title: "Long calendar block",
        start: new Date(2026, 0, 6, 10, 0, 0),
        end: new Date(2026, 0, 6, 13, 0, 0),
        source: "external"
      }
    ];
    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );

    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 3);
    const groupedEvents = events.filter((event) => event.dataset.eventScheduleGroupId === "parents-errands");
    assert.strictEqual(groupedEvents.length, 2);
    assert.ok(groupedEvents[0].className.includes("calendar-event--grouped"));
    assert.ok(groupedEvents[1].className.includes("calendar-event--grouped"));
    assert.strictEqual(groupedEvents[0].dataset.eventScheduleGroupId, "parents-errands");
    assert.strictEqual(groupedEvents[0].dataset.eventScheduleGroupName, "Parents errands");
    const rails = findByTestId(domRefs.calendarGrid, "calendar-schedule-group-rail");
    assert.strictEqual(rails.length, 1);
    assert.strictEqual(rails[0].parentElement, findByTestId(domRefs.calendarGrid, "calendar-day-col")[0]);
    assert.strictEqual(rails[0].style.top, "1320px");
    assert.strictEqual(rails[0].style.height, "180px");
    assert.ok(rails[0].style.left.includes("2 * ((100% - 16px - 2px) / 2)"));
    assert.ok(rails[0].style.left.includes("+ 2px"));
    assert.ok(rails[0].style.left.includes("var(--size-14px) / 2"));
    const icons = findByTestId(domRefs.calendarGrid, "calendar-schedule-group-rail-icon");
    assert.strictEqual(icons.length, 1);
    assert.strictEqual(icons[0].parentElement, rails[0]);
    assert.strictEqual(icons[0].style.top, "90px");
    const numbers = findByTestId(domRefs.calendarGrid, "calendar-schedule-group-rail-number");
    assert.strictEqual(numbers.length, 1);
    assert.strictEqual(numbers[0].textContent, "1");
    assert.strictEqual(numbers[0].parentElement, icons[0]);
    assert.strictEqual(numbers[0].attributes["aria-hidden"], "true");
    assert.strictEqual(rails[0].dataset.scheduleGroupId, "parents-errands");
    assert.strictEqual(rails[0].dataset.scheduleGroupName, "Parents errands");
    const tooltip = "Task batch: Parents errands. Drag any linked task to move the batch. Shift-drag to move only this task.";
    assert.strictEqual(rails[0].attributes["data-skedpal-tooltip"], tooltip);
    assert.strictEqual(rails[0].attributes["aria-label"], tooltip);
    assert.strictEqual(icons[0].attributes["data-skedpal-tooltip"], tooltip);
    assert.ok(groupedEvents[0].className.includes("calendar-event--grouped-joined-top"));
    assert.ok(groupedEvents[1].className.includes("calendar-event--grouped-joined-bottom"));
    const outlines = findByTestId(domRefs.calendarGrid, "calendar-schedule-group-outline");
    assert.strictEqual(outlines.length, 1);
    assert.strictEqual(outlines[0].style.top, "1320px");
    assert.strictEqual(outlines[0].style.height, "180px");
  });

  it("numbers different same-day task batches by their first scheduled task", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const tasks = [
      {
        id: "task-batch-two-a",
        title: "Later batch task",
        scheduleStatus: "scheduled",
        scheduleGroupId: "later-batch",
        scheduleGroupName: "Later batch",
        scheduledInstances: [
          { start: new Date(2026, 0, 6, 14, 0, 0).toISOString(), end: new Date(2026, 0, 6, 14, 30, 0).toISOString(), timeMapId: "tm-quick" }
        ]
      },
      {
        id: "task-batch-two-b",
        title: "Later batch follow-up",
        scheduleStatus: "scheduled",
        scheduleGroupId: "later-batch",
        scheduleGroupName: "Later batch",
        scheduledInstances: [
          { start: new Date(2026, 0, 6, 15, 0, 0).toISOString(), end: new Date(2026, 0, 6, 15, 30, 0).toISOString(), timeMapId: "tm-quick" }
        ]
      },
      {
        id: "task-batch-one-a",
        title: "Earlier batch task",
        scheduleStatus: "scheduled",
        scheduleGroupId: "earlier-batch",
        scheduleGroupName: "Earlier batch",
        scheduledInstances: [
          { start: new Date(2026, 0, 6, 10, 0, 0).toISOString(), end: new Date(2026, 0, 6, 10, 30, 0).toISOString(), timeMapId: "tm-quick" }
        ]
      },
      {
        id: "task-batch-one-b",
        title: "Earlier batch follow-up",
        scheduleStatus: "scheduled",
        scheduleGroupId: "earlier-batch",
        scheduleGroupName: "Earlier batch",
        scheduledInstances: [
          { start: new Date(2026, 0, 6, 11, 0, 0).toISOString(), end: new Date(2026, 0, 6, 11, 30, 0).toISOString(), timeMapId: "tm-quick" }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-quick", color: "#22c55e" }];

    await renderCalendar(tasks);

    const rails = findByTestId(domRefs.calendarGrid, "calendar-schedule-group-rail");
    assert.deepStrictEqual(rails.map((rail) => rail.dataset.scheduleGroupId), ["earlier-batch", "later-batch"]);
    const numbers = findByTestId(domRefs.calendarGrid, "calendar-schedule-group-rail-number");
    assert.deepStrictEqual(numbers.map((number) => number.textContent), ["1", "2"]);
    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.ok(events.every((event) => !event.className.includes("calendar-event--grouped-joined")));
  });

  it("aligns single-column schedule group connectors to the card edge", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const tasks = [
      {
        id: "task-single-column-a",
        title: "Pay parents",
        scheduleStatus: "scheduled",
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        scheduleGroupMode: "same-day",
        scheduledInstances: [
          {
            start: new Date(2026, 0, 6, 11, 0, 0).toISOString(),
            end: new Date(2026, 0, 6, 11, 30, 0).toISOString(),
            timeMapId: "tm-quick"
          }
        ]
      },
      {
        id: "task-single-column-b",
        title: "Get a haircut",
        scheduleStatus: "scheduled",
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        scheduleGroupMode: "same-day",
        scheduledInstances: [
          {
            start: new Date(2026, 0, 6, 11, 30, 0).toISOString(),
            end: new Date(2026, 0, 6, 12, 30, 0).toISOString(),
            timeMapId: "tm-quick"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-quick", color: "#22c55e" }];

    await renderCalendar(tasks);

    const rails = findByTestId(domRefs.calendarGrid, "calendar-schedule-group-rail");
    assert.strictEqual(rails.length, 1);
    assert.strictEqual(rails[0].style.left, "calc(calc(100% - 8px) - (var(--size-14px) / 2))");
  });

  it("dims scheduled task events and shows a future start icon when start-from is in the future", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 11, 0, 0);
    const end = new Date(2026, 0, 6, 12, 0, 0);
    const tasks = [
      {
        id: "task-future-start",
        title: "Future start task",
        link: "https://example.com/future-start",
        scheduleStatus: "scheduled",
        startFrom: new Date(2099, 0, 1, 0, 0, 0).toISOString(),
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            timeMapId: "tm-1",
            occurrenceId: "occ-future-start"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-1", color: "#22c55e" }];

    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    assert.ok(events[0].className.includes("calendar-event--future-start"));
    const futureIcons = findByTestId(events[0], "calendar-event-future-start-icon");
    const title = findByTestId(events[0], "calendar-event-title");
    const statusWrap = findByTestId(events[0], "calendar-event-status-wrap");
    const pinRibbon = findByTestId(events[0], "calendar-event-pin-ribbon");
    assert.strictEqual(futureIcons.length, 1);
    assert.strictEqual(title.length, 1);
    assert.strictEqual(statusWrap.length, 1);
    assert.strictEqual(pinRibbon.length, 1);
    assert.strictEqual(futureIcons[0].attributes["data-skedpal-tooltip"], "Starts in the future");
    assert.strictEqual(title[0].children.indexOf(futureIcons[0]), -1);
    assert.strictEqual(statusWrap[0].children.indexOf(futureIcons[0]), 0);
    assert.strictEqual(
      events[0].children.indexOf(statusWrap[0]) + 1,
      events[0].children.indexOf(pinRibbon[0])
    );
  });

  it("renders repeat count badges for streak-enabled repeating task events", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const start = new Date(
      tomorrow.getFullYear(),
      tomorrow.getMonth(),
      tomorrow.getDate(),
      9,
      0,
      0
    );
    const end = new Date(
      tomorrow.getFullYear(),
      tomorrow.getMonth(),
      tomorrow.getDate(),
      10,
      0,
      0
    );
    state.calendarAnchorDate = new Date(
      tomorrow.getFullYear(),
      tomorrow.getMonth(),
      tomorrow.getDate(),
      0,
      0,
      0
    );
    const tasks = [
      {
        id: "task-streak",
        title: "Morning review",
        scheduleStatus: "scheduled",
        streakEnabled: true,
        repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
        completedOccurrences: [yesterday.toISOString(), now.toISOString()],
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            timeMapId: "tm-1",
            occurrenceId: "occ-streak"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-1", color: "#22c55e" }];

    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const trackWrap = findByTestId(events[0], "calendar-event-streak-wrap");
    const track = findByTestId(events[0], "calendar-event-streak");
    const trackValue = findByTestId(events[0], "calendar-event-streak-value");
    const ribbons = findByTestId(events[0], "calendar-event-pin-ribbon");
    assert.strictEqual(trackWrap.length, 1);
    assert.strictEqual(track.length, 1);
    assert.strictEqual(trackValue.length, 1);
    assert.strictEqual(trackValue[0].textContent, "2");
    assert.strictEqual(events[0].style["--calendar-event-accent-color"], "#22c55e");
    assert.strictEqual(ribbons.length, 1);
    assert.strictEqual(events[0].children.indexOf(trackWrap[0]) + 1, events[0].children.indexOf(ribbons[0]));
  });

  it("omits repeat count badges when repeat tracking is disabled", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const start = new Date(
      tomorrow.getFullYear(),
      tomorrow.getMonth(),
      tomorrow.getDate(),
      9,
      0,
      0
    );
    const end = new Date(
      tomorrow.getFullYear(),
      tomorrow.getMonth(),
      tomorrow.getDate(),
      10,
      0,
      0
    );
    state.calendarAnchorDate = new Date(
      tomorrow.getFullYear(),
      tomorrow.getMonth(),
      tomorrow.getDate(),
      0,
      0,
      0
    );
    const tasks = [
      {
        id: "task-no-streak",
        title: "Morning review",
        scheduleStatus: "scheduled",
        streakEnabled: false,
        repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
        completedOccurrences: [yesterday.toISOString(), now.toISOString()],
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            timeMapId: "tm-1",
            occurrenceId: "occ-no-streak"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-1", color: "#22c55e" }];

    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const track = findByTestId(events[0], "calendar-event-streak");
    assert.strictEqual(track.length, 0);
  });

  it("renders pin actions for task events", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 11, 0, 0);
    const end = new Date(2026, 0, 6, 12, 0, 0);
    const unpinnedStart = new Date(2026, 0, 6, 12, 0, 0);
    const unpinnedEnd = new Date(2026, 0, 6, 13, 0, 0);
    const tasks = [
      {
        id: "task-1",
        title: "Pinned block",
        scheduleStatus: "scheduled",
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            timeMapId: "tm-1",
            occurrenceId: "occ-1",
            pinned: true
          }
        ]
      },
      {
        id: "task-2",
        title: "Movable block",
        scheduleStatus: "scheduled",
        scheduledInstances: [
          {
            start: unpinnedStart.toISOString(),
            end: unpinnedEnd.toISOString(),
            timeMapId: "tm-1",
            occurrenceId: "occ-2",
            pinned: false
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-1", color: "#22c55e" }];

    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 2);
    const ribbons = findByTestId(events[0], "calendar-event-pin-ribbon");
    assert.strictEqual(ribbons.length, 1);
    assert.ok(ribbons[0].className.includes("calendar-event-pin-ribbon--active"));
    const pins = findByTestId(events[0], "calendar-event-pin");
    assert.strictEqual(pins.length, 1);
    assert.strictEqual(
      pins[0].attributes["data-skedpal-tooltip"],
      "Keeps this time when rescheduling. Click to unpin."
    );
    assert.strictEqual(pins[0].attributes.title, undefined);
    assert.strictEqual(pins[0].attributes["aria-label"], "Unpin task");
    assert.strictEqual(pins[0].attributes["aria-pressed"], "true");
    assert.ok(pins[0].innerHTML.includes("calendar-event-pin-icon-slanted"));
    assert.ok(pins[0].innerHTML.includes('transform="rotate(38 10 10)"'));
    assert.strictEqual(findByTestId(pins[0], "calendar-event-pin-label")[0].textContent, "Pinned");
    assert.ok(events[0].className.includes("calendar-event--pinned"));
    const unpinnedPins = findByTestId(events[1], "calendar-event-pin");
    assert.strictEqual(unpinnedPins.length, 1);
    assert.strictEqual(unpinnedPins[0].attributes["data-skedpal-tooltip"], "Pin task");
    assert.strictEqual(unpinnedPins[0].attributes["aria-label"], "Pin task");
    assert.strictEqual(unpinnedPins[0].attributes["aria-pressed"], "false");
    assert.strictEqual(findByTestId(unpinnedPins[0], "calendar-event-pin-label").length, 0);
    assert.ok(unpinnedPins[0].innerHTML.includes("calendar-event-pin-icon-outline"));
    assert.ok(!events[1].className.includes("calendar-event--pinned"));
  });

  it("renders an empty state when no events are in range", async () => {
    const { domRefs, renderCalendar } = testRefs;
    state.tasksTimeMapsCache = [];
    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    state.calendarExternalRange = range;
    await renderCalendar([]);

    const empty = findByTestId(domRefs.calendarGrid, "calendar-empty");
    assert.strictEqual(empty.length, 1);
  });

  it("marks three day view as active and renders compact date labels", async () => {
    const { domRefs, renderCalendar } = testRefs;
    state.calendarViewMode = "three";
    state.tasksTimeMapsCache = [];

    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    state.calendarExternalRange = range;
    await renderCalendar([]);

    assert.strictEqual(domRefs.calendarRangePicker.value, "three");
    const headerTexts = findByTestId(domRefs.calendarGrid, "calendar-day-header-text");
    assert.deepStrictEqual(headerTexts.map((header) => header.textContent), ["Tue 6", "Wed 7", "Thu 8"]);
    const [timeZoneLabel] = findByTestId(domRefs.calendarGrid, "calendar-time-zone");
    const formatter = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" });
    const zone = formatter.formatToParts(range.start).find(({ type }) => type === "timeZoneName");
    assert.strictEqual(timeZoneLabel.textContent, zone.value);
    assert.strictEqual(timeZoneLabel.attributes["data-skedpal-tooltip"], formatter.resolvedOptions().timeZone);
  });

  it("renders delete action for external calendar events", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 13, 0, 0);
    const end = new Date(2026, 0, 6, 14, 0, 0);
    state.calendarExternalEvents = [
      {
        id: "ext-1",
        calendarId: "cal-1",
        title: "External block",
        start,
        end,
        source: "external"
      }
    ];

    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );
    await renderCalendar([]);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const deleteButtons = findByTestId(events[0], "calendar-event-external-delete");
    assert.strictEqual(deleteButtons.length, 1);
    assert.strictEqual(deleteButtons[0].className, "calendar-event-delete");
    assert.strictEqual(deleteButtons[0].attributes["aria-label"], "Delete from Google Calendar");
    assert.match(findByTestId(deleteButtons[0], "calendar-event-external-delete-icon")[0].innerHTML, /<svg/);
    assert.strictEqual(
      deleteButtons[0].attributes["data-skedpal-tooltip"],
      "Delete from Google Calendar"
    );
    assert.strictEqual(deleteButtons[0].attributes.title, undefined);
    const resizeHandles = findByTestId(events[0], "calendar-event-resize-handle");
    assert.strictEqual(resizeHandles.length, 1);
    assert.strictEqual(deleteButtons[0].dataset.eventId, "ext-1");
    assert.strictEqual(deleteButtons[0].dataset.calendarId, "cal-1");
    assert.ok(events[0].dataset.eventStart);
    assert.ok(events[0].dataset.eventEnd);
    assert.ok(!events[0].className.includes("calendar-event--inline-external"));
    assert.strictEqual(findByTestId(events[0], "calendar-event-time")[0].textContent, "1:00 PM - 2:00 PM");
  });

  it("renders short Google Calendar events with their meeting controls and inline start time", async () => {
    const { domRefs, renderCalendar } = testRefs;
    state.calendarExternalEvents = [{
      id: "ext-standup",
      calendarId: "cal-1",
      title: "Standup",
      description: "https://meet.google.com/abc-defg-hij",
      start: new Date(2026, 0, 6, 10, 30),
      end: new Date(2026, 0, 6, 10, 45),
      source: "external"
    }];
    const range = buildBufferedRange(getCalendarRange(state.calendarAnchorDate, state.calendarViewMode));
    state.calendarExternalRange = range;
    state.calendarExternalRangeKey = buildRangeKey(range, state.calendarViewMode, state.settingsCache.googleCalendarIds);

    await renderCalendar([]);

    const [event] = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.ok(event.className.includes("calendar-event--inline-external"));
    assert.strictEqual(findByTestId(event, "calendar-event-time")[0].textContent, "10:30 AM");
    assert.strictEqual(findByTestId(event, "calendar-event-external-icon").length, 1);
    assert.strictEqual(findByTestId(event, "calendar-event-video-link").length, 1);
    assert.strictEqual(findByTestId(event, "calendar-event-external-delete").length, 1);
  });

  it("renders a collapsed external event as an all-day-row chip without affecting timed layout", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 13, 0, 0);
    const end = new Date(2026, 0, 6, 17, 0, 0);
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarEventOverrides: {
        "cal-1::ext-collapsed": {
          calendarId: "cal-1",
          eventId: "ext-collapsed",
          start: start.toISOString(),
          end: end.toISOString(),
          collapsed: true
        }
      }
    };
    state.calendarExternalEvents = [{
      id: "ext-collapsed",
      calendarId: "cal-1",
      title: "Long external block",
      start,
      end,
      source: "external"
    }, {
      id: "ext-visible",
      calendarId: "cal-1",
      title: "Visible external block",
      start: new Date(2026, 0, 6, 13, 0, 0),
      end: new Date(2026, 0, 6, 14, 0, 0),
      source: "external"
    }];

    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );
    await renderCalendar([]);

    const event = findByTestId(domRefs.calendarGrid, "calendar-event")[0];
    const chip = findByTestId(domRefs.calendarGrid, "calendar-event-collapsed-chip")[0];
    assert.strictEqual(event.dataset.eventExternalId, "ext-visible");
    assert.strictEqual(event.style.width, undefined);
    assert.ok(chip.className.includes("calendar-event--all-day"));
    assert.ok(chip.className.includes("calendar-event--collapsed"));
    assert.strictEqual(chip.dataset.eventCollapsed, "true");
    assert.strictEqual(findByTestId(chip, "calendar-event-collapsed-indicator").length, 1);
    assert.strictEqual(findByTestId(chip, "calendar-event-collapsed-time")[0].textContent, "1:00 PM - 5:00 PM");
  });

  it("renders all-day external events in the top row without timed blocks", async () => {
    const { domRefs, renderCalendar } = testRefs;
    state.calendarExternalEvents = [
      {
        id: "ext-all-day-1",
        calendarId: "cal-all-day-1",
        title: "Holiday",
        start: new Date(2026, 0, 6, 0, 0, 0),
        end: new Date(2026, 0, 7, 0, 0, 0),
        allDay: true,
        source: "external"
      }
    ];

    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );
    await renderCalendar([]);

    const allDayRows = findByTestId(domRefs.calendarGrid, "calendar-all-day-row");
    const stickyHeaders = findByTestId(domRefs.calendarGrid, "calendar-sticky-header");
    const dayHeaders = findByTestId(stickyHeaders[0], "calendar-grid-header");
    const stickyAllDayRows = findByTestId(stickyHeaders[0], "calendar-all-day-row");
    assert.strictEqual(stickyHeaders.length, 1);
    assert.strictEqual(dayHeaders.length, 1);
    assert.strictEqual(stickyAllDayRows.length, 1);
    assert.strictEqual(allDayRows.length, 1);
    const allDayEvents = findByTestId(allDayRows[0], "calendar-event");
    assert.strictEqual(allDayEvents.length, 1);
    assert.ok(allDayEvents[0].className.includes("calendar-event--all-day"));
    assert.strictEqual(allDayEvents[0].dataset.eventAllDay, "true");
    assert.strictEqual(allDayEvents[0].attributes["data-skedpal-tooltip"], "Holiday");
    assert.strictEqual(allDayEvents[0].attributes.title, undefined);
    const timeLabels = findByTestId(allDayEvents[0], "calendar-event-time");
    assert.strictEqual(timeLabels.length, 0);

    const dayCols = findByTestId(domRefs.calendarGrid, "calendar-day-col");
    assert.strictEqual(dayCols.length, 1);
    const timedEvents = findByTestId(dayCols[0], "calendar-event");
    assert.strictEqual(timedEvents.length, 0);
  });

  it("renders month view with compact event rows and overflow", async () => {
    const { domRefs, renderCalendar } = testRefs;
    state.calendarViewMode = "month";
    state.calendarAnchorDate = new Date(2026, 7, 17, 0, 0, 0);
    const tasks = [1, 2, 3, 4].map((index) => ({
      id: `task-month-${index}`,
      title: `Month task ${index}`,
      scheduleStatus: "scheduled",
      scheduledInstances: [
        {
          start: new Date(2026, 7, 18, 8 + index, 0, 0).toISOString(),
          end: new Date(2026, 7, 18, 9 + index, 0, 0).toISOString(),
          timeMapId: "tm-month"
        }
      ]
    }));
    state.tasksTimeMapsCache = [{ id: "tm-month", color: "#22c55e" }];
    state.calendarExternalEvents = [
      {
        id: "ext-month-all-day",
        calendarId: "cal-month",
        title: "Month all day",
        start: new Date(2026, 7, 18, 0, 0, 0),
        end: new Date(2026, 7, 19, 0, 0, 0),
        allDay: true,
        source: "external"
      }
    ];
    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );

    await renderCalendar(tasks);

    const weekdayRows = findByTestId(domRefs.calendarGrid, "calendar-month-weekdays");
    const weekdayLabels = findByTestId(domRefs.calendarGrid, "calendar-month-weekday");
    const monthGrids = findByTestId(domRefs.calendarGrid, "calendar-month-grid");
    const dayCells = findByTestId(domRefs.calendarGrid, "calendar-month-day");
    const dayLabels = findByTestId(domRefs.calendarGrid, "calendar-month-day-label");
    const monthEvents = findByTestId(domRefs.calendarGrid, "calendar-month-event");
    const monthEventDots = findByTestId(domRefs.calendarGrid, "calendar-month-event-dot");
    const monthEventTimes = findByTestId(domRefs.calendarGrid, "calendar-event-time");
    const overflowTriggers = findByTestId(domRefs.calendarGrid, "calendar-month-overflow-trigger");
    assert.strictEqual(weekdayRows.length, 1);
    assert.strictEqual(weekdayLabels.length, 7);
    assert.strictEqual(monthGrids.length, 1);
    assert.strictEqual(dayCells.length, 42);
    assert.strictEqual(dayCells[0].dataset.day, "2026-07-26");
    assert.ok(dayCells[0].className.includes("calendar-month-day--outside"));
    assert.strictEqual(dayLabels[6].textContent, "Aug 1");
    assert.strictEqual(monthEvents.length, 3);
    assert.strictEqual(monthEventDots.length, 2);
    assert.strictEqual(monthEventTimes[0].textContent, "9am");
    assert.strictEqual(monthEvents[1].style.height, "");
    assert.strictEqual(overflowTriggers.length, 1);
    assert.strictEqual(overflowTriggers[0].textContent, "2 more");
    const overflow = overflowTriggers[0].parentElement;
    overflow.open = true;
    handleCalendarOverflowToggle({ target: overflow });
    assert.strictEqual(findByTestId(overflow, "calendar-month-event").length, 2);
    overflow.open = false;
    handleCalendarOverflowToggle({ target: overflow });
    assert.strictEqual(findByTestId(overflow, "calendar-month-event").length, 0);
    assert.strictEqual(domRefs.calendarRangePicker.value, "month");
  });

  it("does not wrap split-view all-day events in the sticky header", async () => {
    const { domRefs } = testRefs;
    state.calendarExternalEvents = [
      {
        id: "ext-all-day-split",
        calendarId: "cal-all-day-split",
        title: "Holiday",
        start: new Date(2026, 0, 6, 0, 0, 0),
        end: new Date(2026, 0, 7, 0, 0, 0),
        allDay: true,
        source: "external"
      }
    ];
    const { renderCalendarGrid } = await import("../src/ui/calendar-render.js");
    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);

    renderCalendarGrid(range, state.calendarExternalEvents, new Map(), domRefs.calendarGrid, {
      splitView: true
    });

    const stickyHeaders = findByTestId(domRefs.calendarGrid, "calendar-sticky-header");
    const allDayRows = findByTestId(domRefs.calendarGrid, "calendar-all-day-row");
    const bodies = findByTestId(domRefs.calendarGrid, "calendar-grid-body");
    assert.strictEqual(stickyHeaders.length, 0);
    assert.strictEqual(allDayRows.length, 1);
    assert.strictEqual(domRefs.calendarGrid.children[0], allDayRows[0]);
    assert.strictEqual(domRefs.calendarGrid.children[1], bodies[0]);
  });

  it("keeps all-day spans and counts aligned across the visible dates when toggling the shelf", async () => {
    const { renderCalendarGrid } = await import("../src/ui/calendar-render.js");
    const { handleCalendarAllDayToggle } = await import("../src/ui/calendar-all-day-events.js");
    const { calendarGrid } = testRefs.domRefs;
    const range = { start: new Date(2026, 0, 6), days: 5 };
    const event = (id, start, end) => ({
      id, title: id, calendarId: "cal", allDay: true, source: "external",
      start: new Date(2026, 0, start), end: new Date(2026, 0, end)
    });
    const timed = {
      ...event("Timed", 10, 11),
      allDay: false,
      start: new Date(2026, 0, 10, 10),
      end: new Date(2026, 0, 10, 11)
    };
    const events = [event("A", 4, 8), event("B", 7, 10), event("C", 7, 8), timed];
    renderCalendarGrid(range, events, new Map(), calendarGrid);

    const [shelf] = findByTestId(calendarGrid, "calendar-all-day-row");
    const [toggle] = findByTestId(shelf, "calendar-all-day-label");
    const [first, second] = findByTestId(shelf, "calendar-event");
    assert.strictEqual(first.dataset.eventExternalId, "A");
    assert.strictEqual(first.style.gridColumn, "2 / 4");
    assert.strictEqual(first.style.gridRow, "1");
    assert.strictEqual(second.dataset.eventExternalId, "B");
    assert.strictEqual(second.style.gridColumn, "3 / 6");
    assert.strictEqual(second.style.gridRow, "2");
    const [overflow] = findByTestId(shelf, "calendar-all-day-overflow");
    overflow.open = true;
    handleCalendarOverflowToggle({ target: overflow });
    assert.strictEqual(findByTestId(overflow, "calendar-event")[0].dataset.eventExternalId, "C");
    assert.strictEqual(findByTestId(shelf, "calendar-all-day-col")[0].dataset.day, "2026-01-07");
    assert.strictEqual(toggle.attributes["aria-expanded"], "true");
    assert.strictEqual(toggle.attributes["aria-label"], "All-day");
    assert.strictEqual(findByTestId(toggle, "calendar-all-day-toggle-icon").length, 1);
    const [label] = findByTestId(toggle, "calendar-all-day-label-text");
    assert.strictEqual(label.textContent, "All-day");
    assert.notStrictEqual(label.className, "sr-only");

    toggle.closest = () => shelf;
    const click = { target: { closest: () => toggle }, type: "click" };
    assert.strictEqual(handleCalendarAllDayToggle({ ...click, type: "contextmenu" }, calendarGrid), false);
    assert.strictEqual(handleCalendarAllDayToggle(click, calendarGrid), true);
    assert.strictEqual(toggle.attributes["aria-expanded"], "false");
    assert.strictEqual(shelf.dataset.allDayCollapsed, "true");
    const counts = findByTestId(shelf, "calendar-all-day-count");
    assert.deepStrictEqual(counts.map(({ dataset, style, textContent }) => [dataset.day, style.gridColumn, textContent]), [
      ["2026-01-06", "2", "1 event"],
      ["2026-01-07", "3", "3 events"],
      ["2026-01-08", "4", "1 event"],
      ["2026-01-09", "5", "1 event"]
    ]);
    renderCalendarGrid(range, events, new Map(), calendarGrid);
    const [nextShelf] = findByTestId(calendarGrid, "calendar-all-day-row");
    const [nextToggle] = findByTestId(nextShelf, "calendar-all-day-label");
    assert.strictEqual(nextToggle.attributes["aria-expanded"], "false");
    nextToggle.closest = () => nextShelf;
    assert.strictEqual(handleCalendarAllDayToggle({ ...click, target: { closest: () => nextToggle } }, calendarGrid), true);
    assert.strictEqual(nextToggle.attributes["aria-expanded"], "true");
    assert.strictEqual(nextShelf.dataset.allDayCollapsed, "false");
  });

  it("marks all-day spans ending at the last visible column, including in split view", async () => {
    const { renderCalendarGrid } = await import("../src/ui/calendar-render.js");
    const { calendarGrid } = testRefs.domRefs;
    const range = { start: new Date(2026, 0, 6), days: 4 };
    const event = (id, start, end) => ({
      id, title: id, calendarId: "cal", allDay: true, source: "external",
      start: new Date(2026, 0, start), end: new Date(2026, 0, end)
    });
    const events = [event("Interior", 6, 8), event("Clipped at end", 8, 12)];

    renderCalendarGrid(range, events, new Map(), calendarGrid);

    const [shelf] = findByTestId(calendarGrid, "calendar-all-day-row");
    assert.deepStrictEqual(findByTestId(shelf, "calendar-event").map(({ dataset, style }) => [
      dataset.calendarAllDayEndsAtGridEdge, style.gridColumn
    ]), [["false", "2 / 4"], ["true", "4 / 6"]]);

    renderCalendarGrid({ ...range, days: 1 }, events, new Map(), calendarGrid, { splitView: true });

    const [splitShelf] = findByTestId(calendarGrid, "calendar-all-day-row");
    const [splitEvent] = findByTestId(splitShelf, "calendar-event");
    assert.strictEqual(splitEvent.dataset.calendarAllDayEndsAtGridEdge, "true");
    assert.strictEqual(splitEvent.style.gridColumn, "2 / 3");
  });

  it("caps all-day events and exposes overflow in the sticky row", async () => {
    const { domRefs, renderCalendar } = testRefs;
    state.calendarExternalEvents = [1, 2, 3, 4].map((index) => ({
      id: `ext-all-day-overflow-${index}`,
      calendarId: "cal-all-day-overflow",
      title: `Holiday ${index}`,
      start: new Date(2026, 0, 6, 0, 0, 0),
      end: new Date(2026, 0, 7, 0, 0, 0),
      allDay: true,
      source: "external"
    }));

    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );
    await renderCalendar([]);

    const allDayCols = findByTestId(domRefs.calendarGrid, "calendar-all-day-col");
    const allDayRows = findByTestId(domRefs.calendarGrid, "calendar-all-day-row");
    const visibleEvents = allDayRows[0].children.filter((child) =>
      child.className.includes("calendar-all-day-span")
    );
    const overflow = findByTestId(allDayCols[0], "calendar-all-day-overflow");
    const overflowTriggers = findByTestId(allDayCols[0], "calendar-all-day-overflow-trigger");
    const popovers = findByTestId(allDayCols[0], "calendar-all-day-overflow-popover");
    assert.strictEqual(popovers[0].children.length, 0);
    overflow[0].open = true;
    handleCalendarOverflowToggle({ target: overflow[0] });
    const popoverEvents = findByTestId(popovers[0], "calendar-event");
    assert.strictEqual(visibleEvents.length, 2);
    assert.strictEqual(overflow.length, 1);
    assert.strictEqual(overflowTriggers[0].textContent, "+2 more");
    assert.strictEqual(popoverEvents.length, 2);
    overflow[0].open = false;
    handleCalendarOverflowToggle({ target: overflow[0] });
    assert.strictEqual(popovers[0].children.length, 0);
  });

  it("uses a tighter all-day overflow cap in split view", async () => {
    const { domRefs } = testRefs;
    state.calendarExternalEvents = [1, 2, 3].map((index) => ({
      id: `ext-all-day-split-overflow-${index}`,
      calendarId: "cal-all-day-split-overflow",
      title: `Split ${index}`,
      start: new Date(2026, 0, 6, 0, 0, 0),
      end: new Date(2026, 0, 7, 0, 0, 0),
      allDay: true,
      source: "external"
    }));
    const { renderCalendarGrid } = await import("../src/ui/calendar-render.js");
    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);

    renderCalendarGrid(range, state.calendarExternalEvents, new Map(), domRefs.calendarGrid, {
      splitView: true
    });

    const allDayCols = findByTestId(domRefs.calendarGrid, "calendar-all-day-col");
    const allDayRows = findByTestId(domRefs.calendarGrid, "calendar-all-day-row");
    const visibleEvents = allDayRows[0].children.filter((child) =>
      child.className.includes("calendar-all-day-span")
    );
    const overflowTriggers = findByTestId(allDayCols[0], "calendar-all-day-overflow-trigger");
    const popovers = findByTestId(allDayCols[0], "calendar-all-day-overflow-popover");
    const overflow = overflowTriggers[0].parentElement;
    overflow.open = true;
    handleCalendarOverflowToggle({ target: overflow });
    const popoverEvents = findByTestId(popovers[0], "calendar-event");
    assert.strictEqual(visibleEvents.length, 1);
    assert.strictEqual(overflowTriggers[0].textContent, "+2 more");
    assert.strictEqual(popoverEvents.length, 2);
  });

  it("prefers title URLs over event links and strips UID", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 12, 0, 0);
    const end = new Date(2026, 0, 6, 13, 0, 0);
      state.calendarExternalEvents = [
        {
          id: "ext-2",
          calendarId: "cal-2",
          title: "Join https://cisco.webex.com #UID:abc123",
          link: "https://calendar.google.com/event?eid=ext-2",
          start,
          end,
          source: "external"
        }
      ];

      const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
      const bufferedRange = buildBufferedRange(range);
      state.calendarExternalRange = bufferedRange;
      state.calendarExternalRangeKey = buildRangeKey(
        bufferedRange,
        state.calendarViewMode,
        state.settingsCache.googleCalendarIds
      );
      await renderCalendar([]);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const titles = findByTestId(events[0], "calendar-event-title");
    assert.strictEqual(titles.length, 1);
    const linkText = findByTestId(events[0], "calendar-event-title-link-text");
    assert.strictEqual(linkText.length, 1);
    assert.strictEqual(linkText[0].textContent, "Join");
    const links = findByTestId(events[0], "calendar-event-title-link");
    assert.strictEqual(links.length, 0);
    const linkIcons = findByTestId(events[0], "calendar-event-title-link-icon");
    assert.strictEqual(linkIcons.length, 0);
    const videoLinks = findByTestId(events[0], "calendar-event-video-link");
    assert.strictEqual(videoLinks.length, 1);
    assert.strictEqual(videoLinks[0].href, "https://cisco.webex.com");
    assert.strictEqual(videoLinks[0].attributes["data-skedpal-tooltip"], "Open video call");
    const videoIcons = findByTestId(events[0], "calendar-event-video-icon");
    assert.strictEqual(videoIcons.length, 1);
    const titleMain = findByTestId(events[0], "calendar-event-title-main");
    const titleActions = findByTestId(events[0], "calendar-event-title-actions");
    assert.strictEqual(titleMain.length, 1);
    assert.strictEqual(titleActions.length, 1);
    assert.strictEqual(titles[0].children[0], titleMain[0]);
    assert.strictEqual(titles[0].children[1], titleActions[0]);
    assert.strictEqual(titleMain[0].children[1], linkText[0]);
    assert.strictEqual(titleActions[0].children[0], videoLinks[0]);
    assert.strictEqual(titleActions[0].children.length, 1);
  });

  it("falls back to no-title when cleanup removes the raw external title", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 12, 0, 0);
    const end = new Date(2026, 0, 6, 13, 0, 0);
    state.calendarExternalEvents = [
      {
        id: "ext-4",
        calendarId: "cal-4",
        title: "https://cisco.webex.com #UID:abc123",
        link: "https://calendar.google.com/event?eid=ext-4",
        start,
        end,
        source: "external"
      }
    ];

    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );
    await renderCalendar([]);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const linkText = findByTestId(events[0], "calendar-event-title-link-text");
    assert.strictEqual(linkText.length, 1);
    assert.strictEqual(linkText[0].textContent, "https://cisco.webex.com");
    const links = findByTestId(events[0], "calendar-event-title-link");
    assert.strictEqual(links.length, 0);
    const videoLinks = findByTestId(events[0], "calendar-event-video-link");
    assert.strictEqual(videoLinks.length, 1);
    assert.strictEqual(videoLinks[0].href, "https://cisco.webex.com");
    const videoIcons = findByTestId(events[0], "calendar-event-video-icon");
    assert.strictEqual(videoIcons.length, 1);
    const titles = findByTestId(events[0], "calendar-event-title");
    assert.strictEqual(titles.length, 1);
    const titleMain = findByTestId(events[0], "calendar-event-title-main");
    const titleActions = findByTestId(events[0], "calendar-event-title-actions");
    assert.strictEqual(titleMain.length, 1);
    assert.strictEqual(titleActions.length, 1);
    assert.strictEqual(titleMain[0].children[1], linkText[0]);
    assert.strictEqual(titleActions[0].children[0], videoLinks[0]);
    assert.strictEqual(titleActions[0].children.length, 1);
  });

  it("strips UID and reserves the action slot on a timed external event without a link", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 15, 0, 0);
    const end = new Date(2026, 0, 6, 16, 0, 0);
      state.calendarExternalEvents = [
        {
          id: "ext-3",
          calendarId: "cal-3",
          title: "Focus time #UID:xyz789",
          start,
          end,
          source: "external"
        }
      ];

      const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
      const bufferedRange = buildBufferedRange(range);
      state.calendarExternalRange = bufferedRange;
      state.calendarExternalRangeKey = buildRangeKey(
        bufferedRange,
        state.calendarViewMode,
        state.settingsCache.googleCalendarIds
      );
      await renderCalendar([]);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const titleText = findByTestId(events[0], "calendar-event-title-text");
    assert.strictEqual(titleText.length, 1);
    assert.strictEqual(titleText[0].textContent, "Focus time");
    const [title] = findByTestId(events[0], "calendar-event-title");
    assert.ok(title.className.includes("calendar-event-title--with-actions"));
    const [slot] = findByTestId(title, "calendar-event-title-link-placeholder");
    assert.strictEqual(slot.tagName, "SPAN");
    assert.ok(slot.className.includes("invisible"));
    assert.strictEqual(slot.attributes["aria-hidden"], "true");
    assert.strictEqual(findByTestId(title, "calendar-event-title-link").length, 0);
    const videoIcons = findByTestId(events[0], "calendar-event-video-icon");
    assert.strictEqual(videoIcons.length, 0);
  });

  it("shows only the video icon when the external event link is itself a meeting url", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 16, 0, 0);
    const end = new Date(2026, 0, 6, 17, 0, 0);
    state.calendarExternalEvents = [
      {
        id: "ext-5",
        calendarId: "cal-5",
        title: "Design review",
        link: "https://company.zoom.us/j/123456789",
        start,
        end,
        source: "external"
      }
    ];

    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );
    await renderCalendar([]);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const titleLinks = findByTestId(events[0], "calendar-event-title-link");
    assert.strictEqual(titleLinks.length, 0);
    const videoLinks = findByTestId(events[0], "calendar-event-video-link");
    assert.strictEqual(videoLinks.length, 1);
    assert.strictEqual(videoLinks[0].href, "https://company.zoom.us/j/123456789");
    const videoIcons = findByTestId(events[0], "calendar-event-video-icon");
    assert.strictEqual(videoIcons.length, 1);
    const titles = findByTestId(events[0], "calendar-event-title");
    const linkText = findByTestId(events[0], "calendar-event-title-link-text");
    assert.strictEqual(titles.length, 1);
    assert.strictEqual(linkText.length, 1);
    const titleMain = findByTestId(events[0], "calendar-event-title-main");
    const titleActions = findByTestId(events[0], "calendar-event-title-actions");
    assert.strictEqual(titleMain.length, 1);
    assert.strictEqual(titleActions.length, 1);
    assert.strictEqual(titleMain[0].children[1], linkText[0]);
    assert.strictEqual(titleActions[0].children[0], videoLinks[0]);
  });

  it("shows the video icon for meeting links stored in external event descriptions", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 17, 0, 0);
    const end = new Date(2026, 0, 6, 18, 0, 0);
    state.calendarExternalEvents = [
      {
        id: "ext-6",
        calendarId: "cal-6",
        title: "Planning sync",
        description: "Notes\n\nVideo link: https://zoom.us/j/123456789",
        link: "https://calendar.google.com/calendar/event?eid=ext-6",
        start,
        end,
        source: "external"
      }
    ];

    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );
    await renderCalendar([]);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    const titleLinks = findByTestId(events[0], "calendar-event-title-link");
    const videoLinks = findByTestId(events[0], "calendar-event-video-link");
    assert.strictEqual(titleLinks.length, 0);
    assert.strictEqual(videoLinks.length, 1);
    assert.strictEqual(videoLinks[0].href, "https://zoom.us/j/123456789");
  });

  it("does not show the video icon for non-meeting external links", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 17, 0, 0);
    const end = new Date(2026, 0, 6, 18, 0, 0);
    state.calendarExternalEvents = [
      {
        id: "ext-6",
        calendarId: "cal-6",
        title: "Calendar event",
        link: "https://calendar.google.com/calendar/event?eid=ext-6",
        start,
        end,
        source: "external"
      }
    ];

    const range = getCalendarRange(state.calendarAnchorDate, state.calendarViewMode);
    const bufferedRange = buildBufferedRange(range);
    state.calendarExternalRange = bufferedRange;
    state.calendarExternalRangeKey = buildRangeKey(
      bufferedRange,
      state.calendarViewMode,
      state.settingsCache.googleCalendarIds
    );
    await renderCalendar([]);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 1);
    const videoIcons = findByTestId(events[0], "calendar-event-video-icon");
    assert.strictEqual(videoIcons.length, 0);
  });

  it("skips scheduled instances that are already completed", async () => {
    const { domRefs, renderCalendar } = testRefs;
    const start = new Date(2026, 0, 6, 9, 0, 0);
    const end = new Date(2026, 0, 6, 10, 0, 0);
    const completed = new Date(start);
    completed.setHours(23, 59, 59, 999);
    const localKey = `${completed.getFullYear()}-${String(
      completed.getMonth() + 1
    ).padStart(2, "0")}-${String(completed.getDate()).padStart(2, "0")}`;
    const tasks = [
      {
        id: "task-2",
        title: "Repeat block",
        scheduleStatus: "scheduled",
        completedOccurrences: [localKey],
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            timeMapId: "tm-2",
            occurrenceId: "occ-2"
          }
        ]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-2", color: "#22c55e" }];

    await renderCalendar(tasks);

    const events = findByTestId(domRefs.calendarGrid, "calendar-event");
    assert.strictEqual(events.length, 0);
  });
});
