import "fake-indexeddb/auto";
import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";
import { setTestCrypto } from "./test-crypto.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this._innerHTML = "";
    this.style = {};
    this.value = "";
    this.disabled = false;
    this.checked = false;
    this._handlers = {};
    this._classSet = new Set();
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

  get innerHTML() {
    return this._innerHTML;
  }

  set innerHTML(value) {
    this._innerHTML = String(value);
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {
      delete this._handlers[type];
    }
  }

  dispatchEvent() {
    return true;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  getAttribute(name) {
    return this.attributes[name];
  }
}

const elementIds = [
  "task-id",
  "task-title",
  "task-duration",
  "task-priority",
  "task-section",
  "task-subsection",
  "task-deadline",
  "task-start-from",
  "task-link",
  "task-min-block",
  "task-parent-id",
  "task-zone",
  "task-template-select",
  "task-streak-enabled",
  "task-suppress-missed-repeat-notifications"
];

const elementMap = new Map(elementIds.map((id) => [id, new FakeElement("input")]));
elementMap.set("task-section", new FakeElement("select"));
elementMap.set("task-subsection", new FakeElement("select"));
elementMap.set("task-priority", new FakeElement("select"));
elementMap.set("task-zone", new FakeElement("select"));
elementMap.set("task-template-select", new FakeElement("select"));

const windowListeners = new Map();

function resetElements() {
  for (const element of elementMap.values()) {
    element.children = [];
    element.dataset = {};
    element.attributes = {};
    element.className = "";
    element.textContent = "";
    element.innerHTML = "";
    element.style = {};
    element.value = "";
    element.disabled = false;
    element.checked = false;
    element._handlers = {};
    element._classSet = new Set();
  }
}

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: (id) => elementMap.get(id) || null,
    addEventListener: () => {},
    removeEventListener: () => {},
    body: new FakeElement("body")
  };
  global.window = {
    location: { href: "https://example.com/?view=tasks" },
    addEventListener: (type, handler) => {
      windowListeners.set(type, handler);
    },
    removeEventListener: (type, handler) => {
      if (windowListeners.get(type) === handler) {
        windowListeners.delete(type);
      }
    },
    dispatchEvent: () => true,
    scrollTo: () => {}
  };
  global.history = {
    replaceState: () => {},
    pushState: () => {}
  };
  global.requestAnimationFrame = (callback) => callback();
  global.confirm = () => true;
  global.alert = () => {};
  global.prompt = () => "";
  global.CustomEvent = class CustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };
  const cryptoStub = {
    randomUUID: () => "task-test-id"
  };
  setTestCrypto(cryptoStub);
  global.chrome = {
    runtime: {
      lastError: null,
      sendMessage: (_message, callback) => callback({ ok: true })
    }
  };
}

installDomStubs();
const { state } = await import("../src/ui/state/page-state.js");
const { getSettings } = await import("../src/data/db.js");
const { domRefs } = await import("../src/ui/constants.js");
const { repeatStore } = await import("../src/ui/repeat.js");
const {
  buildTemplateFormValues,
  buildSubtaskFormValues,
  validateAvailabilityRules,
  validateTaskForm
} = await import("../src/ui/tasks/task-form-helpers.js");
const { getTaskFormValues } = await import("../src/ui/tasks/task-form-values.js");
const {
  buildDescendantTaskUpdates,
  buildParsedTaskFormValues,
  buildRescheduleStatusMessage,
  buildTaskActionPayload,
  resolveParsedTaskReminders
} = await import("../src/ui/tasks/task-action-state.js");
const { mergeReminderEntries } = await import("../src/ui/tasks/task-reminders-helpers.js");
const {
  TASK_CACHE_UPDATED_EVENT,
  TASK_DEADLINE_NOTIFICATION_SOURCE,
  SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS
} = await import("../src/ui/constants.js");
const { formatLocalDateInputValue } = await import("../src/ui/title-date-utils.js");
const { getScheduledEvents } = await import("../src/ui/calendar-helpers.js");

const repeatSelect = new FakeElement("select");
const subtaskScheduleSelect = new FakeElement("select");
const subtaskScheduleWrap = new FakeElement("div");
const deadlineInput = new FakeElement("input");
const startFromInput = new FakeElement("input");
const linkInput = new FakeElement("input");
const minBlockInput = new FakeElement("input");
const parentIdInput = new FakeElement("input");
const taskGuestsInput = new FakeElement("input");
const sectionSelect = elementMap.get("task-section");
const subsectionSelect = elementMap.get("task-subsection");
const templateSelect = elementMap.get("task-template-select");
const streakEnabledInput = elementMap.get("task-streak-enabled");
const suppressMissedRepeatNotificationsInput = elementMap.get("task-suppress-missed-repeat-notifications");
const timeMapOptions = new FakeElement("div");
const scheduleStatus = new FakeElement("div");
const scheduleSummary = new FakeElement("div");
const taskTitleInput = elementMap.get("task-title");
const rescheduleButtons = [new FakeElement("button"), new FakeElement("button")];

domRefs.taskTimeMapOptions = timeMapOptions;
domRefs.taskDeadlineInput = deadlineInput;
domRefs.taskStartFromInput = startFromInput;
domRefs.taskLinkInput = linkInput;
domRefs.taskMinBlockInput = minBlockInput;
domRefs.taskParentIdInput = parentIdInput;
domRefs.taskGuestsInput = taskGuestsInput;
domRefs.taskSectionSelect = sectionSelect;
domRefs.taskSubsectionSelect = subsectionSelect;
domRefs.taskSubtaskScheduleSelect = subtaskScheduleSelect;
domRefs.taskSubtaskScheduleWrap = subtaskScheduleWrap;
domRefs.taskRepeatSelect = repeatSelect;
domRefs.taskStreakEnabledInput = streakEnabledInput;
domRefs.taskSuppressMissedRepeatNotificationsInput = suppressMissedRepeatNotificationsInput;
domRefs.taskTemplateSelect = templateSelect;
domRefs.scheduleStatus = scheduleStatus;
domRefs.rescheduleButtons = rescheduleButtons;
domRefs.scheduleSummary = scheduleSummary;
domRefs.taskTitleInput = taskTitleInput;
domRefs.taskDurationInput = elementMap.get("task-duration");
domRefs.taskPriorityInput = elementMap.get("task-priority");
domRefs.taskLinkClearBtn = new FakeElement("button");
domRefs.taskSectionField = new FakeElement("div");
domRefs.taskSubsectionField = new FakeElement("div");
domRefs.taskModalEyebrow = new FakeElement("div");
domRefs.taskModalTitle = new FakeElement("div");
domRefs.taskModalSubtitle = new FakeElement("div");
domRefs.taskModalSubmit = new FakeElement("button");
domRefs.taskTitleHelper = new FakeElement("div");
domRefs.taskTitleConversionPreview = new FakeElement("div");
domRefs.taskNotesEditor = new FakeElement("div");
domRefs.taskNotesInput = new FakeElement("textarea");
domRefs.taskToggle = new FakeElement("button");
domRefs.taskFormWrap = new FakeElement("div");

const actions = await import("../src/ui/tasks/tasks-actions.js");
const { handleRepeatOccurrenceMove } = await import("../src/ui/tasks/repeat-occurrence-move.js");
const {
  cleanupScheduleSummaryInteractions,
  focusScheduleSummaryTask,
  setupScheduleSummaryInteractions
} = await import("../src/ui/tasks/schedule-summary-interactions.js");
const {
  maybeNotifyNeedsSchedulingTasks
} = await import("../src/ui/tasks/schedule-summary-notification.js");
const {
  applyTaskTemplateToSubsection,
  cleanupTasksUpdatedListener,
  duplicateTaskWithChildren,
  handleRepeatOccurrenceComplete,
  handleRepeatOccurrenceRemove,
  handleReschedule,
  handleTaskSubmit,
  initTasksUpdatedListener,
  loadTasks,
  updateScheduleSummary
} = actions;

describe("task form helpers", () => {
  beforeEach(() => {
    state.tasksTimeMapsCache = [];
  });

  it("builds template form values with defaults", () => {
    const values = buildTemplateFormValues(null);

    assert.strictEqual(values.title, "");
    assert.strictEqual(values.link, "");
    assert.strictEqual(values.durationMin, 30);
    assert.strictEqual(values.minBlockMin, 15);
    assert.strictEqual(values.priority, 3);
    assert.strictEqual(values.streakEnabled, false);
    assert.strictEqual(values.suppressMissedRepeatNotifications, false);
    assert.deepStrictEqual(values.repeat, { type: "none" });
  });

  it("does not inherit parent links when adding subtasks", () => {
    const parentTask = {
      id: "p1",
      title: "Parent task",
      link: "https://example.com",
      durationMin: 30,
      minBlockMin: 30,
      priority: 2,
      section: "",
      subsection: "",
      timeMapIds: ["tm-1"]
    };

    const values = buildSubtaskFormValues(parentTask);

    assert.strictEqual(values.title, "");
    assert.strictEqual(values.link, "");
    assert.strictEqual(values.streakEnabled, false);
    assert.strictEqual(values.suppressMissedRepeatNotifications, false);
  });

  it("copies availability rules into subtask form values", () => {
    const parentTask = {
      id: "p2",
      durationMin: 30,
      minBlockMin: 15,
      priority: 3,
      deadline: "",
      startFrom: "",
      availabilityRules: [{ days: [0, 6], startTime: "09:00", endTime: "18:00" }]
    };

    const values = buildSubtaskFormValues(parentTask);

    assert.deepStrictEqual(values.availabilityRules, [
      { days: [0, 6], startTime: "09:00", endTime: "18:00" }
    ]);
    assert.notStrictEqual(values.availabilityRules, parentTask.availabilityRules);
  });

  it("validates required subsection, title, duration, timemaps, and dates", () => {
    assert.strictEqual(validateTaskForm({
      title: "Task",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      subsection: "",
      startFrom: "",
      deadline: ""
    }), "Select a subsection.");

    assert.strictEqual(validateTaskForm({
      title: "",
      durationMin: 0,
      timeMapIds: ["tm-1"],
      subsection: "sub-1",
      startFrom: "",
      deadline: ""
    }), "Title and duration are required.");

    assert.strictEqual(validateTaskForm({
      title: "Task",
      durationMin: 10,
      minBlockMin: 10,
      timeMapIds: ["tm-1"],
      subsection: "sub-1",
      startFrom: "",
      deadline: ""
    }), "Duration must be at least 15 minutes and in 15 minute steps.");

    assert.strictEqual(validateTaskForm({
      title: "Task",
      durationMin: 15,
      minBlockMin: 45,
      timeMapIds: ["tm-1"],
      subsection: "sub-1",
      startFrom: "",
      deadline: ""
    }), "Min block cannot be more than duration.");

    assert.strictEqual(validateTaskForm({
      title: "Task",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: [],
      subsection: "sub-1",
      startFrom: "",
      deadline: ""
    }), "Select at least one TimeMap.");

    assert.strictEqual(validateTaskForm({
      title: "Task",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      subsection: "sub-1",
      startFrom: "2026-01-10",
      deadline: "2026-01-09"
    }), "Start from cannot be after deadline.");

    assert.strictEqual(validateTaskForm({
      title: "Task",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      subsection: "sub-1",
      startFrom: "",
      deadline: "",
      availabilityRules: [{ days: [6], startTime: "18:00", endTime: "09:00" }]
    }), "Availability start time must be before end time.");

    assert.strictEqual(validateTaskForm({
      title: "Task",
      durationMin: 30,
      timeMapIds: ["tm-1"],
      subsection: "sub-1",
      startFrom: "",
      deadline: "",
      guestEmails: ["bad-email"]
    }), "Enter a valid guest email.");

    assert.strictEqual(validateAvailabilityRules([
      { days: [], startTime: "09:00", endTime: "17:00" }
    ]), "Select at least one availability day.");
  });
});

