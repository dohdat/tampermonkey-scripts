import { createTippyStub } from "./support/tippy-stub.js";
import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { CALENDAR_REPEAT_TITLE_MATCH, CALENDAR_REPEAT_UNIT, CALENDAR_TASK_PATTERNS } from "../src/core/constants.js";

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  toggle(name, force) {
    if (force === undefined) {
      if (this.values.has(name)) {
        this.values.delete(name);
        return false;
      }
      this.values.add(name);
      return true;
    }
    if (force) {
      this.values.add(name);
      return true;
    }
    this.values.delete(name);
    return false;
  }

  contains(name) {
    return this.values.has(name);
  }
}

function matchesDataSelector(node, selector) {
  const match = selector.match(/^\[data-([a-z0-9-]+)(?:=["']?([^"'\]]+)["']?)?\]$/i);
  if (!match) {return false;}
  const attrName = `data-${match[1]}`;
  const datasetName = match[1].replace(/-([a-z0-9])/gi, (_, char) => char.toUpperCase());
  const value =
    attrName in (node.attributes || {})
      ? node.attributes[attrName]
      : node.dataset?.[datasetName];
  if (value === undefined) {return false;}
  if (match[2] === undefined) {return true;}
  return value === match[2];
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

function findAllByTestAttr(root, value, matches = []) {
  if (!root) {return matches;}
  if (root.attributes?.["data-test-skedpal"] === value) {
    matches.push(root);
  }
  for (const child of root.children || []) {
    findAllByTestAttr(child, value, matches);
  }
  return matches;
}

function findAllGlobalSearchResults(root) {
  return root?.querySelectorAll?.("[data-global-search-entry-id]") || [];
}

function findGlobalSearchResult(root) {
  return findAllGlobalSearchResults(root)[0] || null;
}

function findFilterGroup(root, filterId) {
  return findAllByTestAttr(root, "global-search-filter-group")
    .find((node) => node.attributes?.["data-global-search-filter-group"] === filterId) || null;
}

function getActiveFilterChipParts(chip) {
  return {
    group: findByTestAttr(chip, "global-search-active-filter-chip-group")?.textContent,
    value: findByTestAttr(chip, "global-search-active-filter-chip-value")?.textContent,
    removeIcon: findByTestAttr(chip, "global-search-active-filter-chip-remove")?.innerHTML
  };
}

function findActiveFilterChip(root, group, value) {
  return findAllByTestAttr(root, "global-search-active-filter-chip")
    .find((chip) => {
      const parts = getActiveFilterChipParts(chip);
      return parts.group === group && parts.value === value;
    }) || null;
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.parentElement = null;
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
    this.value = "";
    this.classList = new FakeClassList();
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  insertBefore(child, reference) {
    child.remove();
    child.parentElement = this;
    const index = reference ? this.children.indexOf(reference) : this.children.length;
    this.children.splice(index, 0, child);
    return child;
  }

  remove() {
    if (!this.parentElement) {return;}
    const siblings = this.parentElement.children;
    const index = siblings.indexOf(this);
    if (index !== -1) {siblings.splice(index, 1);}
    this.parentElement = null;
  }

  replaceChildren(...nodes) {
    this.children = [];
    nodes.forEach((node) => this.appendChild(node));
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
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
    const handler = this.listeners[event?.type];
    if (handler) {
      handler(event);
    }
    return true;
  }

  focus() {
    global.document.activeElement = this;
  }

  select() {
    this._selected = true;
  }

  scrollIntoView() {
    this._scrolled = true;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (node) => {
      if (matchesDataSelector(node, selector)) {
        matches.push(node);
      }
      (node.children || []).forEach(visit);
    };
    (this.children || []).forEach(visit);
    return matches;
  }

  closest(selector) {
    let current = this;
    const tagSelectors = selector
      .split(",")
      .map((item) => item.trim().toUpperCase())
      .filter((item) => item && !item.startsWith("["));
    while (current) {
      if (matchesDataSelector(current, selector)) {
        return current;
      }
      if (tagSelectors.includes(current.tagName)) {
        return current;
      }
      current = current.parentElement;
    }
    return null;
  }
}

function createHandledEvent(overrides = {}) {
  return {
    preventDefault: () => {},
    stopPropagation: () => {},
    stopImmediatePropagation: () => {},
    ...overrides
  };
}

function waitForGlobalSearchDebounce() {
  return new Promise((resolve) => {
    setTimeout(resolve, 240);
  });
}

function waitForGlobalSearchRenderFrame() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

async function flushAsyncHandlers() {
  await Promise.resolve();
  await Promise.resolve();
}

class FakeDocument {
  constructor() {
    this.listeners = {};
    this.body = new FakeElement("body");
    this.body.ownerDocument = this;
    this.activeElement = null;
  }

  createElement(tagName) {
    const element = new FakeElement(tagName);
    element.ownerDocument = this;
    return element;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  querySelectorAll() {
    return [];
  }

  querySelector() {
    return null;
  }

  getElementById() {
    return null;
  }
}

function createFakeDatePickerModal() {
  const modal = new FakeElement("div");
  modal.id = "date-picker-modal";
  modal.classList.add("hidden");
  const nodes = {
    summaryValue: new FakeElement("div"),
    monthLabel: new FakeElement("div"),
    grid: new FakeElement("div"),
    quickSuggested: new FakeElement("div"),
    suggestedCard: new FakeElement("div"),
    quickSoon: new FakeElement("div"),
    quickMonth: new FakeElement("div"),
    quickLater: new FakeElement("div"),
    prevBtn: new FakeElement("button"),
    nextBtn: new FakeElement("button"),
    jumpBtn: new FakeElement("button"),
    timeSection: new FakeElement("div"),
    timeToggle: new FakeElement("input"),
    timeCaption: new FakeElement("div"),
    timeQuick: new FakeElement("div"),
    timeSpinner: new FakeElement("div"),
    timeHour: new FakeElement("div"),
    timeMinute: new FakeElement("div"),
    timeMeridiem: new FakeElement("div"),
    closeBtn: new FakeElement("button"),
    cancelBtn: new FakeElement("button"),
    applyBtn: new FakeElement("button"),
    footer: new FakeElement("div"),
  };
  const selectorMap = new Map([
    ["#date-picker-summary-value", nodes.summaryValue],
    ["#date-picker-month", nodes.monthLabel],
    ["#date-picker-grid", nodes.grid],
    ["#date-picker-quick-suggested", nodes.quickSuggested],
    ["[data-test-skedpal='date-picker-card-suggested']", nodes.suggestedCard],
    ["#date-picker-quick-soon", nodes.quickSoon],
    ["#date-picker-quick-month", nodes.quickMonth],
    ["#date-picker-quick-later", nodes.quickLater],
    ["[data-date-picker-prev]", nodes.prevBtn],
    ["[data-date-picker-next]", nodes.nextBtn],
    ["#date-picker-jump", nodes.jumpBtn],
    ["[data-test-skedpal='date-picker-time-section']", nodes.timeSection],
    ["[data-test-skedpal='date-picker-time-toggle']", nodes.timeToggle],
    ["[data-test-skedpal='date-picker-time-caption']", nodes.timeCaption],
    ["#date-picker-time-quick", nodes.timeQuick],
    ["[data-test-skedpal='date-picker-time-spinner']", nodes.timeSpinner],
    ["[data-test-skedpal='date-picker-time-hour']", nodes.timeHour],
    ["[data-test-skedpal='date-picker-time-minute']", nodes.timeMinute],
    ["[data-test-skedpal='date-picker-time-meridiem']", nodes.timeMeridiem],
    ["[data-date-picker-close]", nodes.closeBtn],
    ["[data-date-picker-cancel]", nodes.cancelBtn],
    ["[data-date-picker-apply]", nodes.applyBtn],
    ["[data-test-skedpal='date-picker-footer']", nodes.footer],
  ]);
  modal.querySelector = (selector) => selectorMap.get(selector) || null;
  return { modal, nodes };
}

const previousDocument = global.document;
const previousWindow = global.window;
const importDocument = new FakeDocument();
const importElementMap = new Map();
function getImportElement(key) {
  if (!importElementMap.has(key)) {
    importElementMap.set(key, new FakeElement("div"));
  }
  return importElementMap.get(key);
}
global.document = {
  listeners: importDocument.listeners,
  body: importDocument.body,
  activeElement: importDocument.activeElement,
  addEventListener: importDocument.addEventListener.bind(importDocument),
  removeEventListener: importDocument.removeEventListener.bind(importDocument),
  querySelectorAll: () => [],
  querySelector: (selector) => getImportElement(`selector:${selector}`),
  getElementById: (id) => getImportElement(`id:${id}`),
  createElement: (tagName) => new FakeElement(tagName)
};

const {
  domRefs,
  SETTINGS_SECTION_ICON_BY_ID,
  SETTINGS_SECTION_OPTIONS,
  SUBSECTION_HOLD_UNTIL_RELEASE,
  SUBTASK_SCHEDULE_PARALLEL,
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  TASK_CACHE_UPDATED_EVENT,
  TIME_MAP_RULE_MODE_FALLBACK,
  UI_GLOBAL_SEARCH_FILTER_DEFS,
  holdIconSvg,
  priorityFlagFilledIconSvg
} = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const { activateGlobalSearchEntry } = await import("../src/ui/global-search-actions.js");
const {
  buildGlobalSearchEntries,
  getCachedGlobalSearchEntries,
  invalidateGlobalSearchEntriesCache,
  filterGlobalSearchEntries,
  groupGlobalSearchEntries
} = await import("../src/ui/global-search-index.js");
const {
  getGlobalSearchFilterSignature,
  handleGlobalSearchSavedFilterClick,
  handleGlobalSearchSavedFilterDragEnd,
  handleGlobalSearchSavedFilterDragOver,
  handleGlobalSearchSavedFilterDragStart,
  handleGlobalSearchSavedFilterDrop,
  handleGlobalSearchSavedFilterInput,
  handleGlobalSearchSavedFilterKeydown,
  normalizeGlobalSearchSavedFilters
} = await import("../src/ui/global-search-saved-filters.js");
const {
  getDynamicGlobalSearchFilterOptions,
  getGlobalSearchSavedFilterName
} = await import("../src/ui/global-search-filter-options.js");
const {
  handleGlobalSearchFiltersClick,
  handleGlobalSearchFiltersKeydown
} = await import("../src/ui/global-search-filter-events.js");
const { cleanupDatePicker } = await import("../src/ui/date-picker.js");
const {
  buildGlobalSearchSavedFilterActions
} = await import("../src/ui/global-search-saved-filter-persistence.js");
const {
  handleGlobalSearchTaskCardControlClick,
  handleGlobalSearchResultMenuClick,
  handleGlobalSearchResultMenuInput
} = await import("../src/ui/global-search-task-menu.js");
const { clearGlobalSearchSelection, openGlobalSearchBulkEdit } = await import("../src/ui/global-search-selection.js");
const {
  handleTaskSelectionDocumentClick,
  setTaskSelectionRoot
} = await import("../src/ui/tasks/task-selection-utils.js");
const { initGlobalSearch } = await import("../src/ui/global-search.js");
const { renderGlobalSearchResultGroups } = await import("../src/ui/global-search-result-renderer.js");
const {
  destroyGlobalSearchResultsVirtualizer,
  renderVirtualizedGlobalSearchResultGroups,
  shouldVirtualizeGlobalSearchResults
} = await import("../src/ui/global-search-virtualization.js");
const {
  cleanupTooltipController,
  initTooltipController
} = await import("../src/ui/tooltip.js");
const { syncGlobalSearchFilters } = await import("../src/ui/global-search-filters.js");

describe("global search", () => {
  beforeEach(() => {
    invalidateGlobalSearchEntriesCache();
    state.tasksCache = [
      {
        id: "task-1",
        title: "Laundry",
        section: "home",
        subsection: "cleaning",
        priority: 3,
        deleted: false
      }
    ];
    state.taskTemplatesCache = [
      {
        id: "template-1",
        title: "Weekly review",
        subtasks: [{ id: "sub-1", title: "Check projects" }]
      }
    ];
    state.tasksTimeMapsCache = [{ id: "timemap-1", name: "Deep Work" }];
    state.settingsCache = {
      sections: [{ id: "home", name: "Home" }],
      subsections: {
        home: [{ id: "cleaning", name: "Cleaning" }]
      }
    };
    state.pendingSettingsSave = null;
    state.expandedTaskDetails = new Set();
    state.globalSearchEntriesCache = null;
    state.taskSelectionIds = new Set();
    state.taskSelectionAnchorId = "";
    state.bulkEditSelectionIds = [];
    state.bulkEditActive = false;
    const windowListeners = new Map();
    global.window = {
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener(type, handler) {
        windowListeners.set(type, handler);
      },
      removeEventListener(type, handler) {
        if (windowListeners.get(type) === handler) {
          windowListeners.delete(type);
        }
      }
    };
  });

  afterEach(() => {
    cleanupTooltipController();
    cleanupDatePicker();
    if (typeof state.taskMenuCleanup === "function") {
      state.taskMenuCleanup();
    }
    state.taskMenuCleanup = null;
    state.taskMenuOpenId = "";
    global.document = previousDocument;
    global.window = previousWindow;
    invalidateGlobalSearchEntriesCache();
    state.globalSearchEntriesCache = null;
    domRefs.globalSearchTrigger = null;
    domRefs.globalSearchModal = null;
    domRefs.globalSearchInput = null;
    domRefs.globalSearchClear = null;
    domRefs.globalSearchMatchCount = null;
    domRefs.globalSearchSelectedCount = null;
    domRefs.globalSearchSelectAll = null;
    domRefs.globalSearchBulkEdit = null;
    domRefs.globalSearchFilterToggle = null;
    domRefs.globalSearchFilters = null;
    domRefs.globalSearchResults = null;
    domRefs.appShell = null;
    domRefs.settingsView = null;
  });

  it("indexes tasks, templates, settings, and timemaps", () => {
    const entries = buildGlobalSearchEntries({
      tasks: state.tasksCache,
      templates: state.taskTemplatesCache,
      settings: state.settingsCache,
      timeMaps: state.tasksTimeMapsCache
    });

    assert.ok(entries.some((entry) => entry.kind === "task" && entry.title === "Laundry"));
    assert.ok(entries.some((entry) => entry.kind === "template" && entry.title === "Weekly review"));
    assert.ok(entries.some((entry) => entry.kind === "timemap" && entry.title === "Deep Work"));
    for (const { id, label } of SETTINGS_SECTION_OPTIONS) {
      const entry = entries.find((candidate) => candidate.id === `settings:${id}`);
      assert.strictEqual(entry?.kind, "settings-section");
      assert.strictEqual(entry.title, label);
      assert.ok(SETTINGS_SECTION_ICON_BY_ID[id]);
      assert.strictEqual(entry.iconSvg, SETTINGS_SECTION_ICON_BY_ID[id]);
    }
    assert.ok(entries.some((entry) => entry.id === "command:reschedule" && entry.title === "Reschedule"));
  });

  it("hides completed tasks unless a completed filter is active", () => {
    const entries = buildGlobalSearchEntries({
      tasks: [
        ...state.tasksCache,
        {
          id: "task-complete",
          title: "Done already",
          section: "home",
          subsection: "cleaning",
          priority: 2,
          completed: true,
          completedAt: new Date().toISOString(),
          deleted: false
        }
      ],
      templates: state.taskTemplatesCache,
      settings: state.settingsCache,
      timeMaps: state.tasksTimeMapsCache
    });

    assert.strictEqual(entries.some((entry) => entry.id === "task:task-complete"), true);
    assert.deepStrictEqual(filterGlobalSearchEntries(entries, "Done", 40).map((entry) => entry.id), []);
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "Done", 40, { completed: "any" }).map((entry) => entry.id),
      ["task:task-complete"]
    );
    assert.ok(entries.some((entry) => entry.id === "task:task-1"));
  });

  it("handles null collections when building the global search index", () => {
    const entries = buildGlobalSearchEntries({
      tasks: null,
      templates: null,
      settings: {},
      timeMaps: null
    });

    assert.ok(entries.some((entry) => entry.kind === "command"));
    assert.ok(entries.some((entry) => entry.kind === "view"));
    assert.strictEqual(entries.some((entry) => entry.kind === "task"), false);
    assert.strictEqual(entries.some((entry) => entry.kind === "template"), false);
    assert.strictEqual(entries.some((entry) => entry.kind === "timemap"), false);
  });

  it("filters and groups results by query", () => {
    const entries = buildGlobalSearchEntries({
      tasks: state.tasksCache,
      templates: state.taskTemplatesCache,
      settings: state.settingsCache,
      timeMaps: state.tasksTimeMapsCache
    });

    const filtered = filterGlobalSearchEntries(entries, "laundry");
    const groups = groupGlobalSearchEntries(filtered);

    assert.strictEqual(filtered[0].title, "Laundry");
    assert.strictEqual(groups[0].group, "Tasks");
  });

  it("matches all supported calendar patterns and excludes unset or retired patterns", () => {
    const patterns = Object.keys(CALENDAR_TASK_PATTERNS);
    const entries = buildGlobalSearchEntries({
      tasks: [
        ...patterns.map((pattern) => ({ id: pattern, title: pattern, calendarPattern: pattern })),
        { id: "unset", title: "Unset" },
        { id: "none", title: "None", calendarPattern: "" },
        { id: "retired", title: "Retired", calendarPattern: "meeting" },
        { id: "invalid", title: "Invalid", calendarPattern: "unknown" },
        { id: "completed", title: "Completed", calendarPattern: "church", completed: true }
      ]
    });

    const filters = { moreOptions: ["has-calendar-pattern"] };
    const matches = filterGlobalSearchEntries(entries, "", 40, filters);
    assert.deepStrictEqual(matches.map((entry) => entry.id).sort(), patterns.map((pattern) => `task:${pattern}`).sort());
    const completed = filterGlobalSearchEntries(entries, "", 40, { ...filters, completed: "any" });
    assert.deepStrictEqual(completed.map((entry) => entry.id), ["task:completed"]);
  });

  it("finds calendar event repeats regardless of matching method or scheduling status", () => {
    const repeat = { type: "custom", unit: CALENDAR_REPEAT_UNIT, calendarId: "work" };
    const entries = buildGlobalSearchEntries({
      tasks: [
        { id: "series", title: "Series prep", repeat: { ...repeat, seriesId: "event-series" } },
        {
          id: "title",
          title: "Title prep",
          repeat: { ...repeat, matchMode: CALENDAR_REPEAT_TITLE_MATCH, matchTitle: "Sprint Demos" },
          scheduledStart: "2026-12-04T00:00:00.000Z"
        },
        { id: "weekly", title: "Weekly task", repeat: { type: "custom", unit: "week" } },
        { id: "pattern", title: "Calendar pattern only", calendarPattern: "warning" }
      ]
    });

    const matches = filterGlobalSearchEntries(entries, "", 40, { moreOptions: ["calendar-event-repeat"] });
    assert.deepStrictEqual(matches.map((entry) => entry.id).sort(), ["task:series", "task:title"]);
  });

  it("finds active streaks and tasks with tracking enabled", () => {
    const repeat = { type: "custom", unit: "day", interval: 1, dayMode: "completion" };
    const today = new Date();
    const lastWeek = new Date(today);
    lastWeek.setDate(lastWeek.getDate() - 7);
    const active = {
      id: "active",
      title: "Read a book",
      repeat,
      streakEnabled: true,
      completedOccurrences: [today.toISOString()]
    };
    const entries = buildGlobalSearchEntries({
      tasks: [
        active,
        { ...active, id: "broken", title: "Stretch", completedOccurrences: [lastWeek.toISOString()] },
        { ...active, id: "new", title: "Practice piano", completedOccurrences: [] },
        { ...active, id: "disabled", streakEnabled: false },
        { ...active, id: "one-off", repeat: { type: "none" } },
        { ...active, id: "completed", completed: true },
        { ...active, id: "deleted", deleted: true }
      ]
    });

    const findIds = (filters, query = "") =>
      filterGlobalSearchEntries(entries, query, 40, filters).map((entry) => entry.id);
    assert.deepStrictEqual(findIds({ streak: ["active"] }), ["task:active"]);
    assert.deepStrictEqual(findIds({ streak: ["enabled"] }), ["task:active", "task:broken", "task:new"]);
    assert.deepStrictEqual(findIds({ streak: ["enabled"] }, "piano"), ["task:new"]);
    assert.deepStrictEqual(findIds({ streak: ["active"], completed: "any" }), ["task:completed"]);
    assert.strictEqual(getGlobalSearchSavedFilterName({ streak: ["active"] }), "Active streak");
  });

  it("filters task results by selected filter values", () => {
    const toDateKey = (date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const todayKey = toDateKey(new Date());
    const yesterdayKey = toDateKey(yesterday);
    const tomorrowKey = toDateKey(tomorrow);
    const entries = buildGlobalSearchEntries({
      tasks: [
        {
          id: "task-focus",
          title: "Focused planning",
          section: "home",
          subsection: "cleaning",
          priority: 5,
          durationMin: 45,
          minBlockMin: 15,
          templateId: "template-focus",
          deadline: todayKey,
          scheduledStart: "2099-05-02T09:00:00",
          timeMapIds: ["timemap-1", "timemap-2"],
          timeMapOverrides: {
            "timemap-1": {
              rules: [{ day: 1, startTime: "09:00", endTime: "10:00", titleOverride: "Focus time" }]
            }
          },
          repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [1] },
          suppressMissedRepeatNotifications: true,
          scheduleGroupId: "batch-focus",
          scheduleGroupName: "Focus batch",
          scheduledTimeMapId: "timemap-1",
          zoneId: "zone-focus",
          subtaskScheduleMode: SUBTASK_SCHEDULE_PARALLEL,
          deleted: false
        },
        {
          id: "task-short",
          title: "Quick dishes",
          section: "home",
          subsection: "cleaning",
          priority: 2,
          durationMin: 15,
          imageIds: ["image-short"],
          timeMapIds: ["timemap-2"],
          subtaskScheduleMode: SUBTASK_SCHEDULE_SEQUENTIAL,
          deleted: false
        },
        {
          id: "task-medium-natural-deadline",
          title: "Medium note",
          section: "home",
          subsection: "cleaning",
          priority: 2,
          durationMin: 20,
          deadline: new Date().toString(),
          subtaskScheduleMode: SUBTASK_SCHEDULE_SEQUENTIAL,
          deleted: false
        },
        {
          id: "task-held",
          title: "Held errand",
          section: "errands",
          subsection: "",
          priority: 1,
          durationMin: 90,
          reminders: [{ id: "reminder-held" }],
          schedulingHoldUntil: SUBSECTION_HOLD_UNTIL_RELEASE,
          zoneId: "zone-errands",
          subtaskScheduleMode: SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
          deleted: false
        },
        {
          id: "task-overdue",
          title: "Overdue note",
          section: "home",
          subsection: "",
          priority: 3,
          durationMin: 30,
          minBlockMin: 30,
          deadline: yesterdayKey,
          link: "[Insurance](https://example.com/insurance)",
          subtaskScheduleMode: SUBTASK_SCHEDULE_PARALLEL,
          deleted: false
        },
        {
          id: "task-no-deadline",
          title: "Floating note",
          section: "home",
          subsection: "",
          priority: 4,
          durationMin: 30,
          notes: "<p>Bring the receipt</p>",
          subtaskScheduleMode: SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
          deleted: false
        },
        {
          id: "task-no-priority",
          title: "Unprioritized note",
          section: "home",
          subsection: "",
          priority: 0,
          durationMin: 30,
          startFrom: `${tomorrowKey}T12:00:00`,
          subtaskScheduleMode: SUBTASK_SCHEDULE_PARALLEL,
          deleted: false
        }
      ],
      templates: state.taskTemplatesCache,
      settings: {
        sections: [
          { id: "home", name: "Home" },
          { id: "errands", name: "Errands" }
        ],
        subsections: {
          home: [{ id: "cleaning", name: "Cleaning" }]
        },
        zones: [
          { id: "zone-focus", name: "Focus" },
          { id: "zone-errands", name: "Errands" }
        ]
      },
      timeMaps: [
        {
          id: "timemap-1",
          name: "Deep Work",
          rules: [{ day: 1, startTime: "13:00", endTime: "14:00", mode: TIME_MAP_RULE_MODE_FALLBACK }]
        },
        { id: "timemap-2", name: "House" }
      ]
    });

    const focused = filterGlobalSearchEntries(entries, "", 40, {
      priority: "5",
      duration: "31-45",
      section: "home",
      timeMap: "timemap-1",
      status: "scheduled"
    });
    const held = filterGlobalSearchEntries(entries, "", 40, { status: "on-hold" });
    const short = filterGlobalSearchEntries(entries, "", 40, { duration: "lte-15" });
    const medium = filterGlobalSearchEntries(entries, "", 40, { duration: "16-30" });
    const noDeadline = filterGlobalSearchEntries(entries, "", 40, { deadline: "none" });
    const overdue = filterGlobalSearchEntries(entries, "", 40, { deadline: "overdue" });
    const dueToday = filterGlobalSearchEntries(entries, "", 40, { deadline: "today" });
    const dueThisWeek = filterGlobalSearchEntries(entries, "", 40, { deadline: "this-week" });
    const dueRange = filterGlobalSearchEntries(entries, "", 40, {
      deadlineFrom: yesterdayKey,
      deadlineTo: todayKey
    });
    const unscheduled = filterGlobalSearchEntries(entries, "", 40, { status: "unscheduled" });
    const noPriority = filterGlobalSearchEntries(entries, "", 40, { priority: "0" });
    const unknownDuration = filterGlobalSearchEntries(entries, "", 40, { duration: "unknown-range" });
    const longDuration = filterGlobalSearchEntries(entries, "", 40, { duration: "gt-60" });
    const unknownDeadline = filterGlobalSearchEntries(entries, "", 40, { deadline: "custom" });
    const unknownStatus = filterGlobalSearchEntries(entries, "", 40, { status: "custom" });
    const unknownFilter = filterGlobalSearchEntries(entries, "", 40, { missing: "value" });
    const hasTemplate = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "has-template" });
    const hasAttachments = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "has-attachments" });
    const hasReminders = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "has-reminders" });
    const hasNotes = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "has-notes" });
    const hasLinks = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "has-links" });
    const hasTimeMapOverrides = filterGlobalSearchEntries(entries, "", 40, {
      moreOptions: "has-timemap-overrides"
    });
    const hasTimeMapTitleOverrides = filterGlobalSearchEntries(entries, "", 40, {
      moreOptions: "has-timemap-title-overrides"
    });
    const multiTimeMap = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "multi-timemap" });
    const fallbackTimeMap = filterGlobalSearchEntries(entries, "", 40, {
      moreOptions: "uses-fallback-timemap"
    });
    const recurringWithCustomTimeMaps = filterGlobalSearchEntries(entries, "", 40, {
      moreOptions: ["recurring", "has-timemap-overrides"]
    });
    const recurringTasks = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "recurring" });
    const oneOffTasks = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "one-off" });
    const skipAlerts = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "skip-alerts" });
    const startsInFuture = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "starts-in-future" });
    const notStartsInFuture = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "not-starts-in-future" });
    const linkedDuration = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "duration-linked" });
    const unlinkedDuration = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "duration-unlinked" });
    const parallelSubtasks = filterGlobalSearchEntries(entries, "", 40, { moreOptions: SUBTASK_SCHEDULE_PARALLEL });
    const sequentialSubtasks = filterGlobalSearchEntries(entries, "", 40, { moreOptions: SUBTASK_SCHEDULE_SEQUENTIAL });
    const sequentialSingleSubtasks = filterGlobalSearchEntries(entries, "", 40, {
      moreOptions: SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE
    });
    const focusBatch = filterGlobalSearchEntries(entries, "", 40, { taskBatch: "batch-focus" });
    const errandsZone = filterGlobalSearchEntries(entries, "", 40, { zone: "zone-errands" });
    const highPriorityTasks = filterGlobalSearchEntries(entries, "", 40, { priority: ["5", "4"] });
    const shortOrMediumTasks = filterGlobalSearchEntries(entries, "", 40, { duration: ["lte-15", "16-30"] });
    const todayOrNoDeadlineTasks = filterGlobalSearchEntries(entries, "", 40, { deadline: ["today", "none"] });
    const scheduledOrHeldTasks = filterGlobalSearchEntries(entries, "", 40, { status: ["scheduled", "on-hold"] });
    const cleaningSubsectionTasks = filterGlobalSearchEntries(entries, "", 40, {
      section: "home",
      subsection: "home::cleaning"
    });
    const houseTimeMapTasks = filterGlobalSearchEntries(entries, "", 40, {
      timeMap: ["timemap-1", "timemap-2"]
    });

    assert.deepStrictEqual(focused.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(held.map((entry) => entry.id), ["task:task-held"]);
    assert.deepStrictEqual(short.map((entry) => entry.id), ["task:task-short"]);
    assert.ok(medium.some((entry) => entry.id === "task:task-medium-natural-deadline"));
    assert.deepStrictEqual(noDeadline.map((entry) => entry.id).sort(), [
      "task:task-held",
      "task:task-no-deadline",
      "task:task-no-priority",
      "task:task-short",
    ].sort());
    assert.deepStrictEqual(overdue.map((entry) => entry.id), ["task:task-overdue"]);
    assert.deepStrictEqual(dueToday.map((entry) => entry.id).sort(), [
      "task:task-focus",
      "task:task-medium-natural-deadline"
    ].sort());
    assert.deepStrictEqual(dueThisWeek.map((entry) => entry.id).sort(), [
      "task:task-focus",
      "task:task-medium-natural-deadline"
    ].sort());
    assert.deepStrictEqual(dueRange.map((entry) => entry.id).sort(), [
      "task:task-focus",
      "task:task-medium-natural-deadline",
      "task:task-overdue"
    ].sort());
    assert.deepStrictEqual(longDuration.map((entry) => entry.id), ["task:task-held"]);
    assert.deepStrictEqual(noPriority.map((entry) => entry.id), ["task:task-no-priority"]);
    assert.deepStrictEqual(unscheduled.map((entry) => entry.id).sort(), [
      "task:task-held",
      "task:task-medium-natural-deadline",
      "task:task-no-deadline",
      "task:task-no-priority",
      "task:task-overdue",
      "task:task-short"
    ].sort());
    assert.strictEqual(unknownDuration.filter((entry) => entry.kind === "task").length, 7);
    assert.strictEqual(unknownDeadline.filter((entry) => entry.kind === "task").length, 3);
    assert.strictEqual(unknownStatus.filter((entry) => entry.kind === "task").length, 7);
    assert.strictEqual(unknownFilter.filter((entry) => entry.kind === "task").length, 7);
    assert.deepStrictEqual(hasTemplate.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(hasAttachments.map((entry) => entry.id), ["task:task-short"]);
    assert.deepStrictEqual(hasReminders.map((entry) => entry.id), ["task:task-held"]);
    assert.deepStrictEqual(hasNotes.map((entry) => entry.id), ["task:task-no-deadline"]);
    assert.deepStrictEqual(hasLinks.map((entry) => entry.id), ["task:task-overdue"]);
    assert.deepStrictEqual(hasTimeMapOverrides.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(hasTimeMapTitleOverrides.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(multiTimeMap.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(fallbackTimeMap.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(recurringWithCustomTimeMaps.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(recurringTasks.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(skipAlerts.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(oneOffTasks.map((entry) => entry.id).sort(), [
      "task:task-held",
      "task:task-medium-natural-deadline",
      "task:task-no-deadline",
      "task:task-no-priority",
      "task:task-overdue",
      "task:task-short"
    ].sort());
    assert.deepStrictEqual(startsInFuture.map((entry) => entry.id), ["task:task-no-priority"]);
    assert.deepStrictEqual(notStartsInFuture.map((entry) => entry.id).sort(), [
      "task:task-focus",
      "task:task-held",
      "task:task-medium-natural-deadline",
      "task:task-no-deadline",
      "task:task-overdue",
      "task:task-short"
    ].sort());
    assert.deepStrictEqual(linkedDuration.map((entry) => entry.id), ["task:task-overdue"]);
    assert.deepStrictEqual(unlinkedDuration.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(parallelSubtasks.map((entry) => entry.id).sort(), [
      "task:task-focus",
      "task:task-no-priority",
      "task:task-overdue"
    ].sort());
    assert.deepStrictEqual(sequentialSubtasks.map((entry) => entry.id).sort(), [
      "task:task-medium-natural-deadline",
      "task:task-short"
    ].sort());
    assert.deepStrictEqual(sequentialSingleSubtasks.map((entry) => entry.id).sort(), [
      "task:task-held",
      "task:task-no-deadline"
    ].sort());
    assert.deepStrictEqual(focusBatch.map((entry) => entry.id), ["task:task-focus"]);
    assert.deepStrictEqual(errandsZone.map((entry) => entry.id), ["task:task-held"]);
    assert.deepStrictEqual(highPriorityTasks.map((entry) => entry.id).sort(), [
      "task:task-focus",
      "task:task-no-deadline"
    ].sort());
    assert.deepStrictEqual(shortOrMediumTasks.map((entry) => entry.id).sort(), [
      "task:task-medium-natural-deadline",
      "task:task-no-deadline",
      "task:task-no-priority",
      "task:task-overdue",
      "task:task-short"
    ].sort());
    assert.deepStrictEqual(todayOrNoDeadlineTasks.map((entry) => entry.id).sort(), [
      "task:task-focus",
      "task:task-held",
      "task:task-medium-natural-deadline",
      "task:task-no-deadline",
      "task:task-no-priority",
      "task:task-short"
    ].sort());
    assert.deepStrictEqual(scheduledOrHeldTasks.map((entry) => entry.id).sort(), [
      "task:task-focus",
      "task:task-held"
    ].sort());
    assert.deepStrictEqual(cleaningSubsectionTasks.map((entry) => entry.id).sort(), [
      "task:task-focus",
      "task:task-medium-natural-deadline",
      "task:task-short"
    ].sort());
    assert.deepStrictEqual(houseTimeMapTasks.map((entry) => entry.id).sort(), [
      "task:task-focus",
      "task:task-short"
    ].sort());
    assert.strictEqual(focused.some((entry) => entry.kind === "command"), false);
  });

  it("filters parent task and subtask results by hierarchy", () => {
    const entries = buildGlobalSearchEntries({
      tasks: [
        { id: "task-parent", title: "Parent task", priority: 3, deleted: false },
        { id: "task-child", title: "Nested subtask", priority: 4, subtaskParentId: "task-parent", deleted: false },
        { id: "task-other", title: "Standalone task", priority: 2, deleted: false }
      ],
      templates: [],
      settings: { sections: [], subsections: {} },
      timeMaps: []
    });

    const parentTasks = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "parent-tasks" });
    const subtaskTasks = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "subtasks" });
    const impossibleHierarchy = filterGlobalSearchEntries(entries, "", 40, {
      moreOptions: ["parent-tasks", "subtasks"]
    });

    assert.deepStrictEqual(parentTasks.map((entry) => entry.id).sort(), [
      "task:task-other",
      "task:task-parent"
    ].sort());
    assert.deepStrictEqual(subtaskTasks.map((entry) => entry.id), ["task:task-child"]);
    assert.deepStrictEqual(impossibleHierarchy.map((entry) => entry.id), []);
  });

  it("filters duration results with a 45 minute bucket", () => {
    const entries = buildGlobalSearchEntries({
      tasks: [
        { id: "task-45", title: "Forty five", durationMin: 45, deleted: false },
        { id: "task-60", title: "One hour", durationMin: 60, deleted: false },
        { id: "task-75", title: "Longer task", durationMin: 75, deleted: false }
      ],
      templates: [],
      settings: { sections: [], subsections: {} },
      timeMaps: []
    });

    const fortyFiveDuration = filterGlobalSearchEntries(entries, "", 40, { duration: "31-45" });
    const oneHourDuration = filterGlobalSearchEntries(entries, "", 40, { duration: "46-60" });
    const longDuration = filterGlobalSearchEntries(entries, "", 40, { duration: "gt-60" });

    assert.deepStrictEqual(fortyFiveDuration.map((entry) => entry.id), ["task:task-45"]);
    assert.deepStrictEqual(oneHourDuration.map((entry) => entry.id), ["task:task-60"]);
    assert.deepStrictEqual(longDuration.map((entry) => entry.id), ["task:task-75"]);
  });

  it("shows only duration filter buckets used by visible tasks", () => {
    state.tasksCache = [
      { id: "task-15", title: "Short", durationMin: 15, deleted: false },
      { id: "task-45", title: "Forty five", durationMin: 45, deleted: false },
      { id: "task-60-completed", title: "Done hour", durationMin: 60, completed: true, deleted: false },
      { id: "task-75-deleted", title: "Deleted long", durationMin: 75, deleted: true }
    ];
    const definition = UI_GLOBAL_SEARCH_FILTER_DEFS.find((entry) => entry.id === "duration");

    assert.deepStrictEqual(
      getDynamicGlobalSearchFilterOptions(definition).map((option) => option.value),
      ["", "lte-15", "31-45"]
    );
    assert.deepStrictEqual(
      getDynamicGlobalSearchFilterOptions(definition, { completed: "any" }).map((option) => option.value),
      ["", "lte-15", "31-45", "46-60"]
    );
    assert.deepStrictEqual(
      getDynamicGlobalSearchFilterOptions(definition, { duration: "gt-60" }).map((option) => option.value),
      ["", "lte-15", "31-45", "gt-60"]
    );
  });

  it("filters fallback mode only when tasks are scheduled on fallback timemaps", () => {
    const entries = buildGlobalSearchEntries({
      tasks: [
        {
          id: "task-assigned-fallback",
          title: "Assigned fallback",
          timeMapIds: ["timemap-fallback", "timemap-regular"],
          scheduledStart: "2026-08-03T16:00:00.000Z",
          scheduledTimeMapId: "timemap-regular",
          deleted: false
        },
        {
          id: "task-scheduled-fallback",
          title: "Scheduled fallback",
          timeMapIds: ["timemap-fallback", "timemap-regular"],
          scheduledStart: "2026-08-03T17:00:00.000Z",
          scheduledTimeMapId: "timemap-fallback",
          deleted: false
        },
        {
          id: "task-instance-fallback",
          title: "Instance fallback",
          scheduledInstances: [{ start: "2026-08-03T18:00:00.000Z", timeMapMode: TIME_MAP_RULE_MODE_FALLBACK }],
          deleted: false
        }
      ],
      templates: [],
      settings: { sections: [], subsections: {} },
      timeMaps: [
        {
          id: "timemap-fallback",
          name: "Fallback",
          rules: [{ day: 1, startTime: "09:00", endTime: "10:00", mode: TIME_MAP_RULE_MODE_FALLBACK }]
        },
        { id: "timemap-regular", name: "Regular" }
      ]
    });

    const fallbackTimeMap = filterGlobalSearchEntries(entries, "", 40, {
      moreOptions: "uses-fallback-timemap"
    });

    assert.deepStrictEqual(fallbackTimeMap.map((entry) => entry.id).sort(), [
      "task:task-instance-fallback",
      "task:task-scheduled-fallback"
    ].sort());
  });

  it("filters repeat tasks whose first occurrence is outside the scheduling horizon", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 10, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (!args.length) {return new OriginalDate(fixedNow.getTime());}
        return new OriginalDate(...args);
      }
      static now() { return fixedNow.getTime(); }
    };

    try {
      const entries = buildGlobalSearchEntries({
        tasks: [
          {
            id: "task-outside-horizon",
            title: "Outside horizon",
            repeatAnchor: new Date(2026, 4, 10, 8, 0, 0, 0).toISOString(),
            repeat: { type: "custom", unit: "day", interval: 1 },
            deleted: false
          },
          {
            id: "task-inside-horizon",
            title: "Inside horizon",
            repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0).toISOString(),
            repeat: { type: "custom", unit: "day", interval: 1 },
            deleted: false
          },
          {
            id: "task-one-off",
            title: "One off",
            repeat: { type: "none" },
            deleted: false
          }
        ],
        templates: [],
        settings: { sections: [], subsections: {}, schedulingHorizonDays: 14 },
        timeMaps: []
      });

      const outsideHorizon = filterGlobalSearchEntries(entries, "", 40, {
        moreOptions: "outside-horizon"
      });

      assert.deepStrictEqual(outsideHorizon.map((entry) => entry.id), ["task:task-outside-horizon"]);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("shows only subsection filter options that contain visible tasks", () => {
    state.tasksCache = [
      { id: "task-cleaning", title: "Clean", section: "home", subsection: "cleaning", deleted: false },
      { id: "task-work", title: "Fix", section: "work", subsection: "bugs", deleted: false },
      { id: "task-done", title: "Done", section: "home", subsection: "done", completed: true, deleted: false },
      { id: "task-deleted", title: "Deleted", section: "home", subsection: "deleted", deleted: true }
    ];
    state.settingsCache = {
      sections: [
        { id: "home", name: "Home" },
        { id: "work", name: "Work" }
      ],
      subsections: {
        home: [
          { id: "cleaning", name: "Cleaning" },
          { id: "empty", name: "Empty" },
          { id: "done", name: "Done" },
          { id: "deleted", name: "Deleted" }
        ],
        work: [{ id: "bugs", name: "Bugs" }]
      }
    };
    const definition = UI_GLOBAL_SEARCH_FILTER_DEFS.find((entry) => entry.id === "subsection");

    assert.deepStrictEqual(
      getDynamicGlobalSearchFilterOptions(definition, { section: "home" }).map((option) => option.value),
      ["", "home::cleaning"]
    );
    assert.deepStrictEqual(
      getDynamicGlobalSearchFilterOptions(definition, { section: "home", completed: "any" })
        .map((option) => option.value),
      ["", "home::cleaning", "home::done"]
    );
    const multiSectionOptions = getDynamicGlobalSearchFilterOptions(definition, { section: ["home", "work"] })
      .filter((option) => option.value);
    assert.deepStrictEqual(
      multiSectionOptions.map((option) => [option.value, option.meta]),
      [["home::cleaning", "Home"], ["work::bugs", "Work"]]
    );
    assert.strictEqual(
      getGlobalSearchSavedFilterName({
        section: "home",
        subsection: "home::empty",
        deadlineFrom: "2026-07-01"
      }),
      "Home + Empty + Custom deadline"
    );
  });

  it("filters task deadlines by quick-pick windows", () => {
    const toDateKey = (date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const weekStart = new Date(today);
    weekStart.setDate(weekStart.getDate() - weekStart.getDay());
    const nextWeek = new Date(weekStart);
    nextWeek.setDate(nextWeek.getDate() + 7);
    const tomorrowStartsNextWeek = toDateKey(nextWeek) === toDateKey(tomorrow);
    if (tomorrowStartsNextWeek) {
      nextWeek.setDate(nextWeek.getDate() + 1);
    }
    const entries = buildGlobalSearchEntries({
      tasks: [
        { id: "task-tomorrow", title: "Tomorrow", priority: 3, deadline: toDateKey(tomorrow), deleted: false },
        { id: "task-next-week", title: "Next week", priority: 3, deadline: toDateKey(nextWeek), deleted: false },
        { id: "task-no-date", title: "No date", priority: 3, deleted: false }
      ],
      templates: [],
      settings: { sections: [], subsections: {} },
      timeMaps: []
    });

    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "", 40, { deadline: "tomorrow" }).map((entry) => entry.id),
      ["task:task-tomorrow"]
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "", 40, { deadline: "next-week" }).map((entry) => entry.id),
      tomorrowStartsNextWeek
        ? ["task:task-tomorrow", "task:task-next-week"]
        : ["task:task-next-week"]
    );
    assert.strictEqual(
      filterGlobalSearchEntries(entries, "", 40, { deadline: "this-month" })
        .some((entry) => entry.id === "task:task-tomorrow"),
      today.getFullYear() === tomorrow.getFullYear() && today.getMonth() === tomorrow.getMonth()
    );
  });

  it("filters completed tasks by quick-pick windows", () => {
    const toDateKey = (date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const sixDaysAgo = new Date(today);
    sixDaysAgo.setDate(sixDaysAgo.getDate() - 6);
    const tenDaysAgo = new Date(today);
    tenDaysAgo.setDate(tenDaysAgo.getDate() - 10);
    const twentyDaysAgo = new Date(today);
    twentyDaysAgo.setDate(twentyDaysAgo.getDate() - 20);
    const entries = buildGlobalSearchEntries({
      tasks: [
        { id: "task-active", title: "Active", priority: 3, completed: false, deleted: false },
        { id: "task-completed-today", title: "Done today", priority: 3, completed: true, completedAt: toDateKey(today), deleted: false },
        { id: "task-completed-yesterday", title: "Done yesterday", priority: 3, completed: true, completedAt: toDateKey(yesterday), deleted: false },
        { id: "task-completed-six-days", title: "Done six days ago", priority: 3, completed: true, completedAt: toDateKey(sixDaysAgo), deleted: false },
        { id: "task-completed-ten-days", title: "Done ten days ago", priority: 3, completed: true, completedAt: toDateKey(tenDaysAgo), deleted: false },
        { id: "task-completed-twenty-days", title: "Done twenty days ago", priority: 3, completed: true, completedAt: toDateKey(twentyDaysAgo), deleted: false },
        { id: "task-completed-no-date", title: "Done without date", priority: 3, completed: true, deleted: false }
      ],
      templates: [],
      settings: { sections: [], subsections: {} },
      timeMaps: []
    });

    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "Active", 40).map((entry) => entry.id),
      ["task:task-active"]
    );
    assert.deepStrictEqual(filterGlobalSearchEntries(entries, "Done", 40).map((entry) => entry.id), []);
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "", 40, { completed: "any" }).map((entry) => entry.id).sort(),
      [
        "task:task-completed-no-date",
        "task:task-completed-six-days",
        "task:task-completed-ten-days",
        "task:task-completed-today",
        "task:task-completed-twenty-days",
        "task:task-completed-yesterday"
      ].sort()
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "", 40, { completed: "yesterday" }).map((entry) => entry.id),
      ["task:task-completed-yesterday"]
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "", 40, { completed: "last-week" }).map((entry) => entry.id).sort(),
      [
        "task:task-completed-six-days",
        "task:task-completed-today",
        "task:task-completed-yesterday"
      ].sort()
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "", 40, { completed: "last-2-weeks" }).map((entry) => entry.id).sort(),
      [
        "task:task-completed-six-days",
        "task:task-completed-ten-days",
        "task:task-completed-today",
        "task:task-completed-yesterday"
      ].sort()
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "", 40, { completed: "last-month" }).map((entry) => entry.id).sort(),
      [
        "task:task-completed-six-days",
        "task:task-completed-ten-days",
        "task:task-completed-today",
        "task:task-completed-twenty-days",
        "task:task-completed-yesterday"
      ].sort()
    );
  });

  it("does not match task text queries against section or subsection labels", () => {
    const entries = buildGlobalSearchEntries({
      tasks: [
        {
          id: "task-title-match",
          title: "Clean fridge",
          section: "home",
          subsection: "cleaning",
          priority: 2,
          deleted: false
        },
        {
          id: "task-subsection-only-match",
          title: "Flush water heater",
          section: "home",
          subsection: "cleaning",
          priority: 2,
          deleted: false
        }
      ],
      templates: [],
      settings: {
        sections: [{ id: "home", name: "Home" }],
        subsections: {
          home: [{ id: "cleaning", name: "Cleaning" }]
        }
      },
      timeMaps: []
    });

    const taskResults = filterGlobalSearchEntries(entries, "clean", 40, { priority: "2" })
      .filter((entry) => entry.kind === "task");

    assert.deepStrictEqual(taskResults.map((entry) => entry.id), ["task:task-title-match"]);
  });

  it("lets on-hold tasks be found from global search", () => {
    const entries = buildGlobalSearchEntries({
      tasks: [
        {
          id: "task-held",
          title: "Wait for package",
          section: "home",
          subsection: "cleaning",
          priority: 3,
          schedulingHoldUntil: SUBSECTION_HOLD_UNTIL_RELEASE,
          deleted: false
        },
        {
          id: "task-subsection-held",
          title: "Deferred cleaning",
          section: "home",
          subsection: "paused",
          priority: 2,
          deleted: false
        },
        {
          id: "task-normal",
          title: "Active cleaning",
          section: "home",
          subsection: "cleaning",
          priority: 1,
          deleted: false
        }
      ],
      templates: [],
      settings: {
        sections: [{ id: "home", name: "Home" }],
        subsections: {
          home: [
            { id: "cleaning", name: "Cleaning" },
            { id: "paused", name: "Paused", schedulingHoldUntil: "2099-05-02" }
          ]
        }
      },
      timeMaps: []
    });

    const filtered = filterGlobalSearchEntries(entries, "on hold");
    const taskResults = filtered.filter((entry) => entry.kind === "task");

    assert.strictEqual(filtered.some((entry) => entry.id === "filter:on-hold"), false);
    assert.deepStrictEqual(taskResults.map((entry) => entry.id), [
      "task:task-held",
      "task:task-subsection-held"
    ]);
    assert.strictEqual(taskResults[0].subtitle, "Home / Cleaning · On hold until release");
    assert.strictEqual(taskResults[1].subtitle, "Home / Paused · On hold until 2099-05-02");
    assert.strictEqual(taskResults[0].payload.holdLabel, "On hold until release");
    assert.strictEqual(taskResults[1].payload.holdLabel, "On hold until 2099-05-02");
  });

  it("formats non-date-only hold labels for global search results", () => {
    const entries = buildGlobalSearchEntries({
      tasks: [
        {
          id: "task-date-time-held",
          title: "Timed hold",
          section: "home",
          subsection: "cleaning",
          priority: 3,
          schedulingHoldUntil: "2099-05-02T08:00:00",
          deleted: false
        }
      ],
      templates: [],
      settings: {
        sections: [{ id: "home", name: "Home" }],
        subsections: {
          home: [{ id: "cleaning", name: "Cleaning" }]
        }
      },
      timeMaps: []
    });

    const timed = entries.find((entry) => entry.id === "task:task-date-time-held");

    assert.ok(timed?.payload.holdLabel.startsWith("On hold until "));
  });

  it("caches entries until task, template, settings, or timemap refs change", () => {
    const first = getCachedGlobalSearchEntries();
    const second = getCachedGlobalSearchEntries();

    assert.strictEqual(first, second);

    state.tasksCache = [...state.tasksCache, {
      id: "task-2",
      title: "Inbox zero",
      section: "home",
      subsection: "",
      priority: 1,
      deleted: false
    }];

    const third = getCachedGlobalSearchEntries();

    assert.notStrictEqual(third, first);
    assert.ok(third.some((entry) => entry.id === "task:task-2"));
  });

  it("supports explicit global search cache invalidation for in-place updates", () => {
    const first = getCachedGlobalSearchEntries();

    state.tasksCache[0].title = "Laundry room";
    const cached = getCachedGlobalSearchEntries();
    invalidateGlobalSearchEntriesCache();
    const refreshed = getCachedGlobalSearchEntries();

    assert.strictEqual(cached, first);
    assert.notStrictEqual(refreshed, first);
    assert.ok(refreshed.some((entry) => entry.title === "Laundry room"));
  });

  it("uses fallback labels for sparse data and excludes deleted tasks", () => {
    const entries = buildGlobalSearchEntries({
      tasks: [
        { id: "task-2", title: "Plan trip", section: "unknown", subsection: "missing", priority: 2, deleted: false },
        { id: "task-3", title: "Loose note", section: "", subsection: "", priority: 0, deleted: false },
        { id: "task-4", title: "Deleted task", section: "unknown", subsection: "", priority: 1, deleted: true }
      ],
      templates: [{ id: "template-2", title: "Starter", subtasks: [] }],
      settings: {
        sections: [{ id: "blank-section", name: "" }],
        subsections: {
          "blank-section": [{ id: "blank-subsection", name: "" }]
        }
      },
      timeMaps: []
    });

    assert.strictEqual(entries.some((entry) => entry.id === "task:task-4"), false);
    assert.strictEqual(
      entries.find((entry) => entry.id === "task:task-2")?.subtitle,
      "Untitled section / Untitled subsection"
    );
    assert.strictEqual(entries.find((entry) => entry.id === "task:task-3")?.subtitle, "No section");
    assert.strictEqual(entries.find((entry) => entry.id === "template:template-2")?.subtitle, "Template");
    assert.strictEqual(
      entries.find((entry) => entry.id === "subsection:blank-section:blank-subsection")?.title,
      "Untitled subsection"
    );
  });

  it("uses fallback labels for untitled templates and timemaps", () => {
    const entries = buildGlobalSearchEntries({
      tasks: [],
      templates: [{ subtasks: null }],
      settings: {},
      timeMaps: [{}]
    });

    assert.strictEqual(
      entries.find((entry) => entry.kind === "template")?.title,
      "Untitled template"
    );
    assert.strictEqual(
      entries.find((entry) => entry.kind === "template")?.subtitle,
      "Template"
    );
    assert.strictEqual(
      entries.find((entry) => entry.kind === "timemap")?.title,
      "Untitled TimeMap"
    );
    assert.strictEqual(
      entries.find((entry) => entry.kind === "timemap")?.subtitle,
      "TimeMap"
    );
  });

  it("returns false for unsupported global search activations and empty groups", async () => {
    assert.strictEqual(await activateGlobalSearchEntry(null), false);
    assert.strictEqual(
      await activateGlobalSearchEntry({ kind: "command", payload: { commandId: "missing-command" } }, {}),
      false
    );
    assert.deepStrictEqual(groupGlobalSearchEntries([]), []);
  });

  it("keeps stable ordering for tied scores and covers contains and fallback token matches", () => {
    const entries = [
      {
        id: "entry-1",
        group: "Tasks",
        title: "Alpha Beta",
        searchText: "alpha beta tasks",
        titleSearchText: "alpha beta",
        weight: 100
      },
      {
        id: "entry-2",
        group: "Tasks",
        title: "Beta Alpha",
        searchText: "beta alpha tasks",
        titleSearchText: "beta alpha",
        weight: 100
      },
      {
        id: "entry-3",
        group: "Tasks",
        title: "Gamma",
        searchText: "gamma tasks",
        titleSearchText: "gamma",
        weight: 100
      }
    ];

    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "pha", 10).map((entry) => entry.id),
      ["entry-1", "entry-2"]
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "tasks", 3).map((entry) => entry.id),
      ["entry-1", "entry-2", "entry-3"]
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "alpha", 2).map((entry) => entry.id),
      ["entry-1", "entry-2"]
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "alpha beta", 1).map((entry) => entry.id),
      ["entry-1"]
    );
  });

  it("supports not queries in the search bar", () => {
    const entries = [
      {
        id: "entry-tax",
        group: "Tasks",
        title: "Tax return",
        searchText: "tax return tasks",
        titleSearchText: "tax return",
        weight: 100
      },
      {
        id: "entry-house",
        group: "Tasks",
        title: "Sell house",
        searchText: "sell house tasks",
        titleSearchText: "sell house",
        weight: 90
      },
      {
        id: "entry-house-tax",
        group: "Tasks",
        title: "House tax estimate",
        searchText: "house tax estimate tasks",
        titleSearchText: "house tax estimate",
        weight: 80
      }
    ];

    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "not tax", 10).map((entry) => entry.id),
      ["entry-house"]
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "house not tax", 10).map((entry) => entry.id),
      ["entry-house"]
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "tasks not house", 10).map((entry) => entry.id),
      ["entry-tax"]
    );
  });

  it("prioritizes exact and prefix title matches and handles missing search metadata", () => {
    const entries = [
      {
        id: "exact",
        group: "Tasks",
        title: "Laundry",
        searchText: "laundry tasks",
        titleSearchText: "laundry",
        weight: 10
      },
      {
        id: "prefix",
        group: "Tasks",
        title: "Laundry Room",
        searchText: "laundry room tasks",
        titleSearchText: "laundry room",
        weight: 10
      },
      {
        id: "keyword-only",
        group: "Tasks",
        title: "Other",
        searchText: "hidden-keyword tasks",
        titleSearchText: "",
        weight: 10
      },
      {
        id: "missing-search",
        group: "Tasks",
        title: "Hidden",
        searchText: "",
        titleSearchText: "",
        weight: 0
      }
    ];

    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "laundry", 2).map((entry) => entry.id),
      ["exact", "prefix"]
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries(entries, "hidden-keyword", 2).map((entry) => entry.id),
      ["keyword-only"]
    );
    assert.deepStrictEqual(
      filterGlobalSearchEntries([entries[3]], "hidden", 2).map((entry) => entry.id),
      []
    );
  });

  it("does not cap filtered task results at the default search result limit", () => {
    const entries = Array.from({ length: 45 }, (_, index) => ({
      id: `task-${index}`,
      kind: "task",
      group: "Tasks",
      title: `Task ${index}`,
      searchText: `task ${index} tasks`,
      titleSearchText: `task ${index}`,
      weight: 100 - index,
      payload: { priority: 3 }
    }));

    assert.strictEqual(filterGlobalSearchEntries(entries, "", 40).length, 18);
    assert.strictEqual(filterGlobalSearchEntries(entries, "task", 40).length, 40);
    assert.strictEqual(
      filterGlobalSearchEntries(entries, "", 40, { priority: ["3"] }).length,
      45
    );
  });

  it("routes settings and timemap entries through the right actions", async () => {
    const calls = [];
    const settingsEntry = {
      kind: "settings-section",
      payload: { sectionId: "backup" }
    };
    const timeMapEntry = {
      kind: "timemap",
      payload: { timeMapId: "timemap-1" }
    };

    await activateGlobalSearchEntry(settingsEntry, {
      setActiveSettingsSection: (sectionId) => calls.push(["settings-section", sectionId]),
      switchView: (viewId) => calls.push(["switch-view", viewId]),
      syncSettingsSectionNav: () => calls.push(["sync-settings"])
    });

    await activateGlobalSearchEntry(timeMapEntry, {
      setActiveSettingsSection: (sectionId) => calls.push(["settings-section", sectionId]),
      switchView: (viewId) => calls.push(["switch-view", viewId]),
      syncSettingsSectionNav: () => calls.push(["sync-settings"]),
      openTimeMapEditById: async (timeMapId) => calls.push(["timemap", timeMapId])
    });

    assert.deepStrictEqual(calls, [
      ["settings-section", "backup"],
      ["switch-view", "settings"],
      ["sync-settings"],
      ["settings-section", "timemaps"],
      ["switch-view", "settings"],
      ["sync-settings"],
      ["timemap", "timemap-1"]
    ]);
  });

  it("routes commands, view jumps, zoom targets, templates, and report sections", async () => {
    const calls = [];
    const overrides = {
      goHome: async () => calls.push(["go-home"]),
      switchView: async (viewId) => calls.push(["switch-view", viewId]),
      navigateToZoomFilter: async (filter) =>
        calls.push([
          "zoom",
          filter.type,
          filter.sectionId || "",
          filter.subsectionId || "",
          filter.taskId || ""
        ]),
      openTemplateEditor: async (template) => calls.push(["template", template?.id || null]),
      openNewTaskWithDefaults: async () => calls.push(["new-task"]),
      handleReschedule: async () => calls.push(["reschedule"]),
      openTimeMapForm: async () => calls.push(["open-timemap"]),
      setActiveSettingsSection: async (sectionId) => calls.push(["settings-section", sectionId]),
      syncSettingsSectionNav: async () => calls.push(["sync-settings"]),
      setActiveReportSection: async (sectionId) => calls.push(["report-section", sectionId]),
      findTemplateById: (templateId) => ({ id: templateId })
    };

    await activateGlobalSearchEntry({ kind: "command", payload: { commandId: "new-task" } }, overrides);
    await activateGlobalSearchEntry({ kind: "command", payload: { commandId: "reschedule" } }, overrides);
    await activateGlobalSearchEntry({ kind: "command", payload: { commandId: "new-template" } }, overrides);
    await activateGlobalSearchEntry({ kind: "command", payload: { commandId: "new-timemap" } }, overrides);
    await activateGlobalSearchEntry({ kind: "view", payload: { viewId: "tasks" } }, overrides);
    await activateGlobalSearchEntry({ kind: "view", payload: { viewId: "calendar" } }, overrides);
    await activateGlobalSearchEntry({ kind: "section", payload: { sectionId: "home" } }, overrides);
    await activateGlobalSearchEntry(
      { kind: "subsection", payload: { sectionId: "home", subsectionId: "cleaning" } },
      overrides
    );
    await activateGlobalSearchEntry(
      {
        kind: "task",
        payload: { taskId: "task-1", sectionId: "home", subsectionId: "cleaning" }
      },
      overrides
    );
    const completedTaskActivated = await activateGlobalSearchEntry(
      {
        kind: "task",
        payload: { taskId: "task-complete", sectionId: "home", subsectionId: "cleaning", completed: true }
      },
      overrides
    );
    await activateGlobalSearchEntry({ kind: "template", payload: { templateId: "template-1" } }, overrides);
    await activateGlobalSearchEntry({ kind: "report-section", payload: { sectionId: "repeats" } }, overrides);

    const invalidView = await activateGlobalSearchEntry({ kind: "view", payload: {} }, overrides);
    const unknown = await activateGlobalSearchEntry({ kind: "missing", payload: {} }, overrides);

    assert.strictEqual(invalidView, false);
    assert.strictEqual(unknown, false);
    assert.strictEqual(completedTaskActivated, false);
    assert.deepStrictEqual(calls, [
      ["new-task"],
      ["reschedule"],
      ["settings-section", "templates"],
      ["switch-view", "settings"],
      ["sync-settings"],
      ["template", null],
      ["settings-section", "timemaps"],
      ["switch-view", "settings"],
      ["sync-settings"],
      ["open-timemap"],
      ["go-home"],
      ["switch-view", "calendar"],
      ["zoom", "section", "home", "", ""],
      ["zoom", "subsection", "home", "cleaning", ""],
      ["zoom", "task", "home", "cleaning", "task-1"],
      ["settings-section", "templates"],
      ["switch-view", "settings"],
      ["sync-settings"],
      ["template", "template-1"],
      ["report-section", "repeats"],
      ["switch-view", "report"]
    ]);
  });

  it("limits empty-query suggestions and returns no matches for unknown queries", () => {
    const entries = buildGlobalSearchEntries({
      tasks: [
        ...state.tasksCache,
        { id: "task-2", title: "Read book", section: "", subsection: "", priority: 1, deleted: false }
      ],
      templates: state.taskTemplatesCache,
      settings: state.settingsCache,
      timeMaps: state.tasksTimeMapsCache
    });

    const suggestions = filterGlobalSearchEntries(entries, "");
    const unmatched = filterGlobalSearchEntries(entries, "not-a-real-search-target");

    assert.ok(suggestions.length <= 18);
    assert.strictEqual(suggestions[0]?.id, "command:reschedule");
    assert.strictEqual(unmatched.length, 0);
  });

  it("opens and closes the modal from ctrl+k with listener cleanup", () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const appShell = new FakeElement("div");
    domRefs.appShell = appShell;
    const cleanup = initGlobalSearch();

    assert.strictEqual(typeof fakeDocument.listeners.keydown, "function");

    fakeDocument.listeners.keydown(createHandledEvent({ key: "k", ctrlKey: true }));

    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(appShell.dataset.globalSearchOpen, "true");
    assert.strictEqual(fakeDocument.body.classList.contains("modal-open"), true);
    assert.strictEqual(fakeDocument.activeElement, input);
    assert.strictEqual(input.attributes.role, "combobox");
    assert.strictEqual(input.attributes["aria-expanded"], "true");
    assert.strictEqual(input.attributes["aria-controls"], "global-search-results");
    assert.ok(input.attributes["aria-activedescendant"]);
    assert.strictEqual(results.attributes.role, "listbox");
    assert.ok(results.children.length > 0);
    assert.ok(findByTestAttr(results, "global-search-result")?.className.includes("global-search-result"));
    assert.strictEqual(findByTestAttr(results, "global-search-result")?.attributes.role, "option");
    assert.ok(findByTestAttr(results, "global-search-result-icon")?.className.includes("global-search-result-icon"));
    assert.strictEqual(findByTestAttr(results, "global-search-result-group"), null);
    assert.strictEqual(findByTestAttr(results, "global-search-result-subtitle"), null);
    assert.strictEqual(modal.listeners.wheel, undefined);
    assert.strictEqual(modal.listeners.touchmove, undefined);

    fakeDocument.listeners.keydown(createHandledEvent({ key: "Escape" }));

    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.ok(!("globalSearchOpen" in appShell.dataset));
    assert.strictEqual(fakeDocument.body.classList.contains("modal-open"), false);
    assert.strictEqual(input.attributes["aria-expanded"], "false");
    assert.strictEqual(input.attributes["aria-activedescendant"], undefined);

    fakeDocument.listeners.keydown(createHandledEvent({ key: "k", ctrlKey: true }));
    const dismiss = new FakeElement("button");
    dismiss.closest = (selector) => selector === "[data-global-search-dismiss]" ? dismiss : null;
    modal.appendChild(dismiss);
    modal.listeners.click({ ...createHandledEvent(), target: dismiss });
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.strictEqual(fakeDocument.activeElement, trigger);

    cleanup();

    assert.strictEqual(trigger.listeners.click, undefined);
    assert.strictEqual(modal.listeners.click, undefined);
    assert.strictEqual(modal.listeners.wheel, undefined);
    assert.strictEqual(modal.listeners.touchmove, undefined);
    assert.strictEqual(input.listeners.input, undefined);
    assert.strictEqual(results.listeners.click, undefined);
    assert.strictEqual(fakeDocument.listeners.keydown, undefined);
  });

  it("keeps the query and result cards during the fade and ignores an interrupted dismissal", async () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;
    const trigger = new FakeElement("button");
    const input = new FakeElement("input");
    const modal = new FakeElement("div");
    const results = new FakeElement("div");
    modal.classList.add("hidden");
    let finishFade;
    const startFade = () => {
      const finished = new Promise((resolve) => {finishFade = resolve;});
      modal.getAnimations = () => [{ animationName: "modalFadeOut", finished }];
    };
    Object.assign(domRefs, {
      globalSearchTrigger: trigger, globalSearchModal: modal, globalSearchInput: input, globalSearchResults: results
    });

    const cleanup = initGlobalSearch();
    try {
      const shortcut = () => fakeDocument.listeners.keydown(createHandledEvent({ key: "k", ctrlKey: true }));
      const dismiss = () => fakeDocument.listeners.keydown(createHandledEvent({ key: "Escape" }));
      shortcut();
      input.value = "first query";
      const firstResult = results.children[0];
      assert.ok(firstResult);
      startFade();
      dismiss();
      await flushAsyncHandlers();
      assert.equal(modal.classList.contains("hidden"), true);
      assert.equal(input.value, "first query");
      assert.equal(results.children[0], firstResult);

      shortcut();
      input.value = "reopened query";
      const reopenedResult = results.children[0];
      finishFade();
      await flushAsyncHandlers();
      assert.equal(input.value, "reopened query");
      assert.equal(results.children[0], reopenedResult);

      startFade();
      dismiss();
      await flushAsyncHandlers();
      finishFade();
      await flushAsyncHandlers();
      assert.equal(input.value, "");
      assert.equal(results.children.length, 0);
    } finally {
      cleanup();
    }
  });

  it("hides existing tooltips on open and suppresses the search trigger tooltip on Escape", () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const hoveredTask = new FakeElement("button");
    hoveredTask.setAttribute("data-skedpal-tooltip", "Calendar task behind search");
    fakeDocument.body.appendChild(hoveredTask);
    const renderer = createTippyStub();
    initTooltipController(renderer.create);
    fakeDocument.listeners.keydown(createHandledEvent({ key: "Tab" }));
    fakeDocument.listeners.focusin({ target: hoveredTask });
    assert.strictEqual(renderer.visible, true);

    const trigger = fakeDocument.createElement("button");
    trigger.setAttribute("aria-label", "Open search");
    fakeDocument.body.appendChild(trigger);
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();
    trigger.listeners.click(createHandledEvent());

    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(renderer.visible, false);

    fakeDocument.listeners.keydown(createHandledEvent({ key: "Escape" }));
    assert.strictEqual(modal.classList.contains("hidden"), true);
    fakeDocument.listeners.focusin({ target: trigger });
    assert.strictEqual(renderer.visible, false);

    cleanup();
  });

  it("keeps the modal open for inside clicks, focuses when reopened, and renders debounced empty input matches", async () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const clear = new FakeElement("button");
    const matchCount = new FakeElement("span");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchClear = clear;
    domRefs.globalSearchMatchCount = matchCount;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();
    assert.ok(clear.classList.contains("hidden"));

    trigger.listeners.click(createHandledEvent());
    modal.listeners.click({ target: new FakeElement("div") });
    assert.strictEqual(modal.classList.contains("hidden"), false);

    fakeDocument.activeElement = null;
    trigger.listeners.click(createHandledEvent());
    assert.strictEqual(fakeDocument.activeElement, input);

    const resultCountBeforeDebounce = results.children.length;
    input.value = "no-match-value";
    input.listeners.input({ currentTarget: { value: "no-match-value" } });
    assert.ok(!clear.classList.contains("hidden"));
    assert.strictEqual(results.children.length, resultCountBeforeDebounce);
    assert.notStrictEqual(matchCount.textContent, "Searching...");
    assert.notStrictEqual(results.attributes["aria-busy"], "true");
    assert.ok(!results.classList.contains("global-search-results--pending"));
    await waitForGlobalSearchDebounce();
    assert.strictEqual(results.attributes["aria-busy"], "false");
    assert.ok(!results.classList.contains("global-search-results--pending"));
    assert.strictEqual(findByTestAttr(results, "global-search-empty")?.textContent, "No matching results.");
    clear.listeners.click(createHandledEvent());
    assert.strictEqual(input.value, "");
    assert.ok(clear.classList.contains("hidden"));
    assert.notStrictEqual(findByTestAttr(results, "global-search-empty")?.textContent, "No matching results.");
    assert.strictEqual(fakeDocument.activeElement, input);

    modal.listeners.click({ target: modal });
    assert.strictEqual(modal.classList.contains("hidden"), false);

    fakeDocument.listeners.keydown({ key: "Escape", preventDefault() {}, stopPropagation() {} });
    assert.strictEqual(modal.classList.contains("hidden"), true);

    cleanup();
    assert.strictEqual(clear.listeners.click, undefined);
  });

  it("renders on-hold task results with a visible hold badge and detail", async () => {
    state.tasksCache = [
      {
        id: "task-held",
        title: "Wait for package",
        section: "home",
        subsection: "cleaning",
        priority: 3,
        durationMin: 90,
        schedulingHoldUntil: SUBSECTION_HOLD_UNTIL_RELEASE,
        deleted: false
      }
    ];
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [];
    state.settingsCache = {
      sections: [{ id: "home", name: "Home" }],
      subsections: {
        home: [{ id: "cleaning", name: "Cleaning" }]
      }
    };
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const matchCount = new FakeElement("span");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchMatchCount = matchCount;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    trigger.listeners.click(createHandledEvent());
    input.listeners.input({ currentTarget: { value: "on hold" } });
    await waitForGlobalSearchDebounce();

    const result = findGlobalSearchResult(results);
    const taskCard = findByTestAttr(results, "task-card");
    const taskSurface = findByTestAttr(taskCard, "task-card-surface");
    const selectBtn = findByTestAttr(taskCard, "global-search-task-select");
    const menuToggle = findByTestAttr(taskCard, "task-actions-menu-toggle");
    const detailsToggle = findByTestAttr(taskCard, "task-details-toggle");
    const hoverActions = findByTestAttr(taskCard, "task-title-hover-actions");
    const dragHandle = findByTestAttr(taskCard, "task-drag-handle");
    const badge = findByTestAttr(results, "task-summary-on-hold");
    const subtitle = findByTestAttr(results, "global-search-result-subtitle");
    const priority = findByTestAttr(results, "global-search-result-priority");
    const duration = findByTestAttr(results, "task-duration");

    assert.ok(taskCard?.className.includes("task-card-shell"));
    assert.ok(taskCard?.className.includes("global-search-result-task-card"));
    assert.strictEqual(taskSurface?.attributes["data-global-search-result-task-surface"], "true");
    assert.strictEqual(result, taskSurface);
    assert.strictEqual(result?.attributes.role, "option");
    assert.strictEqual(result?.attributes["data-global-search-task-result"], "true");
    assert.strictEqual(result?.attributes["data-global-search-task-priority"], "3");
    assert.ok(result?.className.includes("global-search-result--active"));
    assert.strictEqual(hoverActions?.className, "title-actions task-title-hover-actions");
    assert.match(taskSurface?.style.backgroundColor, /^var\(--calendar-priority-3-fill,/);
    assert.strictEqual(selectBtn?.dataset.completeTask, undefined);
    assert.strictEqual(selectBtn?.dataset.globalSearchSelectTask, "task-held");
    assert.strictEqual(selectBtn?.attributes["aria-label"], "Select task for bulk edit");
    assert.strictEqual(selectBtn?.attributes["aria-pressed"], "false");
    assert.strictEqual(menuToggle?.dataset.taskMenuToggle, "task-held");
    assert.strictEqual(detailsToggle?.dataset.toggleTaskDetails, "task-held");
    assert.strictEqual(dragHandle?.dataset.zoomTask, "task-held");
    assert.strictEqual(dragHandle?.dataset.zoomSection, "home");
    assert.strictEqual(dragHandle?.dataset.zoomSubsection, "cleaning");
    assert.strictEqual(dragHandle?.attributes["aria-label"], "Zoom into task or drag task");
    assert.ok(findByTestAttr(dragHandle, "task-drag-handle-dot"));
    assert.strictEqual(priority, null);
    assert.strictEqual(duration?.textContent, "1.5h");
    assert.strictEqual(badge?.innerHTML, holdIconSvg);
    assert.strictEqual(badge?.attributes["aria-label"], "Release hold: On hold until release");
    assert.strictEqual(badge?.attributes["data-skedpal-tooltip"], "On hold until release");
    assert.strictEqual(subtitle, null);

    results.listeners.click({ ...createHandledEvent(), target: result });
    assert.strictEqual(modal.classList.contains("hidden"), false);

    cleanup();
  });

  it("renders the outside-horizon indicator on task search results", async () => {
    const repeatAnchor = new Date();
    repeatAnchor.setDate(repeatAnchor.getDate() + 45);
    repeatAnchor.setHours(0, 0, 0, 0);
    state.tasksCache = [
      {
        id: "task-outside-horizon-search",
        title: "Outside horizon repeat",
        section: "home",
        priority: 1,
        durationMin: 30,
        repeatAnchor,
        repeat: { type: "custom", unit: "month", interval: 1 },
        deleted: false
      }
    ];
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [];
    state.settingsCache = {
      schedulingHorizonDays: 21,
      sections: [{ id: "home", name: "Home" }],
      subsections: {}
    };
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;
    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const matchCount = new FakeElement("span");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchMatchCount = matchCount;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();
    trigger.listeners.click(createHandledEvent());
    input.listeners.input({ currentTarget: { value: "outside horizon" } });
    await waitForGlobalSearchDebounce();

    const indicator = findByTestAttr(results, "task-summary-out-of-range");
    assert.ok(indicator);
    assert.strictEqual(
      indicator.attributes["data-skedpal-tooltip"],
      "First occurrence is outside the planning window"
    );

    cleanup();
  });

  it("routes only the task-card zoom dot from global search task results", async () => {
    const card = new FakeElement("div");
    card.setAttribute("data-test-skedpal", "task-card");
    const zoomDot = new FakeElement("button");
    zoomDot.dataset.zoomTask = "task-zoom";
    zoomDot.dataset.zoomSection = "home";
    zoomDot.dataset.zoomSubsection = "cleaning";
    card.appendChild(zoomDot);
    let handledTarget = null;
    const calls = [];

    assert.strictEqual(handleGlobalSearchTaskCardControlClick(createHandledEvent({ target: zoomDot }), {
      handleTaskListClick: async (event, options) => {
        handledTarget = event.target;
        assert.equal(options.deferZoomRender, false);
        calls.push("zoom");
      },
      closeSearch: () => {
        calls.push("close search");
      }
    }), true);
    await flushAsyncHandlers();

    assert.strictEqual(handledTarget, zoomDot);
    assert.deepStrictEqual(calls, ["zoom", "close search"]);
  });

  it("closes global search after routing task-card calendar navigation", async () => {
    const card = new FakeElement("div");
    card.setAttribute("data-test-skedpal", "task-card");
    const calendarButton = new FakeElement("button");
    calendarButton.dataset.viewCalendarTask = "task-calendar";
    card.appendChild(calendarButton);
    let handledTarget = null;
    let closeCount = 0;

    assert.strictEqual(handleGlobalSearchTaskCardControlClick(createHandledEvent({ target: calendarButton }), {
      handleTaskListClick: async (event) => {
        handledTarget = event.target;
      },
      closeSearch: () => {
        closeCount += 1;
      }
    }), true);
    await flushAsyncHandlers();

    assert.strictEqual(handledTarget, calendarButton);
    assert.strictEqual(closeCount, 1);
  });

  it("renders parent task results with shared task-card duration totals", async () => {
    state.tasksCache = [
      {
        id: "task-parent",
        title: "Plan house project",
        section: "home",
        subsection: "cleaning",
        priority: 2,
        durationMin: 90,
        deleted: false
      },
      {
        id: "task-child-a",
        title: "Measure rooms",
        section: "home",
        subsection: "cleaning",
        subtaskParentId: "task-parent",
        durationMin: 20,
        deleted: false
      },
      {
        id: "task-child-b",
        title: "Order supplies",
        section: "home",
        subsection: "cleaning",
        subtaskParentId: "task-parent",
        durationMin: 25,
        deleted: false
      }
    ];
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [];
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    trigger.listeners.click(createHandledEvent());
    input.listeners.input({ currentTarget: { value: "Plan house project" } });
    await waitForGlobalSearchDebounce();

    const result = findGlobalSearchResult(results);
    const taskCard = findByTestAttr(results, "task-card");
    const duration = findByTestAttr(taskCard, "task-duration");
    const collapseBtn = findByTestAttr(taskCard, "task-collapse-btn");

    assert.strictEqual(result?.dataset.globalSearchEntryId, "task:task-parent");
    assert.strictEqual(taskCard?.dataset.taskId, "task-parent");
    assert.strictEqual(duration?.textContent, "45m");
    assert.strictEqual(collapseBtn, null);
    assert.strictEqual(taskCard?.classList.contains("task-card-shell--has-collapse"), false);

    input.listeners.input({ currentTarget: { value: "Measure rooms" } });
    await waitForGlobalSearchDebounce();
    const childTaskCard = findByTestAttr(results, "task-card");
    assert.strictEqual(findGlobalSearchResult(results)?.dataset.globalSearchEntryId, "task:task-child-a");
    assert.strictEqual(childTaskCard?.dataset.taskId, "task-child-a");
    assert.strictEqual(childTaskCard?.style.marginLeft, undefined);

    cleanup();
  });

  it("expands search results independently and keeps their controls interactive", async () => {
    state.tasksCache = [
      {
        id: "task-detail-select",
        title: "Vacuum and mop",
        section: "home",
        subsection: "cleaning",
        priority: 3,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["timemap-1"],
        notes: "<p>Clean the rugs</p>",
        deleted: false
      }
    ];
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [{ id: "timemap-1", name: "Non-working hours" }];
    state.expandedTaskDetails = new Set(["task-detail-select"]);
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    modal.appendChild(results);
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    trigger.listeners.click(createHandledEvent());
    input.listeners.input({ currentTarget: { value: "Vacuum" } });
    await waitForGlobalSearchDebounce();

    assert.strictEqual(findByTestAttr(results, "task-details"), null);
    const task = "task-detail-select";
    const backgroundCleanup = () => assert.fail("Search cleaned up the background editor");
    state.taskDetailCleanup.set(task, backgroundCleanup);
    const toggle = findByTestAttr(results, "task-details-toggle");
    fakeDocument.listeners.keydown(createHandledEvent({
      target: toggle,
      key: "Enter",
      preventDefault: () => assert.fail("Search intercepted the expand button's Enter press")
    }));
    results.listeners.click(createHandledEvent({ target: toggle }));
    assert.ok(findByTestAttr(results, "task-notes-editorjs"));
    assert.strictEqual(state.taskDetailCleanup.get(task), backgroundCleanup);

    const durationSelect = findByTestAttr(results, "task-detail-duration-select");
    let defaultPrevented = false;
    results.listeners.click({
      ...createHandledEvent({
        target: durationSelect,
        preventDefault: () => {
          defaultPrevented = true;
        }
      })
    });

    assert.ok(durationSelect);
    assert.strictEqual(defaultPrevented, false);
    assert.strictEqual(modal.classList.contains("hidden"), false);

    results.listeners.click(createHandledEvent({ target: findByTestAttr(results, "task-notes-btn") }));
    assert.strictEqual(findByTestAttr(results, "task-details"), null);
    assert.deepStrictEqual([...state.expandedTaskDetails], [task]);
    assert.strictEqual(state.taskDetailCleanup.get(task), backgroundCleanup);
    state.taskDetailCleanup.delete(task);
    cleanup();
  });

  it("selects task results in global search and opens bulk edit with those ids", async () => {
    state.tasksCache = [
      {
        id: "task-tax-1",
        title: "Pay property taxes",
        section: "home",
        subsection: "cleaning",
        priority: 3,
        durationMin: 30,
        deleted: false
      },
      {
        id: "task-tax-2",
        title: "File tax return",
        section: "home",
        subsection: "cleaning",
        priority: 3,
        durationMin: 30,
        deleted: false
      },
      {
        id: "task-tax-3",
        title: "Tax estimate review",
        section: "home",
        subsection: "cleaning",
        priority: 3,
        durationMin: 30,
        deleted: false
      }
    ];
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [];
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const panel = new FakeElement("div");
    panel.setAttribute("data-test-skedpal", "global-search-panel");
    panel.getBoundingClientRect = () => ({ left: 80, top: 40, right: 1520, bottom: 780 });
    const main = new FakeElement("div");
    main.setAttribute("data-test-skedpal", "global-search-main");
    main.getBoundingClientRect = () => ({ left: 680, top: 40, right: 1520, bottom: 780 });
    const results = new FakeElement("div");
    panel.appendChild(main);
    main.appendChild(results);
    const selectedCount = new FakeElement("div");
    selectedCount.classList.add("hidden");
    const selectAll = new FakeElement("button");
    selectAll.classList.add("hidden");
    selectAll.setAttribute("data-test-skedpal", "global-search-select-all");
    const bulkEdit = new FakeElement("button");
    bulkEdit.classList.add("hidden");
    bulkEdit.setAttribute("data-test-skedpal", "global-search-bulk-edit");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;
    domRefs.globalSearchSelectedCount = selectedCount;
    domRefs.globalSearchSelectAll = selectAll;
    domRefs.globalSearchBulkEdit = bulkEdit;
    domRefs.taskSelectionBanner = new FakeElement("div");
    domRefs.taskSelectionCount = new FakeElement("div");

    let openedOptions = {};
    let openedSelectionIds = [];
    let closedBulkEdits = 0;
    const cleanup = initGlobalSearch({
      openBulkEditBannerFn: (fallbackTaskId, options = {}) => {
        openedOptions = options;
        openedSelectionIds = options.selectionIds || [];
      },
      closeBulkEditBannerFn: () => {closedBulkEdits += 1;}
    });

    trigger.listeners.click(createHandledEvent());
    input.listeners.input({ currentTarget: { value: "tax" } });
    await waitForGlobalSearchDebounce();

    const selectButtons = findAllByTestAttr(results, "global-search-task-select");
    const taskGroupActions = findByTestAttr(results, "global-search-group-actions");
    assert.strictEqual(selectAll.parentElement, taskGroupActions);
    assert.strictEqual(bulkEdit.parentElement, taskGroupActions);
    assert.strictEqual(selectAll.classList.contains("hidden"), false);
    assert.strictEqual(selectAll.disabled, false);
    assert.strictEqual(selectAll.attributes["aria-disabled"], "false");
    const taskResults = findAllGlobalSearchResults(results)
      .filter((node) => String(node.dataset.globalSearchEntryId || "").startsWith("task:"));
    const renderedTaskIds = taskResults.map((node) =>
      String(node.dataset.globalSearchEntryId || "").replace(/^task:/, "")
    );
    results.listeners.click(createHandledEvent({
      target: selectButtons[0]
    }));
    assert.deepStrictEqual([...state.taskSelectionIds], [renderedTaskIds[0]]);
    assert.strictEqual(selectedCount.textContent, "1 selected");
    assert.strictEqual(bulkEdit.classList.contains("hidden"), true);
    assert.strictEqual(bulkEdit.disabled, true);
    assert.strictEqual(bulkEdit.attributes["aria-disabled"], "true");
    results.listeners.click(createHandledEvent({ target: bulkEdit }));
    assert.deepStrictEqual(openedSelectionIds, []);
    results.listeners.click(createHandledEvent({
      target: taskResults[2],
      shiftKey: true
    }));

    assert.deepStrictEqual([...state.taskSelectionIds], renderedTaskIds);
    assert.strictEqual(selectedCount.textContent, "3 selected");
    assert.strictEqual(selectedCount.classList.contains("hidden"), false);
    assert.strictEqual(bulkEdit.classList.contains("hidden"), false);
    assert.strictEqual(selectButtons[0]?.attributes["aria-pressed"], "true");
    assert.strictEqual(selectButtons[1]?.attributes["aria-pressed"], "true");
    assert.strictEqual(selectButtons[2]?.attributes["aria-pressed"], "true");

    results.listeners.click(createHandledEvent({ target: selectButtons[0] }));
    assert.deepStrictEqual([...state.taskSelectionIds], renderedTaskIds.slice(1));
    assert.strictEqual(bulkEdit.classList.contains("hidden"), false);
    assert.strictEqual(bulkEdit.disabled, false);
    assert.strictEqual(bulkEdit.attributes["aria-disabled"], "false");
    assert.strictEqual(selectAll.classList.contains("hidden"), false);
    selectAll.listeners.click(createHandledEvent({ currentTarget: selectAll }));
    assert.deepStrictEqual([...state.taskSelectionIds], renderedTaskIds);
    assert.strictEqual(selectedCount.textContent, "3 selected");
    assert.strictEqual(selectAll.classList.contains("hidden"), true);
    assert.strictEqual(selectAll.disabled, true);
    assert.strictEqual(selectAll.attributes["aria-disabled"], "true");
    assert.strictEqual(domRefs.taskSelectionBanner.classList.contains("hidden"), true);
    assert.strictEqual(selectButtons[0]?.attributes["aria-pressed"], "true");
    assert.strictEqual(selectButtons[1]?.attributes["aria-pressed"], "true");
    assert.strictEqual(selectButtons[2]?.attributes["aria-pressed"], "true");

    handleTaskSelectionDocumentClick(createHandledEvent({ target: new FakeElement("div") }));
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(selectedCount.classList.contains("hidden"), true);
    assert.strictEqual(selectAll.classList.contains("hidden"), false);
    assert.strictEqual(selectAll.disabled, false);
    assert.strictEqual(selectAll.attributes["aria-disabled"], "false");
    assert.strictEqual(bulkEdit.classList.contains("hidden"), true);
    assert.strictEqual(selectButtons[0]?.attributes["aria-pressed"], "false");
    assert.strictEqual(selectButtons[1]?.attributes["aria-pressed"], "false");
    assert.strictEqual(selectButtons[2]?.attributes["aria-pressed"], "false");

    selectAll.listeners.click(createHandledEvent({ currentTarget: selectAll }));
    assert.deepStrictEqual([...state.taskSelectionIds], renderedTaskIds);

    results.listeners.click(createHandledEvent({ target: bulkEdit }));

    assert.deepStrictEqual(openedSelectionIds, renderedTaskIds);
    assert.strictEqual(openedOptions.triggerElement, bulkEdit);
    assert.deepStrictEqual(openedOptions.anchorRect, {
      left: 680,
      top: 780,
      right: 1520,
      bottom: 780,
      width: 840,
      height: 0
    });
    assert.strictEqual(openedOptions.overGlobalSearch, true);
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.deepStrictEqual([...state.taskSelectionIds], renderedTaskIds);

    let finishFade;
    const finished = new Promise((resolve) => {finishFade = resolve;});
    modal.getAnimations = () => [{ animationName: "modalFadeOut", finished }];
    fakeDocument.listeners.keydown(createHandledEvent({ key: "Escape" }));
    await flushAsyncHandlers();
    assert.strictEqual(closedBulkEdits, 1);
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.ok(results.children.length > 0);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(selectedCount.textContent, "3 selected");
    assert.strictEqual(selectedCount.classList.contains("hidden"), false);
    assert.strictEqual(bulkEdit.classList.contains("hidden"), false);
    assert.strictEqual(selectAll.classList.contains("hidden"), true);
    assert.strictEqual(selectButtons[0].attributes["aria-pressed"], "true");

    finishFade();
    await flushAsyncHandlers();
    assert.strictEqual(results.children.length, 0);
    cleanup();
  });

  it("selects every matching task result when global search is virtualized", async () => {
    state.tasksCache = Array.from({ length: 120 }, (_, index) => ({
      id: `task-select-all-${index}`,
      title: `Virtual select all result ${index}`,
      section: "home",
      subsection: "cleaning",
      priority: 3,
      durationMin: 30,
      deleted: false
    }));
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [];
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const filterToggle = new FakeElement("button");
    const filters = new FakeElement("div");
    const results = new FakeElement("div");
    results.clientHeight = 160;
    const selectedCount = new FakeElement("div");
    selectedCount.classList.add("hidden");
    const selectAll = new FakeElement("button");
    selectAll.classList.add("hidden");
    selectAll.setAttribute("data-test-skedpal", "global-search-select-all");
    const bulkEdit = new FakeElement("button");
    bulkEdit.classList.add("hidden");
    bulkEdit.setAttribute("data-test-skedpal", "global-search-bulk-edit");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchFilterToggle = filterToggle;
    domRefs.globalSearchFilters = filters;
    domRefs.globalSearchResults = results;
    domRefs.globalSearchSelectedCount = selectedCount;
    domRefs.globalSearchSelectAll = selectAll;
    domRefs.globalSearchBulkEdit = bulkEdit;
    domRefs.taskSelectionBanner = new FakeElement("div");
    domRefs.taskSelectionCount = new FakeElement("div");

    let openedSelectionIds = [];
    const cleanup = initGlobalSearch({
      openBulkEditBannerFn: (_fallbackTaskId, options = {}) => {
        openedSelectionIds = options.selectionIds || [];
      }
    });

    trigger.listeners.click(createHandledEvent());
    filterToggle.listeners.click(createHandledEvent());
    const priorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "3");
    assert.ok(priorityOption);
    filters.listeners.click({ target: priorityOption });

    const renderedResults = findAllGlobalSearchResults(results)
      .filter((node) => String(node.dataset.globalSearchEntryId || "").startsWith("task:"));
    const expectedTaskIds = state.tasksCache.map((task) => task.id);
    assert.ok(renderedResults.length > 0);
    assert.ok(renderedResults.length < expectedTaskIds.length);
    assert.strictEqual(selectAll.classList.contains("hidden"), false);

    selectAll.listeners.click(createHandledEvent({ currentTarget: selectAll }));

    assert.deepStrictEqual([...state.taskSelectionIds], expectedTaskIds);
    assert.strictEqual(selectedCount.textContent, "120 selected");
    assert.strictEqual(selectAll.classList.contains("hidden"), true);
    assert.strictEqual(selectAll.disabled, true);
    assert.strictEqual(bulkEdit.classList.contains("hidden"), false);
    renderedResults.forEach((node) => {
      const selectButton = findByTestAttr(node, "global-search-task-select");
      assert.strictEqual(selectButton?.attributes["aria-pressed"], "true");
    });

    results.listeners.click(createHandledEvent({ target: bulkEdit }));

    assert.deepStrictEqual(openedSelectionIds, expectedTaskIds);

    cleanup();
  });

  it("falls back to the search bulk edit trigger rect when panel bounds are missing", () => {
    const results = new FakeElement("div");
    const taskIds = ["task-fallback-anchor", "task-fallback-second"];
    for (const taskId of taskIds) {
      const card = new FakeElement("div");
      card.dataset.taskId = taskId;
      results.appendChild(card);
    }
    const trigger = new FakeElement("button");
    trigger.getBoundingClientRect = () => ({
      left: 120,
      top: 80,
      right: 220,
      bottom: 112
    });
    state.taskSelectionIds = new Set(taskIds);
    setTaskSelectionRoot(results);
    let openedOptions = {};

    const handled = openGlobalSearchBulkEdit({
      nodes: { results },
      openBulkEditBannerFn: (fallbackTaskId, options = {}) => {
        openedOptions = options;
      }
    }, createHandledEvent({ currentTarget: trigger }));

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(openedOptions.selectionIds, taskIds);
    assert.deepStrictEqual(openedOptions.anchorRect, {
      left: 120,
      top: 80,
      right: 220,
      bottom: 112,
      width: 100,
      height: 32
    });
    assert.strictEqual(openedOptions.overGlobalSearch, true);
    setTaskSelectionRoot(null);
  });

  it("refreshes open global search results when the task cache changes", async () => {
    state.tasksCache = [
      {
        id: "task-live-edit",
        title: "Laundry",
        section: "home",
        subsection: "cleaning",
        priority: 3,
        durationMin: 30,
        minBlockMin: 30,
        deleted: false
      }
    ];
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [];
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    const windowListeners = new Map();
    global.document = fakeDocument;
    global.window = {
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener(type, handler) {
        windowListeners.set(type, handler);
      },
      removeEventListener(type, handler) {
        if (windowListeners.get(type) === handler) {
          windowListeners.delete(type);
        }
      }
    };

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    trigger.listeners.click(createHandledEvent());
    input.value = "Laundry";
    input.listeners.input({ currentTarget: input });
    await waitForGlobalSearchDebounce();

    assert.strictEqual(
      findByTestAttr(results, "task-title")?.attributes["data-skedpal-tooltip"],
      "Laundry"
    );

    results.listeners.click(createHandledEvent({ target: findByTestAttr(results, "task-details-toggle") }));
    const editor = findByTestAttr(results, "task-notes-editorjs");
    assert.ok(editor);
    windowListeners.get(TASK_CACHE_UPDATED_EVENT)?.({ detail: { notesTaskId: "task-live-edit" } });
    assert.strictEqual(findByTestAttr(results, "task-notes-editorjs"), editor);

    state.tasksCache[0] = { ...state.tasksCache[0], title: "Laundry room" };
    windowListeners.get(TASK_CACHE_UPDATED_EVENT)?.({ type: TASK_CACHE_UPDATED_EVENT });

    assert.strictEqual(
      findByTestAttr(results, "task-title")?.attributes["data-skedpal-tooltip"],
      "Laundry room"
    );
    assert.notStrictEqual(findByTestAttr(results, "task-notes-editorjs"), editor);

    cleanup();
    assert.strictEqual(windowListeners.has(TASK_CACHE_UPDATED_EVENT), false);
  });

  it("renders completed task results with task-card controls without zooming", async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const completedAt =
      `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
    state.tasksCache = [
      {
        id: "task-completed",
        title: "Completed task",
        section: "home",
        subsection: "cleaning",
        priority: 3,
        durationMin: 30,
        completed: true,
        completedAt,
        deleted: false
      }
    ];
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [];
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const filterToggle = new FakeElement("button");
    const filters = new FakeElement("div");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchFilterToggle = filterToggle;
    domRefs.globalSearchFilters = filters;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    trigger.listeners.click(createHandledEvent());
    filterToggle.listeners.click(createHandledEvent());
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(findFilterGroup(filters, "moreOptions"), "global-search-filter-more-toggle")
    });
    const completedYesterdayOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "completed" &&
        node.dataset.globalSearchFilterValue === "yesterday"
      );
    filters.listeners.click({ ...createHandledEvent(), target: completedYesterdayOption });

    const result = findGlobalSearchResult(results);
    const taskCard = findByTestAttr(results, "task-card");
    const selectBtn = findByTestAttr(taskCard, "global-search-task-select");
    const menuToggle = findByTestAttr(taskCard, "task-actions-menu-toggle");
    assert.strictEqual(result?.dataset.globalSearchEntryId, "task:task-completed");
    assert.strictEqual(selectBtn?.dataset.completeTask, undefined);
    assert.strictEqual(selectBtn?.dataset.globalSearchSelectTask, "task-completed");
    assert.strictEqual(selectBtn?.attributes["aria-pressed"], "false");
    assert.strictEqual(menuToggle?.dataset.taskMenuToggle, "task-completed");
    assert.strictEqual(taskCard?.classList.contains("task-card--completed"), true);
    assert.ok(findByTestAttr(taskCard, "task-actions-menu"));

    results.listeners.click({ ...createHandledEvent(), target: result });
    assert.strictEqual(modal.classList.contains("hidden"), false);
    let contextPrevented = false;
    results.listeners.contextmenu({
      target: result,
      preventDefault() {
        contextPrevented = true;
      },
      stopPropagation() {},
      stopImmediatePropagation() {}
    });
    assert.strictEqual(contextPrevented, true);
    assert.strictEqual(state.taskMenuOpenId, "task-completed");

    cleanup();
  });

  it("handles saved filter prototype actions defensively", () => {
    const controller = {
      filters: {},
      savedFilters: [],
      savedFilterIdCounter: 0,
      filtersOpen: false,
      deadlineCustomOpen: false,
      moreOptionsOpen: false
    };
    const calls = [];
    const actions = {
      applyFilterState(targetController, nextFilters) {
        calls.push("apply");
        targetController.filters = nextFilters;
      },
      consumeEvent() {
        calls.push("consume");
      },
      focusInput() {
        calls.push("focus");
      },
      focusSavedFilterRenameInput() {
        calls.push("focusRename");
      },
      hasActiveFilters(targetController) {
        return Object.values(targetController.filters || {}).some((value) => String(value || "").trim());
      },
      syncFilters() {
        calls.push("sync");
      },
      persistSavedFilters() {
        calls.push("persist");
      }
    };

    const emptyTarget = new FakeElement("button");
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: emptyTarget }, controller, actions), false);

    const saveTarget = new FakeElement("button");
    saveTarget.setAttribute("data-global-search-saved-filter-save", "true");
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: saveTarget }, controller, actions), false);

    controller.filters = { priority: "5" };
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: saveTarget }, controller, actions), true);
    assert.strictEqual(controller.savedFilters.length, 1);
    assert.strictEqual(getGlobalSearchFilterSignature(controller.savedFilters[0].filters), '[["priority","5"]]');
    assert.ok(calls.includes("persist"));

    calls.length = 0;
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: saveTarget }, controller, actions), true);
    assert.strictEqual(controller.savedFilters.length, 1);
    assert.strictEqual(calls.includes("persist"), false);

    const missingApplyTarget = new FakeElement("button");
    missingApplyTarget.setAttribute("data-global-search-saved-filter-id", "missing");
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: missingApplyTarget }, controller, actions), false);

    const applyTarget = new FakeElement("button");
    applyTarget.setAttribute("data-global-search-saved-filter-id", controller.savedFilters[0].id);
    controller.savedFilters[0].filters = { deadlineFrom: "2026-07-20", completed: "yesterday" };
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: applyTarget }, controller, actions), true);
    assert.deepStrictEqual(controller.filters, { deadlineFrom: "2026-07-20", completed: "yesterday" });
    assert.strictEqual(controller.filtersOpen, true);
    assert.strictEqual(controller.deadlineCustomOpen, true);
    assert.strictEqual(controller.moreOptionsOpen, true);

    const missingRenameTarget = new FakeElement("button");
    missingRenameTarget.setAttribute("data-global-search-saved-filter-rename-id", "missing");
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: missingRenameTarget }, controller, actions), false);

    const renameTarget = new FakeElement("button");
    renameTarget.setAttribute("data-global-search-saved-filter-rename-id", controller.savedFilters[0].id);
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: renameTarget }, controller, actions), true);
    assert.strictEqual(controller.renamingSavedFilterId, controller.savedFilters[0].id);

    const renameInput = new FakeElement("input");
    renameInput.setAttribute("data-global-search-saved-filter-rename-input-id", controller.savedFilters[0].id);
    renameInput.value = "Urgent notes";
    controller.savedFilters = [
      ...controller.savedFilters,
      { id: "session-other", filters: { duration: "30" }, name: "Other" }
    ];
    assert.strictEqual(handleGlobalSearchSavedFilterInput({ target: renameInput }, controller, actions), true);
    assert.strictEqual(controller.savedFilters[0].name, "Urgent notes");
    assert.strictEqual(controller.savedFilters[1].name, "Other");
    assert.strictEqual(controller.renamingSavedFilterId, "");
    assert.ok(calls.includes("persist"));

    const emptyRenameInput = new FakeElement("input");
    assert.strictEqual(handleGlobalSearchSavedFilterInput({ target: emptyRenameInput }, controller, actions), false);
    const missingRenameInput = new FakeElement("input");
    missingRenameInput.setAttribute("data-global-search-saved-filter-rename-input-id", "missing");
    assert.strictEqual(handleGlobalSearchSavedFilterInput({ target: missingRenameInput }, controller, actions), false);

    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: renameTarget }, controller, actions), true);
    renameInput.value = "   ";
    calls.length = 0;
    assert.strictEqual(handleGlobalSearchSavedFilterKeydown({
      ...createHandledEvent({ key: "Enter" }),
      target: renameInput
    }, controller, actions), true);
    assert.strictEqual(controller.savedFilters[0].name, undefined);
    assert.ok(calls.includes("persist"));

    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: renameTarget }, controller, actions), true);
    assert.strictEqual(handleGlobalSearchSavedFilterKeydown({
      ...createHandledEvent({ key: "Escape" }),
      target: renameInput
    }, controller, actions), true);
    assert.strictEqual(controller.renamingSavedFilterId, "");
    assert.strictEqual(handleGlobalSearchSavedFilterKeydown({
      ...createHandledEvent({ key: "Tab" }),
      target: renameInput
    }, controller, actions), false);

    const missingDeleteTarget = new FakeElement("button");
    missingDeleteTarget.setAttribute("data-global-search-saved-filter-delete-id", "missing");
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: missingDeleteTarget }, controller, actions), false);

    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: renameTarget }, controller, actions), true);
    assert.strictEqual(controller.renamingSavedFilterId, controller.savedFilters[0].id);
    const deleteTarget = new FakeElement("button");
    deleteTarget.setAttribute("data-global-search-saved-filter-delete-id", controller.savedFilters[0].id);
    calls.length = 0;
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: deleteTarget }, controller, actions), true);
    assert.strictEqual(controller.savedFilters.length, 1);
    assert.strictEqual(controller.renamingSavedFilterId, "");
    assert.ok(calls.includes("persist"));

    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: new FakeElement("span") }, controller, actions), false);
    assert.strictEqual(handleGlobalSearchSavedFilterKeydown({
      target: new FakeElement("div"),
      key: "Enter"
    }, controller, actions), false);
  });

  it("reorders saved filters by dragging rows", () => {
    const controller = {
      savedFilters: [
        { id: "session-1", filters: { priority: "1" }, name: "P1" },
        { id: "session-2", filters: { priority: "2" }, name: "P2" },
        { id: "session-3", filters: { priority: "3" }, name: "P3" }
      ],
      renamingSavedFilterId: "",
      draggingSavedFilterId: "",
      savedFilterDropTarget: null,
      savedFilterDropAfter: false
    };
    const calls = [];
    const actions = {
      consumeEvent() {
        calls.push("consume");
      },
      focusInput() {
        calls.push("focus");
      },
      persistSavedFilters() {
        calls.push("persist");
      },
      syncFilters() {
        calls.push("sync");
      }
    };
    const firstRow = new FakeElement("div");
    firstRow.setAttribute("data-global-search-saved-filter-row-id", "session-1");
    firstRow.getBoundingClientRect = () => ({ top: 0, height: 24 });
    const thirdRow = new FakeElement("div");
    thirdRow.setAttribute("data-global-search-saved-filter-row-id", "session-3");
    thirdRow.getBoundingClientRect = () => ({ top: 48, height: 24 });
    const secondRow = new FakeElement("div");
    secondRow.setAttribute("data-global-search-saved-filter-row-id", "session-2");
    secondRow.getBoundingClientRect = () => ({ top: 24, height: 24 });
    const dataTransfer = {
      data: {},
      setData(type, value) {
        this.data[type] = value;
      },
      getData(type) {
        return this.data[type] || "";
      }
    };

    assert.strictEqual(handleGlobalSearchSavedFilterDragStart({
      target: new FakeElement("div"),
      dataTransfer
    }, controller), false);
    controller.renamingSavedFilterId = "session-2";
    assert.strictEqual(handleGlobalSearchSavedFilterDragStart({
      target: secondRow,
      dataTransfer
    }, controller), false);
    controller.renamingSavedFilterId = "";
    assert.strictEqual(handleGlobalSearchSavedFilterDragOver({
      target: secondRow,
      dataTransfer
    }, controller), false);

    assert.strictEqual(handleGlobalSearchSavedFilterDragStart({
      target: firstRow,
      dataTransfer
    }, controller), true);
    assert.strictEqual(controller.draggingSavedFilterId, "session-1");
    assert.strictEqual(dataTransfer.data["text/plain"], "session-1");
    assert.strictEqual(dataTransfer.effectAllowed, "move");
    assert.strictEqual(firstRow.classList.contains("global-search-saved-filter-row--dragging"), true);
    assert.strictEqual(handleGlobalSearchSavedFilterDragOver({
      target: firstRow,
      dataTransfer
    }, controller), false);

    let prevented = false;
    assert.strictEqual(handleGlobalSearchSavedFilterDragOver({
      target: thirdRow,
      clientY: 72,
      dataTransfer,
      preventDefault() {
        prevented = true;
      }
    }, controller), true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(dataTransfer.dropEffect, "move");
    assert.strictEqual(thirdRow.classList.contains("global-search-saved-filter-row--drop-after"), true);

    assert.strictEqual(handleGlobalSearchSavedFilterDrop({
      target: thirdRow,
      dataTransfer
    }, controller, actions), true);
    assert.deepStrictEqual(controller.savedFilters.map((entry) => entry.id), [
      "session-2",
      "session-3",
      "session-1"
    ]);
    assert.deepStrictEqual(calls, ["consume", "persist", "sync", "focus"]);

    assert.strictEqual(handleGlobalSearchSavedFilterDragEnd({ target: firstRow }, controller), true);
    assert.strictEqual(controller.draggingSavedFilterId, "");
    assert.strictEqual(firstRow.classList.contains("global-search-saved-filter-row--dragging"), false);
    assert.strictEqual(thirdRow.classList.contains("global-search-saved-filter-row--drop-after"), false);

    controller.savedFilters = [
      { id: "session-1", filters: { priority: "1" }, name: "P1" },
      { id: "session-2", filters: { priority: "2" }, name: "P2" }
    ];
    calls.length = 0;
    assert.strictEqual(handleGlobalSearchSavedFilterDragStart({ target: firstRow, dataTransfer }, controller), true);
    assert.strictEqual(handleGlobalSearchSavedFilterDragOver({
      target: secondRow,
      clientY: 24,
      dataTransfer,
      preventDefault() {}
    }, controller), true);
    assert.strictEqual(handleGlobalSearchSavedFilterDrop({
      target: secondRow,
      dataTransfer
    }, controller, actions), false);
    assert.deepStrictEqual(controller.savedFilters.map((entry) => entry.id), ["session-1", "session-2"]);
    assert.deepStrictEqual(calls, ["consume"]);
  });

  it("hydrates saved filters from settings and continues persisted ids", async () => {
    assert.deepStrictEqual(
      normalizeGlobalSearchSavedFilters([
        { id: "session-3", filters: { priority: "3" } },
        { id: "session-duplicate", filters: { priority: "3" } },
        { id: "session-more", filters: { moreOptions: ["has-notes", "has-attachments"] } },
        { id: "", filters: { duration: "60" } },
        { id: "empty", filters: {} }
      ]),
      [
        { id: "session-3", filters: { priority: "3" } },
        { id: "session-more", filters: { moreOptions: ["has-notes", "has-attachments"] } }
      ]
    );
    assert.strictEqual(
      getGlobalSearchFilterSignature({ moreOptions: ["has-notes", "has-attachments"] }),
      '[["moreOptions",["has-attachments","has-notes"]]]'
    );
    state.settingsCache = {
      ...state.settingsCache,
      globalSearchSavedFilters: [
        { id: "session-7", filters: { priority: "3" }, name: "Middle" }
      ]
    };

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const filterToggle = new FakeElement("button");
    const filters = new FakeElement("div");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchFilterToggle = filterToggle;
    domRefs.globalSearchFilters = filters;
    domRefs.globalSearchResults = results;

    const savedSettings = [];
    const cleanup = initGlobalSearch({
      saveSettingsFn: async (settings) => {
        savedSettings.push(JSON.parse(JSON.stringify(settings)));
        return settings;
      }
    });
    assert.strictEqual(typeof filters.listeners.dragstart, "function");
    assert.strictEqual(typeof filters.listeners.dragover, "function");
    assert.strictEqual(typeof filters.listeners.drop, "function");
    assert.strictEqual(typeof filters.listeners.dragend, "function");

    trigger.listeners.click(createHandledEvent());
    assert.deepStrictEqual(
      findAllByTestAttr(results, "global-search-group-label")
        .slice(0, 2)
        .map((node) => node.textContent),
      ["Commands", "Saved Filters"]
    );
    assert.strictEqual(input.attributes["aria-activedescendant"], "global-search-result-command:reschedule");
    const savedFilterResult = findAllGlobalSearchResults(results)
      .find((node) => node.dataset.globalSearchEntryId === "saved-filter:session-7");
    assert.ok(savedFilterResult);
    results.listeners.click({
      ...createHandledEvent(),
      target: savedFilterResult
    });
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-1"]
    );

    filterToggle.listeners.click(createHandledEvent());
    const savedFilterRow = findByTestAttr(filters, "global-search-saved-filter-row");
    assert.strictEqual(savedFilterRow?.draggable, true);
    assert.strictEqual(savedFilterRow?.attributes["data-global-search-saved-filter-row-id"], "session-7");
    assert.strictEqual(findByTestAttr(filters, "global-search-saved-filter-label")?.textContent, "Middle");

    const priorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "5");
    assert.ok(priorityOption);
    filters.listeners.click({ target: priorityOption });
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-saved-filter-save")
    });
    await state.pendingSettingsSave;

    assert.deepStrictEqual(savedSettings.at(-1)?.globalSearchSavedFilters, [
      { id: "session-7", filters: { priority: "3" }, name: "Middle" },
      { id: "session-8", filters: { priority: ["3", "5"] } }
    ]);
    const savedFilterRows = findAllByTestAttr(filters, "global-search-saved-filter-row");
    assert.strictEqual(savedFilterRows.length, 2);
    savedFilterRows[0].getBoundingClientRect = () => ({ top: 0, height: 24 });
    savedFilterRows[1].getBoundingClientRect = () => ({ top: 24, height: 24 });
    const dragDataTransfer = {
      data: {},
      setData(type, value) {
        this.data[type] = value;
      },
      getData(type) {
        return this.data[type] || "";
      }
    };
    filters.listeners.dragstart({
      target: savedFilterRows[0],
      dataTransfer: dragDataTransfer
    });
    filters.listeners.dragover({
      ...createHandledEvent({ clientY: 48 }),
      target: savedFilterRows[1],
      dataTransfer: dragDataTransfer
    });
    filters.listeners.drop({
      ...createHandledEvent(),
      target: savedFilterRows[1],
      dataTransfer: dragDataTransfer
    });
    filters.listeners.dragend({
      target: savedFilterRows[0]
    });
    await state.pendingSettingsSave;
    assert.deepStrictEqual(
      savedSettings.at(-1)?.globalSearchSavedFilters.map((entry) => entry.id),
      ["session-8", "session-7"]
    );
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results)
        .filter((node) => String(node.dataset.globalSearchEntryId || "").startsWith("saved-filter:"))
        .map((node) => node.dataset.globalSearchEntryId),
      []
    );

    cleanup();
    assert.strictEqual(filters.listeners.dragstart, undefined);
    assert.strictEqual(filters.listeners.dragover, undefined);
    assert.strictEqual(filters.listeners.drop, undefined);
    assert.strictEqual(filters.listeners.dragend, undefined);
  });

  it("refreshes saved filters from settings after delayed settings hydration", () => {
    state.settingsCache = {
      ...state.settingsCache,
      globalSearchSavedFilters: []
    };

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const matchCount = new FakeElement("span");
    const filterToggle = new FakeElement("button");
    const filters = new FakeElement("div");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchMatchCount = matchCount;
    domRefs.globalSearchFilterToggle = filterToggle;
    domRefs.globalSearchFilters = filters;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    state.settingsCache = {
      ...state.settingsCache,
      globalSearchSavedFilters: [
        { id: "session-4", filters: { priority: "4" }, name: "P2 saved" }
      ]
    };

    trigger.listeners.click(createHandledEvent());
    filterToggle.listeners.click(createHandledEvent());

    assert.strictEqual(findByTestAttr(filters, "global-search-saved-filter-label")?.textContent, "P2 saved");

    cleanup();
  });

  it("keeps saved filters in settings when persistence fails", async () => {
    const originalWarn = console.warn;
    const warnings = [];
    console.warn = (...args) => {
      warnings.push(args);
    };
    try {
      const actions = buildGlobalSearchSavedFilterActions();
      const controller = {
        savedFilters: [{ id: "session-1", filters: { priority: "3" } }],
        saveSettingsFn: async () => {
          throw new Error("save failed");
        }
      };
      state.settingsCache = null;
      const persisted = await actions.persistSavedFilters(controller);
      assert.deepStrictEqual(persisted.globalSearchSavedFilters, [
        { id: "session-1", filters: { priority: "3" } }
      ]);
      assert.deepStrictEqual(state.settingsCache.globalSearchSavedFilters, [
        { id: "session-1", filters: { priority: "3" } }
      ]);
      assert.strictEqual(warnings.length, 1);
    } finally {
      console.warn = originalWarn;
    }
  });

  it("shows filter label tooltips only when the closed trigger's label is clipped", () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;
    const filters = fakeDocument.createElement("div");
    const controller = { nodes: { filters }, filters: {}, filtersOpen: true };
    syncGlobalSearchFilters(controller);
    const renderer = createTippyStub();
    initTooltipController(renderer.create);

    const priorityToggle = findByTestAttr(findFilterGroup(filters, "priority"), "global-search-filter-category-toggle");
    const label = findByTestAttr(priorityToggle, "global-search-filter-category-label");
    label.clientWidth = 50;
    label.scrollWidth = 50;
    fakeDocument.listeners.keydown(createHandledEvent({ key: "Tab" }));
    fakeDocument.listeners.focusin({ target: priorityToggle });
    assert.strictEqual(renderer.visible, false);

    label.clientWidth = 30;
    fakeDocument.listeners.keydown(createHandledEvent({ key: "Tab" }));
    fakeDocument.listeners.focusin({ target: priorityToggle });
    assert.strictEqual(renderer.visible, true);
    fakeDocument.listeners.focusout({ target: priorityToggle });

    controller.openFilterCategoryId = "priority";
    syncGlobalSearchFilters(controller);
    const openedToggle = findByTestAttr(findFilterGroup(filters, "priority"), "global-search-filter-category-toggle");
    const openedLabel = findByTestAttr(openedToggle, "global-search-filter-category-label");
    openedLabel.clientWidth = 30;
    openedLabel.scrollWidth = 50;
    assert.strictEqual(openedToggle.getAttribute("aria-expanded"), "true");
    assert.strictEqual(openedToggle.getAttribute("aria-label"), "Priority");
    fakeDocument.listeners.keydown(createHandledEvent({ key: "Tab" }));
    fakeDocument.listeners.focusin({ target: openedToggle });
    assert.strictEqual(renderer.visible, false);
  });

  it("renders dropdown task filters and applies them without typing", async () => {
    const toDateKey = (date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const todayKey = toDateKey(today);
    const tomorrowKey = toDateKey(tomorrow);
    state.tasksCache = [
      {
        id: "task-p3",
        title: "Laundry",
        section: "home",
        subsection: "cleaning",
        priority: 3,
        durationMin: 30,
        deadline: todayKey,
        imageIds: ["image-p3"],
        notes: "<p>Washer settings</p>",
        calendarPattern: "warning",
        timeMapIds: ["timemap-1"],
        timeMapOverrides: {
          "timemap-1": { rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }] }
        },
        repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
        streakEnabled: true,
        completedOccurrences: [todayKey],
        scheduleGroupId: "batch-house",
        scheduleGroupName: "House batch",
        zoneId: "zone-home",
        deleted: false
      },
      {
        id: "task-p1",
        title: "Read book",
        section: "home",
        subsection: "",
        priority: 5,
        durationMin: 75,
        deadline: tomorrowKey,
        templateId: "template-p1",
        reminders: [{ id: "reminder-p1" }],
        timeMapIds: ["timemap-2"],
        deleted: false
      }
    ];
    state.tasksTimeMapsCache = [
      { id: "timemap-1", name: "House" },
      { id: "timemap-2", name: "Deep Work" }
    ];
    state.settingsCache = {
      ...state.settingsCache,
      sections: [
        { id: "home", name: "Home" },
        { id: "work", name: "Work" }
      ],
      subsections: {
        home: [
          { id: "cleaning", name: "Cleaning" },
          { id: "non-recurring", name: "Non-recurring" }
        ],
        work: [{ id: "bugs", name: "Bugs" }]
      },
      taskBatches: [
        { id: "batch-outside", name: "Outside" },
        { id: "batch-kitchen", name: "Kitchen" },
        { id: "batch-aquarium", name: "Aquarium" }
      ],
      zones: [{ id: "zone-home", name: "Home zone" }]
    };
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    const datePicker = createFakeDatePickerModal();
    fakeDocument.getElementById = (id) => (id === "date-picker-modal" ? datePicker.modal : null);
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const matchCount = new FakeElement("div");
    const filterToggle = new FakeElement("button");
    const filters = new FakeElement("div");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchMatchCount = matchCount;
    domRefs.globalSearchFilterToggle = filterToggle;
    domRefs.globalSearchFilters = filters;
    domRefs.globalSearchResults = results;

    const savedSettings = [];
    const cleanup = initGlobalSearch({
      saveSettingsFn: async (settings) => {
        savedSettings.push(JSON.parse(JSON.stringify(settings)));
        return settings;
      }
    });

    trigger.listeners.click(createHandledEvent());

    assert.ok(matchCount.classList.contains("hidden"));
    assert.strictEqual(filterToggle.getAttribute("aria-expanded"), "false");
    filterToggle.listeners.click(createHandledEvent());
    assert.strictEqual(filterToggle.getAttribute("aria-expanded"), "true");
    assert.ok(!filters.classList.contains("hidden"));
    assert.ok(findFilterGroup(filters, "priority"));
    assert.ok(findFilterGroup(filters, "section"));
    assert.strictEqual(findFilterGroup(filters, "subsection"), null);
    assert.ok(findFilterGroup(filters, "timeMap"));
    const streakGroup = findFilterGroup(filters, "streak");
    const streakToggle = findByTestAttr(streakGroup, "global-search-filter-category-toggle");
    assert.strictEqual(streakToggle?.getAttribute("aria-label"), "Streak");
    const moreOptionsGroup = findFilterGroup(filters, "moreOptions");
    assert.ok(moreOptionsGroup);
    assert.ok(moreOptionsGroup.className.includes("priority-dropdown"));
    const moreOptionsToggle = findByTestAttr(moreOptionsGroup, "global-search-filter-category-toggle");
    assert.ok(moreOptionsToggle?.className.includes("task-custom-select__trigger"));
    assert.strictEqual(moreOptionsToggle?.attributes["aria-expanded"], "false");
    assert.strictEqual(moreOptionsToggle?.attributes["aria-label"], "Task data");
    assert.strictEqual(moreOptionsToggle?.dataset.globalSearchFilterActiveCount, "0");
    assert.ok(
      findAllByTestAttr(filters, "global-search-filter-category-toggle")
        .every((node) => !findByTestAttr(node, "global-search-filter-category-count"))
    );
    assert.strictEqual(findByTestAttr(filters, "global-search-active-filters"), null);
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-duration-rail"), null);
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-duration-range"), null);
    assert.ok(findByTestAttr(filters, "global-search-filter-option-marker"));
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-option-search-input"), null);
    const durationFilterValues = findAllByTestAttr(findFilterGroup(filters, "duration"), "global-search-filter-option")
      .map((node) => node.dataset.globalSearchFilterValue);
    assert.deepStrictEqual(durationFilterValues, ["16-30", "gt-60"]);
    const thirtyDurationOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "duration" && node.dataset.globalSearchFilterValue === "16-30");
    assert.ok(thirtyDurationOption);
    assert.strictEqual(
      findByTestAttr(thirtyDurationOption, "global-search-filter-option-text")?.textContent,
      "30m"
    );
    const deadlineToggle = findByTestAttr(findFilterGroup(filters, "deadline"), "global-search-filter-category-toggle");
    assert.ok(deadlineToggle);
    const deadlineOptions = findByTestAttr(findFilterGroup(filters, "deadline"), "global-search-filter-options");
    assert.strictEqual(deadlineToggle.attributes["aria-controls"], deadlineOptions.id);
    assert.strictEqual(deadlineToggle.attributes["aria-haspopup"], "listbox");
    assert.strictEqual(deadlineOptions.attributes["aria-multiselectable"], "true");
    let filterEnterStopped = false;
    filters.listeners.keydown(createHandledEvent({
      key: "Enter",
      target: deadlineToggle,
      stopPropagation() {filterEnterStopped = true;}
    }));
    assert.strictEqual(filterEnterStopped, true);
    filters.listeners.click({
      ...createHandledEvent(),
      target: deadlineToggle
    });
    const openedDeadline = findFilterGroup(filters, "deadline");
    const openedDeadlineToggle = findByTestAttr(openedDeadline, "global-search-filter-category-toggle");
    const firstDeadlineOption = findByTestAttr(openedDeadline, "global-search-filter-option");
    const arrowDown = createHandledEvent({
      key: "ArrowDown",
      target: openedDeadlineToggle,
      preventDefault() {this.defaultPrevented = true;}
    });
    filters.listeners.keydown(arrowDown);
    assert.strictEqual(arrowDown.defaultPrevented, true);
    assert.strictEqual(global.document.activeElement, firstDeadlineOption);
    filters.listeners.click({
      ...createHandledEvent(),
      target: moreOptionsToggle
    });
    const openedTaskDataGroup = findFilterGroup(filters, "moreOptions");
    assert.strictEqual(findByTestAttr(openedTaskDataGroup, "global-search-filter-option-search-input"), null);
    assert.strictEqual(
      findByTestAttr(openedTaskDataGroup, "global-search-filter-category-toggle")?.attributes["aria-expanded"],
      "true"
    );
    assert.ok(openedTaskDataGroup.className.includes("global-search-filter-group--open"));
    assert.ok(findByTestAttr(openedTaskDataGroup, "global-search-filter-popover")?.className.includes("priority-dropdown__menu"));
    const calendarPatternOption = findAllByTestAttr(openedTaskDataGroup, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilterValue === "has-calendar-pattern");
    assert.strictEqual(findByTestAttr(calendarPatternOption, "global-search-filter-option-text")?.textContent, "Has calendar pattern");
    filters.listeners.click({ target: calendarPatternOption });
    assert.deepStrictEqual(findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId), ["task:task-p3"]);
    const calendarPatternChip = findActiveFilterChip(filters, "Task data", "Has calendar pattern");
    assert.ok(calendarPatternChip);
    filters.listeners.click({ target: calendarPatternChip });
    const searchedFallbackOption = findAllByTestAttr(openedTaskDataGroup, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "uses-fallback-timemap"
      );
    assert.ok(searchedFallbackOption);
    const titleOverrideOption = findAllByTestAttr(openedTaskDataGroup, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "has-timemap-title-overrides"
      );
    assert.ok(titleOverrideOption);
    assert.strictEqual(
      titleOverrideOption.attributes["data-skedpal-tooltip"],
      "Tasks with a title override in a custom TimeMap range."
    );
    filters.listeners.click({
      ...createHandledEvent(),
      target: searchedFallbackOption
    });
    const clearedAfterOptionSelect = findByTestAttr(findFilterGroup(filters, "moreOptions"), "global-search-filter-option-search-input");
    assert.strictEqual(clearedAfterOptionSelect, null);
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-option-search-input"), null);
    const fallbackModeChip = findActiveFilterChip(filters, "Task data", "Fallback TimeMaps");
    assert.ok(fallbackModeChip);
    assert.strictEqual(fallbackModeChip.attributes["aria-label"], "Remove Task data filter: Fallback TimeMaps");
    assert.ok(getActiveFilterChipParts(fallbackModeChip).removeIcon?.includes("modal-close-icon"));
    filters.listeners.click({
      ...createHandledEvent(),
      target: fallbackModeChip
    });
    const clearedAfterChipRemove = findByTestAttr(findFilterGroup(filters, "moreOptions"), "global-search-filter-option-search-input");
    assert.strictEqual(clearedAfterChipRemove, null);
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-option-search-input"), null);
    assert.ok(findFilterGroup(filters, "priority"));
    const priorityP3Option = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "3");
    const priorityMarker = findByTestAttr(priorityP3Option, "global-search-filter-option-marker");
    assert.ok(priorityMarker?.className.includes("global-search-filter-option-marker--priority"));
    assert.ok(priorityMarker?.className.includes("priority-dropdown__icon"));
    assert.strictEqual(priorityP3Option.attributes["data-priority"], "3");
    assert.strictEqual(priorityMarker?.innerHTML, priorityFlagFilledIconSvg);
    const holdStatusOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "status" && node.dataset.globalSearchFilterValue === "on-hold");
    const holdStatusMarker = findByTestAttr(holdStatusOption, "global-search-filter-option-marker");
    assert.ok(holdStatusMarker?.className.includes("global-search-filter-option-marker--hold"));
    assert.strictEqual(holdStatusMarker?.innerHTML, holdIconSvg);
    assert.strictEqual(
      findAllByTestAttr(filters, "global-search-filter-option")
        .some((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "0"),
      false
    );
    const homeSectionOption = findAllByTestAttr(findFilterGroup(filters, "section"), "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilterValue === "home");
    assert.ok(homeSectionOption);
    filters.listeners.click({ target: homeSectionOption });
    const selectedSectionToggle = findByTestAttr(findFilterGroup(filters, "section"), "global-search-filter-category-toggle");
    assert.strictEqual(selectedSectionToggle?.dataset.globalSearchFilterActiveCount, "1");
    assert.strictEqual(selectedSectionToggle?.attributes["aria-label"], "Section, 1 active");
    assert.strictEqual(findByTestAttr(selectedSectionToggle, "global-search-filter-category-count")?.textContent, "1");
    const subsectionGroup = findFilterGroup(filters, "subsection");
    assert.ok(subsectionGroup);
    const subsectionOptions = findAllByTestAttr(subsectionGroup, "global-search-filter-option");
    assert.deepStrictEqual(
      subsectionOptions.map((node) => node.dataset.globalSearchFilterValue),
      ["home::cleaning"]
    );
    const cleaningSubsectionOption = subsectionOptions[0];
    filters.listeners.click({ target: cleaningSubsectionOption });
    const selectedSubsectionToggle = findByTestAttr(findFilterGroup(filters, "subsection"), "global-search-filter-category-toggle");
    assert.strictEqual(selectedSubsectionToggle?.dataset.globalSearchFilterActiveCount, "1");
    assert.strictEqual(findByTestAttr(selectedSubsectionToggle, "global-search-filter-category-count")?.textContent, "1");
    assert.strictEqual(matchCount.textContent, "1 match");
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p3"]
    );
    const selectedHomeSectionChip = findActiveFilterChip(filters, "Section", "Home");
    assert.ok(selectedHomeSectionChip);
    filters.listeners.click({
      ...createHandledEvent(),
      target: selectedHomeSectionChip
    });
    assert.strictEqual(findFilterGroup(filters, "subsection"), null);
    assert.ok(matchCount.classList.contains("hidden"));

    filters.listeners.click({ target: streakToggle });
    const streakOptions = findAllByTestAttr(findFilterGroup(filters, "streak"), "global-search-filter-option");
    assert.deepStrictEqual(streakOptions.map((node) => node.dataset.globalSearchFilterValue), ["active", "enabled"]);
    filters.listeners.click({ target: streakOptions[0] });
    const activeStreakChip = findActiveFilterChip(filters, "Streak", "Active streak");
    assert.ok(activeStreakChip);
    assert.strictEqual(findGlobalSearchResult(results)?.dataset.globalSearchEntryId, "task:task-p3");
    assert.ok(findByTestAttr(results, "task-repeat-streak"));
    filters.listeners.click({ target: activeStreakChip });
    assert.ok(matchCount.classList.contains("hidden"));

    const scheduleGroup = findAllByTestAttr(filters, "global-search-filter-group")
      .find((node) => node.attributes["data-global-search-filter-category"] === "moreOptions:Schedule");
    const calendarEventOption = findAllByTestAttr(scheduleGroup, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilterValue === "calendar-event-repeat");
    assert.strictEqual(findByTestAttr(calendarEventOption, "global-search-filter-option-text")?.textContent, "Calendar event");
    const attachmentsOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "has-attachments"
      );
    const notesOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "has-notes"
      );
    const linksOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "has-links"
      );
    const customTimeMapsOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "has-timemap-overrides"
      );
    const multiTimeMapOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "multi-timemap"
      );
    const fallbackTimeMapOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "uses-fallback-timemap"
      );
    const recurringOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "recurring"
      );
    const oneOffOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "one-off"
      );
    const skipAlertsOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "skip-alerts"
      );
    const futureStartOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "starts-in-future"
      );
    const notFutureStartOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "not-starts-in-future"
      );
    const outsideHorizonOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "outside-horizon"
      );
    const linkedDurationOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "duration-linked"
      );
    const unlinkedDurationOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "duration-unlinked"
      );
    const parentTasksOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "parent-tasks"
      );
    const subtasksOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "subtasks"
      );
    const completedYesterdayOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "completed" &&
        node.dataset.globalSearchFilterValue === "yesterday"
      );
    const taskBatchOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "taskBatch" &&
        node.dataset.globalSearchFilterValue === "batch-house"
      );
    const zoneOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "zone" &&
        node.dataset.globalSearchFilterValue === "zone-home"
      );
    const parallelOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === SUBTASK_SCHEDULE_PARALLEL
      );
    const sequentialOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === SUBTASK_SCHEDULE_SEQUENTIAL
      );
    const sequentialSingleOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE
      );
    assert.ok(attachmentsOption);
    assert.ok(notesOption);
    assert.ok(linksOption);
    assert.ok(customTimeMapsOption);
    assert.ok(multiTimeMapOption);
    assert.strictEqual(findByTestAttr(multiTimeMapOption, "global-search-filter-option-text")?.textContent, "Multiple TimeMaps");
    assert.ok(fallbackTimeMapOption);
    assert.strictEqual(
      findByTestAttr(fallbackTimeMapOption, "global-search-filter-option-text")?.textContent,
      "Fallback TimeMaps"
    );
    assert.ok(recurringOption);
    assert.ok(oneOffOption);
    assert.ok(skipAlertsOption);
    assert.strictEqual(findByTestAttr(skipAlertsOption, "global-search-filter-option-text")?.textContent, "Skip missed repeat alerts");
    assert.ok(futureStartOption);
    assert.ok(notFutureStartOption);
    assert.strictEqual(
      findByTestAttr(notFutureStartOption, "global-search-filter-option-text")?.textContent,
      "Not future"
    );
    assert.ok(outsideHorizonOption);
    assert.strictEqual(
      findByTestAttr(outsideHorizonOption, "global-search-filter-option-text")?.textContent,
      "Outside planning window"
    );
    assert.ok(linkedDurationOption);
    assert.strictEqual(findByTestAttr(linkedDurationOption, "global-search-filter-option-text")?.textContent, "Linked");
    assert.ok(unlinkedDurationOption);
    assert.strictEqual(findByTestAttr(unlinkedDurationOption, "global-search-filter-option-text")?.textContent, "Unlinked");
    assert.ok(parentTasksOption);
    assert.strictEqual(
      findByTestAttr(parentTasksOption, "global-search-filter-option-text")?.textContent,
      "Parent tasks"
    );
    assert.ok(subtasksOption);
    assert.strictEqual(findByTestAttr(subtasksOption, "global-search-filter-option-text")?.textContent, "Subtasks");
    assert.ok(completedYesterdayOption);
    assert.ok(taskBatchOption);
    assert.ok(zoneOption);
    assert.ok(parallelOption);
    assert.ok(sequentialOption);
    assert.ok(sequentialSingleOption);
    assert.strictEqual(attachmentsOption.attributes["data-skedpal-tooltip"], "Tasks with image attachments.");
    assert.strictEqual(notesOption.attributes["data-skedpal-tooltip"], "Tasks with notes.");
    assert.strictEqual(linksOption.attributes["data-skedpal-tooltip"], "Tasks with links.");
    assert.strictEqual(customTimeMapsOption.attributes["data-skedpal-tooltip"], "Tasks with customized TimeMap rules.");
    assert.strictEqual(multiTimeMapOption.attributes["data-skedpal-tooltip"], "Tasks assigned to multiple TimeMaps.");
    assert.strictEqual(
      fallbackTimeMapOption.attributes["data-skedpal-tooltip"],
      "Tasks currently scheduled on fallback TimeMaps."
    );
    assert.strictEqual(recurringOption.attributes["data-skedpal-tooltip"], "Tasks with a repeat schedule.");
    assert.strictEqual(oneOffOption.attributes["data-skedpal-tooltip"], "Tasks without a repeat schedule.");
    assert.strictEqual(skipAlertsOption.attributes["data-skedpal-tooltip"], "Tasks that skip missed repeat alerts.");
    assert.strictEqual(futureStartOption.attributes["data-skedpal-tooltip"], "Tasks with a start date after today.");
    assert.strictEqual(
      notFutureStartOption.attributes["data-skedpal-tooltip"],
      "Tasks without a future start date."
    );
    assert.strictEqual(
      outsideHorizonOption.attributes["data-skedpal-tooltip"],
      "Tasks whose first occurrence is outside the planning window."
    );
    assert.strictEqual(
      parentTasksOption.attributes["data-skedpal-tooltip"],
      "Top-level tasks that are not nested under another task."
    );
    assert.strictEqual(subtasksOption.attributes["data-skedpal-tooltip"], "Tasks nested under a parent task.");
    assert.strictEqual(completedYesterdayOption.attributes["data-skedpal-tooltip"], "Tasks completed yesterday.");
    assert.strictEqual(taskBatchOption.attributes["data-skedpal-tooltip"], "Tasks in this task batch.");
    assert.strictEqual(zoneOption.attributes["data-skedpal-tooltip"], "Tasks assigned to this zone.");
    assert.strictEqual(parallelOption.attributes["data-skedpal-tooltip"], "Tasks whose subtasks can be scheduled in parallel.");
    assert.strictEqual(sequentialOption.attributes["data-skedpal-tooltip"], "Tasks whose subtasks are scheduled in order.");
    assert.strictEqual(sequentialSingleOption.attributes["data-skedpal-tooltip"], "Tasks that schedule only one subtask at a time.");

    const taskBatchToggle = findByTestAttr(findFilterGroup(filters, "taskBatch"), "global-search-filter-category-toggle");
    filters.listeners.click({
      ...createHandledEvent(),
      target: taskBatchToggle
    });
    const openedTaskBatchGroup = findFilterGroup(filters, "taskBatch");
    const taskBatchSearchInput = findByTestAttr(openedTaskBatchGroup, "global-search-filter-option-search-input");
    assert.ok(taskBatchSearchInput);
    assert.strictEqual(global.document.activeElement, taskBatchSearchInput);
    const openedTaskBatchOptions = findAllByTestAttr(openedTaskBatchGroup, "global-search-filter-option");
    const kitchenOption = openedTaskBatchOptions.find((node) => node.dataset.globalSearchFilterValue === "batch-kitchen");
    const aquariumOption = openedTaskBatchOptions.find((node) => node.dataset.globalSearchFilterValue === "batch-aquarium");
    const outsideOption = openedTaskBatchOptions.find((node) => node.dataset.globalSearchFilterValue === "batch-outside");
    assert.strictEqual(kitchenOption.dataset.globalSearchFilterOptionSearchText, "kitchen");
    taskBatchSearchInput.value = "kitchen";
    filters.listeners.input({
      ...createHandledEvent(),
      target: taskBatchSearchInput
    });
    assert.strictEqual(kitchenOption.hidden, false);
    assert.strictEqual(aquariumOption.hidden, true);
    assert.strictEqual(outsideOption.hidden, true);
    const taskBatchSearchClear = findByTestAttr(openedTaskBatchGroup, "global-search-filter-option-search-clear");
    assert.strictEqual(taskBatchSearchClear.hidden, false);
    filters.listeners.click({
      ...createHandledEvent(),
      target: taskBatchSearchClear
    });
    assert.strictEqual(taskBatchSearchInput.value, "");
    assert.strictEqual(aquariumOption.hidden, false);
    assert.strictEqual(taskBatchSearchClear.hidden, true);
    taskBatchSearchInput.value = "missing";
    filters.listeners.input({
      ...createHandledEvent(),
      target: taskBatchSearchInput
    });
    assert.strictEqual(findByTestAttr(openedTaskBatchGroup, "global-search-filter-option-search-empty")?.hidden, false);
    filters.listeners.click({ target: attachmentsOption });
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p3"]
    );
    filters.listeners.click({ target: notesOption });
    const selectedMoreOptions = findAllByTestAttr(findFilterGroup(filters, "moreOptions"), "global-search-filter-option")
      .filter((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.attributes["aria-selected"] === "true"
      )
      .map((node) => node.dataset.globalSearchFilterValue)
      .sort();
    assert.deepStrictEqual(selectedMoreOptions, ["has-attachments", "has-notes"]);
    assert.deepStrictEqual(
      findAllByTestAttr(filters, "global-search-active-filter-chip")
        .map((node) => {
          const parts = getActiveFilterChipParts(node);
          return `${parts.group}:${parts.value}:${parts.removeIcon?.includes("modal-close-icon")}`;
        })
        .sort(),
      ["Task data:Has attachments:true", "Task data:Has notes:true"]
    );
    const selectedTaskDataToggle = findByTestAttr(findFilterGroup(filters, "moreOptions"), "global-search-filter-category-toggle");
    assert.strictEqual(selectedTaskDataToggle?.dataset.globalSearchFilterActiveCount, "2");
    assert.strictEqual(findByTestAttr(selectedTaskDataToggle, "global-search-filter-category-count")?.textContent, "2");
    const attachmentsChip = findActiveFilterChip(filters, "Task data", "Has attachments");
    assert.ok(attachmentsChip);
    filters.listeners.click({
      ...createHandledEvent(),
      target: attachmentsChip
    });
    assert.deepStrictEqual(
      findAllByTestAttr(findFilterGroup(filters, "moreOptions"), "global-search-filter-option")
        .filter((node) =>
          node.dataset.globalSearchFilter === "moreOptions" &&
          node.attributes["aria-selected"] === "true"
        )
        .map((node) => node.dataset.globalSearchFilterValue),
      ["has-notes"]
    );
    const updatedTaskDataToggle = findByTestAttr(findFilterGroup(filters, "moreOptions"), "global-search-filter-category-toggle");
    assert.strictEqual(updatedTaskDataToggle?.dataset.globalSearchFilterActiveCount, "1");
    assert.strictEqual(findByTestAttr(updatedTaskDataToggle, "global-search-filter-category-count")?.textContent, "1");
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p3"]
    );
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-filter-clear")
    });
    filters.listeners.click({ target: customTimeMapsOption });
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p3"]
    );
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-filter-clear")
    });
    filters.listeners.click({ target: recurringOption });
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p3"]
    );
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-filter-clear")
    });
    filters.listeners.click({ target: oneOffOption });
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p1"]
    );
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-filter-clear")
    });
    filters.listeners.click({ target: taskBatchOption });
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p3"]
    );
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-filter-clear")
    });
    filters.listeners.click({ target: zoneOption });
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p3"]
    );
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-filter-clear")
    });

    const priorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "5");
    assert.ok(priorityOption);
    filters.listeners.click({ target: priorityOption });

    const filteredButtons = findAllGlobalSearchResults(results);
    assert.strictEqual(input.value, "");
    assert.strictEqual(matchCount.textContent, "1 match");
    assert.ok(!matchCount.classList.contains("hidden"));
    assert.ok(findByTestAttr(filters, "global-search-filter-clear"));
    const filterHeader = findByTestAttr(filters, "global-search-filter-panel-header");
    const filterActions = findByTestAttr(filterHeader, "global-search-saved-filter-actions");
    assert.ok(filterActions);
    assert.match(findByTestAttr(filterActions, "global-search-filter-clear").className, /\bbtn muted\b/);
    assert.match(findByTestAttr(filterActions, "global-search-saved-filter-save").className, /\bbtn primary\b/);
    assert.strictEqual(findByTestAttr(filters, "global-search-saved-filters"), null);
    assert.deepStrictEqual(
      Array.from(filterActions.children).map((child) => child.attributes["data-test-skedpal"]),
      ["global-search-filter-clear", "global-search-saved-filter-save"]
    );
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-option-check"), null);
    assert.deepStrictEqual(
      filteredButtons.map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p1"]
    );
    const lowerPriorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "3");
    assert.ok(lowerPriorityOption);
    filters.listeners.click({ target: lowerPriorityOption });
    assert.strictEqual(matchCount.textContent, "2 matches");
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId).sort(),
      ["task:task-p1", "task:task-p3"].sort()
    );
    assert.deepStrictEqual(
      findAllByTestAttr(findFilterGroup(filters, "priority"), "global-search-filter-option")
        .filter((node) => node.attributes["aria-selected"] === "true")
        .map((node) => node.dataset.globalSearchFilterValue)
        .sort(),
      ["3", "5"]
    );
    const selectedLowerPriorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "3");
    assert.ok(selectedLowerPriorityOption);
    filters.listeners.click({ target: selectedLowerPriorityOption });
    assert.strictEqual(matchCount.textContent, "1 match");
    assert.ok(filterToggle.className.includes("global-search-filter-toggle--active"));
    const saveCurrentFilter = findByTestAttr(filters, "global-search-saved-filter-save");
    assert.strictEqual(saveCurrentFilter?.textContent, "Save filter");
    filters.listeners.click({
      ...createHandledEvent(),
      target: saveCurrentFilter
    });
    await state.pendingSettingsSave;
    const savedFilter = findByTestAttr(filters, "global-search-saved-filter");
    assert.strictEqual(findByTestAttr(filters, "global-search-saved-filters-title")?.textContent, "Saved filters");
    assert.strictEqual(findByTestAttr(savedFilter, "global-search-saved-filter-label")?.textContent, "P1");
    assert.strictEqual(savedFilter?.attributes["aria-pressed"], "true");
    assert.strictEqual(findByTestAttr(filters, "global-search-saved-filter-save")?.disabled, true);
    assert.deepStrictEqual(savedSettings.at(-1)?.globalSearchSavedFilters, [
      {
        id: "session-1",
        filters: { priority: ["5"] }
      }
    ]);
    const savedFilterRename = findByTestAttr(filters, "global-search-saved-filter-rename");
    assert.ok(savedFilterRename);
    filters.listeners.click({
      ...createHandledEvent(),
      target: savedFilterRename
    });
    const savedFilterRenameInput = findByTestAttr(filters, "global-search-saved-filter-rename-input");
    assert.ok(savedFilterRenameInput);
    assert.strictEqual(savedFilterRenameInput.value, "P1");
    savedFilterRenameInput.value = "Urgent";
    filters.listeners.focusout({
      ...createHandledEvent(),
      target: savedFilterRenameInput
    });
    await state.pendingSettingsSave;
    assert.strictEqual(
      findByTestAttr(findByTestAttr(filters, "global-search-saved-filter"), "global-search-saved-filter-label")?.textContent,
      "Urgent"
    );
    assert.deepStrictEqual(savedSettings.at(-1)?.globalSearchSavedFilters, [
      {
        id: "session-1",
        filters: { priority: ["5"] },
        name: "Urgent"
      }
    ]);

    const longDurationOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "duration" && node.dataset.globalSearchFilterValue === "gt-60");
    assert.ok(longDurationOption);
    filters.listeners.click({
      ...createHandledEvent(),
      target: longDurationOption
    });
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p1"]
    );

    fakeDocument.listeners.keydown(createHandledEvent({ key: "Escape" }));
    assert.strictEqual(filterToggle.getAttribute("aria-expanded"), "false");
    assert.strictEqual(modal.classList.contains("hidden"), false);

    filterToggle.listeners.click(createHandledEvent());
    const selectedPriorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "5");
    assert.ok(selectedPriorityOption);
    filters.listeners.click({ target: selectedPriorityOption });
    assert.ok(findByTestAttr(filters, "global-search-filter-clear"));

    const nextPriorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "5");
    assert.ok(nextPriorityOption);
    filters.listeners.click({ target: nextPriorityOption });
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-filter-clear")
    });

    assert.strictEqual(findByTestAttr(filters, "global-search-filter-clear"), null);
    assert.strictEqual(findByTestAttr(filters, "global-search-saved-filter-save"), null);
    assert.ok(findByTestAttr(filters, "global-search-saved-filters-title"));
    assert.ok(matchCount.classList.contains("hidden"));
    assert.ok(
      findAllGlobalSearchResults(results)
        .some((node) => node.dataset.globalSearchEntryId === "command:reschedule")
    );
    const savedFilterAfterClear = findByTestAttr(filters, "global-search-saved-filter");
    assert.ok(savedFilterAfterClear);
    filters.listeners.click({
      ...createHandledEvent(),
      target: savedFilterAfterClear
    });
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p1"]
    );
    const savedFilterDelete = findByTestAttr(filters, "global-search-saved-filter-delete");
    assert.ok(savedFilterDelete);
    assert.ok(savedFilterDelete.innerHTML.includes("<svg"));
    filters.listeners.click({
      ...createHandledEvent(),
      target: savedFilterDelete
    });
    await state.pendingSettingsSave;
    assert.deepStrictEqual(savedSettings.at(-1)?.globalSearchSavedFilters, []);
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-filter-clear")
    });
    assert.strictEqual(findByTestAttr(filters, "global-search-saved-filter"), null);

    const customDeadlineToggle = findByTestAttr(filters, "global-search-filter-deadline-custom");
    assert.ok(customDeadlineToggle);
    filters.listeners.click({
      ...createHandledEvent(),
      target: customDeadlineToggle
    });
    assert.ok(findByTestAttr(filters, "global-search-filter-date-range"));
    let fromInput = findAllByTestAttr(filters, "global-search-filter-date-input")
      .find((node) => node.attributes?.["data-global-search-deadline-range-field"] === "deadlineFrom");
    assert.ok(fromInput);
    assert.strictEqual(fromInput.type, "text");
    assert.strictEqual(fromInput.readOnly, true);
    assert.strictEqual(fromInput.value, todayKey);
    assert.strictEqual(fromInput.dataset.globalSearchDeadlineRangeDraft, "true");
    assert.strictEqual(matchCount.textContent, "");
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-clear"), null);
    assert.strictEqual(
      findByTestAttr(findFilterGroup(filters, "deadline"), "global-search-filter-category-toggle")
        ?.dataset.globalSearchFilterActiveCount,
      "0"
    );
    assert.strictEqual(
      findAllByTestAttr(filters, "global-search-active-filter-chip")
        .some((node) => node.dataset.globalSearchActiveFilterRemove === "deadlineRange"),
      false
    );
    assert.ok(fromInput.className.includes("field-input"));
    assert.strictEqual(fromInput.dataset.datePicker, "true");
    assert.strictEqual(fromInput.dataset.datePickerManual, "true");
    assert.strictEqual(fromInput.attributes?.["data-date-picker"], "true");
    assert.strictEqual(fromInput.attributes?.["data-date-picker-manual"], "true");
    assert.ok(findByTestAttr(fromInput.parentElement, "global-search-filter-date-icon"));
    let datePickerClickConsumed = false;
    filters.listeners.click({
      ...createHandledEvent({
        preventDefault: () => {
          datePickerClickConsumed = true;
        }
      }),
      target: fromInput
    });
    assert.strictEqual(datePickerClickConsumed, true);
    assert.ok(findByTestAttr(filters, "global-search-filter-date-range"));
    fromInput.dispatchEvent({ type: "date-picker-close" });
    modal.listeners.click({
      ...createHandledEvent(),
      target: {
        closest: (selector) => selector === "#date-picker-modal" ? {} : null
      }
    });
    assert.ok(findByTestAttr(filters, "global-search-filter-date-range"));
    let toInput = findAllByTestAttr(filters, "global-search-filter-date-input")
      .find((node) => node.attributes?.["data-global-search-deadline-range-field"] === "deadlineTo");
    assert.ok(toInput);
    filters.listeners.click({
      ...createHandledEvent(),
      target: toInput
    });
    assert.ok(!datePicker.modal.classList.contains("hidden"));
    datePicker.nodes.applyBtn.listeners.click();
    toInput = findAllByTestAttr(filters, "global-search-filter-date-input")
      .find((node) => node.attributes?.["data-global-search-deadline-range-field"] === "deadlineTo");
    assert.strictEqual(toInput?.value, todayKey);
    const appliedTodayRangeChip = findAllByTestAttr(filters, "global-search-active-filter-chip")
      .find((node) => node.dataset.globalSearchActiveFilterRemove === "deadlineRange");
    assert.ok(appliedTodayRangeChip);
    assert.strictEqual(getActiveFilterChipParts(appliedTodayRangeChip).value, `${todayKey} - ${todayKey}`);
    assert.ok(findByTestAttr(filters, "global-search-filter-clear"));
    cleanupDatePicker();
    fakeDocument.getElementById = () => null;
    filters.listeners.click({
      ...createHandledEvent(),
      target: toInput
    });
    assert.strictEqual(fakeDocument.activeElement, toInput);
    fakeDocument.getElementById = (id) => (id === "date-picker-modal" ? datePicker.modal : null);
    toInput.value = "";
    filters.listeners.change({
      ...createHandledEvent(),
      target: toInput
    });
    fromInput = findAllByTestAttr(filters, "global-search-filter-date-input")
      .find((node) => node.attributes?.["data-global-search-deadline-range-field"] === "deadlineFrom");
    fromInput.value = tomorrowKey;
    filters.listeners.change({
      ...createHandledEvent(),
      target: fromInput
    });
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p1"]
    );
    assert.strictEqual(matchCount.textContent, "1 match");
    const deadlineRangeChip = findAllByTestAttr(filters, "global-search-active-filter-chip")
      .find((node) => node.dataset.globalSearchActiveFilterRemove === "deadlineRange");
    assert.ok(deadlineRangeChip);
    filters.listeners.click({
      ...createHandledEvent(),
      target: deadlineRangeChip
    });
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-clear"), null);
    const todayDeadlineOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "deadline" && node.dataset.globalSearchFilterValue === "today");
    assert.ok(todayDeadlineOption);
    filters.listeners.click({
      ...createHandledEvent(),
      target: todayDeadlineOption
    });
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-date-range"), null);
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p3"]
    );
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-filter-clear")
    });
    filters.listeners.click({
      ...createHandledEvent(),
      target: findByTestAttr(filters, "global-search-filter-deadline-custom")
    });
    const emptyFromInput = findAllByTestAttr(filters, "global-search-filter-date-input")
      .find((node) => node.attributes?.["data-global-search-deadline-range-field"] === "deadlineFrom");
    assert.ok(emptyFromInput);
    emptyFromInput.value = "";
    filters.listeners.change({
      ...createHandledEvent(),
      target: emptyFromInput
    });
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-clear"), null);

    input.value = "Laundry";
    input.listeners.input({ currentTarget: input });
    await waitForGlobalSearchDebounce();
    assert.strictEqual(matchCount.textContent, "1 match");
    assert.ok(!matchCount.classList.contains("hidden"));
    const attachedTaskResult = findAllGlobalSearchResults(results)
      .find((node) => node.dataset.globalSearchEntryId === "task:task-p3");
    const attachedTaskMenu = findByTestAttr(attachedTaskResult?.parentElement, "task-actions-menu");
    assert.ok(attachedTaskResult);
    assert.ok(attachedTaskMenu);
    assert.strictEqual(attachedTaskMenu.children.length, 0);
    let contextPrevented = false;
    results.listeners.contextmenu({
      target: attachedTaskResult,
      clientX: 300,
      clientY: 120,
      preventDefault() {
        contextPrevented = true;
      },
      stopPropagation() {},
      stopImmediatePropagation() {}
    });
    assert.strictEqual(contextPrevented, true);
    assert.strictEqual(state.taskMenuOpenId, "task-p3");
    assert.ok(findByTestAttr(attachedTaskMenu, "task-menu-edit"));
    assert.strictEqual(attachedTaskMenu.style.position, "fixed");
    assert.strictEqual(attachedTaskMenu.style.left, "304px");
    assert.strictEqual(attachedTaskMenu.style.top, "124px");
    const hideResult = findByTestAttr(attachedTaskMenu, "global-search-hide-result");
    assert.ok(hideResult);
    assert.strictEqual(hideResult.className, findByTestAttr(attachedTaskMenu, "task-menu-edit").className);
    assert.ok(hideResult.innerHTML.startsWith("<svg"));
    assert.strictEqual(matchCount.textContent, "1 match");
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p3"]
    );
    const selectLaundry = findByTestAttr(results, "global-search-task-select");
    results.listeners.click({
      ...createHandledEvent(),
      target: selectLaundry
    });
    assert.deepStrictEqual([...state.taskSelectionIds], ["task-p3"]);
    results.listeners.click({
      ...createHandledEvent(),
      target: hideResult
    });
    assert.strictEqual(state.taskMenuOpenId, "");
    assert.strictEqual(attachedTaskMenu.children.length, 0);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(matchCount.textContent, "0 matches");
    assert.strictEqual(findByTestAttr(results, "global-search-empty")?.textContent, "No matching results.");
    assert.strictEqual(findByTestAttr(results, "global-search-hidden-results-label")?.textContent, "1 hidden");
    const unhideAll = findByTestAttr(results, "global-search-unhide-results");
    assert.ok(unhideAll);
    results.listeners.click({
      ...createHandledEvent(),
      target: unhideAll
    });
    assert.strictEqual(matchCount.textContent, "1 match");
    assert.strictEqual(findByTestAttr(results, "global-search-empty"), null);
    assert.strictEqual(findByTestAttr(results, "global-search-hidden-results"), null);
    assert.deepStrictEqual(
      findAllGlobalSearchResults(results).map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p3"]
    );
    results.listeners.contextmenu({
      target: findAllGlobalSearchResults(results)[0],
      clientX: 300,
      clientY: 120,
      preventDefault() {},
      stopPropagation() {},
      stopImmediatePropagation() {}
    });
    const hideResultAgain = findByTestAttr(
      findByTestAttr(findAllGlobalSearchResults(results)[0]?.parentElement, "task-actions-menu"),
      "global-search-hide-result"
    );
    results.listeners.click({
      ...createHandledEvent(),
      target: hideResultAgain
    });
    input.value = "";
    input.listeners.input({ currentTarget: input });
    await waitForGlobalSearchDebounce();
    assert.strictEqual(
      findAllGlobalSearchResults(results).some((node) => node.dataset.globalSearchEntryId === "task:task-p3"),
      false
    );

    cleanup();
    cleanupDatePicker();
  });

  it("keeps an 82-task result set mounted for native scrolling", () => {
    global.document = new FakeDocument();
    state.tasksCache = Array.from({ length: 82 }, (_, index) => ({
      id: `task-home-${index}`,
      title: `Home task ${index}`,
      priority: 2,
      durationMin: 30,
      completed: false,
      deleted: false
    }));
    const entries = state.tasksCache.map((task) => ({
      id: `task:${task.id}`,
      kind: "task",
      group: "Tasks",
      title: task.title,
      payload: { taskId: task.id, priority: task.priority }
    }));
    const results = new FakeElement("div");
    const matchCount = new FakeElement("span");
    const controller = {
      nodes: { results, matchCount, modal: new FakeElement("div"), input: new FakeElement("input") },
      currentEntries: entries,
      renderedButtons: new Map(),
      activeEntryId: entries.at(-1).id,
      resultsVirtualizer: null
    };

    try {
      renderGlobalSearchResultGroups(controller, [{ group: "Tasks", entries }], "Home");

      const list = findByTestAttr(results, "global-search-group-list");
      assert.strictEqual(matchCount.textContent, "82 matches");
      assert.strictEqual(list.dataset.globalSearchVirtualized, "false");
      assert.strictEqual(controller.resultsVirtualizer, null);
      assert.strictEqual(results.listeners.scroll, undefined);
      assert.strictEqual(findAllGlobalSearchResults(list).length, 82);
      assert.strictEqual(controller.renderedButtons.get(entries.at(-1).id)._scrolled, true);
    } finally {
      clearGlobalSearchSelection();
    }
  });

  it("virtualizes large filtered task result sets", async () => {
    state.tasksCache = Array.from({ length: 120 }, (_, index) => ({
      id: `task-large-${index}`,
      title: `Large result ${index}`,
      priority: 3,
      durationMin: 30,
      completed: false,
      deleted: false
    }));
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [];
    state.settingsCache = { sections: [], subsections: {} };
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const matchCount = new FakeElement("div");
    const filterToggle = new FakeElement("button");
    const filters = new FakeElement("div");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchMatchCount = matchCount;
    domRefs.globalSearchFilterToggle = filterToggle;
    domRefs.globalSearchFilters = filters;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();
    trigger.listeners.click(createHandledEvent());
    filterToggle.listeners.click(createHandledEvent());
    const priorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "3");
    assert.ok(priorityOption);

    filters.listeners.click({ target: priorityOption });

    const renderedInitialResults = findAllGlobalSearchResults(results);
    const virtualizedList = findByTestAttr(results, "global-search-virtualized-group-list");

    assert.strictEqual(matchCount.textContent, "120 matches");
    assert.ok(virtualizedList);
    assert.strictEqual(virtualizedList.dataset.globalSearchVirtualized, "true");
    assert.ok(renderedInitialResults.length > 0);
    assert.ok(renderedInitialResults.length < 120);
    assert.strictEqual(renderedInitialResults[0].dataset.globalSearchEntryId, "task:task-large-0");
    assert.strictEqual(results.attributes["aria-busy"], "false");
    assert.ok(!results.classList.contains("global-search-results--pending"));

    const renderer = createTippyStub();
    initTooltipController(renderer.create);
    renderedInitialResults[0].setAttribute("data-skedpal-tooltip", "Scrolled result tooltip");
    fakeDocument.listeners.keydown(createHandledEvent({ key: "Tab" }));
    fakeDocument.listeners.focusin({ target: renderedInitialResults[0] });
    assert.strictEqual(renderer.visible, true);

    const initialPaddingTop = virtualizedList.style.paddingTop;
    results.scrollTop = 20;
    results.listeners.scroll({ currentTarget: results });
    await waitForGlobalSearchRenderFrame();
    assert.strictEqual(renderer.visible, false);
    assert.strictEqual(virtualizedList.style.paddingTop, initialPaddingTop);
    assert.strictEqual(findAllGlobalSearchResults(results)[0], renderedInitialResults[0]);

    results.scrollTop = 2600;
    results.listeners.scroll({ currentTarget: results });
    await waitForGlobalSearchRenderFrame();

    const renderedScrolledResults = findAllGlobalSearchResults(results);
    assert.ok(renderedScrolledResults.length > 0);
    assert.ok(renderedScrolledResults.length < 120);
    assert.notStrictEqual(renderedScrolledResults[0].dataset.globalSearchEntryId, "task:task-large-0");
    assert.ok(Number.parseInt(virtualizedList.style.paddingTop, 10) > 0);

    cleanup();
  });

  it("measures virtualized list position from the search scroller instead of offsetTop", () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;
    const entries = Array.from({ length: 68 }, (_, index) => ({
      id: `view:offset-${index}`,
      kind: "view",
      group: "Views",
      title: `Offset result ${index}`
    }));
    const results = new FakeElement("div");
    results.clientHeight = 600;
    results.scrollTop = 0;
    results.getBoundingClientRect = () => ({ top: 120, height: 600 });
    const controller = {
      nodes: {
        results,
        modal: new FakeElement("div"),
        input: new FakeElement("input"),
        selectedCount: new FakeElement("div"),
        selectAll: new FakeElement("button"),
        bulkEdit: new FakeElement("button")
      },
      currentEntries: entries,
      renderedButtons: new Map(),
      activeEntryId: "",
      resultsVirtualizer: null
    };

    renderVirtualizedGlobalSearchResultGroups(controller, [{ group: "Views", entries }]);
    const virtualizedList = findByTestAttr(results, "global-search-virtualized-group-list");
    assert.ok(virtualizedList);
    virtualizedList.offsetTop = 520;
    virtualizedList.getBoundingClientRect = () => ({ top: 168 });
    controller.resultsVirtualizer.update(true);

    const renderedResults = findAllGlobalSearchResults(results);
    assert.ok(renderedResults.length > 12);
    assert.strictEqual(renderedResults[0].dataset.globalSearchEntryId, "view:offset-0");

    destroyGlobalSearchResultsVirtualizer(controller);
  });

  it("keeps keyboard navigation usable with virtualized result sets", async () => {
    state.tasksCache = Array.from({ length: 120 }, (_, index) => ({
      id: `task-nav-${index}`,
      title: `Keyboard result ${index}`,
      priority: 3,
      durationMin: 30,
      completed: false,
      deleted: false
    }));
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [];
    state.settingsCache = { sections: [], subsections: {} };
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const filterToggle = new FakeElement("button");
    const filters = new FakeElement("div");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchFilterToggle = filterToggle;
    domRefs.globalSearchFilters = filters;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();
    trigger.listeners.click(createHandledEvent());
    filterToggle.listeners.click(createHandledEvent());
    const priorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "3");
    filters.listeners.click({ target: priorityOption });

    results.scrollTop = 2600;
    results.listeners.scroll({ currentTarget: results });
    await waitForGlobalSearchRenderFrame();
    assert.strictEqual(
      findAllGlobalSearchResults(results).some((node) => node.dataset.globalSearchEntryId === "task:task-nav-0"),
      false
    );

    fakeDocument.listeners.keydown(createHandledEvent({ key: "ArrowUp" }));

    assert.strictEqual(input.attributes["aria-activedescendant"], "global-search-result-task:task-nav-119");
    assert.ok(findAllGlobalSearchResults(results).some((node) => node.dataset.globalSearchEntryId === "task:task-nav-119"));
    assert.ok(findAllGlobalSearchResults(results).length < 120);

    cleanup();
  });

  it("covers virtualizer defensive paths and teardown", async () => {
    const previousResizeObserver = global.ResizeObserver;
    const previousGetComputedStyle = global.getComputedStyle;
    let resizeObserver = null;
    let resizeHandler = null;
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;
    global.window = {
      innerHeight: 80,
      addEventListener(type, handler) {
        if (type === "resize") {
          resizeHandler = handler;
        }
      },
      removeEventListener(type, handler) {
        if (type === "resize" && resizeHandler === handler) {
          resizeHandler = null;
        }
      }
    };
    global.getComputedStyle = () => ({ rowGap: "6px", gap: "6px" });
    global.ResizeObserver = class {
      constructor(callback) {
        this.callback = callback;
        this.disconnected = false;
        resizeObserver = this;
      }

      observe() {}

      disconnect() {
        this.disconnected = true;
      }
    };

    state.tasksCache = Array.from({ length: 45 }, (_, index) => ({
      id: `task-virtual-${index}`,
      title: `Virtual task ${index}`,
      priority: 3,
      durationMin: 30,
      completed: false,
      deleted: false
    }));
    state.taskSelectionIds = new Set(["task-virtual-25"]);
    const entries = state.tasksCache.map((task) => ({
      id: `task:${task.id}`,
      kind: "task",
      group: "Tasks",
      title: task.title,
      payload: { taskId: task.id, priority: task.priority }
    }));
    const results = new FakeElement("div");
    results.clientHeight = 80;
    results.scrollTop = 0;
    const modal = new FakeElement("div");
    const input = new FakeElement("input");
    const controller = {
      nodes: {
        results,
        modal,
        input,
        selectedCount: new FakeElement("div"),
        selectAll: new FakeElement("button"),
        bulkEdit: new FakeElement("button")
      },
      currentEntries: entries,
      renderedButtons: new Map(),
      expandedTaskDetails: new Set(["task-virtual-0"]),
      taskDetailCleanup: new Map(),
      activeEntryId: "",
      resultsVirtualizer: null
    };

    assert.strictEqual(shouldVirtualizeGlobalSearchResults(100), false);
    assert.strictEqual(shouldVirtualizeGlobalSearchResults(101), true);

    renderVirtualizedGlobalSearchResultGroups(controller, [{ group: "Tasks", entries }]);
    assert.ok(controller.resultsVirtualizer);
    assert.ok(resizeObserver);
    assert.strictEqual(
      findAllGlobalSearchResults(results).some((node) => node.dataset.globalSearchEntryId === "task:task-virtual-25"),
      false
    );
    assert.ok(findAllGlobalSearchResults(results).length < 45);
    assert.strictEqual(controller.resultsVirtualizer.ensureEntryRendered(""), false);
    assert.strictEqual(controller.resultsVirtualizer.scrollEntryIntoView("missing"), false);

    const group = controller.resultsVirtualizer.groups[0];
    const { endIndex } = group.currentRange;
    assert.strictEqual(group.list.style.paddingBottom, `${(entries.length - endIndex) * 36}px`);
    const [firstRow, ...retainedRows] = group.list.children;
    assert.ok(findByTestAttr(firstRow, "task-notes-editorjs"));
    assert.ok(controller.taskDetailCleanup.has("task-virtual-0"));
    const inserted = [];
    const insertBefore = group.list.insertBefore.bind(group.list);
    group.list.insertBefore = (row, reference) => {
      inserted.push(row);
      return insertBefore(row, reference);
    };
    group.renderRange({ startIndex: 1, endIndex: endIndex + 1 });
    assert.strictEqual(firstRow.parentElement, null);
    assert.strictEqual(controller.taskDetailCleanup.has("task-virtual-0"), false);
    assert.deepStrictEqual(inserted, [group.list.children.at(-1)]);
    assert.deepStrictEqual(group.list.children.slice(0, -1), retainedRows);

    resizeObserver.callback([
      { target: retainedRows[0], borderBoxSize: [{ blockSize: 60 }], contentRect: { height: 45 } },
      { target: retainedRows[1], contentRect: { height: 42 } },
      { target: new FakeElement("div"), contentRect: { height: 42 } }
    ]);
    assert.strictEqual(group.heights[1], 60);
    assert.strictEqual(group.heights[2], 42);
    resizeHandler();
    assert.ok(controller.resultsVirtualizer.frameId !== null);
    destroyGlobalSearchResultsVirtualizer(controller);

    assert.strictEqual(controller.resultsVirtualizer, null);
    assert.strictEqual(resizeHandler, null);
    assert.strictEqual(resizeObserver.disconnected, true);

    global.ResizeObserver = previousResizeObserver;
    global.getComputedStyle = previousGetComputedStyle;
  });

  it("handles virtualizer alternate geometry and non-task entries", async () => {
    const previousGetComputedStyle = global.getComputedStyle;
    const previousWindow = global.window;
    let resizeHandler = null;
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;
    global.window = {
      innerHeight: 120,
      addEventListener(type, handler) {
        if (type === "resize") {
          resizeHandler = handler;
        }
      },
      removeEventListener(type, handler) {
        if (type === "resize" && resizeHandler === handler) {
          resizeHandler = null;
        }
      }
    };
    global.getComputedStyle = () => ({ rowGap: "", gap: "auto" });

    const entries = Array.from({ length: 45 }, (_, index) => ({
      id: `view:virtual-${index}`,
      kind: "view",
      group: "Views",
      title: `Virtual view ${index}`
    }));
    const results = new FakeElement("div");
    results.scrollTop = 0;
    results.getBoundingClientRect = () => ({ top: 10, height: 90 });
    const controller = {
      nodes: {
        results,
        modal: new FakeElement("div"),
        input: new FakeElement("input"),
        selectedCount: new FakeElement("div"),
        selectAll: new FakeElement("button"),
        bulkEdit: new FakeElement("button")
      },
      currentEntries: entries,
      renderedButtons: new Map(),
      activeEntryId: "",
      resultsVirtualizer: null
    };

    renderVirtualizedGlobalSearchResultGroups(controller, [{ group: "Views", entries }]);
    const virtualizedList = findByTestAttr(results, "global-search-virtualized-group-list");
    assert.ok(virtualizedList);
    virtualizedList.getBoundingClientRect = () => ({ top: 34 });
    controller.resultsVirtualizer.update(true);
    controller.resultsVirtualizer.update();

    assert.strictEqual(controller.resultsVirtualizer.ensureEntryRendered("view:virtual-44"), true);
    assert.ok(results.scrollTop > 0);
    const scrolledDownTop = results.scrollTop;
    virtualizedList.offsetTop = 20;
    virtualizedList.getBoundingClientRect = () => ({
      top: 10 - (Number(results.scrollTop) || 0) + 20
    });
    assert.strictEqual(controller.resultsVirtualizer.scrollEntryIntoView("view:virtual-0"), true);
    assert.ok(results.scrollTop < scrolledDownTop);

    results.listeners.scroll({ currentTarget: new FakeElement("div") });
    assert.strictEqual(controller.resultsVirtualizer.frameId, null);
    resizeHandler();
    assert.ok(controller.resultsVirtualizer.frameId !== null);
    destroyGlobalSearchResultsVirtualizer(controller);

    assert.strictEqual(controller.resultsVirtualizer, null);
    assert.strictEqual(resizeHandler, null);
    global.getComputedStyle = previousGetComputedStyle;
    global.window = previousWindow;
  });

  it("destroys virtualized large result renders when filters change", async () => {
    state.tasksCache = Array.from({ length: 120 }, (_, index) => ({
      id: `task-cancel-${index}`,
      title: `Cancelable result ${index}`,
      priority: 3,
      durationMin: 30,
      completed: false,
      deleted: false
    }));
    state.taskTemplatesCache = [];
    state.tasksTimeMapsCache = [];
    state.settingsCache = { sections: [], subsections: {} };
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const matchCount = new FakeElement("div");
    const filterToggle = new FakeElement("button");
    const filters = new FakeElement("div");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchMatchCount = matchCount;
    domRefs.globalSearchFilterToggle = filterToggle;
    domRefs.globalSearchFilters = filters;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();
    trigger.listeners.click(createHandledEvent());
    filterToggle.listeners.click(createHandledEvent());
    const priorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "3");
    assert.ok(priorityOption);
    filters.listeners.click({ target: priorityOption });
    assert.ok(findByTestAttr(results, "global-search-virtualized-group-list"));
    assert.ok(findAllGlobalSearchResults(results).length < 120);
    assert.ok(!results.classList.contains("global-search-results--pending"));

    const selectedPriorityOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "priority" && node.dataset.globalSearchFilterValue === "3");
    filters.listeners.click({ target: selectedPriorityOption });
    assert.ok(!results.classList.contains("global-search-results--pending"));
    assert.strictEqual(results.attributes["aria-busy"], "false");

    await waitForGlobalSearchRenderFrame();
    assert.ok(findAllGlobalSearchResults(results).length <= 18);
    assert.strictEqual(findByTestAttr(results, "global-search-virtualized-group-list"), null);
    assert.ok(
      findAllGlobalSearchResults(results)
        .every((node) => !String(node.dataset.globalSearchEntryId || "").startsWith("task:task-cancel-"))
    );

    cleanup();
  });

  it("keeps global search open while handling task menu edit actions", async () => {
    const menu = new FakeElement("div");
    menu.dataset.taskMenu = "task-1";
    const editAction = new FakeElement("button");
    editAction.dataset.edit = "task-1";
    menu.appendChild(editAction);
    let closed = false;
    let prevented = false;
    let handledTarget = null;
    let handledOptions = null;

    assert.strictEqual(handleGlobalSearchResultMenuClick({
      target: editAction,
      preventDefault() {
        prevented = true;
      },
      stopPropagation() {},
      stopImmediatePropagation() {}
    }, {
      closeSearch: () => { closed = true; },
      handleTaskListClick: async (event, options) => {
        handledTarget = event.target;
        handledOptions = options;
      }
    }), true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.strictEqual(prevented, true);
    assert.strictEqual(closed, false);
    assert.strictEqual(handledTarget, editAction);
    assert.deepStrictEqual(handledOptions, { switchView: false });
  });

  it("handles search-only hide result menu actions", () => {
    global.document = new FakeDocument();
    const button = new FakeElement("button");
    button.dataset.globalSearchHideResult = "task:task-1";
    button.setAttribute("data-global-search-hide-result", "task:task-1");
    let hiddenEntryId = "";
    let prevented = false;

    assert.strictEqual(handleGlobalSearchResultMenuClick({
      target: button,
      preventDefault() {
        prevented = true;
      },
      stopPropagation() {},
      stopImmediatePropagation() {}
    }, {
      hideResult: (entryId) => {
        hiddenEntryId = entryId;
      }
    }), true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(hiddenEntryId, "task:task-1");
  });

  it("keeps global search open for task menu submenus and delegates menu input", async () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;
    global.window = {
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    const menu = new FakeElement("div");
    menu.dataset.taskMenu = "task-1";
    const toggle = new FakeElement("button");
    toggle.dataset.taskMenuPanelToggle = "duration";
    toggle.setAttribute("data-task-menu-panel-toggle", "duration");
    const panel = new FakeElement("div");
    panel.dataset.taskMenuPanel = "duration";
    panel.setAttribute("data-task-menu-panel", "duration");
    panel.classList.add("hidden");
    menu.appendChild(toggle);
    menu.appendChild(panel);

    let closed = false;
    let prevented = false;
    assert.strictEqual(handleGlobalSearchResultMenuClick({
      target: toggle,
      preventDefault() {
        prevented = true;
      },
      stopPropagation() {},
      stopImmediatePropagation() {}
    }, { closeSearch: () => { closed = true; } }), true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.strictEqual(prevented, true);
    assert.strictEqual(closed, false);
    assert.strictEqual(panel.classList.contains("hidden"), false);

    const input = new FakeElement("input");
    menu.appendChild(input);
    assert.strictEqual(handleGlobalSearchResultMenuInput({ target: input }), true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.strictEqual(handleGlobalSearchResultMenuInput({ target: new FakeElement("input") }), false);
  });

  it("renders fallback filter options and ignores unrelated filter events", () => {
    state.settingsCache = {};
    state.tasksTimeMapsCache = null;
    invalidateGlobalSearchEntriesCache();

    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const filterToggle = new FakeElement("button");
    const filters = new FakeElement("div");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchFilterToggle = filterToggle;
    domRefs.globalSearchFilters = filters;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    trigger.listeners.click(createHandledEvent());
    filterToggle.listeners.click(createHandledEvent());

    assert.strictEqual(findAllByTestAttr(findFilterGroup(filters, "section"), "global-search-filter-option").length, 0);
    assert.strictEqual(findAllByTestAttr(findFilterGroup(filters, "timeMap"), "global-search-filter-option").length, 0);

    filters.listeners.click({ target: new FakeElement("div") });

    assert.strictEqual(findByTestAttr(filters, "global-search-filter-clear"), null);
    assert.ok(results.children.length > 0);

    cleanup();
  });

  it("removes scalar active filter chips from the filter panel", () => {
    const chip = new FakeElement("button");
    chip.dataset.globalSearchActiveFilterRemove = "customFilter";
    chip.dataset.globalSearchActiveFilterValue = "enabled";
    chip.setAttribute("data-global-search-active-filter-remove", "customFilter");
    chip.setAttribute("data-global-search-active-filter-value", "enabled");

    const controller = {
      filters: { customFilter: "enabled" }
    };
    let consumed = false;
    let appliedFilters = null;
    let applyOptions = null;

    handleGlobalSearchFiltersClick({ ...createHandledEvent(), target: chip }, controller, {
      applyFilterState: (_controller, nextFilters, options) => {
        appliedFilters = nextFilters;
        applyOptions = options;
      },
      clearFilters: () => {},
      consumeEvent: () => {
        consumed = true;
      },
      createSavedFilterActions: () => ({}),
      syncFilterSurfaces: () => {}
    });

    assert.strictEqual(consumed, true);
    assert.deepStrictEqual(appliedFilters, {});
    assert.deepStrictEqual(applyOptions, { focusInput: false });
  });

  it("normalizes legacy subsection filters when selecting a section", () => {
    state.settingsCache = {
      sections: [{ id: "home", name: "Home" }],
      subsections: { home: [{ id: "cleaning", name: "Cleaning" }] }
    };

    const option = new FakeElement("button");
    option.dataset.globalSearchFilter = "section";
    option.dataset.globalSearchFilterValue = "home";
    option.setAttribute("data-global-search-filter", "section");
    option.setAttribute("data-global-search-filter-value", "home");

    const controller = {
      filters: { subsection: ["cleaning"] }
    };
    let appliedFilters = null;

    handleGlobalSearchFiltersClick({ ...createHandledEvent(), target: option }, controller, {
      applyFilterState: (_controller, nextFilters) => {
        appliedFilters = nextFilters;
      },
      clearFilters: () => {},
      consumeEvent: () => {},
      createSavedFilterActions: () => ({}),
      syncFilterSurfaces: () => {}
    });

    assert.deepStrictEqual(appliedFilters, {
      section: ["home"],
      subsection: ["home::cleaning"]
    });
  });

  it("clears a filter when selecting an empty filter option", () => {
    const option = new FakeElement("button");
    option.dataset.globalSearchFilter = "priority";
    option.dataset.globalSearchFilterValue = "";
    option.setAttribute("data-global-search-filter", "priority");
    option.setAttribute("data-global-search-filter-value", "");

    const controller = {
      filters: { priority: ["3"], section: ["home"] }
    };
    let appliedFilters = null;

    handleGlobalSearchFiltersClick({ ...createHandledEvent(), target: option }, controller, {
      applyFilterState: (_controller, nextFilters) => {
        appliedFilters = nextFilters;
      },
      clearFilters: () => {},
      consumeEvent: () => {},
      createSavedFilterActions: () => ({}),
      syncFilterSurfaces: () => {}
    });

    assert.deepStrictEqual(appliedFilters, { section: ["home"] });
  });

  it("delegates filter panel keydown events to saved filter handlers", () => {
    const renameInput = new FakeElement("input");
    renameInput.dataset.globalSearchSavedFilterRenameInputId = "saved-1";
    renameInput.setAttribute("data-global-search-saved-filter-rename-input-id", "saved-1");
    renameInput.value = "Updated";
    const controller = {
      renamingSavedFilterId: "saved-1",
      savedFilters: [{ id: "saved-1", filters: { priority: "3" }, name: "Original" }]
    };
    const calls = [];

    handleGlobalSearchFiltersKeydown(
      { ...createHandledEvent({ key: "Enter" }), target: renameInput },
      controller,
      {
        createSavedFilterActions: () => ({
          consumeEvent: () => calls.push("consume"),
          persistSavedFilters: () => calls.push("persist"),
          syncFilters: () => calls.push("sync")
        })
      }
    );

    assert.deepStrictEqual(calls, ["consume", "persist", "sync"]);
    assert.strictEqual(controller.renamingSavedFilterId, "");
    assert.strictEqual(controller.savedFilters[0].name, "Updated");
  });

  it("closes an open filter dropdown on escape", () => {
    const filters = new FakeElement("div");
    const trigger = new FakeElement("button");
    trigger.setAttribute("data-global-search-filter-category-toggle", "true");
    trigger.setAttribute("data-global-search-filter-category", "priority");
    trigger.setAttribute("aria-expanded", "true");
    let restoredFocus = false;
    trigger.focus = () => {restoredFocus = true;};
    filters.appendChild(trigger);
    const controller = {
      openFilterCategoryId: "priority",
      nodes: { filters }
    };
    const calls = [];

    handleGlobalSearchFiltersKeydown(
      createHandledEvent({
        key: "Escape",
        target: trigger,
        preventDefault: () => calls.push("prevent"),
        stopPropagation: () => calls.push("stop")
      }),
      controller,
      {
        createSavedFilterActions: () => ({}),
        syncFilterSurfaces: () => calls.push("sync")
      }
    );

    assert.strictEqual(controller.openFilterCategoryId, "");
    assert.deepStrictEqual(calls, ["prevent", "stop", "sync"]);
    assert.strictEqual(restoredFocus, true);
  });

  it("closes an open filter dropdown when clicking outside its category", () => {
    const controller = {
      openFilterCategoryId: "priority"
    };
    const calls = [];

    handleGlobalSearchFiltersClick(
      { ...createHandledEvent(), target: new FakeElement("div") },
      controller,
      {
        applyFilterState: () => calls.push("apply"),
        clearFilters: () => calls.push("clear"),
        consumeEvent: () => calls.push("consume"),
        createSavedFilterActions: () => ({}),
        syncFilterSurfaces: () => calls.push("sync")
      }
    );

    assert.strictEqual(controller.openFilterCategoryId, "");
    assert.deepStrictEqual(calls, ["sync"]);
  });

  it("supports arrow navigation, enter on empty results, and existing body locks", async () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;
    fakeDocument.body.classList.add("modal-open");

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    fakeDocument.listeners.keydown(createHandledEvent({ key: "k", ctrlKey: true }));
    fakeDocument.activeElement = null;
    fakeDocument.listeners.keydown(createHandledEvent({ key: "k", ctrlKey: true }));
    assert.strictEqual(fakeDocument.activeElement, input);

    fakeDocument.listeners.keydown(createHandledEvent({ key: "ArrowDown" }));
    fakeDocument.listeners.keydown(createHandledEvent({ key: "ArrowUp" }));
    fakeDocument.listeners.keydown(createHandledEvent({ key: "Tab" }));

    const taskFormWrap = new FakeElement("div");
    const taskTitleInput = new FakeElement("input");
    taskFormWrap.appendChild(taskTitleInput);
    let outsideEnterPrevented = false;
    fakeDocument.listeners.keydown(createHandledEvent({
      key: "Enter",
      target: taskTitleInput,
      preventDefault() {
        outsideEnterPrevented = true;
      }
    }));
    assert.strictEqual(outsideEnterPrevented, false);
    assert.strictEqual(modal.classList.contains("hidden"), false);

    input.listeners.input({ currentTarget: { value: "still-no-match" } });
    await waitForGlobalSearchDebounce();
    results.listeners.click({
      target: {
        closest: () => ({ dataset: { globalSearchEntryId: "missing-entry" } })
      }
    });
    fakeDocument.listeners.keydown(createHandledEvent({ key: "Enter" }));
    assert.strictEqual(modal.classList.contains("hidden"), false);

    fakeDocument.listeners.keydown(createHandledEvent({ key: "Escape" }));
    assert.strictEqual(fakeDocument.body.classList.contains("modal-open"), true);

    cleanup();
  });

  it("cancels pending debounced result updates during cleanup", async () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    trigger.listeners.click(createHandledEvent());
    input.listeners.input({ currentTarget: { value: "no-match-value" } });
    cleanup();
    await waitForGlobalSearchDebounce();

    assert.strictEqual(findByTestAttr(results, "global-search-empty"), null);
  });

  it("updates the active search result in place during arrow navigation", () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    fakeDocument.listeners.keydown(createHandledEvent({ key: "k", ctrlKey: true }));
    const initialButtons = findAllGlobalSearchResults(results);
    const initialFirstButton = initialButtons[0];

    fakeDocument.listeners.keydown(createHandledEvent({ key: "ArrowDown" }));

    const nextButtons = findAllGlobalSearchResults(results);
    assert.strictEqual(nextButtons[0], initialFirstButton);
    assert.strictEqual(initialFirstButton.getAttribute("aria-selected"), "false");
    assert.ok(!initialFirstButton.className.includes("global-search-result--active"));
    assert.strictEqual(nextButtons[1]?.getAttribute("aria-selected"), "true");
    assert.ok(nextButtons[1]?.className.includes("global-search-result--active"));
    assert.strictEqual(
      input.attributes["aria-activedescendant"],
      nextButtons[1]?.attributes.id
    );

    cleanup();
  });

  it("flushes pending typed results before keyboard navigation", () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    fakeDocument.listeners.keydown(createHandledEvent({ key: "k", ctrlKey: true }));
    input.value = "Laundry";
    input.listeners.input({ currentTarget: input });
    assert.notStrictEqual(results.attributes["aria-busy"], "true");

    fakeDocument.listeners.keydown(createHandledEvent({ key: "ArrowDown" }));

    assert.strictEqual(results.attributes["aria-busy"], "false");
    assert.strictEqual(findGlobalSearchResult(results)?.dataset.globalSearchEntryId, "task:task-1");
    assert.ok(!results.classList.contains("global-search-results--pending"));

    cleanup();
  });

  it("returns a noop cleanup when search refs are missing", () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;
    domRefs.globalSearchTrigger = null;
    domRefs.globalSearchModal = null;
    domRefs.globalSearchInput = null;
    domRefs.globalSearchResults = null;

    const cleanup = initGlobalSearch();

    assert.strictEqual(typeof cleanup, "function");
    cleanup();
    assert.deepStrictEqual(fakeDocument.listeners, {});
  });

  it("handles minimal events and fallback result clearing without replaceChildren", () => {
    const fakeDocument = new FakeDocument();
    fakeDocument.body = {};
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    results.replaceChildren = undefined;
    results.children.push(new FakeElement("div"));
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    trigger.listeners.click({});
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.ok(results.children.length > 0);

    modal.listeners.click({ target: modal });
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.ok(results.children.length > 0);

    cleanup();
  });

  it("removes empty active descendant state with DOM-style inputs", () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    input.removeAttribute = function removeAttribute(name) {
      delete this.attributes[name];
    };
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    trigger.listeners.click(createHandledEvent());
    assert.ok(input.attributes["aria-activedescendant"]);

    fakeDocument.listeners.keydown(createHandledEvent({ key: "Escape" }));
    assert.strictEqual(input.attributes["aria-activedescendant"], undefined);

    cleanup();
  });

  it("ignores non-shortcut keys and non-result clicks", () => {
    const fakeDocument = new FakeDocument();
    global.document = fakeDocument;

    const trigger = new FakeElement("button");
    const modal = new FakeElement("div");
    modal.classList.add("hidden");
    const input = new FakeElement("input");
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    fakeDocument.listeners.keydown(createHandledEvent({ key: "k" }));
    assert.strictEqual(modal.classList.contains("hidden"), true);

    trigger.listeners.click(createHandledEvent());
    results.listeners.click({
      target: {
        closest: () => null
      }
    });
    assert.strictEqual(modal.classList.contains("hidden"), false);

    cleanup();
  });
});
