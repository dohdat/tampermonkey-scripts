import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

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
  if (!(attrName in (node.attributes || {}))) {return false;}
  if (match[2] === undefined) {return true;}
  return node.attributes[attrName] === match[2];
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

function findFilterGroup(root, filterId) {
  return findAllByTestAttr(root, "global-search-filter-group")
    .find((node) => node.attributes?.["data-global-search-filter-group"] === filterId) || null;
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

  replaceChildren(...nodes) {
    this.children = [];
    nodes.forEach((node) => this.appendChild(node));
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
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

  closest(selector) {
    let current = this;
    while (current) {
      if (matchesDataSelector(current, selector)) {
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
    setTimeout(resolve, 150);
  });
}

class FakeDocument {
  constructor() {
    this.listeners = {};
    this.body = new FakeElement("body");
    this.activeElement = null;
  }

  createElement(tagName) {
    return new FakeElement(tagName);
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

const previousDocument = global.document;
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
  SUBSECTION_HOLD_UNTIL_RELEASE,
  SUBTASK_SCHEDULE_PARALLEL,
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  UI_PRIORITY_COLOR_HEX_BY_VALUE,
  holdIconSvg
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
  handleGlobalSearchSavedFilterInput,
  handleGlobalSearchSavedFilterKeydown,
  normalizeGlobalSearchSavedFilters
} = await import("../src/ui/global-search-saved-filters.js");
const {
  buildGlobalSearchSavedFilterActions
} = await import("../src/ui/global-search-saved-filter-persistence.js");
const { initGlobalSearch } = await import("../src/ui/global-search.js");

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
    state.globalSearchEntriesCache = null;
  });

  afterEach(() => {
    global.document = previousDocument;
    invalidateGlobalSearchEntriesCache();
    state.globalSearchEntriesCache = null;
    domRefs.globalSearchTrigger = null;
    domRefs.globalSearchModal = null;
    domRefs.globalSearchInput = null;
    domRefs.globalSearchMatchCount = null;
    domRefs.globalSearchFilterToggle = null;
    domRefs.globalSearchFilters = null;
    domRefs.globalSearchResults = null;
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
    assert.ok(entries.some((entry) => entry.kind === "settings-section" && entry.title === "Templates"));
    assert.ok(entries.some((entry) => entry.id === "command:reschedule" && entry.title === "Reschedule"));
  });

  it("does not index completed tasks", () => {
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
          deleted: false
        }
      ],
      templates: state.taskTemplatesCache,
      settings: state.settingsCache,
      timeMaps: state.tasksTimeMapsCache
    });

    assert.strictEqual(entries.some((entry) => entry.id === "task:task-complete"), false);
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
          timeMapIds: ["timemap-1"],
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
        }
      },
      timeMaps: [
        { id: "timemap-1", name: "Deep Work" },
        { id: "timemap-2", name: "House" }
      ]
    });

    const focused = filterGlobalSearchEntries(entries, "", 40, {
      priority: "5",
      duration: "31-60",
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
    const startsInFuture = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "starts-in-future" });
    const unlinkedDuration = filterGlobalSearchEntries(entries, "", 40, { moreOptions: "duration-unlinked" });
    const parallelSubtasks = filterGlobalSearchEntries(entries, "", 40, { moreOptions: SUBTASK_SCHEDULE_PARALLEL });
    const sequentialSubtasks = filterGlobalSearchEntries(entries, "", 40, { moreOptions: SUBTASK_SCHEDULE_SEQUENTIAL });
    const sequentialSingleSubtasks = filterGlobalSearchEntries(entries, "", 40, {
      moreOptions: SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE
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
    assert.deepStrictEqual(startsInFuture.map((entry) => entry.id), ["task:task-no-priority"]);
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
    assert.strictEqual(focused.some((entry) => entry.kind === "command"), false);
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
      ["task:task-next-week"]
    );
    assert.ok(
      filterGlobalSearchEntries(entries, "", 40, { deadline: "this-month" })
        .some((entry) => entry.id === "task:task-tomorrow")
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
      "Availability map"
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
      resetTimeMapForm: async () => calls.push(["reset-timemap"]),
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
    await activateGlobalSearchEntry({ kind: "template", payload: { templateId: "template-1" } }, overrides);
    await activateGlobalSearchEntry({ kind: "report-section", payload: { sectionId: "repeats" } }, overrides);

    const invalidView = await activateGlobalSearchEntry({ kind: "view", payload: {} }, overrides);
    const unknown = await activateGlobalSearchEntry({ kind: "missing", payload: {} }, overrides);

    assert.strictEqual(invalidView, false);
    assert.strictEqual(unknown, false);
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
      ["reset-timemap"],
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

    const cleanup = initGlobalSearch();

    assert.strictEqual(typeof fakeDocument.listeners.keydown, "function");

    fakeDocument.listeners.keydown(createHandledEvent({ key: "k", ctrlKey: true }));

    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(fakeDocument.body.classList.contains("modal-open"), true);
    assert.strictEqual(fakeDocument.activeElement, input);
    assert.strictEqual(input.attributes.role, "combobox");
    assert.strictEqual(input.attributes["aria-expanded"], "true");
    assert.strictEqual(input.attributes["aria-controls"], "global-search-results");
    assert.ok(input.attributes["aria-activedescendant"]);
    assert.strictEqual(results.attributes.role, "listbox");
    assert.ok(results.children.length > 0);
    assert.ok(findByTestAttr(results, "global-search-result")?.className.includes("px-2 py-1.5"));
    assert.ok(findByTestAttr(results, "global-search-result")?.className.includes("global-search-result"));
    assert.strictEqual(findByTestAttr(results, "global-search-result")?.attributes.role, "option");
    assert.ok(findByTestAttr(results, "global-search-result-icon")?.className.includes("h-8 w-8"));
    assert.ok(findByTestAttr(results, "global-search-result-icon")?.className.includes("global-search-result-icon"));
    assert.strictEqual(findByTestAttr(results, "global-search-result-group"), null);
    assert.strictEqual(findByTestAttr(results, "global-search-result-subtitle"), null);

    fakeDocument.listeners.keydown(createHandledEvent({ key: "Escape" }));

    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.strictEqual(fakeDocument.body.classList.contains("modal-open"), false);
    assert.strictEqual(input.attributes["aria-expanded"], "false");
    assert.strictEqual(input.attributes["aria-activedescendant"], undefined);

    cleanup();

    assert.strictEqual(trigger.listeners.click, undefined);
    assert.strictEqual(modal.listeners.click, undefined);
    assert.strictEqual(input.listeners.input, undefined);
    assert.strictEqual(results.listeners.click, undefined);
    assert.strictEqual(fakeDocument.listeners.keydown, undefined);
  });

  it("keeps the modal open for inside clicks, focuses when reopened, and renders debounced empty input matches", async () => {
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
    modal.listeners.click({ target: new FakeElement("div") });
    assert.strictEqual(modal.classList.contains("hidden"), false);

    fakeDocument.activeElement = null;
    trigger.listeners.click(createHandledEvent());
    assert.strictEqual(fakeDocument.activeElement, input);

    const resultCountBeforeDebounce = results.children.length;
    input.listeners.input({ currentTarget: { value: "no-match-value" } });
    assert.strictEqual(results.children.length, resultCountBeforeDebounce);
    await waitForGlobalSearchDebounce();
    assert.strictEqual(findByTestAttr(results, "global-search-empty")?.textContent, "No matching results.");

    modal.listeners.click({ target: modal });
    assert.strictEqual(modal.classList.contains("hidden"), true);

    cleanup();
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
    const results = new FakeElement("div");
    domRefs.globalSearchTrigger = trigger;
    domRefs.globalSearchModal = modal;
    domRefs.globalSearchInput = input;
    domRefs.globalSearchResults = results;

    const cleanup = initGlobalSearch();

    trigger.listeners.click(createHandledEvent());
    input.listeners.input({ currentTarget: { value: "on hold" } });
    await waitForGlobalSearchDebounce();

    const result = findByTestAttr(results, "global-search-result");
    const badge = findByTestAttr(results, "global-search-result-hold-badge");
    const subtitle = findByTestAttr(results, "global-search-result-subtitle");
    const priority = findByTestAttr(results, "global-search-result-priority");
    const duration = findByTestAttr(results, "global-search-result-duration");

    assert.strictEqual(result?.attributes["data-global-search-on-hold"], "true");
    assert.strictEqual(result?.attributes["data-global-search-task-priority"], "3");
    assert.strictEqual(result?.style.backgroundColor, `${UI_PRIORITY_COLOR_HEX_BY_VALUE[3]}1a`);
    assert.strictEqual(result?.attributes["aria-label"], "Wait for package, On hold until release");
    assert.strictEqual(priority, null);
    assert.strictEqual(duration?.textContent, "1.5h");
    assert.strictEqual(badge?.innerHTML, holdIconSvg);
    assert.strictEqual(badge?.attributes["aria-label"], "On hold until release");
    assert.strictEqual(badge?.title, "On hold until release");
    assert.strictEqual(subtitle, null);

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
    controller.savedFilters[0].filters = { deadlineFrom: "2026-07-20", moreOptions: "has-notes" };
    assert.strictEqual(handleGlobalSearchSavedFilterClick({ target: applyTarget }, controller, actions), true);
    assert.deepStrictEqual(controller.filters, { deadlineFrom: "2026-07-20", moreOptions: "has-notes" });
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

  it("hydrates saved filters from settings and continues persisted ids", async () => {
    assert.deepStrictEqual(
      normalizeGlobalSearchSavedFilters([
        { id: "session-3", filters: { priority: "3" } },
        { id: "session-duplicate", filters: { priority: "3" } },
        { id: "", filters: { duration: "60" } },
        { id: "empty", filters: {} }
      ]),
      [{ id: "session-3", filters: { priority: "3" } }]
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

    filterToggle.listeners.click(createHandledEvent());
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
      { id: "session-8", filters: { priority: "5" } }
    ]);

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

  it("renders dropdown task filters and applies them without typing", async () => {
    state.tasksCache = [
      {
        id: "task-p3",
        title: "Laundry",
        section: "home",
        subsection: "cleaning",
        priority: 3,
        durationMin: 30,
        deadline: "2026-07-20",
        imageIds: ["image-p3"],
        timeMapIds: ["timemap-1"],
        deleted: false
      },
      {
        id: "task-p1",
        title: "Read book",
        section: "home",
        subsection: "",
        priority: 5,
        durationMin: 75,
        deadline: "2026-07-21",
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
    assert.ok(findFilterGroup(filters, "timeMap"));
    const moreOptionsGroup = findFilterGroup(filters, "moreOptions");
    assert.ok(moreOptionsGroup);
    const moreOptionsToggle = findByTestAttr(moreOptionsGroup, "global-search-filter-more-toggle");
    assert.strictEqual(moreOptionsToggle?.attributes["aria-expanded"], "false");
    assert.strictEqual(
      findAllByTestAttr(moreOptionsGroup, "global-search-filter-option").length,
      0
    );
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-duration-rail"), null);
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-duration-range"), null);
    assert.ok(findByTestAttr(filters, "global-search-filter-option-marker"));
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

    filters.listeners.click({
      ...createHandledEvent(),
      target: moreOptionsToggle
    });
    const expandedMoreOptionsGroup = findFilterGroup(filters, "moreOptions");
    assert.strictEqual(
      findByTestAttr(expandedMoreOptionsGroup, "global-search-filter-more-toggle")?.attributes["aria-expanded"],
      "true"
    );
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
    const futureStartOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) =>
        node.dataset.globalSearchFilter === "moreOptions" &&
        node.dataset.globalSearchFilterValue === "starts-in-future"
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
    assert.ok(futureStartOption);
    assert.ok(parallelOption);
    assert.ok(sequentialOption);
    assert.ok(sequentialSingleOption);
    filters.listeners.click({ target: attachmentsOption });
    assert.deepStrictEqual(
      findAllByTestAttr(results, "global-search-result").map((node) => node.dataset.globalSearchEntryId),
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

    const filteredButtons = findAllByTestAttr(results, "global-search-result");
    assert.strictEqual(input.value, "");
    assert.strictEqual(matchCount.textContent, "1 match");
    assert.ok(!matchCount.classList.contains("hidden"));
    assert.ok(findByTestAttr(filters, "global-search-filter-clear"));
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-option-check"), null);
    assert.deepStrictEqual(
      filteredButtons.map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p1"]
    );
    assert.ok(filterToggle.className.includes("global-search-filter-toggle--active"));
    const saveCurrentFilter = findByTestAttr(filters, "global-search-saved-filter-save");
    assert.ok(saveCurrentFilter);
    filters.listeners.click({
      ...createHandledEvent(),
      target: saveCurrentFilter
    });
    await state.pendingSettingsSave;
    const savedFilter = findByTestAttr(filters, "global-search-saved-filter");
    assert.strictEqual(findByTestAttr(savedFilter, "global-search-saved-filter-label")?.textContent, "P1");
    assert.strictEqual(savedFilter?.attributes["aria-pressed"], "true");
    assert.strictEqual(findByTestAttr(filters, "global-search-saved-filter-save")?.disabled, true);
    assert.deepStrictEqual(savedSettings.at(-1)?.globalSearchSavedFilters, [
      {
        id: "session-1",
        filters: { priority: "5" }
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
        filters: { priority: "5" },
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
      findAllByTestAttr(results, "global-search-result").map((node) => node.dataset.globalSearchEntryId),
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
    assert.ok(matchCount.classList.contains("hidden"));
    assert.ok(
      findAllByTestAttr(results, "global-search-result")
        .some((node) => node.dataset.globalSearchEntryId === "command:reschedule")
    );
    const savedFilterAfterClear = findByTestAttr(filters, "global-search-saved-filter");
    assert.ok(savedFilterAfterClear);
    filters.listeners.click({
      ...createHandledEvent(),
      target: savedFilterAfterClear
    });
    assert.deepStrictEqual(
      findAllByTestAttr(results, "global-search-result").map((node) => node.dataset.globalSearchEntryId),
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
    const fromInput = findAllByTestAttr(filters, "global-search-filter-date-input")
      .find((node) => node.attributes?.["data-global-search-deadline-range-field"] === "deadlineFrom");
    assert.ok(fromInput);
    fromInput.value = "2026-07-21";
    filters.listeners.change({
      ...createHandledEvent(),
      target: fromInput
    });
    assert.deepStrictEqual(
      findAllByTestAttr(results, "global-search-result").map((node) => node.dataset.globalSearchEntryId),
      ["task:task-p1"]
    );
    assert.strictEqual(matchCount.textContent, "1 match");
    const todayDeadlineOption = findAllByTestAttr(filters, "global-search-filter-option")
      .find((node) => node.dataset.globalSearchFilter === "deadline" && node.dataset.globalSearchFilterValue === "today");
    assert.ok(todayDeadlineOption);
    filters.listeners.click({
      ...createHandledEvent(),
      target: todayDeadlineOption
    });
    assert.strictEqual(findByTestAttr(filters, "global-search-filter-date-range"), null);
    assert.deepStrictEqual(
      findAllByTestAttr(results, "global-search-result").map((node) => node.dataset.globalSearchEntryId),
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

    cleanup();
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

    assert.strictEqual(findFilterGroup(filters, "section")?.children[1]?.children.length, 0);
    assert.strictEqual(findFilterGroup(filters, "timeMap")?.children[1]?.children.length, 0);

    filters.listeners.click({ target: new FakeElement("div") });

    assert.strictEqual(findByTestAttr(filters, "global-search-filter-clear"), null);
    assert.ok(results.children.length > 0);

    cleanup();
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
    const initialButtons = findAllByTestAttr(results, "global-search-result");
    const initialFirstButton = initialButtons[0];

    fakeDocument.listeners.keydown(createHandledEvent({ key: "ArrowDown" }));

    const nextButtons = findAllByTestAttr(results, "global-search-result");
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
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.strictEqual(results.innerHTML, "");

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