describe("task action state", () => {
  it("builds parsed task values and repeat selections from title parsing", () => {
    const deadline = new Date(2026, 4, 4, 0, 0, 0).toISOString();
    const startFrom = new Date(2026, 4, 2, 0, 0, 0).toISOString();
    const parsed = buildParsedTaskFormValues(
      {
        title: "Review spec tomorrow",
        deadline: "",
        startFrom: ""
      },
      {
        title: "Review spec",
        deadline,
        startFrom,
        repeat: { type: "custom", unit: "week" }
      },
      formatLocalDateInputValue
    );

    assert.deepStrictEqual(parsed, {
      values: {
        title: "Review spec",
        deadline: "2026-05-04",
        startFrom: "2026-05-02"
      },
      repeatSelection: { type: "custom", unit: "week" }
    });

    assert.deepStrictEqual(
      buildParsedTaskFormValues(
        { title: "Unchanged", deadline: "", startFrom: "" },
        { title: "Unchanged" },
        () => ""
      ),
      {
        values: { title: "Unchanged", deadline: "", startFrom: "" },
        repeatSelection: null
      }
    );
  });

  it("preserves parsed task values with explicit times", () => {
    const deadline = new Date(2026, 4, 8, 15, 30, 0).toISOString();
    const startFrom = new Date(2026, 4, 2, 17, 0, 0).toISOString();
    const parsed = buildParsedTaskFormValues(
      { title: "Timed task", deadline: "", startFrom: "" },
      { title: "Timed task", deadline, startFrom },
      formatLocalDateInputValue
    );

    assert.strictEqual(parsed.values.deadline, deadline);
    assert.strictEqual(parsed.values.startFrom, startFrom);
  });

  it("saves and clears calendar patterns without rescheduling the task", () => {
    const existingTask = {
      id: "task-1",
      title: "Office",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: [],
      calendarPattern: "important",
      scheduleStatus: "scheduled",
      scheduledInstances: [{ start: "2026-05-04T16:30:00Z", end: "2026-05-04T17:00:00Z" }]
    };
    const { calendarPattern, ...values } = existingTask;
    const buildPayload = (formValues, priorTask = existingTask) => buildTaskActionPayload({
      values: formValues,
      existingTask: priorTask,
      subsectionCalendarPattern: "church",
      parseLocalDateInput: () => null,
      resolveRepeatAnchor: () => null
    });

    const patterned = buildPayload({ ...values, calendarPattern: "travelling" });
    assert.strictEqual(patterned.calendarPattern, "travelling");
    assert.deepStrictEqual(patterned.scheduledInstances, existingTask.scheduledInstances);
    assert.strictEqual(buildPayload(values).calendarPattern, calendarPattern);
    assert.strictEqual(buildPayload(values, null).calendarPattern, "church");
    assert.strictEqual(buildPayload({ ...values, calendarPattern: "" }, null).calendarPattern, "church");
    assert.strictEqual(buildPayload({ ...values, calendarPattern: "" }).calendarPattern, "");
    assert.strictEqual(buildPayload({ ...values, calendarPattern: "toString" }).calendarPattern, "");
  });

  it("keeps the streak pin when editing a task", () => {
    const existingTask = { id: "task-1", streakEnabled: true, streakPinned: true };
    const payload = buildTaskActionPayload({
      values: { id: existingTask.id, title: "Edited routine", streakEnabled: true },
      existingTask,
      repeatSelection: { type: "custom", unit: "day" },
      parseLocalDateInput: () => null,
      resolveRepeatAnchor: () => null
    });
    assert.strictEqual(payload.title, "Edited routine");
    assert.strictEqual(payload.streakPinned, true);
  });

  it("saves and clears open-all-links without rescheduling the task", () => {
    const existingTask = {
      id: "task-links",
      title: "Review MRs",
      durationMin: 30,
      minBlockMin: 30,
      timeMapIds: [],
      link: "https://first.example\nhttps://second.example",
      scheduleStatus: "scheduled",
      scheduledInstances: [{ start: "2026-05-04T16:30:00Z", end: "2026-05-04T17:00:00Z" }]
    };
    const save = (task, openAllLinks) => buildTaskActionPayload({
      values: { ...task, openAllLinks },
      existingTask: task,
      parseLocalDateInput: () => null,
      resolveRepeatAnchor: () => null
    });

    const enabled = save(existingTask);
    assert.strictEqual(enabled.openAllLinks, true);
    assert.deepStrictEqual(enabled.scheduledInstances, existingTask.scheduledInstances);
    assert.strictEqual(save(enabled).openAllLinks, true);
    const disabled = save(enabled, false);
    assert.strictEqual(disabled.openAllLinks, false);
    assert.strictEqual(save(disabled).openAllLinks, false);
  });

  it("defaults checklist title visibility on and preserves a saved opt-out in the task form", () => {
    const save = (existingTask) => buildTaskActionPayload({
      values: { id: "checklist-form", title: "Prep", durationMin: 30, notes: "[ ] Milk" },
      existingTask,
      parseLocalDateInput: () => null,
      resolveRepeatAnchor: () => null
    });

    assert.strictEqual(save().checklistTitleEnabled, true);
    const disabled = save({ id: "checklist-form", checklistTitleEnabled: false, checklistTitleOptOut: true });
    assert.strictEqual(disabled.checklistTitleEnabled, false);
    assert.strictEqual(disabled.checklistTitleOptOut, true);
  });

  it("builds task payloads with notes reminders time maps and schedule resets", () => {
    const payload = buildTaskActionPayload({
      values: {
        id: "task-1",
        title: "Updated",
        durationMin: 60,
        minBlockMin: 30,
        priority: 5,
        deadline: "2026-05-04",
        startFrom: "2026-05-02",
        guestEmails: ["Guest@example.com"],
        parentId: "",
        link: "https://example.com",
        notes: "Fresh notes",
        timeMapIds: ["tm-2"],
        availabilityRules: [{ days: [0, 6], startTime: "09:00", endTime: "18:00" }],
        section: "s1",
        subsection: "sub-1",
        scheduleGroupId: "group-1",
        scheduleGroupName: "Parents errands",
        scheduleGroupMode: "same-day",
        streakEnabled: true,
        suppressMissedRepeatNotifications: true
      },
      existingTask: {
        id: "task-1",
        checklistTitleEnabled: true,
        checklistNotesByOccurrence: { "2026-04-01": "[x] Milk" },
        hasActiveRepeatChecklist: true,
        createdAt: "2026-04-01T08:00:00.000Z",
        imageIds: ["img-existing"],
        completed: true,
        completedAt: "2026-04-01T00:00:00.000Z",
        completedOccurrences: ["2026-04-01"],
        repeatAnchor: "old-anchor"
      },
      parentTask: null,
      order: 9,
      reminders: [{ id: "rem-1" }],
      repeatSelection: { type: "custom", unit: "week" },
      subtaskScheduleMode: "sequential",
      parseLocalDateInput: (value) => (value ? `${value}T00:00:00.000Z` : null),
      resolveRepeatAnchor: () => "anchor-1"
    });

    assert.strictEqual(payload.notes, "Fresh notes");
    assert.strictEqual(payload.checklistTitleEnabled, true);
    assert.deepStrictEqual(payload.checklistNotesByOccurrence, { "2026-04-01": "[x] Milk" });
    assert.strictEqual(payload.hasActiveRepeatChecklist, true);
    assert.deepStrictEqual(payload.timeMapIds, ["tm-2"]);
    assert.deepStrictEqual(payload.guestEmails, ["guest@example.com"]);
    assert.strictEqual(payload.scheduleGroupId, "group-1");
    assert.strictEqual(payload.scheduleGroupName, "Parents errands");
    assert.strictEqual(payload.scheduleGroupMode, "same-day");
    assert.deepStrictEqual(payload.availabilityRules, [
      { days: [0, 6], startTime: "09:00", endTime: "18:00" }
    ]);
    assert.deepStrictEqual(payload.reminders, [{ id: "rem-1" }]);
    assert.deepStrictEqual(payload.imageIds, ["img-existing"]);
    assert.strictEqual(payload.repeatAnchor, "anchor-1");
    assert.strictEqual(payload.repeat.unit, "week");
    assert.strictEqual(payload.scheduleStatus, "unscheduled");
    assert.strictEqual(payload.scheduledStart, null);
    assert.strictEqual(payload.scheduledEnd, null);
    assert.strictEqual(payload.completed, true);
    assert.strictEqual(payload.completedAt, "2026-04-01T00:00:00.000Z");
    assert.strictEqual(payload.createdAt, "2026-04-01T08:00:00.000Z");
    assert.strictEqual(payload.suppressMissedRepeatNotifications, true);

    const inheritedPayload = buildTaskActionPayload({
      values: {
        id: "task-2",
        title: "Inherited",
        durationMin: 30,
        minBlockMin: 15,
        priority: 2,
        deadline: "",
        startFrom: "",
        parentId: "",
        link: "",
        notes: "",
        timeMapIds: ["tm-3"],
        section: "s2",
        subsection: "sub-2",
        streakEnabled: true
      },
      existingTask: {
        id: "task-2",
        repeat: { type: "custom", unit: "day" }
      },
      parentTask: { id: "parent-2" },
      order: 3,
      reminders: null,
      repeatSelection: null,
      subtaskScheduleMode: "parallel",
      parseLocalDateInput: () => null,
      resolveRepeatAnchor: () => "anchor-2"
    });
    assert.strictEqual(inheritedPayload.subtaskParentId, "parent-2");
    assert.deepStrictEqual(inheritedPayload.reminders, []);
    assert.strictEqual(inheritedPayload.repeat.unit, "day");
    assert.strictEqual(inheritedPayload.streakEnabled, true);

    const noRepeatPayload = buildTaskActionPayload({
      values: {
        id: "task-3",
        title: "No repeat",
        durationMin: 15,
        minBlockMin: 15,
        priority: 1,
        deadline: "",
        startFrom: "",
        parentId: "",
        link: "",
        notes: "",
        timeMapIds: ["tm-4"],
        section: "s3",
        subsection: "sub-3",
        streakEnabled: true
      },
      existingTask: null,
      parentTask: null,
      order: 1,
      reminders: [],
      repeatSelection: null,
      subtaskScheduleMode: "parallel",
      parseLocalDateInput: () => null,
      resolveRepeatAnchor: () => "anchor-3",
      now: new Date("2026-04-20T12:00:00.000Z")
    });
    assert.strictEqual(noRepeatPayload.repeat, null);
    assert.strictEqual(noRepeatPayload.streakEnabled, true);
    assert.strictEqual(noRepeatPayload.createdAt, "2026-04-20T12:00:00.000Z");

    const inheritedParentPayload = buildTaskActionPayload({
      values: {
        id: "task-4",
        title: "Manual parent",
        durationMin: 30,
        minBlockMin: 15,
        priority: 2,
        deadline: "",
        startFrom: "",
        parentId: "manual-parent",
        link: "",
        notes: "",
        timeMapIds: ["tm-5"],
        section: "s4",
        subsection: "sub-4",
        streakEnabled: true
      },
      existingTask: {
        id: "task-4",
        reminders: [{ id: "existing-reminder" }]
      },
      parentTask: null,
      order: 2,
      reminders: undefined,
      repeatSelection: { type: "none" },
      subtaskScheduleMode: "parallel",
      parseLocalDateInput: () => null,
      resolveRepeatAnchor: () => "anchor-4"
    });
    assert.strictEqual(inheritedParentPayload.subtaskParentId, "manual-parent");
    assert.deepStrictEqual(inheritedParentPayload.reminders, [{ id: "existing-reminder" }]);
    assert.strictEqual(inheritedParentPayload.streakEnabled, false);
  });

  it("preserves task form calendar placement for neutral edits", () => {
    const existingTask = {
      id: "task-neutral",
      title: "Old title",
      durationMin: 30,
      minBlockMin: 15,
      priority: 3,
      deadline: "2026-05-08T00:00:00.000Z",
      startFrom: "2026-05-07T00:00:00.000Z",
      subtaskParentId: null,
      link: "",
      notes: "Old notes",
      timeMapIds: ["tm-1"],
      availabilityRules: [],
      timeMapOverrides: {},
      section: "s1",
      subsection: "sub-1",
      order: 4,
      subtaskScheduleMode: "parallel",
      repeat: { type: "none" },
      streakEnabled: false,
      reminders: [{ id: "old-reminder" }],
      scheduleStatus: "scheduled",
      scheduledStart: "2026-05-07T16:00:00.000Z",
      scheduledEnd: "2026-05-07T16:30:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [
        { start: "2026-05-07T16:00:00.000Z", end: "2026-05-07T16:30:00.000Z" }
      ]
    };

    const payload = buildTaskActionPayload({
      values: {
        id: "task-neutral",
        title: "New title",
        durationMin: 30,
        minBlockMin: 15,
        priority: 3,
        deadline: "2026-05-08",
        startFrom: "2026-05-07",
        parentId: "",
        link: "https://example.com",
        notes: "New notes",
        timeMapIds: ["tm-1"],
        availabilityRules: [],
        timeMapOverrides: {},
        section: "s1",
        subsection: "sub-1",
        streakEnabled: false
      },
      existingTask,
      parentTask: null,
      order: 4,
      reminders: [{ id: "new-reminder" }],
      repeatSelection: { type: "none" },
      subtaskScheduleMode: "parallel",
      parseLocalDateInput: (value) => (value ? `${value}T00:00:00.000Z` : null),
      resolveRepeatAnchor: () => null
    });

    assert.strictEqual(payload.title, "New title");
    assert.strictEqual(payload.link, "https://example.com");
    assert.strictEqual(payload.notes, "New notes");
    assert.deepStrictEqual(payload.reminders, [{ id: "new-reminder" }]);
    assert.strictEqual(payload.scheduleStatus, "scheduled");
    assert.strictEqual(payload.scheduledStart, existingTask.scheduledStart);
    assert.strictEqual(payload.scheduledEnd, existingTask.scheduledEnd);
    assert.strictEqual(payload.scheduledTimeMapId, existingTask.scheduledTimeMapId);
    assert.deepStrictEqual(payload.scheduledInstances, existingTask.scheduledInstances);
  });

  it("resolves reminder defaults and merges parsed reminder days", () => {
    const now = new Date("2026-04-20T08:00:00.000Z");
    const reminders = resolveParsedTaskReminders(
      null,
      { reminderDays: [2] },
      { section: "s1", subsection: "sub-1" },
      {
        now,
        mergeReminderEntries,
        getSubsectionTemplateReminderDays: () => [5]
      }
    );

    assert.strictEqual(reminders.length, 2);
    assert.ok(reminders.some((entry) => entry.days === 5 && entry.cadence === "repeat"));
    assert.ok(reminders.some((entry) => entry.days === 2 && entry.cadence === "once"));

    const existing = [{ id: "existing-rem", days: 3, remindAt: now.toISOString(), cadence: "once" }];
    const unchanged = resolveParsedTaskReminders(
      { reminders: existing },
      { reminderDays: [] },
      {},
      {
        now,
        mergeReminderEntries,
        getSubsectionTemplateReminderDays: () => []
      }
    );
    assert.deepStrictEqual(unchanged, existing);

    const defaultsOnly = resolveParsedTaskReminders(
      null,
      { reminderDays: [] },
      { section: "s1", subsection: "sub-1" },
      {
        now,
        mergeReminderEntries,
        getSubsectionTemplateReminderDays: () => [4]
      }
    );
    assert.strictEqual(defaultsOnly.length, 1);
    assert.strictEqual(defaultsOnly[0].days, 4);

    const mergedExisting = resolveParsedTaskReminders(
      { reminders: existing },
      { reminderDays: [6] },
      {},
      {
        now,
        mergeReminderEntries,
        getSubsectionTemplateReminderDays: () => []
      }
    );
    assert.ok(mergedExisting.some((entry) => entry.days === 6));

    assert.deepStrictEqual(
      resolveParsedTaskReminders(
        { reminders: existing },
        { reminderDays: "invalid" },
        {},
        {
          now,
          mergeReminderEntries,
          getSubsectionTemplateReminderDays: () => []
        }
      ),
      existing
    );

    const defaultResolverResult = resolveParsedTaskReminders(
      null,
      { reminderDays: [] },
      {},
      {
        now,
        mergeReminderEntries
      }
    );
    assert.deepStrictEqual(defaultResolverResult, []);
  });

  it("resolves deadline notification reminders from deadline form values", () => {
    const now = new Date("2026-04-20T08:00:00.000Z");
    const reminders = resolveParsedTaskReminders(
      {
        reminders: [
          {
            id: "deadline-old",
            days: 1,
            remindAt: "2026-05-01T00:00:00.000Z",
            source: TASK_DEADLINE_NOTIFICATION_SOURCE
          },
          {
            id: "keep",
            days: 2,
            remindAt: "2026-04-22T08:00:00.000Z"
          }
        ]
      },
      { reminderDays: [] },
      {
        deadline: "2026-05-04",
        deadlineNotification: {
          enabled: true,
          value: 10,
          unit: "minutes"
        }
      },
      {
        now,
        mergeReminderEntries,
        getSubsectionTemplateReminderDays: () => []
      }
    );
    const deadlineReminder = reminders.find(
      (entry) => entry.source === TASK_DEADLINE_NOTIFICATION_SOURCE
    );
    assert.ok(deadlineReminder);
    assert.strictEqual(reminders.some((entry) => entry.id === "deadline-old"), false);
    assert.strictEqual(reminders.some((entry) => entry.id === "keep"), true);
    assert.strictEqual(deadlineReminder.offsetValue, 10);
    assert.strictEqual(deadlineReminder.offsetUnit, "minutes");
    assert.strictEqual(
      deadlineReminder.remindAt,
      new Date(new Date(2026, 4, 4).getTime() - 10 * 60 * 1000).toISOString()
    );
  });

  it("removes deadline notification reminders when the form row is disabled", () => {
    const now = new Date("2026-04-20T08:00:00.000Z");
    const reminders = resolveParsedTaskReminders(
      {
        reminders: [
          {
            id: "deadline-old",
            days: 1,
            remindAt: "2026-05-01T00:00:00.000Z",
            source: TASK_DEADLINE_NOTIFICATION_SOURCE
          },
          {
            id: "keep",
            days: 2,
            remindAt: "2026-04-22T08:00:00.000Z"
          }
        ]
      },
      { reminderDays: [] },
      {
        deadline: "2026-05-04",
        deadlineNotification: {
          enabled: false,
          value: 10,
          unit: "minutes"
        }
      },
      {
        now,
        mergeReminderEntries,
        getSubsectionTemplateReminderDays: () => []
      }
    );
    assert.deepStrictEqual(reminders.map((entry) => entry.id), ["keep"]);
  });

  it("builds descendant updates with inherited scheduling fields reset", () => {
    const updates = buildDescendantTaskUpdates("parent-1", {
      id: "parent-1",
      section: "s2",
      subsection: "sub-2",
      timeMapIds: ["tm-2"],
      priority: 4,
      minBlockMin: 45,
      durationMin: 90,
      deadline: "2026-05-10T00:00:00.000Z",
      startFrom: "2026-05-04T00:00:00.000Z",
      streakEnabled: false,
      repeat: { type: "custom", unit: "week" },
      subtaskScheduleMode: "parallel"
    }, [
      { id: "parent-1" },
      {
        id: "child-1",
        scheduledStart: "2026-05-01T09:00:00.000Z",
        scheduledEnd: "2026-05-01T10:00:00.000Z",
        scheduledTimeMapId: "tm-1",
        scheduledInstances: [{ start: "2026-05-01T09:00:00.000Z" }]
      }
    ], {
      getTaskAndDescendants: (_taskId, tasks) => tasks,
      getInheritedSubtaskFields: (task) => ({
        section: task.section,
        subsection: task.subsection,
        timeMapIds: task.timeMapIds,
        priority: task.priority
      })
    });

    assert.deepStrictEqual(updates, [{
      id: "child-1",
      scheduledStart: null,
      scheduledEnd: null,
      scheduledTimeMapId: null,
      scheduledInstances: [],
      section: "s2",
      subsection: "sub-2",
      timeMapIds: ["tm-2"],
      priority: 4,
      scheduleStatus: "unscheduled"
    }]);

    assert.deepStrictEqual(
      buildDescendantTaskUpdates("parent-2", { id: "parent-2" }, [{ id: "parent-2" }], {
        getTaskAndDescendants: (_taskId, tasks) => tasks,
        getInheritedSubtaskFields: () => ({})
      }),
      []
    );
  });

  it("formats reschedule status messages including fallback details", () => {
    assert.strictEqual(
      buildRescheduleStatusMessage({
        scheduled: 4,
        unscheduled: 1,
        ignored: 2,
        placements: 6,
        fallbackTaskCount: 2
      }),
      "Scheduled 4 (6 blocks), unscheduled 1, ignored 2. Fallback TimeMap windows used for 2 tasks."
    );

    assert.strictEqual(
      buildRescheduleStatusMessage({ scheduled: 1, unscheduled: 0, ignored: 0 }),
      "Scheduled 1, unscheduled 0, ignored 0."
    );
  });
});

