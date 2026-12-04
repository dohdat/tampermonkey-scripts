import assert from "assert";
import FDBFactoryModule from "fake-indexeddb/build/FDBFactory.js";
import { beforeEach, describe, it } from "mocha";
import { TASK_STATUS_UNSCHEDULED } from "../src/constants.js";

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

class FakeElement {
  constructor() {
    this.classList = new FakeClassList();
    this.dataset = {};
    this.listeners = {};
    this.value = "";
    this.textContent = "";
    this.innerHTML = "";
    this.closestResult = {};
    this.focusCalls = 0;
    this.attributes = {};
    this.style = {};
    this.children = [];
    this.disabled = false;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  trigger(type, event = {}) {
    if (typeof this.listeners[type] === "function") {
      this.listeners[type](event);
    }
  }

  click() {
    if (typeof this.listeners.click === "function") {
      this.listeners.click();
    }
  }

  focus() {
    this.focusCalls += 1;
    global.document.activeElement = this;
  }

  querySelectorAll(selector) {
    const matches = [];
    for (const child of this.children) {
      if (child.matches?.(selector)) {
        matches.push(child);
      }
      matches.push(...(child.querySelectorAll?.(selector) || []));
    }
    return matches;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches?.(selector)) {return node;}
      node = node.parentElement || null;
    }
    return this.closestResult?.[selector] || null;
  }

  contains(node) {
    if (node === this) {return true;}
    return this.children.some((child) => child?.contains?.(node));
  }

  appendChild(node) {
    node.parentElement = this;
    node.parentNode = this;
    this.children.push(node);
    return node;
  }

  matches(selector) {
    if (!selector) {return false;}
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

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  getAttribute(name) {
    return this.attributes[name] || null;
  }
}

class FakeTaskList extends FakeElement {
  constructor() {
    super();
    this.selectedCards = [];
  }

  querySelectorAll() {
    return this.selectedCards;
  }
}

const elements = {
  "task-list": new FakeTaskList(),
  "task-bulk-edit-banner": new FakeElement(),
  "task-bulk-edit-count": new FakeElement(),
  "task-bulk-edit-duplicate": new FakeElement(),
  "task-bulk-edit-reminder": new FakeElement(),
  "notification-message": new FakeElement(),
  "task-bulk-edit-apply": new FakeElement(),
  "task-bulk-edit-cancel": new FakeElement(),
  "task-bulk-edit-close": new FakeElement(),
  "task-bulk-edit-priority": new FakeElement(),
  "task-bulk-edit-deadline": new FakeElement(),
  "task-bulk-edit-deadline-clear": new FakeElement(),
  "task-bulk-edit-start-from": new FakeElement(),
  "task-bulk-edit-start-from-clear": new FakeElement(),
  "task-bulk-edit-duration": new FakeElement(),
  "task-bulk-edit-duration-sync": new FakeElement(),
  "task-bulk-edit-min-block": new FakeElement(),
  "task-bulk-edit-timemap-mode": new FakeElement(),
  "task-bulk-edit-zone": new FakeElement(),
  "task-bulk-edit-task-batch": new FakeElement(),
  "task-bulk-edit-move-to-wrap": new FakeElement(),
  "task-bulk-edit-move-to-trigger": new FakeElement(),
  "task-bulk-edit-move-to-summary": new FakeElement(),
  "task-bulk-edit-move-to-panel": new FakeElement(),
  "task-bulk-edit-move-to-search": new FakeElement(),
  "task-bulk-edit-move-to": new FakeElement(),
  "task-bulk-edit-move-to-options": new FakeElement(),
  "task-bulk-edit-move-to-empty": new FakeElement(),
  "task-bulk-edit-timemap-overrides": new FakeElement(),
  "task-bulk-edit-timemap-options": new FakeElement(),
  "date-picker-modal": new FakeElement(),
  "task-reminder-modal": new FakeElement(),
  "task-timemap-override-modal": new FakeElement(),
  "timemap-modal": new FakeElement()
};

global.document = {
  activeElement: null,
  getElementById: (id) => elements[id] || null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => new FakeElement(),
  addEventListener: () => {},
  removeEventListener: () => {}
};

global.window = {
  addEventListener: () => {},
  removeEventListener: () => {}
};

const {
  buildBulkEditBannerMessage,
  buildBulkEditUpdates,
  closeBulkEditBanner,
  closeBulkEditBannerAfterApply,
  getBulkEditDateMode,
  applyBulkEditReminderSelection,
  openBulkEditBanner,
  parseBulkEditDateInput,
  resolveBulkEditTargetIds,
  setBulkEditDateMode,
  syncBulkEditDateField,
  validateBulkEditValues
} = await import(
  "../src/ui/tasks/task-bulk-edit.js"
);
const {
  runBulkEditDuplicateAction,
} = await import("../src/ui/tasks/task-bulk-edit-actions.js");
const { parseBulkEditZoneValue } = await import("../src/ui/tasks/task-bulk-edit-zone.js");
const { parseBulkEditTaskBatchValue } = await import("../src/ui/tasks/task-bulk-edit-task-batch.js");
const { BULK_EDIT_CALENDAR_PATTERN_NONE_VALUE, TASK_SELECTED_CLASS, domRefs } = await import("../src/ui/constants.js");
const { getAllTasks, saveTasks } = await import("../src/data/db.js");
const { state } = await import("../src/ui/state/page-state.js");

