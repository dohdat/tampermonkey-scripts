import { setReportOverflowExpanded } from "../src/ui/report-overflow.js";
import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";
import FDBFactory from "fake-indexeddb/lib/FDBFactory";
import FDBKeyRange from "fake-indexeddb/lib/FDBKeyRange";

globalThis.indexedDB ??= new FDBFactory();
globalThis.IDBKeyRange ??= FDBKeyRange;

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

  replaceChildren(...children) {
    this.children = children;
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

  querySelector(selector) {
    if (!selector) {return null;}
    if (selector.startsWith(".")) {
      const className = selector.slice(1);
      if ((this.className || "").split(" ").includes(className)) {
        return this;
      }
    }
    const testAttrMatch = selector.match(/^\[data-test-skedpal="(.+)"\]$/);
    if (testAttrMatch && this.attributes?.["data-test-skedpal"] === testAttrMatch[1]) {
      return this;
    }
    for (const child of this.children) {
      const match = child.querySelector?.(selector);
      if (match) {return match;}
    }
    return null;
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

function findAllByTestAttr(root, value) {
  if (!root) {return [];}
  const matches = [];
  if (root.attributes?.["data-test-skedpal"] === value) {
    matches.push(root);
  }
  for (const child of root.children || []) {
    matches.push(...findAllByTestAttr(child, value));
  }
  return matches;
}

function installDomStubs(elements) {
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    createDocumentFragment: () => new FakeElement("fragment"),
    addEventListener: () => {},
    removeEventListener: () => {},
    querySelectorAll: () => [],
    querySelector: (selector) => elements.get(selector) || null,
    getElementById: (id) => elements.get(id) || null
  };
  global.window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: (fn) => {
      fn();
      return 1;
    },
    clearTimeout: () => {}
  };
  global.requestAnimationFrame = (cb) => cb();
}

const elements = new Map();
elements.set("report-list", new FakeElement("div"));
elements.set("[data-test-skedpal='nav-report-badge']", new FakeElement("span"));

installDomStubs(elements);

const { buildRepeatScheduleCard } = await import("../src/ui/report-repeat-card.js");
const { buildReminderScheduleCard } = await import("../src/ui/report-reminder-card.js");
const { buildStreaksReportCard, getFocusedStreakPin, restoreStreakPinFocus } =
  await import("../src/ui/report-streaks-card.js");
const {
  formatReminderDaysLabel,
  getReminderScheduleRows
} = await import("../src/ui/report-reminder-helpers.js");
const {
  getCachedTimeMapReportData,
  handleReportPrewarmExternalResult,
  renderReport,
  renderReportIfVisible,
  setActiveReportSection
} = await import("../src/ui/report.js");
const { domRefs } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const {
  buildAssignedTasksByTimeMap,
  buildTimeMapAssignedTasksBlock,
  buildTimeMapTaskSearchSuggestions,
  captureReportTimeMapSearchFocus,
  doesReportTimeMapTaskMatchSearch,
  restoreReportTimeMapSearchFocus
} = await import("../src/ui/report-timemap-helpers.js");
const {
  filterTimeMapUsageRowsByTaskSearch,
  getCachedTimeMapUsageData
} = await import("../src/ui/report-timemap-cache.js");
const {
  buildTaskBatchesCard,
  getTaskBatchRows
} = await import("../src/ui/report-task-batches-card.js");
const {
  buildZonesReportCard,
  getZoneReportRows
} = await import("../src/ui/report-zones-card.js");