describe("tasks actions", () => {
  beforeEach(() => {
    windowListeners.clear();
    installDomStubs();
    resetElements();
    scheduleStatus.textContent = "";
    scheduleSummary.innerHTML = "";
    domRefs.taskTimeMapOptions = timeMapOptions;
    domRefs.taskDeadlineInput = deadlineInput;
    domRefs.taskStartFromInput = startFromInput;
    domRefs.taskLinkInput = linkInput;
    domRefs.taskMinBlockInput = minBlockInput;
    domRefs.taskParentIdInput = parentIdInput;
    domRefs.taskGuestsInput = taskGuestsInput;
    domRefs.taskSectionSelect = sectionSelect;
    domRefs.taskSubsectionSelect = subsectionSelect;
    domRefs.taskZoneSelect = elementMap.get("task-zone");
    domRefs.taskTemplateSelect = templateSelect;
    domRefs.taskStreakEnabledInput = streakEnabledInput;
    domRefs.taskSuppressMissedRepeatNotificationsInput = suppressMissedRepeatNotificationsInput;
    repeatSelect.value = "custom";
    subtaskScheduleSelect.value = "sequential";
    subtaskScheduleWrap.classList.remove("hidden");
    taskGuestsInput.value = "";
    taskTitleInput.dataset = {};
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "s1", name: "Work" }],
      subsections: { s1: [{ id: "sub-1", name: "Deep Work" }] }
    };
    state.tasksCache = [];
    state.tasksTimeMapsCache = [{ id: "tm-1", name: "Focus" }];
    state.taskTemplatesCache = [];
    state.taskFormMode = null;
    state.pendingSettingsSave = null;
    state.scheduleIssueNotificationsEnabled = false;
    state.needsSchedulingNoticeSignature = "";
    state.needsSchedulingNoticeCount = 0;
    state.needsSchedulingNoticeRunAt = "";
    repeatStore.lastRepeatSelection = { type: "none" };
  });

  afterEach(() => {
    scheduleStatus.textContent = "";
    scheduleSummary.innerHTML = "";
  });

  it("reads normalized guest emails and the calendar pattern from the task form", () => {
    elementMap.get("task-id").value = "task-1";
    elementMap.get("task-title").value = "  Focus block  ";
    elementMap.get("task-duration").value = "45";
    elementMap.get("task-priority").value = "4";
    sectionSelect.value = "s1";
    subsectionSelect.value = "sub-1";
    minBlockInput.value = "15";
    taskGuestsInput.value = "Guest@example.com, guest@example.com; owner@example.com";
    const originalQuerySelectorAll = timeMapOptions.querySelectorAll;
    const originalCalendarPatternSelect = elementMap.get("task-calendar-pattern");
    timeMapOptions.querySelectorAll = () => [{ value: "tm-1" }];

    let values;
    try {
      elementMap.set("task-calendar-pattern", { value: "eating" });
      values = getTaskFormValues();
    } finally {
      timeMapOptions.querySelectorAll = originalQuerySelectorAll;
      if (originalCalendarPatternSelect) {
        elementMap.set("task-calendar-pattern", originalCalendarPatternSelect);
      } else {
        elementMap.delete("task-calendar-pattern");
      }
    }

    assert.strictEqual(values.id, "task-1");
    assert.strictEqual(values.title, "Focus block");
    assert.deepStrictEqual(values.timeMapIds, ["tm-1"]);
    assert.deepStrictEqual(values.guestEmails, ["guest@example.com", "owner@example.com"]);
    assert.strictEqual(values.calendarPattern, "eating");
  });

  it("defaults optional task guest fields when refs are absent", () => {
    elementMap.get("task-title").value = "Task";
    elementMap.get("task-duration").value = "30";
    elementMap.get("task-priority").value = "3";
    sectionSelect.value = "";
    subsectionSelect.value = "";
    minBlockInput.value = "";
    const originalRefs = {
      taskGuestsInput: domRefs.taskGuestsInput,
      taskZoneSelect: domRefs.taskZoneSelect,
      taskTemplateSelect: domRefs.taskTemplateSelect,
      taskStreakEnabledInput: domRefs.taskStreakEnabledInput,
      taskSuppressMissedRepeatNotificationsInput:
        domRefs.taskSuppressMissedRepeatNotificationsInput
    };

    let values;
    try {
      domRefs.taskGuestsInput = null;
      domRefs.taskZoneSelect = null;
      domRefs.taskTemplateSelect = null;
      domRefs.taskStreakEnabledInput = null;
      domRefs.taskSuppressMissedRepeatNotificationsInput = null;
      values = getTaskFormValues();
    } finally {
      Object.assign(domRefs, originalRefs);
    }

    assert.strictEqual(values.id, "task-test-id");
    assert.strictEqual(values.minBlockMin, 15);
    assert.strictEqual(values.section, "s1");
    assert.strictEqual(values.zoneId, "");
    assert.deepStrictEqual(values.guestEmails, []);
    assert.strictEqual(values.templateId, "");
    assert.strictEqual(values.streakEnabled, false);
    assert.strictEqual(values.suppressMissedRepeatNotifications, false);
  });

  it("starts task and TimeMap reads before settings are ready and renders after settings load", async () => {
    const calls = [];
    const settings = Promise.withResolvers();
    const loading = loadTasks({
      settingsReady: settings.promise,
      reloadTimeMaps: true,
      renderTimeMapList: true,
      getAllTasksFn: async () => {
        calls.push("read-tasks");
        return [{ id: "task-1" }];
      },
      getAllTimeMapsFn: async () => {
        calls.push("read-timemaps");
        return [{ id: "tm-1", days: [1], startTime: "09:00", endTime: "10:00" }];
      },
      ensureTaskIdsFn: async (loadedTasks) => loadedTasks,
      migrateSectionsAndTasksFn: async (loadedTasks) => ({
        tasks: loadedTasks.map((task) => ({ ...task, title: "Loaded" })),
        settings: { defaultTimeMapId: "tm-1" }
      }),
      ensureDefaultSectionsPresentFn: async () => calls.push("ensure-defaults"),
      renderSectionsFn: () => calls.push("render-sections"),
      renderFavoriteShortcutsFn: () => calls.push("render-favorites"),
      renderTaskSectionOptionsFn: () => calls.push("render-section-options"),
      renderTaskTimeMapOptionsFn: (timeMaps) => calls.push(["render-task-timemaps", timeMaps.length]),
      buildTimeMapsWithUsageCountsFn: (loadedTasks, timeMaps) =>
        [{ id: timeMaps[0].id, taskCount: loadedTasks.length }],
      renderTimeMapsFn: (rows) => calls.push(["render-timemap-list", rows[0].taskCount]),
      renderTimeMapsAndTasksFn: (timeMaps) => calls.push(["render-views", timeMaps[0].id]),
      refreshOpenRepeatCompleteModalFn: () => calls.push("refresh-repeat-modal"),
      syncNotificationToggleStateFn: () => calls.push("sync-notifications")
    });

    await Promise.resolve();
    assert.deepStrictEqual(calls, ["read-tasks", "read-timemaps"]);
    settings.resolve();
    const tasks = await loading;
    assert.deepStrictEqual(tasks, [{ id: "task-1", title: "Loaded" }]);
    assert.strictEqual(state.settingsCache.defaultTimeMapId, "tm-1");
    assert.strictEqual(state.tasksCache[0].title, "Loaded");
    assert.strictEqual(state.tasksTimeMapsCache[0].id, "tm-1");
    assert.deepStrictEqual(calls, [
      "read-tasks",
      "read-timemaps",
      "ensure-defaults",
      "render-sections",
      "render-favorites",
      "render-section-options",
      ["render-task-timemaps", 1],
      ["render-timemap-list", 1],
      ["render-views", "tm-1"],
      "refresh-repeat-modal",
      "sync-notifications"
    ]);
  });

  it("hydrates persisted schedule issue notification state when loading tasks", async () => {
    state.scheduleIssueNotificationsEnabled = false;
    state.needsSchedulingNoticeSignature = "";
    state.needsSchedulingNoticeCount = 0;
    state.needsSchedulingNoticeRunAt = "";

    await loadTasks({
      getAllTasksFn: async () => [{ id: "task-1" }],
      getAllTimeMapsFn: async () => [],
      ensureTaskIdsFn: async (loadedTasks) => loadedTasks,
      migrateSectionsAndTasksFn: async (loadedTasks) => ({
        tasks: loadedTasks,
        settings: {
          [SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS.enabled]: true,
          [SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS.signature]: "task-1",
          [SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS.count]: 1,
          [SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS.runAt]: "2026-08-16T12:00:00.000Z"
        }
      }),
      ensureDefaultSectionsPresentFn: async () => {},
      renderSectionsFn: () => {},
      renderFavoriteShortcutsFn: () => {},
      renderTaskSectionOptionsFn: () => {},
      renderTaskTimeMapOptionsFn: () => {},
      buildTimeMapsWithUsageCountsFn: () => [],
      renderTimeMapsFn: () => {},
      renderTimeMapsAndTasksFn: () => {},
      refreshOpenRepeatCompleteModalFn: () => {},
      syncNotificationToggleStateFn: () => {}
    });

    assert.strictEqual(state.scheduleIssueNotificationsEnabled, true);
    assert.strictEqual(state.needsSchedulingNoticeSignature, "task-1");
    assert.strictEqual(state.needsSchedulingNoticeCount, 1);
    assert.strictEqual(state.needsSchedulingNoticeRunAt, "2026-08-16T12:00:00.000Z");
  });

  it("emits a task cache update event after loading tasks", async () => {
    const dispatchedEvents = [];
    global.window.dispatchEvent = (event) => {
      dispatchedEvents.push(event.type);
      return true;
    };

    await loadTasks({
      getAllTasksFn: async () => [{ id: "task-1" }],
      getAllTimeMapsFn: async () => [],
      ensureTaskIdsFn: async (loadedTasks) => loadedTasks,
      migrateSectionsAndTasksFn: async (loadedTasks) => ({
        tasks: loadedTasks,
        settings: {}
      }),
      ensureDefaultSectionsPresentFn: async () => {},
      renderSectionsFn: () => {},
      renderFavoriteShortcutsFn: () => {},
      renderTaskSectionOptionsFn: () => {},
      renderTaskTimeMapOptionsFn: () => {},
      buildTimeMapsWithUsageCountsFn: () => [],
      renderTimeMapsFn: () => {},
      renderTimeMapsAndTasksFn: () => {},
      refreshOpenRepeatCompleteModalFn: () => {},
      syncNotificationToggleStateFn: () => {}
    });

    assert.deepStrictEqual(dispatchedEvents, [TASK_CACHE_UPDATED_EVENT]);
  });

  it("keeps open edit task section selections during background loads", async () => {
    const calls = [];
    elementMap.get("task-id").value = "task-1";
    sectionSelect.value = "s2";
    subsectionSelect.value = "sub-2";

    await loadTasks({
      getAllTasksFn: async () => [{ id: "task-1" }],
      getAllTimeMapsFn: async () => [],
      ensureTaskIdsFn: async (loadedTasks) => loadedTasks,
      migrateSectionsAndTasksFn: async (loadedTasks) => ({
        tasks: loadedTasks,
        settings: {}
      }),
      ensureDefaultSectionsPresentFn: async () => {},
      renderSectionsFn: () => {},
      renderFavoriteShortcutsFn: () => {},
      renderTaskSectionOptionsFn: (...args) => calls.push(args),
      renderTaskTimeMapOptionsFn: () => {},
      buildTimeMapsWithUsageCountsFn: () => [],
      renderTimeMapsFn: () => {},
      renderTimeMapsAndTasksFn: () => {},
      refreshOpenRepeatCompleteModalFn: () => {},
      syncNotificationToggleStateFn: () => {}
    });

    assert.deepStrictEqual(calls, [["s2", { selectedSubsection: "sub-2" }]]);
  });

  it("reuses cached timemaps when a reload is not requested", async () => {
    const calls = [];
    state.tasksTimeMapsCache = [{ id: "cached-tm", name: "Cached" }];

    const tasks = await loadTasks({
      getAllTasksFn: async () => [{ id: "task-2" }],
      getAllTimeMapsFn: async () => {
        throw new Error("timemaps should stay cached");
      },
      ensureTaskIdsFn: async (loadedTasks) => loadedTasks,
      migrateSectionsAndTasksFn: async (loadedTasks) => ({
        tasks: loadedTasks,
        settings: {}
      }),
      ensureDefaultSectionsPresentFn: async () => {},
      renderSectionsFn: () => calls.push("render-sections"),
      renderFavoriteShortcutsFn: () => calls.push("render-favorites"),
      renderTaskSectionOptionsFn: () => calls.push("render-section-options"),
      renderTaskTimeMapOptionsFn: (timeMaps) => calls.push(["render-task-timemaps", timeMaps[0].id]),
      renderTimeMapsFn: () => calls.push("render-timemap-list"),
      buildTimeMapsWithUsageCountsFn: () => [],
      renderTimeMapsAndTasksFn: (timeMaps) => calls.push(["render-views", timeMaps[0].id]),
      refreshOpenRepeatCompleteModalFn: () => calls.push("refresh-repeat-modal"),
      syncNotificationToggleStateFn: () => calls.push("sync-notifications")
    });

    assert.deepStrictEqual(tasks, [{ id: "task-2" }]);
    assert.deepStrictEqual(calls, [
      "render-sections",
      "render-favorites",
      "render-section-options",
      ["render-task-timemaps", "cached-tm"],
      ["render-views", "cached-tm"],
      "refresh-repeat-modal",
      "sync-notifications"
    ]);
  });

  it("reloads timemaps when explicitly requested", async () => {
    const calls = [];
    state.tasksTimeMapsCache = [{ id: "cached-tm", name: "Cached" }];

    await loadTasks({
      reloadTimeMaps: true,
      getAllTasksFn: async () => [],
      getAllTimeMapsFn: async () => [{ id: "fresh-tm", name: "Fresh" }],
      ensureTaskIdsFn: async (loadedTasks) => loadedTasks,
      migrateSectionsAndTasksFn: async (loadedTasks) => ({
        tasks: loadedTasks,
        settings: {}
      }),
      ensureDefaultSectionsPresentFn: async () => {},
      renderSectionsFn: () => {},
      renderFavoriteShortcutsFn: () => {},
      renderTaskSectionOptionsFn: () => {},
      renderTaskTimeMapOptionsFn: (timeMaps) => calls.push(["render-task-timemaps", timeMaps[0].id]),
      renderTimeMapsFn: () => {},
      buildTimeMapsWithUsageCountsFn: () => [],
      renderTimeMapsAndTasksFn: (timeMaps) => calls.push(["render-views", timeMaps[0].id]),
      refreshOpenRepeatCompleteModalFn: () => {},
      syncNotificationToggleStateFn: () => calls.push("sync-notifications")
    });

    assert.deepStrictEqual(calls, [
      ["render-task-timemaps", "fresh-tm"],
      ["render-views", "fresh-tm"],
      "sync-notifications"
    ]);
  });

  it("submits task updates with parsed repeats notes reminders and refresh side effects", async () => {
    let prevented = false;
    const savedTasks = [];
    const descendantUpdates = [];
    const actionsCalled = [];

    state.scheduleIssueNotificationsEnabled = true;
    state.needsSchedulingNoticeSignature = "task-a";
    state.needsSchedulingNoticeCount = 1;

    const updatedTask = await handleTaskSubmit(
      {
        preventDefault: () => {
          prevented = true;
        }
      },
      {
        getTaskFormValuesFn: () => ({
          id: "task-1",
          title: "Review spec every week",
          durationMin: 60,
          minBlockMin: 30,
          priority: 4,
          deadline: "",
          startFrom: "",
          link: "https://example.com/spec",
          notes: "Updated notes",
          timeMapIds: ["tm-2"],
          section: "s1",
          subsection: "sub-1",
          parentId: "",
          templateId: "",
          streakEnabled: true
        }),
        parseTitleLiteralListFn: () => [],
        pruneTitleLiteralListFn: () => [],
        parseTitleDatesFn: () => ({
          title: "Review spec",
          deadline: "2026-05-08T12:00:00.000Z",
          startFrom: "2026-05-02T12:00:00.000Z",
          repeat: { type: "custom", unit: "week" },
          reminderDays: [2]
        }),
        setRepeatFromSelectionFn: (repeat, target) => {
          actionsCalled.push(["repeat", repeat.unit, target]);
        },
        syncRepeatSelectLabelFn: () => actionsCalled.push("repeat-label"),
        getTaskFormContextFn: () => ({
          parentTask: null,
          existingTask: {
            id: "task-1",
            notes: "Old notes",
            timeMapIds: ["tm-1"],
            reminders: [{ id: "old-rem" }]
          },
          isParentTask: true
        }),
        resolveParsedRemindersFn: () => [{ id: "new-rem" }],
        validateTaskFormFn: () => "",
        resolveTaskOrderFn: () => 7,
        buildTaskPayloadFn: (values, existingTask, _parentTask, _isParentTask, order, reminders) => ({
          id: values.id,
          title: values.title,
          deadline: values.deadline,
          startFrom: values.startFrom,
          notes: values.notes,
          timeMapIds: values.timeMapIds,
          reminders,
          order,
          previousNotes: existingTask.notes,
          section: values.section,
          subsection: values.subsection
        }),
        saveTaskFn: async (task) => {
          savedTasks.push(task);
        },
        applySelectedTemplateSubtasksFn: async () => {
          actionsCalled.push("template-subtasks");
        },
        applyTaskAiSuggestionsFn: async () => {
          actionsCalled.push("ai");
        },
        updateParentTaskDescendantsFn: async (taskId, task) => {
          descendantUpdates.push([taskId, task.notes, task.timeMapIds]);
        },
        closeTaskFormFn: () => {
          actionsCalled.push("close-task-form");
        },
        maybeAutoSortSubsectionOnAddFn: async () => {
          actionsCalled.push("auto-sort");
        },
        loadTasksFn: async () => {
          actionsCalled.push("load");
          return [];
        },
        requestCreateTaskOverlayCloseFn: () => {
          actionsCalled.push("close-overlay");
        }
      }
    );

    assert.strictEqual(prevented, true);
    assert.deepStrictEqual(savedTasks, [{
      id: "task-1",
      title: "Review spec",
      deadline: "2026-05-08T12:00:00.000Z",
      startFrom: "2026-05-02T12:00:00.000Z",
      notes: "Updated notes",
      timeMapIds: ["tm-2"],
      reminders: [{ id: "new-rem" }],
      order: 7,
      previousNotes: "Old notes",
      section: "s1",
      subsection: "sub-1"
    }]);
    assert.deepStrictEqual(descendantUpdates, [["task-1", "Updated notes", ["tm-2"]]]);
    assert.deepStrictEqual(actionsCalled, [
      ["repeat", "week", "task"],
      "repeat-label",
      "template-subtasks",
      "ai",
      "close-task-form",
      "load",
      "close-overlay"
    ]);
    assert.strictEqual(updatedTask.notes, "Updated notes");
    assert.strictEqual(state.scheduleIssueNotificationsEnabled, false);
    assert.strictEqual(state.needsSchedulingNoticeSignature, "");
    assert.strictEqual(state.needsSchedulingNoticeCount, 0);
  });

  it("stops task submit on validation errors", async () => {
    const alerts = [];
    let saved = false;

    const result = await handleTaskSubmit(
      {
        preventDefault: () => {}
      },
      {
        getTaskFormValuesFn: () => ({
          id: "task-1",
          title: "",
          durationMin: 0,
          minBlockMin: 15,
          priority: 3,
          deadline: "",
          startFrom: "",
          link: "",
          notes: "",
          timeMapIds: [],
          section: "s1",
          subsection: "sub-1",
          parentId: "",
          templateId: "",
          streakEnabled: false
        }),
        parseTitleLiteralListFn: () => [],
        pruneTitleLiteralListFn: () => [],
        parseTitleDatesFn: () => ({ title: "", reminderDays: [] }),
        getTaskFormContextFn: () => ({ parentTask: null, existingTask: null, isParentTask: false }),
        resolveParsedRemindersFn: () => [],
        validateTaskFormFn: () => "Title and duration are required.",
        saveTaskFn: async () => {
          saved = true;
        },
        alertFn: (message) => alerts.push(message)
      }
    );

    assert.strictEqual(result, undefined);
    assert.strictEqual(saved, false);
    assert.deepStrictEqual(alerts, ["Title and duration are required."]);
  });

  it("submits new tasks and triggers subsection sorting after save", async () => {
    const calls = [];

    const createdTask = await handleTaskSubmit(
      {
        preventDefault: () => {}
      },
      {
        getTaskFormValuesFn: () => ({
          id: "task-new",
          title: "Inbox follow-up",
          durationMin: 30,
          minBlockMin: 15,
          priority: 3,
          deadline: "",
          startFrom: "",
          link: "",
          notes: "",
          timeMapIds: ["tm-1"],
          section: "s1",
          subsection: "sub-1",
          parentId: "",
          templateId: "",
          streakEnabled: false
        }),
        parseTitleLiteralListFn: () => [],
        pruneTitleLiteralListFn: () => [],
        parseTitleDatesFn: () => ({ title: "Inbox follow-up", reminderDays: [] }),
        getTaskFormContextFn: () => ({ parentTask: null, existingTask: null, isParentTask: false }),
        resolveParsedRemindersFn: () => [],
        validateTaskFormFn: () => "",
        resolveTaskOrderFn: () => 12,
        buildTaskPayloadFn: (values, existingTask, parentTask, isParentTask, order, reminders) => ({
          id: values.id,
          title: values.title,
          section: values.section,
          subsection: values.subsection,
          order,
          reminders,
          existingTask,
          parentTask,
          isParentTask
        }),
        saveTaskFn: async (task) => {
          calls.push(["save", task.id]);
        },
        applySelectedTemplateSubtasksFn: async () => {
          calls.push("template-subtasks");
        },
        applyTaskAiSuggestionsFn: async () => {
          calls.push("ai");
        },
        updateParentTaskDescendantsFn: async () => {
          calls.push("update-descendants");
        },
        closeTaskFormFn: () => {
          calls.push("close-task-form");
        },
        maybeAutoSortSubsectionOnAddFn: async (sectionId, subsectionId) => {
          calls.push(["auto-sort", sectionId, subsectionId]);
        },
        loadTasksFn: async () => {
          calls.push("load");
          return [];
        },
        requestCreateTaskOverlayCloseFn: () => {
          calls.push("close-overlay");
        }
      }
    );

    assert.deepStrictEqual(createdTask, {
      id: "task-new",
      title: "Inbox follow-up",
      section: "s1",
      subsection: "sub-1",
      order: 12,
      reminders: [],
      existingTask: null,
      parentTask: null,
      isParentTask: false
    });
    assert.deepStrictEqual(calls, [
      ["save", "task-new"],
      "template-subtasks",
      "ai",
      "close-task-form",
      ["auto-sort", "s1", "sub-1"],
      "load",
      "close-overlay"
    ]);
  });

  it("does not auto-sort root siblings after submitting a new subtask", async () => {
    const calls = [];
    const parentTask = { id: "parent-task", section: "s1", subsection: "sub-1" };

    const createdTask = await handleTaskSubmit(
      {
        preventDefault: () => {}
      },
      {
        getTaskFormValuesFn: () => ({
          id: "task-child",
          title: "Child follow-up",
          durationMin: 30,
          minBlockMin: 15,
          priority: 3,
          deadline: "",
          startFrom: "",
          link: "",
          notes: "",
          timeMapIds: ["tm-1"],
          section: "s1",
          subsection: "sub-1",
          parentId: "parent-task",
          templateId: "",
          streakEnabled: false
        }),
        parseTitleLiteralListFn: () => [],
        pruneTitleLiteralListFn: () => [],
        parseTitleDatesFn: () => ({ title: "Child follow-up", reminderDays: [] }),
        getTaskFormContextFn: () => ({
          parentTask,
          existingTask: null,
          isParentTask: false
        }),
        resolveParsedRemindersFn: () => [],
        validateTaskFormFn: () => "",
        resolveTaskOrderFn: () => 2,
        buildTaskPayloadFn: (values, _existingTask, _parentTask, _isParentTask, order) => ({
          id: values.id,
          title: values.title,
          section: values.section,
          subsection: values.subsection,
          order,
          subtaskParentId: values.parentId
        }),
        saveTaskFn: async (task) => {
          calls.push(["save", task.id]);
        },
        applySelectedTemplateSubtasksFn: async () => {
          calls.push("template-subtasks");
        },
        applyTaskAiSuggestionsFn: async () => {
          calls.push("ai");
        },
        closeTaskFormFn: () => {
          calls.push("close-task-form");
        },
        maybeAutoSortSubsectionOnAddFn: async () => {
          calls.push("auto-sort");
        },
        loadTasksFn: async () => {
          calls.push("load");
          return [];
        },
        requestCreateTaskOverlayCloseFn: () => {
          calls.push("close-overlay");
        }
      }
    );

    assert.strictEqual(createdTask.subtaskParentId, "parent-task");
    assert.deepStrictEqual(calls, [
      ["save", "task-child"],
      "template-subtasks",
      "ai",
      "close-task-form",
      "load",
      "close-overlay"
    ]);
  });

  it("collapses newly submitted tasks when selected templates create subtasks", async () => {
    const calls = [];
    state.collapsedTasks = new Set();
    state.taskTemplatesCache = [
      {
        id: "tpl-default",
        title: "Default task",
        subtasks: [{ id: "tpl-sub-1", title: "Checklist item", durationMin: 15 }]
      }
    ];

    const createdTask = await handleTaskSubmit(
      {
        preventDefault: () => {}
      },
      {
        getTaskFormValuesFn: () => ({
          id: "task-template-parent",
          title: "Task with checklist",
          durationMin: 30,
          minBlockMin: 15,
          priority: 3,
          deadline: "",
          startFrom: "",
          link: "",
          notes: "",
          timeMapIds: ["tm-1"],
          section: "s1",
          subsection: "sub-1",
          parentId: "",
          templateId: "tpl-default",
          streakEnabled: false
        }),
        parseTitleLiteralListFn: () => [],
        pruneTitleLiteralListFn: () => [],
        parseTitleDatesFn: () => ({ title: "Task with checklist", reminderDays: [] }),
        getTaskFormContextFn: () => ({ parentTask: null, existingTask: null, isParentTask: false }),
        resolveParsedRemindersFn: () => [],
        validateTaskFormFn: () => "",
        resolveTaskOrderFn: () => 12,
        buildTaskPayloadFn: (values, existingTask, parentTask, isParentTask, order) => ({
          id: values.id,
          title: values.title,
          durationMin: values.durationMin,
          minBlockMin: values.minBlockMin,
          priority: values.priority,
          section: values.section,
          subsection: values.subsection,
          timeMapIds: values.timeMapIds,
          subtaskScheduleMode: "parallel",
          order,
          existingTask,
          parentTask,
          isParentTask
        }),
        saveTaskFn: async (task) => {
          calls.push(["save-parent", task.id]);
        },
        applyTaskAiSuggestionsFn: async () => {
          calls.push("ai");
        },
        updateParentTaskDescendantsFn: async () => {
          calls.push("update-descendants");
        },
        closeTaskFormFn: () => {
          calls.push("close-task-form");
        },
        maybeAutoSortSubsectionOnAddFn: async (sectionId, subsectionId) => {
          calls.push(["auto-sort", sectionId, subsectionId]);
        },
        loadTasksFn: async () => {
          calls.push("load");
          return [];
        },
        requestCreateTaskOverlayCloseFn: () => {
          calls.push("close-overlay");
        }
      }
    );

    const settings = await getSettings();
    assert.strictEqual(createdTask.id, "task-template-parent");
    assert.strictEqual(state.collapsedTasks.has("task-template-parent"), true);
    assert.deepStrictEqual(settings.collapsedTasks, ["task-template-parent"]);
  });

  it("duplicates tasks and applies templates through injected persistence", async () => {
    const duplicated = [];
    const saved = [];
    const loaded = [];
    state.tasksCache = [{ id: "task-1" }];
    state.taskTemplatesCache = [{ id: "tpl-1", title: "Template" }];

    await duplicateTaskWithChildren("task-1", {
      saveDuplicatedTaskTreeFn: async (taskId, tasks, deps) => {
        duplicated.push([taskId, tasks.length, typeof deps.loadTasks, typeof deps.saveTask]);
      },
      saveTaskFn: async () => {},
      loadTasksFn: async () => {}
    });

    const applied = await applyTaskTemplateToSubsection("tpl-1", "s1", "sub-1", {
      buildTasksFromTemplateFn: () => [{ id: "task-new" }],
      saveTaskFn: async (task) => saved.push(task.id),
      loadTasksFn: async () => loaded.push("load")
    });

    assert.deepStrictEqual(duplicated, [["task-1", 1, "function", "function"]]);
    assert.strictEqual(applied, true);
    assert.deepStrictEqual(saved, ["task-new"]);
    assert.deepStrictEqual(loaded, ["load"]);
  });

  it("skips applying task templates when no matching template exists", async () => {
    state.taskTemplatesCache = [];

    const applied = await applyTaskTemplateToSubsection("missing-template", "s1", "sub-1", {
      buildTasksFromTemplateFn: () => {
        throw new Error("should not build tasks");
      },
      saveTaskFn: async () => {
        throw new Error("should not save tasks");
      },
      loadTasksFn: async () => {
        throw new Error("should not reload tasks");
      }
    });

    assert.strictEqual(applied, false);
  });

  it("skips template application when a template expands to no tasks", async () => {
    state.taskTemplatesCache = [{ id: "tpl-empty", title: "Empty" }];

    const applied = await applyTaskTemplateToSubsection("tpl-empty", "s1", "sub-1", {
      buildTasksFromTemplateFn: () => [],
      saveTaskFn: async () => {
        throw new Error("should not save tasks");
      },
      loadTasksFn: async () => {
        throw new Error("should not reload tasks");
      }
    });

    assert.strictEqual(applied, false);
  });

  it("does not pass background rescheduling to repeat completion actions", async () => {
    const calls = [];
    state.tasksCache = [{ id: "task-1" }];

    await handleRepeatOccurrenceComplete("task-1", "2026-05-02", {
      handleCompleteActionFn: async (options) => {
        calls.push([
          "complete",
          options.taskId,
          options.occurrenceIso,
          options.tasksCache.length,
          options.requestBackgroundReschedule
        ]);
      },
      loadTasksFn: async () => [],
      saveTaskFn: async () => {},
      closeRepeatCompleteModalFn: () => {},
      showUndoBannerFn: () => {},
      requestBackgroundRescheduleFn: () => {
        throw new Error("Repeat completion must not request background scheduling.");
      }
    });

    await handleRepeatOccurrenceRemove("task-1", "2026-05-03", {
      handleRemoveActionFn: async (options) => {
        calls.push(["remove", options.taskId, options.occurrenceIso, options.tasksCache.length]);
      },
      loadTasksFn: async () => [],
      saveTaskFn: async () => {},
      showUndoBannerFn: () => {}
    });

    await handleRepeatOccurrenceMove("task-1", "2026-05-03", "2026-05-04", {
      tasksCache: state.tasksCache,
      handleMoveActionFn: async (options) => {
        calls.push([
          "move",
          options.taskId,
          options.fromOccurrenceIso,
          options.toOccurrenceIso,
          options.tasksCache.length
        ]);
      },
      loadTasksFn: async () => [],
      saveTaskFn: async () => {},
      closeRepeatCompleteModalFn: () => {},
      showUndoBannerFn: () => {}
    });

    assert.deepStrictEqual(calls, [
      ["complete", "task-1", "2026-05-02", 1, undefined],
      ["remove", "task-1", "2026-05-03", 1],
      ["move", "task-1", "2026-05-03", "2026-05-04", 1]
    ]);
  });

  it("updates schedule summary counts", async () => {
    await updateScheduleSummary([
      { id: "scheduled-1", scheduleStatus: "scheduled" },
      { id: "unscheduled-1", title: "Call dentist", scheduleStatus: "unscheduled", lastScheduledRun: "2026-07-05T21:00:00.000Z" },
      { id: "unscheduled-2", title: "<script>alert(1)</script>", scheduleStatus: "unscheduled", lastScheduledRun: "2026-07-05T21:00:00.000Z" },
      { id: "ignored-1", scheduleStatus: "ignored" }
    ], { scheduleSummary });

    assert.ok(scheduleSummary.innerHTML.includes('data-test-skedpal="schedule-summary-scheduled-value">1'));
    assert.ok(scheduleSummary.innerHTML.includes('data-test-skedpal="schedule-summary-unscheduled-value">2'));
    assert.ok(scheduleSummary.innerHTML.includes('data-test-skedpal="schedule-summary-ignored-value">1'));
    assert.ok(scheduleSummary.innerHTML.includes("No valid slot found"));
    assert.ok(scheduleSummary.innerHTML.includes("Tasks that need scheduling"));
    assert.ok(scheduleSummary.innerHTML.includes('data-test-skedpal="schedule-summary-unscheduled-caret"'));
    assert.ok(scheduleSummary.innerHTML.includes('data-schedule-summary-unscheduled-toggle="true"'));
    assert.ok(scheduleSummary.innerHTML.includes('aria-expanded="false"'));
    assert.ok(scheduleSummary.innerHTML.includes('id="schedule-summary-unscheduled-list"'));
    assert.ok(scheduleSummary.innerHTML.includes('class="hidden schedule-summary-details"'));
    assert.ok(scheduleSummary.innerHTML.includes('data-schedule-summary-unscheduled-task="unscheduled-1"'));
    assert.ok(scheduleSummary.innerHTML.includes("Call dentist"));
    assert.ok(scheduleSummary.innerHTML.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(scheduleSummary.innerHTML.includes("No action needed"));
  });

  it("does not notify for needs scheduling tasks during summary refresh", async () => {
    const notices = [];
    const tasks = [
      { id: "scheduled-1", scheduleStatus: "scheduled" },
      { id: "unscheduled-1", title: "Call dentist", scheduleStatus: "unscheduled", lastScheduledRun: "2026-07-05T21:00:00.000Z" },
      { id: "unscheduled-2", title: "Renew license", scheduleStatus: "unscheduled", lastScheduledRun: "2026-07-05T21:00:00.000Z" }
    ];

    const counts = await updateScheduleSummary(tasks, {
      scheduleSummary,
      showNotificationBannerFn: (message) => notices.push(message)
    });

    assert.strictEqual(counts.unscheduled, 2);
    assert.deepStrictEqual(notices, []);
    assert.strictEqual(state.needsSchedulingNoticeSignature, "");
    assert.strictEqual(state.needsSchedulingNoticeCount, 0);
  });

  it("tracks needs scheduling notices without showing a banner", () => {
    const notices = [];
    const persistedSettings = [];
    let syncCount = 0;
    const options = {
      showNotificationBannerFn: (message) => notices.push(message),
      saveSettingsFn: async (settings) => {
        persistedSettings.push(settings);
      },
      syncNotificationToggleStateFn: () => {
        syncCount += 1;
      }
    };

    assert.strictEqual(
      maybeNotifyNeedsSchedulingTasks([
        { id: "task-b", lastScheduledRun: "2026-07-05T21:00:00.000Z" },
        { id: "task-a", lastScheduledRun: "2026-07-05T21:00:00.000Z" }
      ], options),
      true
    );
    assert.strictEqual(state.needsSchedulingNoticeSignature, "task-a|task-b");
    assert.strictEqual(state.needsSchedulingNoticeCount, 2);
    assert.strictEqual(state.needsSchedulingNoticeRunAt, "2026-07-05T21:00:00.000Z");
    assert.deepStrictEqual(notices, []);
    assert.strictEqual(syncCount, 1);
    assert.strictEqual(persistedSettings.at(-1)?.scheduleIssueNotificationsEnabled, false);
    assert.strictEqual(persistedSettings.at(-1)?.needsSchedulingNoticeSignature, "task-a|task-b");
    assert.strictEqual(persistedSettings.at(-1)?.needsSchedulingNoticeCount, 2);

    assert.strictEqual(
      maybeNotifyNeedsSchedulingTasks([
        { id: "task-a", lastScheduledRun: "2026-07-05T21:00:00.000Z" },
        { id: "task-b", lastScheduledRun: "2026-07-05T21:00:00.000Z" }
      ], options),
      false
    );
    assert.strictEqual(syncCount, 1);

    assert.strictEqual(maybeNotifyNeedsSchedulingTasks([], options), false);
    assert.strictEqual(state.needsSchedulingNoticeSignature, "");
    assert.strictEqual(state.needsSchedulingNoticeCount, 0);
    assert.strictEqual(syncCount, 2);
    assert.strictEqual(persistedSettings.at(-1)?.needsSchedulingNoticeSignature, "");
    assert.strictEqual(persistedSettings.at(-1)?.needsSchedulingNoticeCount, 0);
  });

  it("tracks a new needs scheduling notice for the same tasks after a later scheduler run", () => {
    let syncCount = 0;
    const options = {
      syncNotificationToggleStateFn: () => {
        syncCount += 1;
      }
    };
    const firstRunTasks = [
      { id: "task-a", lastScheduledRun: "2026-07-06T21:00:00.000Z" },
      { id: "task-b", lastScheduledRun: "2026-07-06T21:00:00.000Z" }
    ];
    const secondRunTasks = [
      { id: "task-a", lastScheduledRun: "2026-07-07T06:14:19.000Z" },
      { id: "task-b", lastScheduledRun: "2026-07-07T06:14:19.000Z" }
    ];

    assert.strictEqual(maybeNotifyNeedsSchedulingTasks(firstRunTasks, options), true);
    assert.strictEqual(state.needsSchedulingNoticeSignature, "task-a|task-b");
    assert.strictEqual(state.needsSchedulingNoticeRunAt, "2026-07-06T21:00:00.000Z");

    assert.strictEqual(maybeNotifyNeedsSchedulingTasks(secondRunTasks, options), true);
    assert.strictEqual(state.needsSchedulingNoticeSignature, "task-a|task-b");
    assert.strictEqual(state.needsSchedulingNoticeRunAt, "2026-07-07T06:14:19.000Z");
    assert.strictEqual(syncCount, 2);
  });

  it("does not notify for needs scheduling tasks dated in the future", () => {
    let syncCount = 0;
    const now = new Date("2026-06-29T12:00:00.000Z");
    const options = {
      now,
      syncNotificationToggleStateFn: () => {
        syncCount += 1;
      }
    };

    state.needsSchedulingNoticeSignature = "old-future-task";
    state.needsSchedulingNoticeCount = 1;

    assert.strictEqual(
      maybeNotifyNeedsSchedulingTasks([
        {
          id: "future-start-task",
          startFrom: "2026-07-06T09:00:00.000Z"
        },
        {
          id: "future-deadline-task",
          deadline: "2026-07-06T09:00:00.000Z"
        },
        {
          id: "future-repeat-task",
          repeatAnchor: "2026-07-06T09:00:00.000Z"
        },
        {
          id: "future-weekly-task",
          scheduleStatus: "unscheduled",
          repeat: {
            type: "custom",
            unit: "week",
            interval: 1,
            weeklyMode: "any",
            weeklyDays: [2]
          }
        }
      ], options),
      false
    );
    assert.strictEqual(state.needsSchedulingNoticeSignature, "");
    assert.strictEqual(state.needsSchedulingNoticeCount, 0);
    assert.strictEqual(syncCount, 1);
  });

  it("opens needs scheduling details and focuses tasks from the schedule summary", () => {
    const root = new FakeElement("div");
    const list = new FakeElement("div");
    const toggle = new FakeElement("button");
    const taskButton = new FakeElement("button");
    const navigations = [];
    let prevented = 0;

    list.classList.add("hidden");
    toggle.setAttribute("aria-expanded", "false");
    toggle.closest = (selector) => (selector === "[data-schedule-summary-unscheduled-toggle]" ? toggle : null);
    taskButton.dataset.scheduleSummaryUnscheduledTask = "task-1";
    taskButton.closest = (selector) => (
      selector === "[data-schedule-summary-unscheduled-task]" ? taskButton : null
    );
    root.querySelector = (selector) => (
      selector === '[data-test-skedpal="schedule-summary-unscheduled-list"]' ? list : null
    );
    state.tasksCache = [{ id: "task-1", section: "section-a", subsection: "sub-a" }];

    setupScheduleSummaryInteractions(root, {
      navigateToZoomFilterFn: (filter) => navigations.push(filter)
    });

    root._handlers.click({
      target: toggle,
      currentTarget: root,
      preventDefault: () => {
        prevented += 1;
      }
    });

    assert.strictEqual(toggle.getAttribute("aria-expanded"), "true");
    assert.strictEqual(list.classList.contains("hidden"), false);

    root._handlers.click({
      target: toggle,
      currentTarget: root,
      preventDefault: () => {
        prevented += 1;
      }
    });

    assert.strictEqual(toggle.getAttribute("aria-expanded"), "false");
    assert.strictEqual(list.classList.contains("hidden"), true);

    root._handlers.click({
      target: taskButton,
      currentTarget: root,
      preventDefault: () => {
        prevented += 1;
      }
    });

    assert.strictEqual(prevented, 3);
    assert.deepStrictEqual(navigations, [{
      type: "task",
      taskId: "task-1",
      sectionId: "section-a",
      subsectionId: "sub-a"
    }]);

    cleanupScheduleSummaryInteractions();
    assert.strictEqual(root._handlers.click, undefined);
  });

  it("ignores unavailable schedule summary interaction targets", () => {
    const navigations = [];

    setupScheduleSummaryInteractions(null);
    state.tasksCache = [];

    assert.strictEqual(focusScheduleSummaryTask("", {
      navigateToZoomFilterFn: (filter) => navigations.push(filter)
    }), true);
    assert.strictEqual(focusScheduleSummaryTask("missing-task", {
      navigateToZoomFilterFn: (filter) => navigations.push(filter)
    }), true);
    assert.deepStrictEqual(navigations, []);
  });

  it("stops template-form submits before normal task persistence when validation fails", async () => {
    const alerts = [];
    const previousMode = state.taskFormMode;
    const previousAlert = global.alert;
    state.taskFormMode = { type: "template-parent" };
    global.alert = (message) => alerts.push(message);

    try {
      const result = await handleTaskSubmit(
        {
          preventDefault: () => {}
        },
        {
          getTaskFormValuesFn: () => ({
            id: "template-1",
            title: "",
            durationMin: 0,
            minBlockMin: 15,
            priority: 3,
            deadline: "",
            startFrom: "",
            link: "",
            notes: "",
            timeMapIds: [],
            section: "s1",
            subsection: "sub-1",
            parentId: "",
            templateId: "",
            streakEnabled: false
          }),
          saveTaskFn: async () => {
            throw new Error("task save should not run");
          },
          loadTasksFn: async () => {
            throw new Error("task reload should not run");
          }
        }
      );

      assert.strictEqual(result, undefined);
      assert.deepStrictEqual(alerts, ["Title and duration are required."]);
    } finally {
      state.taskFormMode = previousMode;
      global.alert = previousAlert;
    }
  });

  it("stops template-subtask submits before normal task persistence when validation fails", async () => {
    const alerts = [];
    const previousMode = state.taskFormMode;
    const previousAlert = global.alert;
    state.taskFormMode = {
      type: "template-subtask",
      templateId: "tpl-1",
      subtaskId: "subtask-1",
      subtaskParentId: "parent-subtask-1"
    };
    global.alert = (message) => alerts.push(message);

    try {
      const result = await handleTaskSubmit(
        {
          preventDefault: () => {}
        },
        {
          getTaskFormValuesFn: () => ({
            id: "template-subtask-1",
            title: "",
            durationMin: 0,
            minBlockMin: 15,
            priority: 3,
            deadline: "",
            startFrom: "",
            link: "",
            notes: "",
            timeMapIds: [],
            section: "s1",
            subsection: "sub-1",
            parentId: "",
            templateId: "",
            streakEnabled: false
          }),
          saveTaskFn: async () => {
            throw new Error("task save should not run");
          },
          loadTasksFn: async () => {
            throw new Error("task reload should not run");
          }
        }
      );

      assert.strictEqual(result, undefined);
      assert.deepStrictEqual(alerts, ["Title and duration are required."]);
    } finally {
      state.taskFormMode = previousMode;
      global.alert = previousAlert;
    }
  });

  it("handles successful reschedules and refreshes tasks afterward", async () => {
    const loadingCalls = [];
    const calendarLoadingCalls = [];
    const calendarScrollLockCalls = [];
    const calendarVeilLoadingCalls = [];
    const fallbackNotifications = [];
    const needsSchedulingNotifications = [];
    const summaryCalls = [];

    await handleReschedule({
      rescheduleButtons,
      scheduleStatus,
      setRescheduleButtonsLoadingFn: (_buttons, isLoading) => {
        loadingCalls.push(isLoading);
      },
      setCalendarRescheduleLoadingFn: (_layer, isLoading) => {
        calendarLoadingCalls.push(isLoading);
      },
      setCalendarRescheduleScrollLockFn: (_loadingLayer, isLoading) => {
        calendarScrollLockCalls.push(isLoading);
      },
      setCalendarRescheduleVeilLoadingFn: (_veil, isLoading) => {
        calendarVeilLoadingCalls.push(isLoading);
      },
      requestRescheduleFn: async () => ({
        ok: true,
        scheduled: 3,
        unscheduled: 1,
        ignored: 0,
        placements: 4,
        fallbackTaskCount: 1
      }),
      maybeShowRescheduleFallbackNotificationFn: (response) => {
        fallbackNotifications.push(response.fallbackTaskCount);
      },
      maybeNotifyNeedsSchedulingTasksFn: (tasks) => {
        needsSchedulingNotifications.push(tasks.map((task) => task.id));
      },
      loadTasksFn: async () => ["task-a"],
      updateScheduleSummaryFn: async (tasks) => {
        summaryCalls.push(tasks);
        return {
          unscheduledTasks: [
            { id: "needs-1", scheduleStatus: "unscheduled" }
          ]
        };
      }
    });

    assert.deepStrictEqual(loadingCalls, [true, false]);
    assert.deepStrictEqual(calendarLoadingCalls, [true, false]);
    assert.deepStrictEqual(calendarScrollLockCalls, [true, false]);
    assert.deepStrictEqual(calendarVeilLoadingCalls, [true, false]);
    assert.strictEqual(
      scheduleStatus.textContent,
      "Scheduled 3 (4 blocks), unscheduled 1, ignored 0. Fallback TimeMap windows used for 1 task."
    );
    assert.deepStrictEqual(fallbackNotifications, [1]);
    assert.deepStrictEqual(needsSchedulingNotifications, [["needs-1"]]);
    assert.deepStrictEqual(summaryCalls, [["task-a"]]);
    assert.strictEqual(state.scheduleIssueNotificationsEnabled, true);
  });

  it("keeps the calendar loading veil visible until refreshed tasks are ready", async () => {
    const calendarLoadingCalls = [];
    let finishRefresh;
    const refreshPending = new Promise((resolve) => {
      finishRefresh = resolve;
    });

    const reschedulePending = handleReschedule({
      rescheduleButtons,
      scheduleStatus,
      setCalendarRescheduleLoadingFn: (_layer, isLoading) => {
        calendarLoadingCalls.push(isLoading);
      },
      requestRescheduleFn: async () => ({ ok: true, scheduled: 1, unscheduled: 0, ignored: 0 }),
      loadTasksFn: async () => refreshPending,
      updateScheduleSummaryFn: async () => ({ unscheduledTasks: [] })
    });

    await Promise.resolve();
    await Promise.resolve();
    assert.deepStrictEqual(calendarLoadingCalls, [true]);

    finishRefresh(["task-ready"]);
    await reschedulePending;

    assert.deepStrictEqual(calendarLoadingCalls, [true, false]);
  });

  it("merges reschedule updates without reloading all tasks", async () => {
    const renderCalls = [];
    const summaryCalls = [];
    state.tasksCache = [
      {
        id: "task-a",
        title: "A",
        scheduleStatus: "scheduled",
        scheduledInstances: [{ start: "2020-01-07T09:00:00.000Z", end: "2020-01-07T10:00:00.000Z" }]
      },
      { id: "task-b", title: "B", scheduleStatus: "scheduled" }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-1" }];

    await handleReschedule({
      rescheduleButtons,
      scheduleStatus,
      requestRescheduleFn: async () => ({
        ok: true,
        scheduled: 1,
        unscheduled: 0,
        ignored: 0,
        deleted: 0,
        updatedTasks: [
          {
            id: "task-a",
            title: "A",
            scheduleStatus: "scheduled",
            scheduledStart: "2026-01-07T09:00:00.000Z"
          }
        ]
      }),
      loadTasksFn: async () => {
        throw new Error("full task reload should not run");
      },
      renderTimeMapsAndTasksFn: (timeMaps) => {
        renderCalls.push(timeMaps);
      },
      updateScheduleSummaryFn: async (tasks) => {
        summaryCalls.push(tasks.map((task) => `${task.id}:${task.scheduleStatus}`));
        return { unscheduledTasks: [] };
      }
    });

    assert.strictEqual(state.tasksCache[0].scheduleStatus, "scheduled");
    assert.strictEqual(state.tasksCache[1].scheduleStatus, "scheduled");
    assert.deepStrictEqual(renderCalls, [[{ id: "tm-1" }]]);
    assert.deepStrictEqual(summaryCalls, [["task-a:scheduled", "task-b:scheduled"]]);
  });

  it("refreshes expired calendar blocks already moved by an earlier schedule run", async () => {
    const expired = { start: "2020-01-07T09:00:00.000Z", end: "2020-01-07T10:00:00.000Z" };
    const upcoming = { start: "2099-01-07T09:00:00.000Z", end: "2099-01-07T10:00:00.000Z" };
    const cachedTask = { id: "task-a", title: "A", scheduleStatus: "scheduled", scheduledInstances: [expired] };
    const savedTask = { ...cachedTask, scheduledInstances: [upcoming] };
    state.tasksCache = [cachedTask];
    assert.strictEqual(getScheduledEvents(state.tasksCache)[0].start.toISOString(), expired.start);

    let renderedStarts;
    await handleReschedule({
      rescheduleButtons,
      scheduleStatus,
      requestRescheduleFn: async () => ({ ok: true, scheduled: 1, updatedTasks: [] }),
      loadTasksFn: (options) => loadTasks({
        ...options,
        getAllTasksFn: async () => [savedTask],
        ensureTaskIdsFn: async (tasks) => tasks,
        migrateSectionsAndTasksFn: async (tasks) => ({ tasks, settings: {} }),
        ensureDefaultSectionsPresentFn: async () => {},
        renderSectionsFn: () => {},
        renderFavoriteShortcutsFn: () => {},
        renderTaskSectionOptionsFn: () => {},
        renderTaskTimeMapOptionsFn: () => {},
        renderTimeMapsAndTasksFn: (_timeMaps, renderOptions) => {
          assert.strictEqual(renderOptions.preserveNotes, true);
          renderedStarts = getScheduledEvents(state.tasksCache).map((event) => event.start.toISOString());
        },
        refreshOpenRepeatCompleteModalFn: () => {},
        syncNotificationToggleStateFn: () => {}
      }),
      renderTimeMapsAndTasksFn: () => {},
      updateScheduleSummaryFn: async (tasks) => {
        assert.deepStrictEqual(tasks, [savedTask]);
        return { unscheduledTasks: [] };
      }
    });

    assert.deepStrictEqual(renderedStarts, [upcoming.start]);
  });

  it("reports reschedule errors and still triggers refresh work", async () => {
    const loadingCalls = [];
    const warnings = [];
    const summaryCalls = [];

    await handleReschedule({
      rescheduleButtons,
      scheduleStatus,
      pendingSettingsSave: Promise.reject(new Error("save failed")),
      warnFn: (...args) => warnings.push(args[0]),
      setRescheduleButtonsLoadingFn: (_buttons, isLoading) => {
        loadingCalls.push(isLoading);
      },
      requestRescheduleFn: async () => {
        throw new Error("runtime failed");
      },
      loadTasksFn: async () => ["task-b"],
      updateScheduleSummaryFn: async (tasks) => {
        summaryCalls.push(tasks);
      }
    });

    assert.deepStrictEqual(loadingCalls, [true, false]);
    assert.deepStrictEqual(warnings, ["Failed to save settings before scheduling."]);
    assert.strictEqual(scheduleStatus.textContent, "Error: runtime failed");
    assert.deepStrictEqual(summaryCalls, [["task-b"]]);
  });

  it("treats non-ok reschedule responses as errors and still refreshes", async () => {
    const summaryCalls = [];

    await handleReschedule({
      rescheduleButtons,
      scheduleStatus,
      requestRescheduleFn: async () => ({ ok: false, error: "scheduler blocked" }),
      loadTasksFn: async () => ["task-c"],
      updateScheduleSummaryFn: async (tasks) => {
        summaryCalls.push(tasks);
      }
    });

    assert.strictEqual(scheduleStatus.textContent, "Error: scheduler blocked");
    assert.deepStrictEqual(summaryCalls, [["task-c"]]);
  });

  it("registers the tasks-updated listener only during explicit initialization", async () => {
    cleanupTasksUpdatedListener();
    windowListeners.clear();
    installDomStubs();
    await import("../src/ui/tasks/tasks-actions.js?before-settings-hydration");
    assert.strictEqual(windowListeners.has("skedpal:tasks-updated"), false);
    initTasksUpdatedListener();
    assert.strictEqual(typeof windowListeners.get("skedpal:tasks-updated"), "function");
    cleanupTasksUpdatedListener();
    assert.strictEqual(windowListeners.has("skedpal:tasks-updated"), false);
  });

  it("does not queue a second render after quick add refreshed the task list", () => {
    cleanupTasksUpdatedListener();
    initTasksUpdatedListener();
    const setTimeout = global.setTimeout;
    const delays = [];
    global.setTimeout = (_callback, delay) => {delays.push(delay); return 1;};
    try {
      const onTasksUpdated = windowListeners.get("skedpal:tasks-updated");
      onTasksUpdated({ detail: { cacheRefreshed: true } });
      assert.deepEqual(delays, []);
      onTasksUpdated({ detail: { cacheRefreshed: false } });
      assert.deepEqual(delays, [100]);
    } finally {
      cleanupTasksUpdatedListener();
      global.setTimeout = setTimeout;
    }
  });
});