describe("task bulk edit", () => {
  beforeEach(() => {
    global.document = {
      activeElement: null,
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => new FakeElement(),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    Object.values(elements).forEach((element) => {
      element.value = "";
      element.textContent = "";
      element.innerHTML = "";
      element.dataset = {};
      element.listeners = {};
      element.attributes = {};
      element.classList.values = new Set();
      element.focusCalls = 0;
      element.children = [];
      element.disabled = false;
    });
    elements["task-list"].selectedCards = [];
    domRefs.taskList = elements["task-list"];
    domRefs.taskBulkEditBanner = elements["task-bulk-edit-banner"];
    domRefs.taskBulkEditCount = elements["task-bulk-edit-count"];
    domRefs.notificationMessage = elements["notification-message"];
    domRefs.taskBulkEditDuplicateBtn = elements["task-bulk-edit-duplicate"];
    domRefs.taskBulkEditReminderBtn = elements["task-bulk-edit-reminder"];
    domRefs.taskBulkEditApplyBtn = elements["task-bulk-edit-apply"];
    domRefs.taskBulkEditCancelBtn = elements["task-bulk-edit-cancel"];
    domRefs.taskBulkEditCloseBtn = elements["task-bulk-edit-close"];
    domRefs.taskBulkEditPriorityInput = elements["task-bulk-edit-priority"];
    domRefs.taskBulkEditDeadlineInput = elements["task-bulk-edit-deadline"];
    domRefs.taskBulkEditDeadlineClearBtn = elements["task-bulk-edit-deadline-clear"];
    domRefs.taskBulkEditStartFromInput = elements["task-bulk-edit-start-from"];
    domRefs.taskBulkEditStartFromClearBtn = elements["task-bulk-edit-start-from-clear"];
    domRefs.taskBulkEditDurationInput = elements["task-bulk-edit-duration"];
    domRefs.taskBulkEditDurationSyncBtn = elements["task-bulk-edit-duration-sync"];
    domRefs.taskBulkEditMinBlockInput = elements["task-bulk-edit-min-block"];
    domRefs.taskBulkEditTimeMapMode = elements["task-bulk-edit-timemap-mode"];
    domRefs.taskBulkEditZoneInput = elements["task-bulk-edit-zone"];
    domRefs.taskBulkEditTaskBatchInput = elements["task-bulk-edit-task-batch"];
    domRefs.taskBulkEditCalendarPatternInput = null;
    domRefs.taskBulkEditMoveToTrigger = elements["task-bulk-edit-move-to-trigger"];
    domRefs.taskBulkEditMoveToSummary = elements["task-bulk-edit-move-to-summary"];
    domRefs.taskBulkEditMoveToPanel = elements["task-bulk-edit-move-to-panel"];
    domRefs.taskBulkEditMoveToSearchInput = elements["task-bulk-edit-move-to-search"];
    domRefs.taskBulkEditMoveToInput = elements["task-bulk-edit-move-to"];
    domRefs.taskBulkEditMoveToOptions = elements["task-bulk-edit-move-to-options"];
    domRefs.taskBulkEditMoveToEmptyState = elements["task-bulk-edit-move-to-empty"];
    domRefs.taskBulkEditTimeMapOptions = elements["task-bulk-edit-timemap-options"];
    elements["task-bulk-edit-move-to-wrap"].appendChild(elements["task-bulk-edit-move-to-trigger"]);
    elements["task-bulk-edit-move-to-wrap"].appendChild(elements["task-bulk-edit-move-to"]);
    elements["task-bulk-edit-move-to-wrap"].appendChild(elements["task-bulk-edit-move-to-panel"]);
    elements["task-bulk-edit-move-to-trigger"].appendChild(elements["task-bulk-edit-move-to-summary"]);
    elements["task-bulk-edit-move-to-panel"].appendChild(elements["task-bulk-edit-move-to-search"]);
    elements["task-bulk-edit-move-to-panel"].appendChild(elements["task-bulk-edit-move-to-options"]);
    elements["task-bulk-edit-move-to-panel"].appendChild(elements["task-bulk-edit-move-to-empty"]);
    const durationSyncIcon = new FakeElement();
    durationSyncIcon.setAttribute("data-test-skedpal", "task-duration-sync-icon");
    elements["task-bulk-edit-duration-sync"].appendChild(durationSyncIcon);
    domRefs.taskSelectionDateBtn = new FakeElement();
    domRefs.taskSelectionPriorityBtn = new FakeElement();
    domRefs.taskSelectionEditBtn = new FakeElement();
    domRefs.taskFloatingPanels = null;
    domRefs.appShell = null;
    domRefs.tasksCalendarSplitWrap = null;
    domRefs.tasksView = null;
    domRefs.appMainContent = null;
    state.bulkEditCleanup = null;
    state.bulkEditSelectionIds = [];
    state.bulkEditActive = false;
    state.taskSelectionIds = new Set();
    state.sortableInstances = [];
    state.settingsCache = { ...state.settingsCache, sections: [], subsections: {}, zones: [], taskBatches: [] };
    state.tasksTimeMapsCache = [];
    global.document.activeElement = null;
  });

  it("duplicates selected tasks from the bulk edit actions", async () => {
    const notices = [];
    let closed = 0;

    const duplicated = await runBulkEditDuplicateAction(["task-1", "task-2"], {
      confirmDuplicate: async () => true,
      duplicateTaskTrees: async () => ({
        rootIds: ["task-1", "task-2"],
        duplicates: [{ id: "copy-1" }, { id: "copy-2" }]
      }),
      closeBulkEditBanner: () => {
        closed += 1;
      },
      showNotificationBanner: (message) => {
        notices.push(message);
      },
      loadTasks: async () => {},
      maybeAutoSortSubsectionOnAdd: async () => {}
    });

    assert.strictEqual(duplicated, true);
    assert.strictEqual(closed, 1);
    assert.deepStrictEqual(notices, ["2 tasks duplicated"]);
  });

  it("shows a notification when bulk duplicate has nothing to copy", async () => {
    const notices = [];

    const duplicated = await runBulkEditDuplicateAction(["task-1"], {
      confirmDuplicate: async () => true,
      duplicateTaskTrees: async () => ({
        rootIds: [],
        duplicates: []
      }),
      showNotificationBanner: (message) => {
        notices.push(message);
      },
      loadTasks: async () => {},
      maybeAutoSortSubsectionOnAdd: async () => {}
    });

    assert.strictEqual(duplicated, false);
    assert.deepStrictEqual(notices, ["No duplicates."]);
  });

  it("applies a reminder to the active bulk edit selection", () => {
    let openedWith = null;
    state.bulkEditSelectionIds = ["task-current-a", "task-current-b"];

    const opened = applyBulkEditReminderSelection({ offsetDays: "1" }, {
      runBulkEditReminderAction: (taskIds, selection) => {
        openedWith = { taskIds, selection };
        return true;
      }
    });

    assert.strictEqual(opened, true);
    assert.deepStrictEqual(resolveBulkEditTargetIds(), ["task-current-a", "task-current-b"]);
    assert.deepStrictEqual(openedWith.taskIds, ["task-current-a", "task-current-b"]);
    assert.deepStrictEqual(openedWith.selection, { offsetDays: "1" });
  });

  it("updates fields and clears scheduling metadata", () => {
    const task = {
      id: "task-1",
      priority: 2,
      deadline: null,
      startFrom: null,
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      scheduleStatus: "scheduled",
      scheduledStart: "2026-01-02T10:00:00.000Z",
      scheduledEnd: "2026-01-02T10:30:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [{ start: "2026-01-02T10:00:00.000Z" }]
    };
    const values = {
      priority: 4,
      deadline: "2026-01-05T00:00:00.000Z",
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      zoneId: "zone-focus",
      timeMapMode: "keep",
      timeMapIds: []
    };
    const { updates, changed } = buildBulkEditUpdates([task], ["task-1"], values);
    assert.strictEqual(changed, true);
    assert.strictEqual(updates.length, 1);
    assert.strictEqual(updates[0].priority, 4);
    assert.strictEqual(updates[0].zoneId, "zone-focus");
    assert.strictEqual(updates[0].deadline, "2026-01-05T00:00:00.000Z");
    assert.strictEqual(updates[0].scheduleStatus, TASK_STATUS_UNSCHEDULED);
    assert.strictEqual(updates[0].scheduledStart, null);
    assert.strictEqual(updates[0].scheduledEnd, null);
    assert.strictEqual(updates[0].scheduledTimeMapId, null);
    assert.deepStrictEqual(updates[0].scheduledInstances, []);
  });

  it("sets and clears calendar patterns without rescheduling tasks", () => {
    const task = {
      id: "task-1",
      durationMin: 60,
      minBlockMin: 30,
      scheduleStatus: "scheduled",
      scheduledStart: "2026-01-02T10:00:00.000Z",
      scheduledEnd: "2026-01-02T11:00:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [{ start: "2026-01-02T10:00:00.000Z" }]
    };

    const patterned = { ...task, calendarPattern: "meeting-prep" };
    assert.deepStrictEqual(buildBulkEditUpdates([task], [task.id], { calendarPattern: "meeting-prep" }), {
      updates: [patterned],
      changed: true
    });
    assert.deepStrictEqual(buildBulkEditUpdates([patterned], [task.id], { calendarPattern: "" }), {
      updates: [{ ...task, calendarPattern: "" }],
      changed: true
    });
    assert.deepStrictEqual(buildBulkEditUpdates([task], [task.id], { calendarPattern: "" }), {
      updates: [],
      changed: false
    });
  });

  it("clears zones through bulk edit and skips already unzoned tasks", () => {
    const zonedTask = {
      id: "task-zoned",
      priority: 3,
      durationMin: 30,
      minBlockMin: 30,
      zoneId: "zone-focus",
      timeMapIds: []
    };
    const unzonedTask = {
      id: "task-plain",
      priority: 3,
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: []
    };
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      zoneId: "",
      timeMapMode: "keep",
      timeMapIds: []
    };

    const zonedResult = buildBulkEditUpdates([zonedTask], ["task-zoned"], values);
    assert.strictEqual(zonedResult.changed, true);
    assert.strictEqual(zonedResult.updates[0].zoneId, "");

    const unzonedResult = buildBulkEditUpdates([unzonedTask], ["task-plain"], values);
    assert.strictEqual(unzonedResult.changed, false);
  });

  it("parses bulk edit zone keep, clear, and set values", () => {
    assert.strictEqual(parseBulkEditZoneValue(""), undefined);
    assert.strictEqual(parseBulkEditZoneValue("__skedpal_no_zone"), "");
    assert.strictEqual(parseBulkEditZoneValue("zone-focus"), "zone-focus");
  });

  it("sets task batches through bulk edit and clears scheduling metadata", () => {
    const task = {
      id: "task-batched",
      priority: 3,
      durationMin: 30,
      minBlockMin: 30,
      scheduleGroupId: "",
      scheduleGroupName: "",
      scheduleGroupMode: "",
      timeMapIds: [],
      scheduleStatus: "scheduled",
      scheduledStart: "2026-01-02T10:00:00.000Z"
    };
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      taskBatch: {
        scheduleGroupId: "batch-house",
        scheduleGroupName: "House work",
        scheduleGroupMode: "same-day"
      },
      timeMapMode: "keep",
      timeMapIds: []
    };

    const { updates, changed } = buildBulkEditUpdates([task], ["task-batched"], values);

    assert.strictEqual(changed, true);
    assert.strictEqual(updates[0].scheduleGroupId, "batch-house");
    assert.strictEqual(updates[0].scheduleGroupName, "House work");
    assert.strictEqual(updates[0].scheduleGroupMode, "same-day");
    assert.strictEqual(updates[0].scheduleStatus, TASK_STATUS_UNSCHEDULED);
    assert.strictEqual(updates[0].scheduledStart, null);
  });

  it("clears task batches through bulk edit and skips already unbatched tasks", () => {
    const batchedTask = {
      id: "task-batched",
      priority: 3,
      durationMin: 30,
      minBlockMin: 30,
      scheduleGroupId: "batch-house",
      scheduleGroupName: "House work",
      scheduleGroupMode: "same-day",
      timeMapIds: []
    };
    const unbatchedTask = {
      id: "task-plain",
      priority: 3,
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: []
    };
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      taskBatch: {
        scheduleGroupId: "",
        scheduleGroupName: "",
        scheduleGroupMode: ""
      },
      timeMapMode: "keep",
      timeMapIds: []
    };

    const batchedResult = buildBulkEditUpdates([batchedTask], ["task-batched"], values);
    assert.strictEqual(batchedResult.changed, true);
    assert.strictEqual(batchedResult.updates[0].scheduleGroupId, "");
    assert.strictEqual(batchedResult.updates[0].scheduleGroupName, "");
    assert.strictEqual(batchedResult.updates[0].scheduleGroupMode, "");

    const unbatchedResult = buildBulkEditUpdates([unbatchedTask], ["task-plain"], values);
    assert.strictEqual(unbatchedResult.changed, false);
  });

  it("parses bulk edit task batch keep, clear, and selected values", () => {
    const select = elements["task-bulk-edit-task-batch"];
    const option = new FakeElement();
    option.value = "batch-house";
    option.textContent = "Fallback name";
    option.dataset.taskBatchName = "House work";
    select.appendChild(option);

    assert.strictEqual(parseBulkEditTaskBatchValue("", select), undefined);
    assert.deepStrictEqual(parseBulkEditTaskBatchValue("__skedpal_no_task_batch", select), {
      scheduleGroupId: "",
      scheduleGroupName: "",
      scheduleGroupMode: ""
    });
    assert.deepStrictEqual(parseBulkEditTaskBatchValue("batch-house", select), {
      scheduleGroupId: "batch-house",
      scheduleGroupName: "House work",
      scheduleGroupMode: "same-day"
    });
    assert.strictEqual(parseBulkEditTaskBatchValue("missing", select), undefined);
  });

  it("clamps min block when a bulk duration update makes it too large", () => {
    const task = {
      id: "task-duration-clamp",
      priority: 3,
      durationMin: 45,
      minBlockMin: 30,
      timeMapIds: ["tm-1"]
    };
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: 15,
      minBlockMin: undefined,
      timeMapMode: "keep",
      timeMapIds: []
    };
    const { updates, changed } = buildBulkEditUpdates([task], ["task-duration-clamp"], values);
    assert.strictEqual(changed, true);
    assert.strictEqual(updates[0].durationMin, 15);
    assert.strictEqual(updates[0].minBlockMin, 15);
  });

  it("links min block to each task duration when bulk duration is kept", () => {
    const tasks = [
      {
        id: "task-long",
        priority: 3,
        durationMin: 60,
        minBlockMin: 15,
        timeMapIds: []
      },
      {
        id: "task-short",
        priority: 3,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: []
      }
    ];
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      syncMinBlockToDuration: true,
      timeMapMode: "keep",
      timeMapIds: []
    };

    const { updates, changed } = buildBulkEditUpdates(tasks, ["task-long", "task-short"], values);

    assert.strictEqual(changed, true);
    assert.strictEqual(updates.length, 2);
    assert.strictEqual(updates[0].minBlockMin, 60);
    assert.strictEqual(updates[1].minBlockMin, 30);
  });

  it("unlinks min block from task duration when the bulk link toggle is turned off", () => {
    const tasks = [
      {
        id: "task-linked-long",
        priority: 3,
        durationMin: 60,
        minBlockMin: 60,
        timeMapIds: []
      },
      {
        id: "task-linked-medium",
        priority: 3,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: []
      }
    ];
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      syncMinBlockToDuration: false,
      unlinkMinBlockFromDuration: true,
      timeMapMode: "keep",
      timeMapIds: []
    };

    const { updates, changed } = buildBulkEditUpdates(tasks, ["task-linked-long", "task-linked-medium"], values);

    assert.strictEqual(changed, true);
    assert.strictEqual(updates.length, 2);
    assert.strictEqual(updates[0].minBlockMin, 15);
    assert.strictEqual(updates[1].minBlockMin, 15);
  });

  it("moves tasks to a selected destination", () => {
    const task = {
      id: "task-move",
      section: "section-a",
      subsection: "",
      priority: 3,
      deadline: null,
      startFrom: null,
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: []
    };
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      section: "section-b",
      subsection: "sub-2",
      timeMapMode: "keep",
      timeMapIds: []
    };

    const { updates, changed } = buildBulkEditUpdates([task], ["task-move"], values);

    assert.strictEqual(changed, true);
    assert.strictEqual(updates.length, 1);
    assert.strictEqual(updates[0].section, "section-b");
    assert.strictEqual(updates[0].subsection, "sub-2");
    assert.strictEqual(updates[0].scheduleStatus, TASK_STATUS_UNSCHEDULED);
  });

  it("detaches moved child roots from an unmoved parent during bulk move", () => {
    const tasks = [
      {
        id: "parent",
        section: "section-a",
        subsection: "",
        order: 1,
        priority: 3,
        deadline: null,
        startFrom: null,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: []
      },
      {
        id: "child",
        section: "section-a",
        subsection: "",
        order: 1.01,
        subtaskParentId: "parent",
        priority: 3,
        deadline: null,
        startFrom: null,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: []
      },
      {
        id: "grandchild",
        section: "section-a",
        subsection: "",
        order: 1.02,
        subtaskParentId: "child",
        priority: 3,
        deadline: null,
        startFrom: null,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: []
      },
      {
        id: "existing-destination",
        section: "section-b",
        subsection: "",
        order: 1,
        priority: 2,
        deadline: null,
        startFrom: null,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: []
      }
    ];
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      section: "section-b",
      subsection: "",
      timeMapMode: "keep",
      timeMapIds: []
    };

    const { updates, changed } = buildBulkEditUpdates(tasks, ["child"], values);
    const childUpdate = updates.find((task) => task.id === "child");
    const grandchildUpdate = updates.find((task) => task.id === "grandchild");

    assert.strictEqual(changed, true);
    assert.strictEqual(childUpdate.section, "section-b");
    assert.strictEqual(childUpdate.subsection, "");
    assert.strictEqual(childUpdate.subtaskParentId, null);
    assert.strictEqual(childUpdate.order, 2);
    assert.strictEqual(grandchildUpdate.section, "section-b");
    assert.strictEqual(grandchildUpdate.subtaskParentId, "child");
  });

  it("applies bulk edit updates to selected parent descendants", () => {
    const tasks = [
      {
        id: "parent",
        priority: 2,
        deadline: null,
        startFrom: null,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-1"]
      },
      {
        id: "child",
        subtaskParentId: "parent",
        priority: 1,
        deadline: null,
        startFrom: null,
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: ["tm-2"]
      },
      {
        id: "grandchild",
        subtaskParentId: "child",
        priority: 1,
        deadline: null,
        startFrom: null,
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: ["tm-3"]
      }
    ];
    const values = {
      priority: 4,
      deadline: "2026-01-05T00:00:00.000Z",
      startFrom: "2026-01-03T00:00:00.000Z",
      durationMin: 60,
      minBlockMin: 45,
      timeMapMode: "replace",
      timeMapIds: ["tm-9"]
    };

    const { updates, changed } = buildBulkEditUpdates(tasks, ["parent"], values);

    assert.strictEqual(changed, true);
    assert.deepStrictEqual(
      updates.map((task) => task.id),
      ["parent", "child", "grandchild"]
    );
    updates.forEach((task) => {
      assert.strictEqual(task.priority, 4);
      assert.strictEqual(task.deadline, "2026-01-05T00:00:00.000Z");
      assert.strictEqual(task.startFrom, "2026-01-03T00:00:00.000Z");
      assert.strictEqual(task.durationMin, 60);
      assert.strictEqual(task.minBlockMin, 45);
      assert.deepStrictEqual(task.timeMapIds, ["tm-9"]);
      assert.strictEqual(task.scheduleStatus, TASK_STATUS_UNSCHEDULED);
    });
  });

  it("replaces task TimeMaps with bulk edit overrides", () => {
    const tasks = [
      {
        id: "task-a",
        priority: 2,
        deadline: null,
        startFrom: null,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: ["tm-old"],
        timeMapOverrides: {
          "tm-old": { rules: [{ day: 1, startTime: "08:00", endTime: "09:00" }] }
        }
      }
    ];
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      timeMapMode: "replace",
      timeMapIds: ["tm-new"],
      timeMapOverrides: {
        "tm-new": { rules: [{ day: 2, startTime: "10:00", endTime: "12:00" }] },
        "tm-other": { rules: [{ day: 3, startTime: "10:00", endTime: "12:00" }] }
      }
    };

    const { updates, changed } = buildBulkEditUpdates(tasks, ["task-a"], values);

    assert.strictEqual(changed, true);
    assert.deepStrictEqual(updates[0].timeMapIds, ["tm-new"]);
    assert.deepStrictEqual(updates[0].timeMapOverrides, {
      "tm-new": { rules: [{ day: 2, startTime: "10:00", endTime: "12:00" }] }
    });
    assert.strictEqual(updates[0].scheduleStatus, TASK_STATUS_UNSCHEDULED);
  });

  it("deduplicates descendant updates when parent and child are both selected", () => {
    const tasks = [
      {
        id: "parent",
        priority: 2,
        deadline: null,
        startFrom: null,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: []
      },
      {
        id: "child",
        subtaskParentId: "parent",
        priority: 1,
        deadline: null,
        startFrom: null,
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: []
      },
      {
        id: "sibling",
        priority: 3,
        deadline: null,
        startFrom: null,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: []
      }
    ];
    const values = {
      priority: 5,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      zoneId: "zone-focus",
      timeMapMode: "keep",
      timeMapIds: []
    };

    const { updates, changed } = buildBulkEditUpdates(tasks, ["parent", "child"], values);

    assert.strictEqual(changed, true);
    assert.deepStrictEqual(
      updates.map((task) => task.id),
      ["parent", "child"]
    );
  });

  it("applies bulk edit updates to a selected child and its own descendants", () => {
    const tasks = [
      {
        id: "parent",
        priority: 2,
        deadline: null,
        startFrom: null,
        durationMin: 30,
        minBlockMin: 30,
        timeMapIds: []
      },
      {
        id: "child",
        subtaskParentId: "parent",
        priority: 1,
        deadline: null,
        startFrom: null,
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: []
      },
      {
        id: "grandchild",
        subtaskParentId: "child",
        priority: 1,
        deadline: null,
        startFrom: null,
        durationMin: 15,
        minBlockMin: 15,
        timeMapIds: []
      }
    ];
    const values = {
      priority: 3,
      deadline: undefined,
      startFrom: undefined,
      durationMin: 45,
      minBlockMin: undefined,
      timeMapMode: "keep",
      timeMapIds: []
    };

    const { updates, changed } = buildBulkEditUpdates(tasks, ["child"], values);

    assert.strictEqual(changed, true);
    assert.deepStrictEqual(
      updates.map((task) => task.id),
      ["child", "grandchild"]
    );
    assert.strictEqual(updates.some((task) => task.id === "parent"), false);
  });

  it("clears existing start and deadline values when explicitly requested", () => {
    const task = {
      id: "task-clear-dates",
      priority: 3,
      deadline: "2026-04-20T00:00:00.000Z",
      startFrom: "2026-04-10T00:00:00.000Z",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: [],
      scheduleStatus: "scheduled",
      scheduledStart: "2026-04-12T10:00:00.000Z",
      scheduledEnd: "2026-04-12T10:30:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [{ start: "2026-04-12T10:00:00.000Z" }]
    };
    const values = {
      priority: undefined,
      deadline: null,
      startFrom: null,
      durationMin: undefined,
      minBlockMin: undefined,
      timeMapMode: "keep",
      timeMapIds: []
    };

    const { updates, changed } = buildBulkEditUpdates([task], ["task-clear-dates"], values);

    assert.strictEqual(changed, true);
    assert.strictEqual(updates.length, 1);
    assert.strictEqual(updates[0].deadline, null);
    assert.strictEqual(updates[0].startFrom, null);
    assert.strictEqual(updates[0].scheduleStatus, TASK_STATUS_UNSCHEDULED);
  });

  it("parses bulk edit date modes distinctly for keep, clear, and set", () => {
    const input = new FakeElement();
    input.dataset = {};

    assert.strictEqual(getBulkEditDateMode(input), "keep");
    assert.strictEqual(parseBulkEditDateInput(input), undefined);

    setBulkEditDateMode(input, "clear");
    assert.strictEqual(input.placeholder, "Delete");
    assert.strictEqual(parseBulkEditDateInput(input), null);

    input.value = "2026-04-14";
    setBulkEditDateMode(input, "set");
    assert.strictEqual(input.placeholder, "");
    assert.strictEqual(
      new Date(parseBulkEditDateInput(input)).toISOString().slice(0, 10),
      "2026-04-14"
    );
  });

  it("resets bulk edit date mode back to keep when a set value is erased", () => {
    const input = new FakeElement();
    const clearButton = new FakeElement();
    input.dataset = {};
    input.value = "2026-04-14";

    syncBulkEditDateField(input, clearButton);
    assert.strictEqual(getBulkEditDateMode(input), "set");
    assert.strictEqual(clearButton.classList.contains("hidden"), false);

    input.value = "";
    syncBulkEditDateField(input, clearButton);
    assert.strictEqual(getBulkEditDateMode(input), "keep");
    assert.strictEqual(input.placeholder, "");
  });

  it("handles bulk edit date helpers safely for missing nodes and invalid dates", () => {
    assert.strictEqual(getBulkEditDateMode(null), "keep");
    assert.doesNotThrow(() => setBulkEditDateMode(null, "clear"));
    assert.doesNotThrow(() => syncBulkEditDateField(null, new FakeElement()));
    assert.doesNotThrow(() => syncBulkEditDateField(new FakeElement(), null));

    const input = new FakeElement();
    input.dataset = {};
    input.value = "2026-13-40";
    setBulkEditDateMode(input, "set");

    assert.strictEqual(parseBulkEditDateInput(input), null);
  });

  it("allows explicit clear date mode while still rejecting invalid set mode", () => {
    assert.strictEqual(
      validateBulkEditValues({
        priority: undefined,
        deadline: null,
        deadlineMode: "clear",
        startFrom: null,
        startFromMode: "clear",
        durationMin: undefined,
        minBlockMin: undefined,
        section: undefined,
        subsection: undefined,
        timeMapMode: "keep",
        timeMapIds: []
      }),
      ""
    );

    assert.strictEqual(
      validateBulkEditValues({
        priority: undefined,
        deadline: null,
        deadlineMode: "set",
        startFrom: undefined,
        startFromMode: "keep",
        durationMin: undefined,
        minBlockMin: undefined,
        section: undefined,
        subsection: undefined,
        timeMapMode: "keep",
        timeMapIds: []
      }),
      "Enter a valid date or leave the field blank."
    );
  });

  it("rejects bulk edits where min block is greater than duration", () => {
    assert.strictEqual(
      validateBulkEditValues({
        priority: undefined,
        deadline: undefined,
        deadlineMode: "keep",
        startFrom: undefined,
        startFromMode: "keep",
        durationMin: 15,
        minBlockMin: 45,
        section: undefined,
        subsection: undefined,
        timeMapMode: "keep",
        timeMapIds: []
      }),
      "Min block cannot be more than duration."
    );
  });

  it("maps bulk edit validation errors to short banner copy", () => {
    assert.strictEqual(buildBulkEditBannerMessage("Priority must be a number between 1 and 5."), "Fix priority.");
    assert.strictEqual(buildBulkEditBannerMessage("Duration must be a number."), "Fix duration.");
    assert.strictEqual(buildBulkEditBannerMessage("Min block must be a number."), "Fix min block.");
    assert.strictEqual(buildBulkEditBannerMessage("Enter a valid date or leave the field blank."), "Fix dates.");
    assert.strictEqual(buildBulkEditBannerMessage("Start from cannot be after deadline."), "Fix dates.");
    assert.strictEqual(buildBulkEditBannerMessage("Something else broke."), "Fix inputs.");
    assert.strictEqual(buildBulkEditBannerMessage(""), "Fix inputs.");
    assert.strictEqual(buildBulkEditBannerMessage(null), "Fix inputs.");
  });

  it("formats bulk edit duration and min block values inside the inputs", () => {
    elements["task-list"].selectedCards = [{ dataset: { taskId: "task-1" } }];

    openBulkEditBanner();

    assert.strictEqual(elements["task-bulk-edit-duration"].value, "");
    assert.strictEqual(elements["task-bulk-edit-min-block"].value, "");
    assert.strictEqual(elements["task-bulk-edit-duration-sync"].getAttribute("aria-pressed"), "false");
    assert.strictEqual(elements["task-bulk-edit-duration-sync"].getAttribute("data-skedpal-tooltip"), "Unlinked");

    elements["task-bulk-edit-duration"].value = "90";
    elements["task-bulk-edit-duration"].trigger("change");
    elements["task-bulk-edit-min-block"].value = "45";
    elements["task-bulk-edit-min-block"].trigger("change");

    assert.strictEqual(elements["task-bulk-edit-duration"].value, "1h 30m");
    assert.strictEqual(elements["task-bulk-edit-min-block"].value, "45m");

    elements["task-bulk-edit-duration-sync"].trigger("click", {
      preventDefault() {}
    });
    assert.strictEqual(elements["task-bulk-edit-duration-sync"].getAttribute("aria-pressed"), "true");
    assert.strictEqual(elements["task-bulk-edit-duration-sync"].getAttribute("data-skedpal-tooltip"), "Linked");
    assert.strictEqual(elements["task-bulk-edit-min-block"].value, "1h 30m");

    elements["task-bulk-edit-duration"].value = "2h";
    elements["task-bulk-edit-duration"].trigger("change");
    assert.strictEqual(elements["task-bulk-edit-min-block"].value, "2h");
  });

  it("keeps the bulk edit panel at the bottom instead of anchoring to selected tasks", () => {
    global.window = {
      innerWidth: 1440,
      innerHeight: 900,
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    const floatingPanels = new FakeElement();
    floatingPanels.getBoundingClientRect = () => ({ height: 248 });
    domRefs.taskFloatingPanels = floatingPanels;
    const selectedCards = [
      {
        dataset: { taskId: "task-anchor-1" },
        getBoundingClientRect: () => ({
          left: 100,
          top: 70,
          right: 1380,
          bottom: 102,
          width: 1280,
          height: 32
        })
      },
      {
        dataset: { taskId: "task-anchor-2" },
        getBoundingClientRect: () => ({
          left: 100,
          top: 104,
          right: 1380,
          bottom: 136,
          width: 1280,
          height: 32
        })
      }
    ];
    elements["task-list"].selectedCards = selectedCards;
    state.taskSelectionIds = new Set(["task-anchor-1", "task-anchor-2"]);

    openBulkEditBanner();

    assert.strictEqual(floatingPanels.style.top, "auto");
    assert.strictEqual(floatingPanels.style.bottom, "12px");
    assert.strictEqual(floatingPanels.style.left, "50%");
    assert.strictEqual(floatingPanels.style.width, "1152px");
    assert.strictEqual(floatingPanels.style.transform, "translateX(-50%)");
  });

  it("opens bulk edit with linked duration state when all selected tasks are linked", () => {
    state.tasksCache = [
      { id: "task-linked-a", durationMin: 60, minBlockMin: 60 },
      { id: "task-linked-b", durationMin: 30, minBlockMin: 30 }
    ];
    elements["task-list"].selectedCards = [
      { dataset: { taskId: "task-linked-a" } },
      { dataset: { taskId: "task-linked-b" } }
    ];

    openBulkEditBanner();

    assert.strictEqual(elements["task-bulk-edit-duration-sync"].getAttribute("aria-pressed"), "true");
    assert.strictEqual(elements["task-bulk-edit-duration-sync"].getAttribute("data-skedpal-tooltip"), "Linked");

    elements["task-bulk-edit-duration-sync"].trigger("click", {
      preventDefault() {}
    });

    assert.strictEqual(elements["task-bulk-edit-duration-sync"].getAttribute("aria-pressed"), "false");
    assert.strictEqual(elements["task-bulk-edit-duration-sync"].dataset.bulkEditSyncTouched, "true");
  });

  it("replaces timemaps when requested", () => {
    const task = {
      id: "task-2",
      priority: 3,
      deadline: null,
      startFrom: null,
      durationMin: 45,
      minBlockMin: 30,
      timeMapIds: ["tm-1", "tm-2"],
      scheduleStatus: "scheduled",
      scheduledStart: "2026-01-02T10:00:00.000Z",
      scheduledEnd: "2026-01-02T10:45:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [{ start: "2026-01-02T10:00:00.000Z" }]
    };
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      timeMapMode: "replace",
      timeMapIds: ["tm-3"]
    };
    const { updates, changed } = buildBulkEditUpdates([task], ["task-2"], values);
    assert.strictEqual(changed, true);
    assert.strictEqual(updates.length, 1);
    assert.deepStrictEqual(updates[0].timeMapIds, ["tm-3"]);
  });

  it("updates timemaps when existing ids are missing", () => {
    const task = {
      id: "task-2b",
      timeMapIds: null
    };
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      timeMapMode: "replace",
      timeMapIds: ["tm-9"]
    };
    const { updates, changed } = buildBulkEditUpdates([task], ["task-2b"], values);
    assert.strictEqual(changed, true);
    assert.deepStrictEqual(updates[0].timeMapIds, ["tm-9"]);
  });

  it("applies and clears calendar patterns while preserving scheduled tasks and descendants", async () => {
    const originalIndexedDB = globalThis.indexedDB;
    const { repeatCompleteModal, notificationBanner } = domRefs;
    globalThis.indexedDB = new FDBFactoryModule.default();
    domRefs.repeatCompleteModal = null;
    domRefs.notificationBanner = null;
    window.setTimeout = () => 0;
    const select = new FakeElement();
    select.ownerDocument = document;
    select.options = select.children;
    for (const [value, label] of [["", "Keep"], [BULK_EDIT_CALENDAR_PATTERN_NONE_VALUE, "None"]]) {
      const option = new FakeElement();
      option.value = value;
      option.textContent = label;
      select.appendChild(option);
    }
    domRefs.taskBulkEditCalendarPatternInput = select;
    const schedule = {
      scheduleStatus: "scheduled",
      scheduledStart: "2026-06-01T10:00:00.000Z",
      scheduledEnd: "2026-06-01T10:30:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [{ start: "2026-06-01T10:00:00.000Z" }]
    };
    const task = { id: "pattern-root", title: "Meeting", durationMin: 30, minBlockMin: 30, ...schedule };
    const child = { ...task, id: "pattern-child", subtaskParentId: task.id, minBlockMin: 15 };
    const other = { ...task, id: "pattern-other", calendarPattern: "study" };
    const unselected = { ...task, id: "pattern-unselected", calendarPattern: "warning" };
    const selectionIds = [task.id, other.id];
    try {
      state.tasksCache = [task, child, other, unselected];
      await saveTasks(state.tasksCache);
      for (const [choice, expected] of [["meeting-prep", "meeting-prep"], [BULK_EDIT_CALENDAR_PATTERN_NONE_VALUE, ""]]) {
        openBulkEditBanner("", { selectionIds });
        assert.strictEqual(select.value, "");
        assert.ok(select.options.some((option) => option.value === "meeting-prep"));
        select.value = choice;
        await elements["task-bulk-edit-apply"].listeners.click();
        const saved = new Map((await getAllTasks()).map((entry) => [entry.id, entry]));
        for (const original of [task, child, other]) {
          const updated = saved.get(original.id);
          assert.strictEqual(updated.calendarPattern, expected);
          assert.strictEqual(updated.minBlockMin, original.minBlockMin);
          for (const [key, value] of Object.entries(schedule)) {
            assert.deepStrictEqual(updated[key], value);
          }
        }
        assert.strictEqual(saved.get(unselected.id).calendarPattern, "warning");
      }
    } finally {
      closeBulkEditBanner();
      Object.assign(domRefs, { repeatCompleteModal, notificationBanner });
      globalThis.indexedDB = originalIndexedDB;
    }
  });

  it("keeps a pattern change when a scheduling edit invalidates the existing schedule", () => {
    const task = { id: "pattern-scheduling", durationMin: 30, minBlockMin: 30, scheduleStatus: "scheduled" };
    const { updates } = buildBulkEditUpdates([task], [task.id], { calendarPattern: "study", durationMin: 15 });
    assert.strictEqual(updates[0].calendarPattern, "study");
    assert.strictEqual(updates[0].scheduleStatus, TASK_STATUS_UNSCHEDULED);
    assert.strictEqual(updates[0].minBlockMin, 15);
  });

  it("returns no updates when nothing changes", () => {
    const task = {
      id: "task-3",
      priority: 3,
      deadline: null,
      startFrom: null,
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"],
      scheduleStatus: TASK_STATUS_UNSCHEDULED,
      scheduledStart: null,
      scheduledEnd: null,
      scheduledTimeMapId: null,
      scheduledInstances: []
    };
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      timeMapMode: "keep",
      timeMapIds: []
    };
    const { updates, changed } = buildBulkEditUpdates([task], ["task-3"], values);
    assert.strictEqual(changed, false);
    assert.strictEqual(updates.length, 0);
  });

  it("returns empty updates for empty or unknown task ids", () => {
    const values = {
      priority: 1,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      timeMapMode: "keep",
      timeMapIds: []
    };
    const empty = buildBulkEditUpdates([{ id: "t1" }], [], values);
    assert.deepStrictEqual(empty, { updates: [], changed: false });

    const unknown = buildBulkEditUpdates(null, ["missing"], values);
    assert.deepStrictEqual(unknown, { updates: [], changed: false });
  });

  it("skips updates when values match existing task fields", () => {
    const task = {
      id: "task-same",
      priority: 2,
      deadline: null,
      startFrom: null,
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: []
    };
    const values = {
      priority: 2,
      deadline: null,
      startFrom: null,
      durationMin: 30,
      minBlockMin: 30,
      timeMapMode: "keep",
      timeMapIds: []
    };
    const { updates, changed } = buildBulkEditUpdates([task], ["task-same"], values);
    assert.strictEqual(changed, false);
    assert.strictEqual(updates.length, 0);
  });

  it("opens the bulk edit banner and keeps drag enabled", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-4";
    selectedCard.classList.add(TASK_SELECTED_CLASS);
    elements["task-list"].selectedCards = [selectedCard];
    state.taskSelectionIds = new Set(["task-4"]);
    elements["task-bulk-edit-banner"].classList.add("hidden");
    const sortableState = { disabled: null };
    state.sortableInstances = [
      {
        option: (key, value) => {
          if (key === "disabled") {
            sortableState.disabled = value;
          }
        }
      }
    ];
    state.tasksTimeMapsCache = [];
    openBulkEditBanner("task-4");
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    assert.strictEqual(elements["task-bulk-edit-count"].textContent, "1 selected");
    assert.strictEqual(sortableState.disabled, null);
    elements["task-bulk-edit-cancel"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), true);
    assert.strictEqual(sortableState.disabled, null);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(selectedCard.classList.contains(TASK_SELECTED_CLASS), false);
  });

  it("opens bulk edit with explicit selection ids from another surface", () => {
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("", { selectionIds: ["task-search-1", "task-search-2", "task-search-1"] });

    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    assert.strictEqual(elements["task-bulk-edit-count"].textContent, "2 selected");
    assert.strictEqual(state.bulkEditActive, true);
    assert.deepStrictEqual(state.bulkEditSelectionIds, ["task-search-1", "task-search-2"]);
  });

  it("closes the bulk edit banner from the header close button", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-close";
    selectedCard.classList.add(TASK_SELECTED_CLASS);
    elements["task-list"].selectedCards = [selectedCard];
    state.taskSelectionIds = new Set(["task-close"]);
    elements["task-bulk-edit-banner"].classList.add("hidden");
    const sortableState = { disabled: null };
    state.sortableInstances = [
      {
        option: (key, value) => {
          if (key === "disabled") {
            sortableState.disabled = value;
          }
        }
      }
    ];

    openBulkEditBanner("task-close");
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);

    elements["task-bulk-edit-close"].click();

    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), true);
    assert.strictEqual(sortableState.disabled, null);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(selectedCard.classList.contains(TASK_SELECTED_CLASS), false);
  });

  it("positions search bulk edit before showing it", () => {
    const container = new FakeElement();
    let stylesWhenShown = null;
    const originalRemove = elements["task-bulk-edit-banner"].classList.remove.bind(
      elements["task-bulk-edit-banner"].classList
    );
    domRefs.taskFloatingPanels = container;
    global.window = {
      innerWidth: 1600,
      innerHeight: 1200,
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    container.getBoundingClientRect = () => ({ height: 180 });
    elements["task-bulk-edit-banner"].classList.add("hidden");
    elements["task-bulk-edit-banner"].classList.remove = (...names) => {
      if (names.includes("hidden") && elements["task-bulk-edit-banner"].style.visibility !== "hidden") {
        stylesWhenShown = { ...container.style };
      }
      originalRemove(...names);
    };

    openBulkEditBanner("", {
      selectionIds: ["task-search-1", "task-search-2"],
      overGlobalSearch: true,
      anchorRect: {
        left: 680,
        top: 780,
        right: 1520,
        bottom: 780,
        width: 840,
        height: 0
      }
    });

    assert.deepStrictEqual(stylesWhenShown, {
      position: "fixed",
      left: "50%",
      right: "auto",
      top: "auto",
      bottom: "12px",
      width: "1152px",
      maxWidth: "1152px",
      transform: "translateX(-50%)"
    });
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("task-bulk-edit-panel--over-search"), true);
  });

  it("renders move destinations when opening bulk edit", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-destination";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.settingsCache = {
      ...state.settingsCache,
      sections: [
        { id: "section-a", name: "Work" },
        { id: "section-b", name: "Home" }
      ],
      subsections: {
        "section-a": [
          { id: "sub-parent", name: "Projects", parentId: "" },
          { id: "sub-leaf", name: "Planning", parentId: "sub-parent" }
        ],
        "section-b": []
      }
    };

    openBulkEditBanner("task-destination");

    assert.strictEqual(elements["task-bulk-edit-move-to"].value, "");
    assert.strictEqual(elements["task-bulk-edit-move-to-summary"].textContent, "Move to");
    assert.strictEqual(elements["task-bulk-edit-move-to-search"].value, "");
    assert.strictEqual(elements["task-bulk-edit-move-to-panel"].classList.contains("hidden"), true);
    assert.strictEqual(elements["task-bulk-edit-move-to-trigger"].getAttribute("aria-expanded"), "false");
    assert.strictEqual(elements["task-bulk-edit-move-to-options"].children.length, 4);
    assert.notStrictEqual(elements["task-bulk-edit-move-to-options"].children[0].dataset.moveValue, "");
    assert.strictEqual(elements["task-bulk-edit-move-to-options"].children[0].children[0].children[0].textContent, "Work");
    assert.strictEqual(
      elements["task-bulk-edit-move-to-options"].children[1].children[0].children[0].textContent,
      "Projects"
    );
    assert.strictEqual(elements["task-bulk-edit-move-to-options"].children[1].disabled, true);
    assert.strictEqual(
      elements["task-bulk-edit-move-to-options"].children[2].children[0].children[0].textContent,
      "Planning"
    );
    assert.strictEqual(elements["task-bulk-edit-move-to-options"].children[3].children[0].children[0].textContent, "Home");

    elements["task-bulk-edit-cancel"].click();
  });

  it("focuses the requested field when opening from a direct action", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-focus";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("task-focus", { focusField: "deadline" });

    assert.strictEqual(elements["task-bulk-edit-deadline"].focusCalls, 1);
    assert.strictEqual(elements["task-bulk-edit-priority"].focusCalls, 0);
    elements["task-bulk-edit-cancel"].click();
  });

  it("filters bulk edit move destinations from the search input", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-move-search";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.settingsCache = {
      ...state.settingsCache,
      sections: [
        { id: "section-a", name: "Work" },
        { id: "section-b", name: "Home" }
      ],
      subsections: {
        "section-a": [
          { id: "sub-parent", name: "Projects", parentId: "" },
          { id: "sub-leaf", name: "Planning", parentId: "sub-parent" }
        ],
        "section-b": []
      }
    };

    openBulkEditBanner("task-move-search");
    elements["task-bulk-edit-move-to-search"].value = "plan";
    elements["task-bulk-edit-move-to-search"].trigger("input", {
      target: elements["task-bulk-edit-move-to-search"]
    });

    assert.strictEqual(elements["task-bulk-edit-move-to-options"].children.length, 4);
    assert.strictEqual(
      elements["task-bulk-edit-move-to-options"].children[0].classList.contains("hidden"),
      true
    );
    assert.strictEqual(
      elements["task-bulk-edit-move-to-options"].children[2].classList.contains("hidden"),
      false
    );
    assert.strictEqual(
      elements["task-bulk-edit-move-to-options"].children[1].classList.contains("hidden"),
      true
    );
    assert.strictEqual(
      elements["task-bulk-edit-move-to-empty"].classList.contains("hidden"),
      true
    );

    elements["task-bulk-edit-move-to-options"].trigger("click", {
      target: elements["task-bulk-edit-move-to-options"].children[2]
    });

    assert.strictEqual(
      elements["task-bulk-edit-move-to"].value,
      elements["task-bulk-edit-move-to-options"].children[2].dataset.moveValue
    );
    assert.strictEqual(
      elements["task-bulk-edit-move-to-options"].children[2].attributes["aria-pressed"],
      "true"
    );
    assert.strictEqual(elements["task-bulk-edit-move-to-summary"].textContent, "Move to · Planning");
    assert.strictEqual(elements["task-bulk-edit-move-to-search"].value, "");
    assert.strictEqual(elements["task-bulk-edit-move-to-panel"].classList.contains("hidden"), true);
    assert.strictEqual(elements["task-bulk-edit-move-to-trigger"].getAttribute("aria-expanded"), "false");

    elements["task-bulk-edit-cancel"].click();
  });

  it("clears the move destination after closing and reopening bulk edit", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-move-reset";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.settingsCache = {
      ...state.settingsCache,
      sections: [
        { id: "section-a", name: "Work" },
        { id: "section-b", name: "Home" }
      ],
      subsections: {
        "section-a": [
          { id: "sub-parent", name: "Projects", parentId: "" },
          { id: "sub-leaf", name: "Planning", parentId: "sub-parent" }
        ],
        "section-b": []
      }
    };

    openBulkEditBanner("task-move-reset");
    elements["task-bulk-edit-move-to-options"].trigger("click", {
      target: elements["task-bulk-edit-move-to-options"].children[2]
    });
    assert.strictEqual(elements["task-bulk-edit-move-to-summary"].textContent, "Move to · Planning");

    elements["task-bulk-edit-close"].click();
    openBulkEditBanner("task-move-reset");

    assert.strictEqual(elements["task-bulk-edit-move-to"].value, "");
    assert.strictEqual(elements["task-bulk-edit-move-to-summary"].textContent, "Move to");
    assert.strictEqual(
      elements["task-bulk-edit-move-to-options"].children[0].attributes["aria-pressed"],
      "false"
    );
    assert.strictEqual(
      elements["task-bulk-edit-move-to-options"].children[2].attributes["aria-pressed"],
      "false"
    );

    elements["task-bulk-edit-cancel"].click();
  });

  it("focuses the move destination field when opening the move action", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-move-focus";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("task-move-focus", { focusField: "moveTo" });

    assert.strictEqual(elements["task-bulk-edit-move-to-search"].focusCalls, 1);
    assert.strictEqual(elements["task-bulk-edit-move-to"].focusCalls, 0);
    assert.strictEqual(elements["task-bulk-edit-move-to-panel"].classList.contains("hidden"), false);
    assert.strictEqual(elements["task-bulk-edit-move-to-trigger"].getAttribute("aria-expanded"), "true");
    assert.strictEqual(elements["task-bulk-edit-banner"].focusCalls, 0);
    elements["task-bulk-edit-cancel"].click();
  });

  it("toggles the move destination popover from the trigger button", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-move-trigger";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("task-move-trigger");
    elements["task-bulk-edit-move-to-trigger"].click();

    assert.strictEqual(elements["task-bulk-edit-move-to-panel"].classList.contains("hidden"), false);
    assert.strictEqual(elements["task-bulk-edit-move-to-trigger"].getAttribute("aria-expanded"), "true");
    assert.strictEqual(elements["task-bulk-edit-move-to-search"].focusCalls, 1);

    elements["task-bulk-edit-move-to-trigger"].click();
    assert.strictEqual(elements["task-bulk-edit-move-to-panel"].classList.contains("hidden"), true);
    assert.strictEqual(elements["task-bulk-edit-move-to-trigger"].getAttribute("aria-expanded"), "false");
    elements["task-bulk-edit-cancel"].click();
  });

  it("focuses the duration field when opening the duration action", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-duration-focus";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("task-duration-focus", { focusField: "duration" });

    assert.strictEqual(elements["task-bulk-edit-duration"].focusCalls, 1);
    assert.strictEqual(elements["task-bulk-edit-banner"].focusCalls, 0);
    elements["task-bulk-edit-cancel"].click();
  });

  it("keeps bulk edit date clear buttons visible and marks explicit clear mode", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-clear";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("task-clear");

    assert.strictEqual(
      elements["task-bulk-edit-deadline-clear"].classList.contains("hidden"),
      false
    );
    assert.strictEqual(elements["task-bulk-edit-deadline"].placeholder, "");
    elements["task-bulk-edit-deadline"].value = "2026-04-14";
    elements["task-bulk-edit-deadline"].trigger("input");
    elements["task-bulk-edit-deadline-clear"].click();
    assert.strictEqual(elements["task-bulk-edit-deadline"].value, "");
    assert.strictEqual(elements["task-bulk-edit-deadline"].placeholder, "Delete");
    assert.strictEqual(elements["task-bulk-edit-deadline-clear"].classList.contains("hidden"), false);

    elements["task-bulk-edit-start-from"].value = "2026-04-15";
    elements["task-bulk-edit-start-from"].trigger("change");
    elements["task-bulk-edit-start-from-clear"].click();
    assert.strictEqual(elements["task-bulk-edit-start-from"].value, "");
    assert.strictEqual(elements["task-bulk-edit-start-from"].placeholder, "Delete");
    assert.strictEqual(elements["task-bulk-edit-start-from-clear"].classList.contains("hidden"), false);

    elements["task-bulk-edit-cancel"].click();
  });

  it("moves focus into bulk edit and restores the trigger on close", () => {
    const selectedCard = new FakeElement();
    const trigger = domRefs.taskSelectionEditBtn;
    selectedCard.dataset.taskId = "task-keyboard";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("task-keyboard", { triggerElement: trigger });

    assert.strictEqual(elements["task-bulk-edit-banner"].focusCalls, 1);
    assert.strictEqual(trigger.getAttribute("aria-expanded"), "true");

    closeBulkEditBanner({ restoreFocus: true });

    assert.strictEqual(trigger.focusCalls, 1);
    assert.strictEqual(trigger.getAttribute("aria-expanded"), "false");
  });

  it("clears selected tasks after a successful apply close", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-applied";
    selectedCard.classList.add(TASK_SELECTED_CLASS);
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.taskSelectionIds = new Set(["task-applied"]);

    openBulkEditBanner("task-applied");
    closeBulkEditBannerAfterApply();

    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), true);
    assert.strictEqual(state.bulkEditActive, false);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(selectedCard.classList.contains(TASK_SELECTED_CLASS), false);
  });

  it("refreshes bulk edit selection from task-list events and closes when it empties", () => {
    const firstCard = new FakeElement();
    const secondCard = new FakeElement();
    firstCard.dataset.taskId = "task-a";
    secondCard.dataset.taskId = "task-b";
    elements["task-list"].selectedCards = [firstCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("");
    assert.deepStrictEqual(state.bulkEditSelectionIds, ["task-a"]);

    elements["task-list"].selectedCards = [secondCard];
    elements["task-list"].trigger("click");
    assert.deepStrictEqual(state.bulkEditSelectionIds, ["task-b"]);
    assert.strictEqual(elements["task-bulk-edit-count"].textContent, "1 selected");

    elements["task-list"].selectedCards = [];
    elements["task-list"].trigger("keyup");
    assert.deepStrictEqual(state.bulkEditSelectionIds, []);
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), true);
  });

  it("falls back to the original task during selection refresh when no cards remain selected", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-fallback-refresh";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("task-fallback-refresh");
    elements["task-list"].selectedCards = [];
    elements["task-list"].trigger("click");

    assert.deepStrictEqual(state.bulkEditSelectionIds, ["task-fallback-refresh"]);
    assert.strictEqual(elements["task-bulk-edit-count"].textContent, "1 selected");
    elements["task-bulk-edit-cancel"].click();
  });

  it("closes bulk edit on pagehide", () => {
    const windowListeners = {};
    global.window = {
      addEventListener: (type, handler) => {
        windowListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (windowListeners[type] === handler) {
          delete windowListeners[type];
        }
      }
    };
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-pagehide";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("task-pagehide");
    assert.strictEqual(typeof windowListeners.pagehide, "function");

    windowListeners.pagehide();

    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), true);
  });

  it("closes bulk edit and clears selected tasks on outside pointerdown", () => {
    const documentListeners = {};
    global.document = {
      activeElement: null,
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => new FakeElement(),
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    const selectedCard = new FakeElement();
    const outsideTarget = new FakeElement();
    selectedCard.dataset.taskId = "task-outside-close";
    selectedCard.classList.add(TASK_SELECTED_CLASS);
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.taskSelectionIds = new Set(["task-outside-close"]);

    openBulkEditBanner("task-outside-close");
    assert.strictEqual(typeof documentListeners.pointerdown, "function");

    documentListeners.pointerdown({ target: outsideTarget });

    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), true);
    assert.strictEqual(state.bulkEditActive, false);
    assert.deepStrictEqual([...state.taskSelectionIds], []);
    assert.strictEqual(documentListeners.pointerdown, undefined);
  });

  it("keeps bulk edit open on inside pointerdown", () => {
    const documentListeners = {};
    global.document = {
      activeElement: null,
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => new FakeElement(),
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    const selectedCard = new FakeElement();
    const insideTarget = new FakeElement();
    selectedCard.dataset.taskId = "task-inside-close";
    selectedCard.classList.add(TASK_SELECTED_CLASS);
    elements["task-bulk-edit-banner"].appendChild(insideTarget);
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.taskSelectionIds = new Set(["task-inside-close"]);

    openBulkEditBanner("task-inside-close");
    documentListeners.pointerdown({ target: insideTarget });

    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    assert.strictEqual(state.bulkEditActive, true);
    elements["task-bulk-edit-cancel"].click();
  });

  it("keeps bulk edit open while choosing a bulk edit date", () => {
    const documentListeners = {};
    global.document = {
      activeElement: null,
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => new FakeElement(),
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    const selectedCard = new FakeElement();
    const datePickerTarget = new FakeElement();
    selectedCard.dataset.taskId = "task-date-picker";
    selectedCard.classList.add(TASK_SELECTED_CLASS);
    elements["date-picker-modal"].appendChild(datePickerTarget);
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.taskSelectionIds = new Set(["task-date-picker"]);

    openBulkEditBanner("task-date-picker");
    documentListeners.pointerdown({ target: datePickerTarget });

    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    assert.strictEqual(state.bulkEditActive, true);
    assert.deepStrictEqual([...state.taskSelectionIds], ["task-date-picker"]);
    elements["task-bulk-edit-cancel"].click();
  });

  it("keeps bulk edit open while changing bulk edit reminder and timemap modals", () => {
    const documentListeners = {};
    global.document = {
      activeElement: null,
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => new FakeElement(),
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    const selectedCard = new FakeElement();
    const reminderTarget = new FakeElement();
    const timeMapTarget = new FakeElement();
    selectedCard.dataset.taskId = "task-modal-edit";
    selectedCard.classList.add(TASK_SELECTED_CLASS);
    elements["task-reminder-modal"].appendChild(reminderTarget);
    elements["task-timemap-override-modal"].appendChild(timeMapTarget);
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.taskSelectionIds = new Set(["task-modal-edit"]);

    openBulkEditBanner("task-modal-edit");
    documentListeners.pointerdown({ target: reminderTarget });
    documentListeners.pointerdown({ target: timeMapTarget });

    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    assert.strictEqual(state.bulkEditActive, true);
    assert.deepStrictEqual([...state.taskSelectionIds], ["task-modal-edit"]);
    elements["task-bulk-edit-cancel"].click();
  });

  it("keeps bulk edit open when dragging from a selected task", () => {
    const documentListeners = {};
    global.document = {
      activeElement: null,
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => new FakeElement(),
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-drag-close";
    selectedCard.setAttribute("data-test-skedpal", "task-card");
    selectedCard.classList.add(TASK_SELECTED_CLASS);
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.taskSelectionIds = new Set(["task-drag-close"]);

    openBulkEditBanner("task-drag-close");
    documentListeners.pointerdown({ target: selectedCard });

    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    assert.strictEqual(state.bulkEditActive, true);
    assert.deepStrictEqual([...state.taskSelectionIds], ["task-drag-close"]);
    elements["task-bulk-edit-cancel"].click();
  });

  it("keeps bulk edit open when modifier-selecting an unselected task", () => {
    const documentListeners = {};
    global.document = {
      activeElement: null,
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => new FakeElement(),
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    const selectedCard = new FakeElement();
    const unselectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-selected";
    selectedCard.setAttribute("data-test-skedpal", "task-card");
    selectedCard.classList.add(TASK_SELECTED_CLASS);
    unselectedCard.dataset.taskId = "task-unselected";
    unselectedCard.setAttribute("data-test-skedpal", "task-card");
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.taskSelectionIds = new Set(["task-selected"]);

    openBulkEditBanner("task-selected");
    documentListeners.pointerdown({ target: unselectedCard, shiftKey: true });

    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    assert.strictEqual(state.bulkEditActive, true);
    assert.deepStrictEqual([...state.taskSelectionIds], ["task-selected"]);
    elements["task-bulk-edit-cancel"].click();
  });

  it("falls back to the clicked task when nothing is selected", () => {
    elements["task-list"].selectedCards = [];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.sortableInstances = [];
    openBulkEditBanner("task-fallback");
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    assert.strictEqual(elements["task-bulk-edit-count"].textContent, "1 selected");
    elements["task-bulk-edit-cancel"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), true);
  });

  it("validates bulk edit inputs before applying", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-5";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    openBulkEditBanner("task-5");

    elements["task-bulk-edit-priority"].value = "6";
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);

    elements["task-bulk-edit-priority"].value = "abc";
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);

    elements["task-bulk-edit-priority"].value = "0";
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);

    elements["task-bulk-edit-priority"].value = "";
    elements["task-bulk-edit-duration"].value = "20";
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);

    elements["task-bulk-edit-duration"].value = "";
    elements["task-bulk-edit-deadline"].value = "2026-13-40";
    elements["task-bulk-edit-deadline"].trigger("input");
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);

    elements["task-bulk-edit-deadline"].value = "";
    elements["task-bulk-edit-duration"].value = "abc";
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);

    elements["task-bulk-edit-duration"].value = "";
    elements["task-bulk-edit-min-block"].value = "abc";
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);

    elements["task-bulk-edit-cancel"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), true);
  });

  it("blocks invalid date ranges", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-11";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    openBulkEditBanner("task-11");

    elements["task-bulk-edit-start-from"].value = "2026-01-10";
    elements["task-bulk-edit-start-from"].trigger("input");
    elements["task-bulk-edit-deadline"].value = "2026-01-01";
    elements["task-bulk-edit-deadline"].trigger("input");
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    elements["task-bulk-edit-cancel"].click();
  });

  it("closes when no target ids are available", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-13";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    openBulkEditBanner("");
    elements["task-list"].selectedCards = [];
    domRefs.taskList.querySelectorAll = () => [];
    state.bulkEditSelectionIds = null;
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), true);
  });

  it("keeps selected ids when both selection and fallback exist", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-17";
    elements["task-list"].selectedCards = [selectedCard];
    domRefs.taskList.querySelectorAll = () => [selectedCard];
    state.taskSelectionIds = new Set(["task-17"]);
    elements["task-bulk-edit-banner"].classList.add("hidden");
    openBulkEditBanner("fallback-17");
    assert.deepStrictEqual(state.bulkEditSelectionIds, ["task-17"]);
    elements["task-bulk-edit-cancel"].click();
    assert.deepStrictEqual([...state.taskSelectionIds], []);
  });

  it("uses explicit selection ids and handles no-change apply", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-12";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.tasksCache = [
      { id: "task-12", priority: 2, durationMin: 30, minBlockMin: 30, timeMapIds: [] }
    ];
    openBulkEditBanner("task-12");

    state.bulkEditSelectionIds = ["task-12"];
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    elements["task-bulk-edit-cancel"].click();
  });

  it("reuses existing cleanup before reopening", () => {
    let cleaned = false;
    state.bulkEditCleanup = () => {
      cleaned = true;
    };
    elements["task-list"].selectedCards = [];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    openBulkEditBanner("task-cleanup");
    assert.strictEqual(cleaned, true);
    elements["task-bulk-edit-cancel"].click();
  });

  it("validates and skips unchanged values with valid inputs", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-18";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.tasksCache = [
      { id: "task-18", priority: 3, durationMin: 30, minBlockMin: 30, timeMapIds: [] }
    ];
    openBulkEditBanner("task-18");

    elements["task-bulk-edit-priority"].value = "3";
    elements["task-bulk-edit-duration"].value = "30";
    elements["task-bulk-edit-min-block"].value = "30";
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    elements["task-bulk-edit-cancel"].click();
  });

  it("returns early when banner nodes are missing", () => {
    const originalBanner = domRefs.taskBulkEditBanner;
    domRefs.taskBulkEditBanner = null;
    openBulkEditBanner("task-missing");
    domRefs.taskBulkEditBanner = originalBanner;
  });

  it("skips timemap updates when unchanged", () => {
    const task = {
      id: "task-6",
      priority: 3,
      deadline: null,
      startFrom: null,
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: ["tm-1"]
    };
    const values = {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined,
      durationMin: undefined,
      minBlockMin: undefined,
      timeMapMode: "replace",
      timeMapIds: ["tm-1"]
    };
    const { updates, changed } = buildBulkEditUpdates([task], ["task-6"], values);
    assert.strictEqual(changed, false);
    assert.strictEqual(updates.length, 0);
  });

  it("leaves sortable instances enabled while bulk edit is open", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-7";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.sortableInstances = [{ disabled: false }];
    openBulkEditBanner("task-7");
    assert.strictEqual(state.sortableInstances[0].disabled, false);
    elements["task-bulk-edit-cancel"].click();
    assert.strictEqual(state.sortableInstances[0].disabled, false);
  });

  it("skips null sortable instances", () => {
    elements["task-list"].selectedCards = [];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.sortableInstances = [null];
    openBulkEditBanner("task-null");
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    elements["task-bulk-edit-cancel"].click();
  });

  it("handles timemap replace with existing selection", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-8";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.tasksCache = [
      { id: "task-8", timeMapIds: ["tm-1"], priority: 3, durationMin: 30, minBlockMin: 30 }
    ];
    const checkedInput = { checked: true, value: "tm-1" };
    elements["task-bulk-edit-timemap-options"].querySelectorAll = () => [checkedInput];
    openBulkEditBanner("task-8");
    elements["task-bulk-edit-timemap-mode"].value = "replace";
    elements["task-bulk-edit-timemap-mode"].trigger("change");
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    elements["task-bulk-edit-cancel"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), true);
  });

  it("defaults to keep when timemap mode is empty", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-15";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    openBulkEditBanner("task-15");
    elements["task-bulk-edit-timemap-mode"].value = "";
    elements["task-bulk-edit-timemap-mode"].trigger("change");
    elements["task-bulk-edit-cancel"].click();
  });

  it("renders bulk edit zone options from settings", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-zone-options";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.settingsCache = {
      ...state.settingsCache,
      zones: [{ id: "zone-focus", name: "Focus", maxHoursPerDay: 2 }]
    };

    openBulkEditBanner("task-zone-options");

    assert.deepStrictEqual(
      elements["task-bulk-edit-zone"].children.map((option) => option.textContent),
      ["Keep", "No zone", "Focus"]
    );
    assert.strictEqual(elements["task-bulk-edit-zone"].value, "");
    elements["task-bulk-edit-cancel"].click();
  });

  it("renders bulk edit task batch options from settings and assigned tasks", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-batch-options";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.settingsCache = {
      ...state.settingsCache,
      taskBatches: [{ id: "saved-batch", name: "Saved batch" }]
    };
    state.tasksCache = [
      { id: "task-assigned", scheduleGroupId: "assigned-batch", scheduleGroupName: "Assigned batch" }
    ];

    openBulkEditBanner("task-batch-options");

    assert.deepStrictEqual(
      elements["task-bulk-edit-task-batch"].children.map((option) => option.textContent),
      ["Keep", "No task batch", "Assigned batch", "Saved batch"]
    );
    assert.strictEqual(elements["task-bulk-edit-task-batch"].value, "");
    elements["task-bulk-edit-cancel"].click();
  });

  it("focuses the task batch field from bulk edit", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-batch-focus";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");

    openBulkEditBanner("task-batch-focus", { focusField: "taskBatch" });

    assert.strictEqual(elements["task-bulk-edit-task-batch"].focusCalls, 1);
    elements["task-bulk-edit-cancel"].click();
  });

  it("handles missing count nodes", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-16";
    elements["task-list"].selectedCards = [selectedCard];
    const originalCount = domRefs.taskBulkEditCount;
    domRefs.taskBulkEditCount = null;
    openBulkEditBanner("task-16");
    domRefs.taskBulkEditCount = originalCount;
  });

  it("handles missing timemap mode controls", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-14";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    const originalMode = domRefs.taskBulkEditTimeMapMode;
    domRefs.taskBulkEditTimeMapMode = null;
    openBulkEditBanner("task-14");
    domRefs.taskBulkEditTimeMapMode = originalMode;
    elements["task-bulk-edit-cancel"].click();
  });

  it("handles missing timemap options", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-19";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    const originalOptions = domRefs.taskBulkEditTimeMapOptions;
    domRefs.taskBulkEditTimeMapOptions = null;
    openBulkEditBanner("task-19");
    domRefs.taskBulkEditTimeMapOptions = originalOptions;
    elements["task-bulk-edit-cancel"].click();
  });

  it("applies with an empty timemap mode value", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-20";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-banner"].classList.add("hidden");
    state.tasksCache = [
      { id: "task-20", priority: 3, durationMin: 30, minBlockMin: 30, timeMapIds: [] }
    ];
    openBulkEditBanner("task-20");
    elements["task-bulk-edit-timemap-mode"].value = "";
    elements["task-bulk-edit-apply"].click();
    assert.strictEqual(elements["task-bulk-edit-banner"].classList.contains("hidden"), false);
    elements["task-bulk-edit-cancel"].click();
  });
  it("keeps timemap options visible without the replace gate", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-9";
    elements["task-list"].selectedCards = [selectedCard];
    const wrap = new FakeElement();
    elements["task-bulk-edit-timemap-options"].closestResult = {
      '[data-test-skedpal="task-bulk-edit-timemap-wrap"]': wrap
    };
    wrap.classList.remove("hidden");
    elements["task-bulk-edit-timemap-mode"].value = "keep";
    openBulkEditBanner("task-9");
    assert.strictEqual(wrap.classList.contains("hidden"), false);
    elements["task-bulk-edit-timemap-mode"].value = "replace";
    elements["task-bulk-edit-timemap-mode"].trigger("change");
    assert.strictEqual(wrap.classList.contains("hidden"), false);
    elements["task-bulk-edit-cancel"].click();
  });

  it("handles timemap mode change without a wrap element", () => {
    const selectedCard = new FakeElement();
    selectedCard.dataset.taskId = "task-10";
    elements["task-list"].selectedCards = [selectedCard];
    elements["task-bulk-edit-timemap-options"].closestResult = {};
    elements["task-bulk-edit-timemap-mode"].value = "replace";
    openBulkEditBanner("task-10");
    elements["task-bulk-edit-timemap-mode"].trigger("change");
    elements["task-bulk-edit-cancel"].click();
  });
});