describe("report render", () => {
  beforeEach(() => {
    installDomStubs(elements);
    domRefs.reportList = elements.get("report-list");
    domRefs.reportBadge = elements.get("[data-test-skedpal='nav-report-badge']");
    domRefs.appShell = new FakeElement("div");
    domRefs.reportList.children = [];
    domRefs.reportBadge.textContent = "";
    domRefs.reportBadge.classList.remove("hidden");
    state.tasksTimeMapsCache = [];
    state.expandedTaskDetails = new Set();
    state.reportActiveSection = "timemaps";
    state.reportExpandedRepeatSchedules = new Set();
    state.reportExpandedReminderSchedules = new Set();
    state.reportTimeMapTaskSearch = "";
    state.reportTimeMapUsageCache = null;
    state.reportTimeMapRenderCache = null;
    state.settingsCache = { ...state.settingsCache, zones: [] };
    state.calendarExternalEvents = [];
    state.calendarExternalRangeKey = "";
    state.calendarExternalPendingKey = "";
    state.calendarExternalLastSyncedAt = "";
    state.calendarExternalCacheBustedAt = "";
  });

  afterEach(() => {
    state.reportActiveSection = "timemaps";
    state.reportExpandedRepeatSchedules = new Set();
    state.reportExpandedReminderSchedules = new Set();
    state.reportTimeMapTaskSearch = "";
    state.reportTimeMapUsageCache = null;
    state.reportTimeMapRenderCache = null;
    state.calendarExternalEvents = [];
    state.calendarExternalRangeKey = "";
    state.calendarExternalPendingKey = "";
    state.calendarExternalLastSyncedAt = "";
    state.calendarExternalCacheBustedAt = "";
  });

  it("renders the timemap report card and keeps the badge hidden", () => {
    renderReport([]);
    const layout = findByTestAttr(domRefs.reportList, "report-section-layout");
    const nav = findByTestAttr(domRefs.reportList, "report-section-nav");
    const card = findByTestAttr(domRefs.reportList, "report-timemap-card");
    const repeatCard = findByTestAttr(domRefs.reportList, "report-repeat-card");
    const sectionButtons = findAllByTestAttr(domRefs.reportList, "report-section-button");
    assert.ok(layout);
    assert.ok(nav);
    assert.ok(card);
    assert.strictEqual(repeatCard, null);
    assert.strictEqual(sectionButtons.length, 6);
    assert.strictEqual(sectionButtons[0].dataset.reportSection, "timemaps");
    assert.strictEqual(sectionButtons[0].attributes["aria-pressed"], "true");
    assert.ok(findByTestAttr(sectionButtons[0], "report-section-nav-icon")?.innerHTML.includes("<svg"));
    assert.strictEqual(sectionButtons[1].dataset.reportSection, "zones");
    assert.strictEqual(sectionButtons[1].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[2].dataset.reportSection, "repeats");
    assert.strictEqual(sectionButtons[2].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[3].dataset.reportSection, "streaks");
    assert.strictEqual(sectionButtons[3].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[4].dataset.reportSection, "reminders");
    assert.strictEqual(sectionButtons[4].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[5].dataset.reportSection, "task-batches");
    assert.strictEqual(sectionButtons[5].attributes["aria-pressed"], "false");
    assert.strictEqual(findAllByTestAttr(domRefs.reportList, "report-section-nav-icon").length, 6);
    assert.strictEqual(domRefs.reportBadge.textContent, "");
    assert.strictEqual(domRefs.reportBadge.classList.contains("hidden"), true);
  });

  it("renders only the repeat report section when repeats is active", () => {
    state.reportActiveSection = "repeats";
    renderReport([
      {
        id: "r1",
        title: "Weekly review",
        priority: 3,
        repeat: { type: "custom", unit: "week" }
      }
    ]);
    const timemapCard = findByTestAttr(domRefs.reportList, "report-timemap-card");
    const repeatCard = findByTestAttr(domRefs.reportList, "report-repeat-card");
    const sectionButtons = findAllByTestAttr(domRefs.reportList, "report-section-button");
    assert.strictEqual(timemapCard, null);
    assert.ok(repeatCard);
    assert.strictEqual(sectionButtons[0].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[1].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[2].attributes["aria-pressed"], "true");
    assert.strictEqual(sectionButtons[3].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[4].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[5].attributes["aria-pressed"], "false");
  });

  it("opens Streaks through the Organization section layout and shows an empty state", () => {
    assert.strictEqual(setActiveReportSection("streaks"), true);
    renderReport([]);
    const selected = findAllByTestAttr(domRefs.reportList, "report-section-button")
      .filter((button) => button.attributes["aria-pressed"] === "true");
    assert.deepStrictEqual(selected.map((button) => button.dataset.reportSection), ["streaks"]);
    assert.ok(findByTestAttr(domRefs.reportList, "report-streaks-card"));
    assert.ok(findByTestAttr(domRefs.reportList, "report-streaks-empty"));
    assert.strictEqual(findByTestAttr(domRefs.reportList, "report-repeat-card"), null);
  });

  it("shows streak counts and sorts urgent tracked tasks first", () => {
    const repeat = { type: "custom", unit: "day", interval: 1, dayMode: "completion" };
    const tracked = { repeat, streakEnabled: true };
    const tasks = [
      { ...tracked, id: "idle", title: "New routine" },
      { ...tracked, id: "active", title: "Read", favorite: true, completedOccurrences: ["2026-12-08", "2026-12-09", "2026-12-10"] },
      { ...tracked, id: "reset", title: "Stretch", completedOccurrences: ["2026-12-07", "2026-12-08"] },
      { ...tracked, id: "urgent", title: "Walk", streakPinned: true, completedOccurrences: ["2026-12-09"] },
      { ...tracked, id: "disabled", title: "Disabled", streakEnabled: false },
      { ...tracked, id: "one-off", title: "One-off", repeat: { type: "none" } },
      { ...tracked, id: "completed", title: "Completed", completed: true },
      { ...tracked, id: "deleted", title: "Deleted", deleted: true }
    ];
    const card = buildStreaksReportCard(tasks, new Date(2026, 11, 10, 23));
    const rows = findAllByTestAttr(card, "report-streak-task");
    assert.deepStrictEqual(rows.map((row) => row.dataset.reportStreakTask), ["urgent", "active", "reset", "idle"]);
    const summaries = rows.map((row) => findByTestAttr(row, "report-streak-task-stats").textContent);
    assert.strictEqual(summaries[0], "Current 1 | Best 1 | Last chance");
    assert.match(summaries[1], /^Current 3 \| Best 3 \| Due /);
    assert.strictEqual(summaries[2], "Current 0 | Best 2 | Reset");
    assert.strictEqual(summaries[3], "Current 0 | Best 0");

    const pins = findAllByTestAttr(card, "report-streak-task-pin");
    assert.deepStrictEqual(pins.map((pin) => pin.dataset.pinStreakTask), ["urgent", "active", "reset", "idle"]);
    assert.deepStrictEqual(pins.map((pin) => pin.attributes["aria-pressed"]), ["true", "false", "false", "false"]);
    assert.strictEqual(pins[0].attributes["data-skedpal-tooltip"], "Unpin streak");
    assert.strictEqual(pins[1].attributes["data-skedpal-tooltip"], "Pin streak");
  });

  it("restores focus to the same streak pin after the report updates", () => {
    const tasks = [
      { id: "a", title: "Read", repeat: { type: "custom", unit: "day" }, streakEnabled: true },
      { id: "b", title: "Walk", repeat: { type: "custom", unit: "day" }, streakEnabled: true }
    ];
    const oldCard = buildStreaksReportCard(tasks);
    const oldPin = findAllByTestAttr(oldCard, "report-streak-task-pin")[1];
    oldCard.contains = (element) => element === oldPin;
    global.document.activeElement = oldPin;

    const focusId = getFocusedStreakPin(oldCard);
    assert.strictEqual(focusId, "b");
    const updatedCard = buildStreaksReportCard([tasks[0], { ...tasks[1], streakPinned: true }]);
    const updatedPins = findAllByTestAttr(updatedCard, "report-streak-task-pin");
    updatedCard.querySelectorAll = () => updatedPins;
    updatedPins.forEach((pin) => { pin.focus = () => { global.document.activeElement = pin; }; });
    restoreStreakPinFocus(updatedCard, focusId);
    assert.strictEqual(global.document.activeElement, updatedPins[1]);
    assert.strictEqual(updatedPins[1].attributes["aria-pressed"], "true");
  });

  it("renders zone report rows and draggable task chips", () => {
    state.reportActiveSection = "zones";
    state.settingsCache = {
      ...state.settingsCache,
      zones: [
        { id: "deep", name: "Deep Work", maxHoursPerDay: 3, maxHoursPerWeek: 12 },
        { id: "admin", name: "Admin", maxHoursPerDay: 1, maxHoursPerWeek: null }
      ]
    };
    renderReport([
      { id: "focus", title: "Focus task", priority: 5, durationMin: 90, zoneId: "deep" },
      { id: "alpha", title: "Alpha task", priority: 2, durationMin: "bad", zoneId: "deep" },
      { id: "zeta", title: "Zeta task", priority: 2, durationMin: 0, zoneId: "deep" },
      { id: "inbox", title: "Inbox task", priority: 2, durationMin: 30, zoneId: "" },
      { id: "done", title: "Done task", completed: true, zoneId: "deep" }
    ]);

    const zoneCard = findByTestAttr(domRefs.reportList, "report-zones-card");
    const names = findAllByTestAttr(domRefs.reportList, "report-zone-name");
    const caps = findAllByTestAttr(domRefs.reportList, "report-zone-caps");
    const counts = findAllByTestAttr(domRefs.reportList, "report-zone-count");
    const rows = findAllByTestAttr(domRefs.reportList, "report-zone-row");
    const chips = findAllByTestAttr(domRefs.reportList, "report-zone-task");
    const labels = findAllByTestAttr(domRefs.reportList, "report-zone-task-label");

    assert.ok(zoneCard);
    assert.strictEqual(zoneCard.tagName, "SECTION");
    assert.strictEqual(findByTestAttr(zoneCard, "report-zones-list").tagName, "UL");
    assert.ok(rows.every((row) => row.className === "report-assignment-row"));
    assert.deepStrictEqual(names.map((name) => name.textContent), ["Admin", "Deep Work", "No zone"]);
    assert.deepStrictEqual(caps.map((cap) => cap.textContent), [
      "1h/day / No week cap",
      "3h/day / 12h/week",
      "No caps"
    ]);
    assert.deepStrictEqual(counts.map((count) => count.textContent), [
      "0 tasks",
      "3 tasks",
      "1 task"
    ]);
    assert.deepStrictEqual(rows.map((row) => row.dataset.reportZoneId), ["admin", "deep", ""]);
    assert.deepStrictEqual(labels.map((label) => label.textContent), [
      "Focus task",
      "Alpha task",
      "Zeta task",
      "Inbox task"
    ]);
    assert.deepStrictEqual(chips.map((chip) => chip.dataset.zoneTaskId), [
      "focus",
      "alpha",
      "zeta",
      "inbox"
    ]);
    assert.deepStrictEqual(chips.map((chip) => chip.draggable), [true, true, true, true]);
  });

  it("builds zone report fallback rows and empty cards", () => {
    const emptyCard = buildZonesReportCard(null);
    assert.strictEqual(findAllByTestAttr(emptyCard, "report-zone-row").length, 0);

    const rows = getZoneReportRows(
      [
        null,
        { title: "", priority: "bad", durationMin: -1, zoneId: "missing-zone" }
      ],
      { zones: null }
    );
    const card = buildZonesReportCard(rows);
    const names = findAllByTestAttr(card, "report-zone-name");
    const caps = findAllByTestAttr(card, "report-zone-caps");
    const chips = findAllByTestAttr(card, "report-zone-task");
    const labels = findAllByTestAttr(card, "report-zone-task-label");

    assert.deepStrictEqual(names.map((name) => name.textContent), ["Unknown zone", "No zone"]);
    assert.deepStrictEqual(caps.map((cap) => cap.textContent), ["Missing from settings", "No caps"]);
    assert.deepStrictEqual(labels.map((label) => label.textContent), ["Untitled task"]);
    assert.strictEqual(chips[0].draggable, false);
    assert.strictEqual(chips[0].dataset.zoneTaskId, "");
    assert.strictEqual(chips[0].dataset.priority, "0");
  });

  it("collapses long zone task lists behind a more expander", () => {
    const card = buildZonesReportCard([
      {
        zoneId: "deep",
        zoneName: "Deep Work",
        capLabel: "3h/day / No week cap",
        taskCount: 4,
        totalDurationMin: 120,
        tasks: [
          { id: "task-1", title: "Task 1", priority: 1 },
          { id: "task-2", title: "Task 2", priority: 1 },
          { id: "task-3", title: "Task 3", priority: 1 },
          { id: "task-4", title: "Task 4", priority: 1 }
        ]
      }
    ]);
    const previewList = findByTestAttr(card, "report-zone-preview");
    const moreWrap = findByTestAttr(card, "report-zone-more");
    const moreList = findByTestAttr(card, "report-zone-more-list");
    const moreToggle = findByTestAttr(card, "report-zone-more-toggle");

    assert.ok(previewList);
    assert.ok(moreWrap);
    assert.ok(moreList);
    assert.ok(moreToggle);
    assert.strictEqual(previewList.children.length, 3);
    assert.strictEqual(moreList.children.length, 0);
    setReportOverflowExpanded(moreList, true);
    assert.strictEqual(moreList.children.length, 1);
    setReportOverflowExpanded(moreList, false);
    assert.strictEqual(moreList.children.length, 0);
    assert.strictEqual(moreToggle.textContent, "+1 more");
    assert.strictEqual(moreToggle.attributes["aria-expanded"], "false");

  });

  it("renders task batches from schedule groups", () => {
    state.reportActiveSection = "task-batches";
    renderReport([
      {
        id: "pay-parents",
        title: "Pay parents for childcare",
        priority: 5,
        durationMin: 30,
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      },
      {
        id: "haircut",
        title: "Get a haircut",
        priority: 2,
        durationMin: 60,
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      },
      {
        id: "solo",
        title: "Unbatched task"
      }
    ]);

    const batchCard = findByTestAttr(domRefs.reportList, "report-task-batches-card");
    const rows = findAllByTestAttr(domRefs.reportList, "report-task-batch-row");
    const name = findByTestAttr(domRefs.reportList, "report-task-batch-name");
    const count = findByTestAttr(domRefs.reportList, "report-task-batch-count");
    const duration = findByTestAttr(domRefs.reportList, "report-task-batch-duration");
    const chips = findAllByTestAttr(domRefs.reportList, "report-task-batch-task");
    const labels = findAllByTestAttr(domRefs.reportList, "report-task-batch-task-label");
    const sectionButtons = findAllByTestAttr(domRefs.reportList, "report-section-button");
    assert.ok(batchCard);
    assert.strictEqual(batchCard.tagName, "SECTION");
    assert.strictEqual(rows[0].className, "report-assignment-row");
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(name.textContent, "Parents errands");
    assert.strictEqual(name.attributes["data-report-task-batch-name-input"], undefined);
    assert.strictEqual(name.tagName, "DIV");
    assert.strictEqual(rows[0].attributes["data-report-task-batch-group"], "parents-errands");
    assert.strictEqual(rows[0].dataset.scheduleGroupName, "Parents errands");
    assert.strictEqual(count.textContent, "2 tasks");
    assert.strictEqual(duration.textContent, "1h 30m");
    assert.deepStrictEqual(
      labels.map((label) => label.textContent),
      ["Pay parents for childcare", "Get a haircut"]
    );
    assert.deepStrictEqual(chips.map((chip) => chip.tagName), ["BUTTON", "BUTTON"]);
    assert.deepStrictEqual(chips.map((chip) => chip.draggable), [true, true]);
    assert.deepStrictEqual(
      chips.map((chip) => chip.dataset.taskBatchTaskId),
      ["pay-parents", "haircut"]
    );
    assert.deepStrictEqual(chips.map((chip) => chip.dataset.priority), ["5", "2"]);
    const priorityDots = chips.map((chip) => findByTestAttr(chip, "report-task-batch-task-priority"));
    assert.deepStrictEqual(priorityDots.map((dot) => dot.style.backgroundColor), [
      "rgb(var(--color-priority-5-rgb))", "rgb(var(--color-priority-2-rgb))"
    ]);
    assert.strictEqual(
      chips[0].attributes["aria-label"],
      "Pay parents for childcare - Priority: P1 - highest priority - Open task in Tasks view"
    );
    assert.strictEqual(sectionButtons[0].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[1].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[2].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[3].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[4].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[5].attributes["aria-pressed"], "true");
  });

  it("builds task batch rows with fallback labels and empty states", () => {
    const rows = getTaskBatchRows([
      null,
      {
        id: "done",
        title: "Done grouped task",
        completed: true,
        scheduleGroupId: "parents"
      },
      {
        id: "",
        title: "",
        priority: "",
        durationMin: 15,
        scheduleGroupId: "solo-group",
        scheduleGroupName: ""
      },
      {
        id: "beta",
        title: "Beta",
        priority: 1,
        durationMin: 45,
        scheduleGroupId: "alpha-group",
        scheduleGroupName: "Alpha group"
      },
      {
        id: "alpha",
        title: "Alpha",
        priority: 1,
        durationMin: 30,
        scheduleGroupId: "alpha-group",
        scheduleGroupName: "Alpha group"
      }
    ]);

    assert.strictEqual(rows.length, 2);
    assert.strictEqual(rows[0].groupName, "Alpha group");
    assert.deepStrictEqual(rows[0].tasks.map((task) => task.title), ["Alpha", "Beta"]);
    assert.strictEqual(rows[0].totalDurationMin, 75);
    assert.strictEqual(rows[1].groupName, "solo-group");
    assert.strictEqual(rows[1].totalDurationMin, 15);
    assert.strictEqual(rows[1].tasks[0].title, "Untitled task");

    const card = buildTaskBatchesCard([rows[1]]);
    const count = findByTestAttr(card, "report-task-batch-count");
    const duration = findByTestAttr(card, "report-task-batch-duration");
    const name = findByTestAttr(card, "report-task-batch-name");
    const chip = findByTestAttr(card, "report-task-batch-task");
    const label = findByTestAttr(card, "report-task-batch-task-label");
    assert.strictEqual(count.textContent, "1 task");
    assert.strictEqual(duration.textContent, "15m");
    assert.strictEqual(name.textContent, "solo-group");
    assert.strictEqual(name.attributes["data-report-task-batch-name-input"], undefined);
    assert.strictEqual(chip.dataset.taskBatchTaskId, "");
    assert.strictEqual(chip.dataset.priority, "0");
    assert.strictEqual(label.textContent, "Untitled task");

    const emptyCard = buildTaskBatchesCard();
    const empty = findByTestAttr(emptyCard, "report-task-batches-empty");
    assert.strictEqual(empty.textContent, "No task batches.");
  });

  it("keeps task batch order stable when task counts change", () => {
    const initialRows = getTaskBatchRows([
      { id: "parents-1", title: "Pay parents", scheduleGroupId: "parents", scheduleGroupName: "Parents" },
      { id: "aquarium-1", title: "Water plant", scheduleGroupId: "aquarium", scheduleGroupName: "Aquarium" },
      { id: "aquarium-2", title: "Refill fish food", scheduleGroupId: "aquarium", scheduleGroupName: "Aquarium" }
    ]);
    const movedRows = getTaskBatchRows([
      { id: "parents-1", title: "Pay parents", scheduleGroupId: "parents", scheduleGroupName: "Parents" },
      { id: "parents-2", title: "Get a haircut", scheduleGroupId: "parents", scheduleGroupName: "Parents" },
      { id: "parents-3", title: "Get cash", scheduleGroupId: "parents", scheduleGroupName: "Parents" },
      { id: "aquarium-1", title: "Water plant", scheduleGroupId: "aquarium", scheduleGroupName: "Aquarium" }
    ]);

    assert.deepStrictEqual(initialRows.map((row) => row.groupName), ["Aquarium", "Parents"]);
    assert.deepStrictEqual(movedRows.map((row) => row.groupName), ["Aquarium", "Parents"]);
    assert.deepStrictEqual(movedRows.map((row) => row.taskCount), [1, 3]);
  });

  it("renders only the reminder report section when reminders is active", () => {
    state.reportActiveSection = "reminders";
    renderReport([
      {
        id: "task-reminder-1",
        title: "Pay rent",
        priority: 4,
        reminders: [
          {
            id: "rem-1",
            days: 3,
            remindAt: "2026-01-08T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      }
    ]);
    const timemapCard = findByTestAttr(domRefs.reportList, "report-timemap-card");
    const repeatCard = findByTestAttr(domRefs.reportList, "report-repeat-card");
    const reminderCard = findByTestAttr(domRefs.reportList, "report-reminder-card");
    const sectionButtons = findAllByTestAttr(domRefs.reportList, "report-section-button");
    assert.strictEqual(timemapCard, null);
    assert.strictEqual(repeatCard, null);
    assert.ok(reminderCard);
    assert.strictEqual(sectionButtons[0].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[1].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[2].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[3].attributes["aria-pressed"], "false");
    assert.strictEqual(sectionButtons[4].attributes["aria-pressed"], "true");
    assert.strictEqual(sectionButtons[5].attributes["aria-pressed"], "false");
  });

  it("renders only when the report view is active", () => {
    domRefs.appShell.dataset.activeView = "tasks";
    assert.strictEqual(renderReportIfVisible([]), false);
    assert.strictEqual(domRefs.reportList.children.length, 0);

    domRefs.appShell.dataset.activeView = "report";
    assert.strictEqual(renderReportIfVisible([]), true);
    const card = findByTestAttr(domRefs.reportList, "report-timemap-card");
    assert.ok(card);
  });

  it("does not render missed-task rows in the report", () => {
    const task = {
      id: "t100",
      title: "Missed task",
      scheduleStatus: "scheduled",
      missedCount: 2,
      expectedCount: 1,
      missedLastRun: 1,
      priority: 1,
      durationMin: 30,
      timeMapIds: [],
      repeat: { type: "custom", unit: "week" }
    };
    renderReport([task]);
    const row = findByTestAttr(domRefs.reportList, "report-missed-row");
    const card = findByTestAttr(domRefs.reportList, "report-timemap-card");
    assert.strictEqual(row, null);
    assert.ok(card);
    assert.strictEqual(domRefs.reportBadge.textContent, "");
    assert.strictEqual(domRefs.reportBadge.classList.contains("hidden"), true);
  });

  it("renders repeat schedule groups with their tasks", () => {
    state.reportActiveSection = "repeats";
    renderReport([
      {
        id: "repeat-1",
        title: "Monthly review",
        priority: 2,
        repeat: { type: "custom", unit: "day", interval: 30, dayMode: "completion" }
      },
      {
        id: "repeat-2",
        title: "Quarterly planning",
        priority: 5,
        repeat: { type: "custom", unit: "day", interval: 60, dayMode: "completion" }
      },
      {
        id: "repeat-4",
        title: "Bi-monthly chores",
        priority: 4,
        repeat: { type: "custom", unit: "day", interval: 60, dayMode: "completion" }
      },
      {
        id: "repeat-5",
        title: "Pay utilities",
        priority: 1,
        repeat: { type: "custom", unit: "day", interval: 30, dayMode: "completion" }
      },
      {
        id: "repeat-6",
        title: "Water plants",
        priority: 3,
        repeat: { type: "custom", unit: "day", interval: 30, dayMode: "completion" }
      },
      {
        id: "repeat-7",
        title: "Kitchen reset",
        priority: 5,
        repeat: { type: "custom", unit: "day", interval: 7, dayMode: "completion" }
      },
      {
        id: "repeat-3",
        title: "Weekly cleanup",
        priority: 3,
        repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [1, 5] }
      }
    ]);
    const repeatCard = findByTestAttr(domRefs.reportList, "report-repeat-card");
    const schedulerLabels = findAllByTestAttr(domRefs.reportList, "report-repeat-scheduler");
    const counts = findAllByTestAttr(domRefs.reportList, "report-repeat-count");
    const previews = findAllByTestAttr(domRefs.reportList, "report-repeat-preview");
    const previewChips = findAllByTestAttr(previews[0], "report-repeat-task");
    const previewLabels = findAllByTestAttr(previews[0], "report-repeat-task-label");
    const weeklyLabels = findAllByTestAttr(previews[1], "report-repeat-task-label");
    const more = findByTestAttr(domRefs.reportList, "report-repeat-more");
    const moreToggle = findByTestAttr(domRefs.reportList, "report-repeat-more-toggle");
    const moreList = findByTestAttr(domRefs.reportList, "report-repeat-more-list");
    assert.ok(repeatCard);
    assert.strictEqual(schedulerLabels.length, 2);
    assert.strictEqual(schedulerLabels[0].textContent, "From last completed day");
    assert.strictEqual(counts[0].textContent, "6 tasks");
    assert.strictEqual(counts[1].textContent, "1 task");
    assert.strictEqual(schedulerLabels[1].textContent, "Weekly");
    assert.deepStrictEqual(
      previewLabels.map((chip) => chip.textContent),
      ["Quarterly planning", "Bi-monthly chores", "Water plants"]
    );
    assert.deepStrictEqual(
      previewChips.map((chip) => chip.dataset.repeatTaskId),
      ["repeat-2", "repeat-4", "repeat-6"]
    );
    assert.deepStrictEqual(
      previewChips.map((chip) => chip.dataset.reportRepeatDropTask),
      ["repeat-2", "repeat-4", "repeat-6"]
    );
    assert.deepStrictEqual(
      previewChips.map((chip) => chip.draggable),
      [true, true, true]
    );
    assert.deepStrictEqual(weeklyLabels.map((chip) => chip.textContent), ["Weekly cleanup"]);
    assert.strictEqual(previewChips[0].dataset.priority, "5");
    assert.ok((findByTestAttr(previewChips[0], "report-repeat-task-priority").style.backgroundColor || "").includes("--color-priority-5-rgb"));
    assert.ok((findByTestAttr(previewChips[1], "report-repeat-task-priority").style.backgroundColor || "").includes("--color-priority-4-rgb"));
    assert.strictEqual(previewChips[0].title, undefined);
    assert.strictEqual(
      previewChips[0].attributes["data-skedpal-tooltip"],
      "Every 60 days, from last completed day"
    );
    assert.ok(more);
    assert.ok(moreToggle);
    assert.ok(moreList);
    assert.strictEqual(moreToggle.textContent, "+3 more");
    assert.ok((moreList.className || "").includes("hidden"));
    assert.strictEqual(moreList.children.length, 0);
    setReportOverflowExpanded(moreList, true);
    const moreGroupLabels = findAllByTestAttr(moreList, "report-repeat-more-group-label");
    const moreGroupLists = findAllByTestAttr(moreList, "report-repeat-more-group-list");
    assert.deepStrictEqual(
      moreGroupLabels.map((group) => group.textContent),
      [
        "Every 60 days, from last completed day",
        "Every 30 days, from last completed day",
        "Every 7 days, from last completed day"
      ]
    );
    assert.deepStrictEqual(
      findAllByTestAttr(moreGroupLists[0], "report-repeat-task-label").map((chip) => chip.textContent),
      ["Quarterly planning", "Bi-monthly chores"]
    );
    assert.deepStrictEqual(
      findAllByTestAttr(moreGroupLists[1], "report-repeat-task-label").map((chip) => chip.textContent),
      ["Water plants", "Monthly review", "Pay utilities"]
    );
    assert.deepStrictEqual(
      findAllByTestAttr(moreGroupLists[2], "report-repeat-task-label").map((chip) => chip.textContent),
      ["Kitchen reset"]
    );
    assert.deepStrictEqual(
      moreGroupLists.map((group) => group.dataset.reportRepeatDropTask),
      ["repeat-2", "repeat-6", "repeat-7"]
    );
  });

  it("renders grouped expanded repeat tasks with fallback values", () => {
    const card = buildRepeatScheduleCard([
      {
        scheduleLabel: "From last completed day",
        taskCount: 4,
        tasks: [
          {
            id: "repeat-a", title: "Alpha", priority: 5,
            repeatSummary: "Every 60 days, from last completed day",
            nextScheduledStart: "2026-12-01T17:00:00.000Z"
          },
          { id: "repeat-b", title: "Beta", priority: 4, repeatSummary: "Every 30 days, from last completed day" },
          { id: "repeat-c", title: "Gamma preview", priority: 3, repeatSummary: "Every 14 days, from last completed day" },
          { title: "Gamma" },
          { id: "repeat-d", title: "Delta", priority: 2, repeatSummary: "Every 30 days, from last completed day" }
        ]
      }
    ]);
    setReportOverflowExpanded(findByTestAttr(card, "report-repeat-more-list"), true);
    const chips = findAllByTestAttr(card, "report-repeat-task");
    const labels = findAllByTestAttr(card, "report-repeat-task-label");
    const groupLabels = findAllByTestAttr(card, "report-repeat-more-group-label");
    const gammaIndex = labels.findIndex((chip) => chip.textContent === "Gamma");
    assert.ok(card);
    assert.strictEqual(chips[gammaIndex].dataset.repeatTaskId, "");
    assert.strictEqual(chips[gammaIndex].dataset.priority, "0");
    assert.strictEqual(chips[gammaIndex].title, undefined);
    assert.strictEqual(findByTestAttr(chips[gammaIndex], "report-repeat-task-next").textContent, "Unscheduled");
    const nextTime = findByTestAttr(chips[0], "report-repeat-task-next");
    assert.strictEqual(nextTime.attributes.datetime, "2026-12-01T17:00:00.000Z");
    assert.strictEqual(chips[gammaIndex].attributes["data-skedpal-tooltip"], "Repeat schedule");
    assert.ok((findByTestAttr(chips[gammaIndex], "report-repeat-task-priority").style.backgroundColor || "").includes("--color-priority-1-rgb"));
    assert.deepStrictEqual(
      labels.map((chip) => chip.textContent),
      ["Alpha", "Beta", "Gamma preview", "Alpha", "Beta", "Delta", "Gamma preview", "Gamma"]
    );
    assert.deepStrictEqual(
      groupLabels.map((group) => group.textContent),
      [
        "Every 60 days, from last completed day",
        "Every 30 days, from last completed day",
        "Every 14 days, from last completed day",
        "Repeat schedule"
      ]
    );
  });

  it("shows weekly minimum gap in expanded repeat report group labels", () => {
    state.reportActiveSection = "repeats";
    state.reportExpandedRepeatSchedules = new Set(["Weekly"]);
    renderReport([
      {
        id: "weekly-a",
        title: "Alpha",
        priority: 1,
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [0, 1, 2],
          weeklyMode: "any",
          weeklyAnyCount: 2,
          weeklyMinimumGapHours: 0
        }
      },
      {
        id: "weekly-b",
        title: "Beta",
        priority: 1,
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [0, 1, 2],
          weeklyMode: "any",
          weeklyAnyCount: 2,
          weeklyMinimumGapHours: 0
        }
      },
      {
        id: "weekly-c",
        title: "Gamma",
        priority: 1,
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [0, 1, 2],
          weeklyMode: "any",
          weeklyAnyCount: 2,
          weeklyMinimumGapHours: 0
        }
      },
      {
        id: "weekly-d",
        title: "Delta",
        priority: 1,
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [0, 1, 2],
          weeklyMode: "any",
          weeklyAnyCount: 2,
          weeklyMinimumGapHours: 0
        }
      }
    ]);

    const moreGroupLabels = findAllByTestAttr(domRefs.reportList, "report-repeat-more-group-label");
    assert.deepStrictEqual(
      moreGroupLabels.map((group) => group.textContent),
      ["Every 1 week, on any of Sun, Mon, Tue, min gap 0 hours"]
    );
  });

  it("falls back to an empty repeat schedule label on toggle metadata", () => {
    const card = buildRepeatScheduleCard([
      {
        scheduleLabel: "",
        taskCount: 4,
        tasks: [
          { id: "repeat-a", title: "Alpha", priority: 5, repeatSummary: "Every 60 days" },
          { id: "repeat-b", title: "Beta", priority: 4, repeatSummary: "Every 30 days" },
          { id: "repeat-c", title: "Gamma", priority: 3, repeatSummary: "Every 14 days" },
          { id: "repeat-d", title: "Delta", priority: 2, repeatSummary: "Every 7 days" }
        ]
      }
    ]);
    const toggle = findByTestAttr(card, "report-repeat-more-toggle");
    assert.ok(toggle);
    assert.strictEqual(toggle.attributes["data-report-repeat-schedule"], "");
    assert.strictEqual(toggle.dataset.reportRepeatSchedule, "");
  });

  it("keeps repeat groups expanded when the schedule is stored in state", () => {
    state.reportActiveSection = "repeats";
    state.reportExpandedRepeatSchedules = new Set(["From last completed day"]);
    renderReport([
      {
        id: "repeat-1",
        title: "Monthly review",
        priority: 2,
        repeat: { type: "custom", unit: "day", interval: 30, dayMode: "completion" }
      },
      {
        id: "repeat-2",
        title: "Quarterly planning",
        priority: 5,
        repeat: { type: "custom", unit: "day", interval: 60, dayMode: "completion" }
      },
      {
        id: "repeat-4",
        title: "Bi-monthly chores",
        priority: 4,
        repeat: { type: "custom", unit: "day", interval: 60, dayMode: "completion" }
      },
      {
        id: "repeat-5",
        title: "Pay utilities",
        priority: 1,
        repeat: { type: "custom", unit: "day", interval: 30, dayMode: "completion" }
      },
      {
        id: "repeat-6",
        title: "Water plants",
        priority: 3,
        repeat: { type: "custom", unit: "day", interval: 30, dayMode: "completion" }
      },
      {
        id: "repeat-7",
        title: "Kitchen reset",
        priority: 5,
        repeat: { type: "custom", unit: "day", interval: 7, dayMode: "completion" }
      }
    ]);
    const moreToggle = findByTestAttr(domRefs.reportList, "report-repeat-more-toggle");
    const previewList = findByTestAttr(domRefs.reportList, "report-repeat-preview");
    const moreList = findByTestAttr(domRefs.reportList, "report-repeat-more-list");
    assert.ok(moreToggle);
    assert.strictEqual(moreToggle.textContent, "Show less");
    assert.strictEqual(moreToggle.attributes["aria-expanded"], "true");
    assert.strictEqual(previewList.classList.contains("hidden"), true);
    assert.strictEqual(moreList.classList.contains("hidden"), false);
  });

  it("renders the repeat card empty state directly", () => {
    const card = buildRepeatScheduleCard([]);
    const empty = findByTestAttr(card, "report-repeat-empty");
    assert.ok(empty);
    assert.strictEqual(empty.textContent, "No repeating tasks.");
  });

  it("renders reminder groups with their tasks", () => {
    state.reportActiveSection = "reminders";
    renderReport([
      {
        id: "reminder-1",
        title: "Pay rent",
        priority: 5,
        reminders: [
          {
            id: "rem-1",
            days: 3,
            remindAt: "2026-01-08T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      },
      {
        id: "reminder-2",
        title: "Refill meds",
        priority: 3,
        reminders: [
          {
            id: "rem-2",
            days: 1,
            remindAt: "2026-01-06T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      },
      {
        id: "reminder-3",
        title: "Change AC filter",
        priority: 2,
        reminders: [
          {
            id: "rem-3",
            days: 7,
            remindAt: "2026-01-12T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "repeat",
            repeatMode: "last-reminded"
          }
        ]
      },
      {
        id: "reminder-4",
        title: "File receipts",
        priority: 4,
        reminders: [
          {
            id: "rem-4",
            days: 14,
            remindAt: "2026-01-19T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "repeat",
            repeatMode: "last-reminded"
          }
        ]
      },
      {
        id: "reminder-5",
        title: "Book dentist",
        priority: 1,
        reminders: [
          {
            id: "rem-5",
            days: 2,
            remindAt: "2026-01-07T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      },
      {
        id: "reminder-6",
        title: "Renew passport",
        priority: 2,
        reminders: [
          {
            id: "rem-6",
            days: 5,
            remindAt: "2026-01-10T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      },
      {
        id: "reminder-7",
        title: "Water plants",
        priority: 2,
        reminders: [
          {
            id: "rem-7",
            days: 30,
            remindAt: "2026-02-04T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: "",
            dismissedAt: "2026-01-05T12:30:00.000Z"
          }
        ]
      }
    ]);
    const reminderCard = findByTestAttr(domRefs.reportList, "report-reminder-card");
    const schedulerLabels = findAllByTestAttr(domRefs.reportList, "report-reminder-scheduler");
    const counts = findAllByTestAttr(domRefs.reportList, "report-reminder-count");
    const previews = findAllByTestAttr(domRefs.reportList, "report-reminder-preview");
    const previewLabels = findAllByTestAttr(previews[0], "report-reminder-task-label");
    const previewChips = findAllByTestAttr(previews[0], "report-reminder-task");
    const moreToggle = findByTestAttr(domRefs.reportList, "report-reminder-more-toggle");
    const moreList = findByTestAttr(domRefs.reportList, "report-reminder-more-list");
    assert.ok(reminderCard);
    assert.deepStrictEqual(
      schedulerLabels.map((item) => item.textContent),
      ["One-time reminders", "Repeating reminders"]
    );
    assert.deepStrictEqual(counts.map((item) => item.textContent), ["4 reminders", "2 reminders"]);
    assert.deepStrictEqual(
      previewLabels.map((item) => item.textContent),
      ["Refill meds", "Book dentist", "Pay rent"]
    );
    assert.deepStrictEqual(
      previewChips.map((chip) => chip.dataset.reminderTaskId),
      ["reminder-2", "reminder-5", "reminder-1"]
    );
    assert.strictEqual(previewChips[0].title, undefined);
    assert.strictEqual(previewChips[1].title, undefined);
    assert.strictEqual(previewChips[2].title, undefined);
    assert.ok(moreToggle);
    assert.ok(moreList);
    assert.strictEqual(moreToggle.textContent, "+1 more");
    assert.strictEqual(moreList.children.length, 0);
    setReportOverflowExpanded(moreList, true);
    const moreGroupLabels = findAllByTestAttr(moreList, "report-reminder-more-group-label");
    assert.deepStrictEqual(
      moreGroupLabels.map((item) => item.textContent),
      ["In 1 day", "In 2 days", "In 3 days", "In 5 days"]
    );
  });

  it("renders reminder empty state when there are no active reminders", () => {
    state.reportActiveSection = "reminders";
    renderReport([
      {
        id: "reminder-none",
        title: "No reminder task",
        reminders: []
      }
    ]);
    const reminderEmpty = findByTestAttr(domRefs.reportList, "report-reminder-empty");
    assert.ok(reminderEmpty);
    assert.strictEqual(reminderEmpty.textContent, "No active reminders.");
  });

  it("renders reminder card empty state directly", () => {
    const card = buildReminderScheduleCard([]);
    const empty = findByTestAttr(card, "report-reminder-empty");
    assert.ok(empty);
    assert.strictEqual(empty.textContent, "No active reminders.");
  });

  it("renders reminder card empty state for missing rows input", () => {
    const card = buildReminderScheduleCard(null);
    const empty = findByTestAttr(card, "report-reminder-empty");
    assert.ok(empty);
    assert.strictEqual(empty.textContent, "No active reminders.");
  });

  it("renders reminder chip fallback values", () => {
    const card = buildReminderScheduleCard([
      {
        scheduleLabel: "One-time reminders",
        taskCount: 4,
        tasks: [
          {
            id: "reminder-a", title: "Alpha", priority: 5, reminderSummary: "In 1 day",
            reminder: { remindAt: "2026-12-02T17:00:00.000Z" }
          },
          { id: "reminder-b", title: "Beta", priority: 4, reminderSummary: "In 2 days" },
          { id: "reminder-c", title: "Gamma", priority: 3, reminderSummary: "In 3 days" },
          { title: "Delta" }
        ]
      }
    ], {
      expandedSchedules: new Set(["One-time reminders"])
    });
    const chips = findAllByTestAttr(card, "report-reminder-task");
    const labels = findAllByTestAttr(card, "report-reminder-task-label");
    const deltaIndex = labels.findIndex((item) => item.textContent === "Delta");
    assert.ok(card);
    assert.strictEqual(chips[deltaIndex].dataset.reminderTaskId, "");
    assert.strictEqual(chips[deltaIndex].dataset.priority, "0");
    assert.strictEqual(chips[deltaIndex].title, undefined);
    assert.strictEqual(chips[deltaIndex].attributes["data-skedpal-tooltip"], "Reminder");
    assert.strictEqual(findByTestAttr(chips[deltaIndex], "report-reminder-task-next").textContent, "No time set");
    assert.strictEqual(findByTestAttr(chips[0], "report-reminder-task-next").attributes.datetime, "2026-12-02T17:00:00.000Z");
    assert.ok((findByTestAttr(chips[deltaIndex], "report-reminder-task-priority").style.backgroundColor || "").includes("--color-priority-1-rgb"));
  });

  it("falls back to an empty reminder schedule label on toggle metadata", () => {
    const card = buildReminderScheduleCard([
      {
        scheduleLabel: "",
        taskCount: 4,
        tasks: [
          { id: "reminder-a", title: "Alpha", priority: 5, reminderSummary: "In 1 day" },
          { id: "reminder-b", title: "Beta", priority: 4, reminderSummary: "In 2 days" },
          { id: "reminder-c", title: "Gamma", priority: 3, reminderSummary: "In 3 days" },
          { id: "reminder-d", title: "Delta", priority: 2, reminderSummary: "In 4 days" }
        ]
      }
    ]);
    const toggle = findByTestAttr(card, "report-reminder-more-toggle");
    assert.ok(toggle);
    assert.strictEqual(toggle.attributes["data-report-reminder-schedule"], "");
    assert.strictEqual(toggle.dataset.reportReminderSchedule, "");
  });

  it("keeps reminder groups expanded when the schedule is stored in state", () => {
    state.reportActiveSection = "reminders";
    state.reportExpandedReminderSchedules = new Set(["One-time reminders"]);
    renderReport([
      {
        id: "reminder-1",
        title: "Pay rent",
        priority: 5,
        reminders: [
          {
            id: "rem-1",
            days: 3,
            remindAt: "2026-01-08T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      },
      {
        id: "reminder-2",
        title: "Refill meds",
        priority: 3,
        reminders: [
          {
            id: "rem-2",
            days: 1,
            remindAt: "2026-01-06T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      },
      {
        id: "reminder-5",
        title: "Book dentist",
        priority: 1,
        reminders: [
          {
            id: "rem-5",
            days: 2,
            remindAt: "2026-01-07T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      },
      {
        id: "reminder-7",
        title: "Renew passport",
        priority: 2,
        reminders: [
          {
            id: "rem-7",
            days: 5,
            remindAt: "2026-01-10T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      }
    ]);
    const moreToggle = findByTestAttr(domRefs.reportList, "report-reminder-more-toggle");
    const previewList = findByTestAttr(domRefs.reportList, "report-reminder-preview");
    const moreList = findByTestAttr(domRefs.reportList, "report-reminder-more-list");
    assert.ok(moreToggle);
    assert.strictEqual(moreToggle.textContent, "Show less");
    assert.strictEqual(moreToggle.attributes["aria-expanded"], "true");
    assert.strictEqual(previewList.classList.contains("hidden"), true);
    assert.strictEqual(moreList.classList.contains("hidden"), false);
  });

  it("builds reminder schedule rows from active reminders only", () => {
    const rows = getReminderScheduleRows([
      {
        id: "task-a",
        title: "Alpha",
        priority: 4,
        reminders: [
          {
            id: "ra",
            days: 2,
            remindAt: "2026-01-07T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          },
          {
            id: "rb",
            days: 7,
            remindAt: "2026-01-12T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "repeat",
            repeatMode: "last-reminded"
          }
        ]
      },
      {
        id: "task-b",
        title: "Beta",
        priority: 2,
        completed: true,
        reminders: [
          {
            id: "rc",
            days: 1,
            remindAt: "2026-01-06T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      }
    ]);
    assert.deepStrictEqual(
      rows.map((row) => row.scheduleLabel),
      ["One-time reminders", "Repeating reminders"]
    );
    assert.deepStrictEqual(
      rows[0].tasks.map((task) => task.reminderSummary),
      ["In 2 days"]
    );
    assert.deepStrictEqual(
      rows[1].tasks.map((task) => task.reminderSummary),
      ["Every 7 days, from last reminded day"]
    );
  });

  it("sorts reminder rows by title when timing, days, and priority match", () => {
    const rows = getReminderScheduleRows([
      {
        id: "task-b",
        title: "Beta",
        priority: 4,
        reminders: [
          {
            id: "rb",
            days: 2,
            remindAt: "2026-01-07T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      },
      {
        id: "task-a",
        title: "Alpha",
        priority: 4,
        reminders: [
          {
            id: "ra",
            days: 2,
            remindAt: "2026-01-07T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      }
    ]);
    assert.deepStrictEqual(
      rows[0].tasks.map((task) => task.title),
      ["Alpha", "Beta"]
    );
  });

  it("uses fallback reminder task fields and skips subtasks", () => {
    const rows = getReminderScheduleRows([
      {
        id: "",
        title: "",
        reminders: [
          {
            id: "fallback-reminder",
            days: 1,
            remindAt: "2026-01-06T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      },
      {
        id: "subtask-reminder",
        title: "Child reminder",
        subtaskParentId: "parent-task",
        reminders: [
          {
            id: "subtask-reminder-entry",
            days: 2,
            remindAt: "2026-01-07T12:00:00.000Z",
            createdAt: "2026-01-05T12:00:00.000Z",
            cadence: "once",
            repeatMode: ""
          }
        ]
      }
    ]);
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].tasks.length, 1);
    assert.strictEqual(rows[0].tasks[0].id, "");
    assert.strictEqual(rows[0].tasks[0].title, "Untitled task");
    assert.strictEqual(rows[0].tasks[0].priority, 0);
  });

  it("formats reminder summaries across fallback, minute, hour, day, and repeat labels", () => {
    assert.strictEqual(formatReminderDaysLabel(0, "In"), "Soon");
    assert.strictEqual(formatReminderDaysLabel(0, "Every"), "Repeats soon");
    assert.strictEqual(formatReminderDaysLabel(1 / 48, "In"), "In 30 minutes");
    assert.strictEqual(formatReminderDaysLabel(0.5, "Every"), "Every 12 hours");
    assert.strictEqual(formatReminderDaysLabel(2, "In"), "In 2 days");
  });

  it("renders the repeat card empty state for missing rows input", () => {
    const card = buildRepeatScheduleCard(null);
    const empty = findByTestAttr(card, "report-repeat-empty");
    assert.ok(empty);
    assert.strictEqual(empty.textContent, "No repeating tasks.");
  });

  it("renders a repeat empty state when there are no repeating tasks", () => {
    state.reportActiveSection = "repeats";
    renderReport([
      {
        id: "single-task",
        title: "One-off",
        scheduleStatus: "scheduled",
        repeat: { type: "none" }
      }
    ]);
    const repeatEmpty = findByTestAttr(domRefs.reportList, "report-repeat-empty");
    assert.ok(repeatEmpty);
    assert.strictEqual(repeatEmpty.textContent, "No repeating tasks.");
  });

  it("renders timemap usage rows when data is available", () => {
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
      state.tasksTimeMapsCache = [
        {
          id: "tm-over",
          name: "Over",
          color: "#f97316",
          rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }]
        }
      ];
      state.settingsCache = { ...state.settingsCache, schedulingHorizonDays: 1 };
      const tasks = [
        {
          id: "t200",
          title: "Alpha task",
          priority: 1,
          scheduleStatus: "scheduled",
          missedCount: 0,
          expectedCount: 0,
          timeMapIds: ["tm-over"],
          scheduledInstances: [
            {
              start: "2026-01-05T09:00:00.000Z",
              end: "2026-01-05T11:00:00.000Z",
              timeMapId: "tm-over"
            }
          ]
        },
        {
          id: "t201",
          title: "Beta task",
          priority: 4,
          scheduleStatus: "scheduled",
          missedCount: 0,
          expectedCount: 0,
          timeMapIds: ["tm-over"],
          timeMapOverrides: {
            "tm-over": { rules: [{ day: 1, startTime: "10:00", endTime: "11:00" }] }
          },
          scheduledInstances: []
        }
      ];
      renderReport(tasks);
      const row = findByTestAttr(domRefs.reportList, "report-timemap-row");
      const meta = findByTestAttr(domRefs.reportList, "report-timemap-meta");
      const searchInput = findByTestAttr(domRefs.reportList, "report-timemap-search-input");
      const assignedTitle = findByTestAttr(domRefs.reportList, "report-timemap-assigned-title");
      const assignedTasks = findAllByTestAttr(domRefs.reportList, "report-timemap-assigned-task");
      const assignedLabels = findAllByTestAttr(
        domRefs.reportList,
        "report-timemap-assigned-task-label"
      );
      const overrideIndicators = findAllByTestAttr(
        domRefs.reportList,
        "report-timemap-assigned-task-override"
      );
      assert.ok(row);
      assert.ok(meta);
      assert.ok(searchInput);
      assert.ok(assignedTitle);
      assert.strictEqual(row.dataset.reportTimemapId, "tm-over");
      assert.strictEqual(assignedTitle.textContent, "Tasks (2):");
      assert.strictEqual(assignedTasks.length, 2);
      assert.strictEqual(assignedLabels[0].textContent, "Beta task");
      assert.strictEqual(assignedLabels[1].textContent, "Alpha task");
      assert.strictEqual(assignedTasks[0].dataset.priority, "4");
      assert.strictEqual(assignedTasks[1].dataset.priority, "1");
      assert.ok((assignedTasks[0].style.backgroundColor || "").includes("--color-priority-4-rgb"));
      assert.ok((assignedTasks[1].style.backgroundColor || "").includes("--color-priority-1-rgb"));
      assert.strictEqual(assignedTasks[0].dataset.reportTimemapTask, "t201");
      assert.strictEqual(assignedTasks[1].dataset.reportTimemapTask, "t200");
      assert.strictEqual(assignedTasks[0].dataset.reportTimemapSourceId, "tm-over");
      assert.strictEqual(assignedTasks[1].dataset.reportTimemapSourceId, "tm-over");
      assert.strictEqual(assignedTasks[0].draggable, true);
      assert.strictEqual(assignedTasks[1].draggable, true);
      assert.strictEqual(overrideIndicators.length, 1);
      assert.strictEqual(overrideIndicators[0], assignedTasks[0].children[1]);
      assert.strictEqual(overrideIndicators[0].className, "custom-timemap-indicator");
      assert.strictEqual(
        overrideIndicators[0].attributes["data-skedpal-tooltip"],
        "This task uses a custom TimeMap"
      );
      assert.strictEqual(assignedTasks[0].title, undefined);
      assert.strictEqual(assignedTasks[1].title, undefined);
      assert.strictEqual(
        assignedTasks[0].attributes["aria-label"],
        "Beta task - Priority: P2 - high priority - Open task in Tasks view"
      );
      assert.strictEqual(row.open, false);
      assert.strictEqual(findByTestAttr(row, "report-timemap-scheduled-value").textContent, "2h");
      assert.strictEqual(findByTestAttr(row, "report-timemap-capacity-value").textContent, "1h");
      assert.strictEqual(findByTestAttr(row, "report-timemap-task-count-value").textContent, "2");
      assert.ok(findByTestAttr(domRefs.reportList, "report-timemap-over"));
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("waits for report external events before rendering initial timemap rows", () => {
    const tasks = [
      {
        id: "cache-task",
        title: "Cached task",
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-cache"],
        scheduledInstances: []
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-cache", name: "Cache", rules: [] }];
    state.calendarExternalRangeKey = "google-calendar-events:calendar-ui:range";
    renderReport(tasks);
    assert.ok(findByTestAttr(domRefs.reportList, "report-timemap-loading"));
    assert.strictEqual(findByTestAttr(domRefs.reportList, "report-timemap-row"), null);
  });

  it("reuses the rendered timemap report when cached data is unchanged", () => {
    const tasks = [
      {
        id: "cache-task",
        title: "Cached task",
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-cache"],
        scheduledInstances: []
      }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-cache", name: "Cache", rules: [] }];
    renderReport(tasks);
    const firstCard = findByTestAttr(domRefs.reportList, "report-timemap-card");
    renderReport(tasks);
    const secondCard = findByTestAttr(domRefs.reportList, "report-timemap-card");
    assert.strictEqual(secondCard, firstCard);
  });

  it("reuses cached timemap report data when the inputs are unchanged", () => {
    const tasks = [
      {
        id: "cache-task",
        title: "Cached task",
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-cache"],
        scheduledInstances: []
      }
    ];
    const timeMaps = [{ id: "tm-cache", name: "Cache", rules: [] }];
    state.tasksTimeMapsCache = timeMaps;
    const first = getCachedTimeMapReportData(tasks, timeMaps, state.settingsCache);
    const second = getCachedTimeMapReportData(tasks, timeMaps, state.settingsCache);
    assert.strictEqual(second, first);
    assert.strictEqual(state.reportTimeMapUsageCache?.data, first);
  });

  it("refreshes cached timemap report data after report prewarm fetches external events", () => {
    const tasks = [
      {
        id: "prewarm-task",
        title: "Prewarm task",
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-prewarm"],
        scheduledInstances: []
      }
    ];
    const timeMaps = [{ id: "tm-prewarm", name: "Prewarm", rules: [] }];
    state.tasksCache = tasks;
    state.tasksTimeMapsCache = timeMaps;
    assert.strictEqual(handleReportPrewarmExternalResult(false), false);
    assert.strictEqual(state.reportTimeMapUsageCache, null);

    assert.strictEqual(handleReportPrewarmExternalResult(true), true);
    assert.strictEqual(state.reportTimeMapUsageCache?.tasks, tasks);
    assert.strictEqual(state.reportTimeMapUsageCache?.timeMaps, timeMaps);
  });

  it("invalidates cached timemap report data when external events change", () => {
    const tasks = [
      {
        id: "cache-task",
        title: "Cached task",
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-cache"],
        scheduledInstances: []
      }
    ];
    const timeMaps = [{ id: "tm-cache", name: "Cache", rules: [] }];
    state.tasksTimeMapsCache = timeMaps;
    state.calendarExternalRangeKey = "google-calendar-events:report:range";
    state.calendarExternalEvents = [];
    const first = getCachedTimeMapReportData(tasks, timeMaps, state.settingsCache);
    state.calendarExternalEvents = [
      {
        id: "ext-1",
        calendarId: "cal-1",
        start: "2026-01-05T09:00:00.000Z",
        end: "2026-01-05T10:00:00.000Z"
      }
    ];
    const second = getCachedTimeMapReportData(tasks, timeMaps, state.settingsCache);
    assert.notStrictEqual(second, first);
  });

  it("reuses cached timemap usage data when external snapshot metadata matches", () => {
    const tasks = [
      {
        id: "cache-task",
        title: "Cached task",
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-cache"],
        scheduledInstances: []
      }
    ];
    const timeMaps = [{ id: "tm-cache", name: "Cache", rules: [] }];
    const horizonStart = new Date("2026-01-05T00:00:00.000Z");
    const horizonEnd = new Date("2026-01-06T23:59:59.999Z");
    state.calendarExternalRangeKey = "report-range";
    state.calendarExternalLastSyncedAt = "2026-01-05T08:00:00.000Z";
    state.calendarExternalCacheBustedAt = "2026-01-04T08:00:00.000Z";
    const first = getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
    const second = getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
    assert.strictEqual(second, first);
  });

  it("reuses cached timemap usage data when same external events get a new array", () => {
    const tasks = [
      {
        id: "cache-task",
        title: "Cached task",
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-cache"],
        scheduledInstances: []
      }
    ];
    const timeMaps = [{ id: "tm-cache", name: "Cache", rules: [] }];
    const horizonStart = new Date("2026-01-05T00:00:00.000Z");
    const horizonEnd = new Date("2026-01-06T23:59:59.999Z");
    state.calendarExternalRangeKey = "report-range";
    state.calendarExternalLastSyncedAt = "2026-01-05T08:00:00.000Z";
    state.calendarExternalCacheBustedAt = "2026-01-04T08:00:00.000Z";
    state.calendarExternalEvents = [
      {
        id: "ext-1",
        calendarId: "cal-1",
        start: "2026-01-05T09:00:00.000Z",
        end: "2026-01-05T10:00:00.000Z"
      }
    ];
    const first = getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
    state.calendarExternalEvents = [
      {
        id: "ext-1",
        calendarId: "cal-1",
        start: "2026-01-05T09:00:00.000Z",
        end: "2026-01-05T10:00:00.000Z"
      }
    ];
    const second = getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
    assert.strictEqual(second, first);
  });

  it("reuses report timemap data while calendar external state is active", () => {
    const tasks = [
      {
        id: "cache-task",
        title: "Cached task",
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-cache"],
        scheduledInstances: []
      }
    ];
    const timeMaps = [{ id: "tm-cache", name: "Cache", rules: [] }];
    const horizonStart = new Date("2026-01-05T00:00:00.000Z");
    const horizonEnd = new Date("2026-01-06T23:59:59.999Z");
    state.calendarExternalRangeKey = "google-calendar-events:report:range";
    state.calendarExternalCacheBustedAt = "2026-01-04T08:00:00.000Z";
    state.calendarExternalEvents = [
      {
        id: "report-event",
        calendarId: "cal-1",
        start: "2026-01-05T09:00:00.000Z",
        end: "2026-01-05T10:00:00.000Z"
      }
    ];
    const first = getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
    state.calendarExternalRangeKey = "google-calendar-events:calendar-ui:range";
    state.calendarExternalEvents = [
      {
        id: "calendar-event",
        calendarId: "cal-1",
        start: "2026-01-05T12:00:00.000Z",
        end: "2026-01-05T13:00:00.000Z"
      }
    ];
    const second = getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
    assert.strictEqual(second, first);
  });

  it("reuses report timemap data while report external events are pending", () => {
    const tasks = [
      {
        id: "cache-task",
        title: "Cached task",
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-cache"],
        scheduledInstances: []
      }
    ];
    const timeMaps = [{ id: "tm-cache", name: "Cache", rules: [] }];
    const horizonStart = new Date("2026-01-05T00:00:00.000Z");
    const horizonEnd = new Date("2026-01-06T23:59:59.999Z");
    const reportKey = "google-calendar-events:report:range";
    state.calendarExternalRangeKey = reportKey;
    state.calendarExternalCacheBustedAt = "2026-01-04T08:00:00.000Z";
    state.calendarExternalEvents = [
      {
        id: "report-event",
        calendarId: "cal-1",
        start: "2026-01-05T09:00:00.000Z",
        end: "2026-01-05T10:00:00.000Z"
      }
    ];
    const first = getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
    state.calendarExternalPendingKey = reportKey;
    state.calendarExternalEvents = [
      {
        id: "calendar-event",
        calendarId: "cal-1",
        start: "2026-01-05T12:00:00.000Z",
        end: "2026-01-05T13:00:00.000Z"
      }
    ];
    const second = getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
    assert.strictEqual(second, first);
  });

  it("refreshes report timemap data after external cache bust changes", () => {
    const tasks = [
      {
        id: "cache-task",
        title: "Cached task",
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-cache"],
        scheduledInstances: []
      }
    ];
    const timeMaps = [{ id: "tm-cache", name: "Cache", rules: [] }];
    const horizonStart = new Date("2026-01-05T00:00:00.000Z");
    const horizonEnd = new Date("2026-01-06T23:59:59.999Z");
    state.calendarExternalRangeKey = "google-calendar-events:report:range";
    state.calendarExternalCacheBustedAt = "2026-01-04T08:00:00.000Z";
    const first = getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
    state.calendarExternalRangeKey = "google-calendar-events:calendar-ui:range";
    state.calendarExternalCacheBustedAt = "2026-01-05T08:00:00.000Z";
    const second = getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
    assert.notStrictEqual(second, first);
  });

  it("filters cached timemap usage rows safely when assigned tasks are missing", () => {
    const rows = filterTimeMapUsageRowsByTaskSearch([
      {
        id: "tm-safe",
        assignedTaskCount: 1
      },
      {
        id: "tm-match",
        assignedTaskCount: 1,
        assignedTasks: [{ title: "Alpha task" }]
      }
    ], "alpha");
    assert.deepStrictEqual(rows[0].assignedTasks, []);
    assert.strictEqual(rows[0].assignedTaskCount, 0);
    assert.strictEqual(rows[1].assignedTasks.length, 1);
    assert.strictEqual(rows[1].assignedTaskCount, 1);
  });

  it("hides timemap rows that have no assigned tasks", () => {
    state.tasksTimeMapsCache = [
      {
        id: "tm-empty-assignment",
        name: "Unassigned map",
        rules: []
      }
    ];
    state.settingsCache = { ...state.settingsCache, schedulingHorizonDays: 1 };
    renderReport([
      {
        id: "t300",
        title: "No map task",
        scheduleStatus: "scheduled",
        missedCount: 0,
        expectedCount: 0,
        timeMapIds: [],
        scheduledInstances: []
      }
    ]);
    const row = findByTestAttr(domRefs.reportList, "report-timemap-row");
    const timemapEmpty = findByTestAttr(domRefs.reportList, "report-timemap-empty");
    assert.strictEqual(row, null);
    assert.ok(timemapEmpty);
    assert.strictEqual(timemapEmpty.textContent, "No TimeMaps with assigned tasks.");
  });

  it("filters assigned tasks by the timemap search query", () => {
    state.reportTimeMapTaskSearch = "beta";
    state.tasksTimeMapsCache = [{ id: "tm-search", name: "Search", rules: [] }];
    renderReport([
      { id: "ta", title: "Alpha task", priority: 1, scheduleStatus: "scheduled", timeMapIds: ["tm-search"] },
      { id: "tb", title: "Beta task", priority: 3, scheduleStatus: "scheduled", timeMapIds: ["tm-search"] }
    ]);
    const searchInput = findByTestAttr(domRefs.reportList, "report-timemap-search-input");
    const assignedLabels = findAllByTestAttr(
      domRefs.reportList,
      "report-timemap-assigned-task-label"
    );
    assert.ok(searchInput);
    assert.strictEqual(searchInput.value, "beta");
    assert.strictEqual(findByTestAttr(domRefs.reportList, "report-timemap-row").open, true);
    assert.strictEqual(assignedLabels.length, 1);
    assert.strictEqual(assignedLabels[0].textContent, "Beta task");
  });

  it("matches report task search across filler words between terms", () => {
    state.reportTimeMapTaskSearch = "clean bathtub";
    state.tasksTimeMapsCache = [{ id: "tm-search-gap", name: "Search gap", rules: [] }];
    renderReport([
      {
        id: "tbath",
        title: "Clean the bathtub",
        priority: 2,
        scheduleStatus: "scheduled",
        timeMapIds: ["tm-search-gap"]
      }
    ]);
    const assignedLabels = findAllByTestAttr(
      domRefs.reportList,
      "report-timemap-assigned-task-label"
    );
    assert.strictEqual(assignedLabels.length, 1);
    assert.strictEqual(assignedLabels[0].textContent, "Clean the bathtub");
  });

  it("renders helper empty state when assigned task list is empty", () => {
    const block = buildTimeMapAssignedTasksBlock({ assignedTasks: [] });
    const empty = findByTestAttr(block, "report-timemap-assigned-empty");
    assert.ok(empty);
    assert.strictEqual(empty.textContent, "Tasks: None assigned");
  });

  it("captures and restores search focus selection for report rerenders", () => {
    const searchInput = {
      tagName: "INPUT",
      selectionStart: 1,
      selectionEnd: 4,
      focusCalls: 0,
      focusedWith: null,
      selectionRange: null,
      focus(options) {
        this.focusCalls += 1;
        this.focusedWith = options;
      },
      setSelectionRange(start, end) {
        this.selectionRange = [start, end];
      }
    };
    const reportList = {
      querySelector: (selector) => (
        selector === "[data-report-timemap-search='true']" ? searchInput : null
      )
    };
    const originalActiveElement = global.document.activeElement;
    global.document.activeElement = searchInput;
    try {
      const focusState = captureReportTimeMapSearchFocus(reportList);
      assert.deepStrictEqual(focusState, { selectionStart: 1, selectionEnd: 4 });
      restoreReportTimeMapSearchFocus(reportList, focusState);
      assert.strictEqual(searchInput.focusCalls, 1);
      assert.deepStrictEqual(searchInput.focusedWith, { preventScroll: true });
      assert.deepStrictEqual(searchInput.selectionRange, [1, 4]);
    } finally {
      global.document.activeElement = originalActiveElement;
    }
  });

  it("builds task search suggestions from assigned tasks", () => {
    const suggestions = buildTimeMapTaskSearchSuggestions([
      { id: "a", title: "Alpha", timeMapIds: ["tm1"], priority: 2 },
      { id: "b", title: "Beta", timeMapIds: ["tm2"], completed: true },
      { id: "c", title: "Child", subtaskParentId: "a", timeMapIds: ["tm1"] },
      { id: "d", title: "Delta", timeMapIds: ["tm1"], priority: 5 }
    ]);
    assert.deepStrictEqual(suggestions, ["Delta", "Alpha"]);
  });

  it("matches report search tokens while ignoring filler words and punctuation", () => {
    assert.strictEqual(
      doesReportTimeMapTaskMatchSearch("Clean the bathtub", "clean bathtub"),
      true
    );
    assert.strictEqual(
      doesReportTimeMapTaskMatchSearch("Plan, review, and ship", "plan ship"),
      true
    );
    assert.strictEqual(
      doesReportTimeMapTaskMatchSearch("Clean the bathtub", "kitchen bathtub"),
      false
    );
  });

  it("normalizes invalid report sections back to timemaps", () => {
    state.reportActiveSection = "repeats";
    const didChange = setActiveReportSection("not-real");
    assert.strictEqual(didChange, true);
    assert.strictEqual(state.reportActiveSection, "timemaps");
  });

  it("builds assigned-task map with fallback id and title", () => {
    const assigned = buildAssignedTasksByTimeMap([
      {
        id: "",
        title: "",
        timeMapIds: ["tm-fallback"]
      }
    ]);
    const tasks = assigned.get("tm-fallback") || [];
    assert.strictEqual(tasks.length, 1);
    assert.strictEqual(tasks[0].id, "task-0");
    assert.strictEqual(tasks[0].title, "Untitled task");
  });

  it("clamps out-of-range priority values when rendering chips", () => {
    const block = buildTimeMapAssignedTasksBlock({
      assignedTaskCount: 1,
      assignedTasks: [
        {
          id: "t-fallback",
          title: "",
          priority: 99
        }
      ]
    });
    const chip = findByTestAttr(block, "report-timemap-assigned-task");
    const label = findByTestAttr(block, "report-timemap-assigned-task-label");
    assert.ok(chip);
    assert.ok((chip.style.backgroundColor || "").includes("--color-priority-5-rgb"));
    assert.ok(label);
    assert.strictEqual(label.textContent, "Untitled task");
  });

  it("collapses long assigned task lists behind a more expander", () => {
    state.tasksTimeMapsCache = [
      {
        id: "tm-compact",
        name: "Compact",
        rules: []
      }
    ];
    state.settingsCache = { ...state.settingsCache, schedulingHorizonDays: 1 };
    renderReport([
      { id: "t1", title: "Task 1", scheduleStatus: "scheduled", timeMapIds: ["tm-compact"] },
      { id: "t2", title: "Task 2", scheduleStatus: "scheduled", timeMapIds: ["tm-compact"] },
      { id: "t3", title: "Task 3", scheduleStatus: "scheduled", timeMapIds: ["tm-compact"] },
      { id: "t4", title: "Task 4", scheduleStatus: "scheduled", timeMapIds: ["tm-compact"] }
    ]);
    const assignedList = findByTestAttr(domRefs.reportList, "report-timemap-assigned-list");
    const moreWrap = findByTestAttr(domRefs.reportList, "report-timemap-assigned-more");
    const moreToggle = findByTestAttr(domRefs.reportList, "report-timemap-assigned-more-toggle");
    assert.ok(assignedList);
    assert.ok(moreWrap);
    assert.ok(moreToggle);
    assert.strictEqual(moreToggle.textContent, "+1 more");
    assert.strictEqual(assignedList.children.length, 3);
    assert.strictEqual(
      assignedList.children[2].attributes?.["data-test-skedpal"],
      "report-timemap-assigned-task"
    );
    assert.ok(!assignedList.children.includes(moreWrap));
  });
});
