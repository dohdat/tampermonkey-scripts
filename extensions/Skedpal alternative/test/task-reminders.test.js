import assert from "assert";
import { beforeEach, describe, it } from "mocha";

import {
  buildReminderTaskUpdate,
  buildReminderTaskUpdates,
  buildReminderEntry,
  getActiveReminderTypeSummary,
  mergeReminderEntries,
  normalizeReminders,
  removeReminderEntry
} from "../src/ui/tasks/task-reminders-helpers.js";
import { buildReminderLabel } from "../src/ui/tasks/task-reminder-preview.js";
import {
  shouldEnableReminderAddButton,
  shouldEnableReminderSaveButton
} from "../src/ui/tasks/task-reminder-modal-state.js";
import {
  formatDueSoonDeadlineDate,
  formatReminderBannerMessage,
  getOverdueReminderCounts,
  getReminderCountTotal
} from "../src/ui/tasks/task-reminder-notification-summary.js";
import { state } from "../src/ui/state/page-state.js";
import { domRefs, TASK_DEADLINE_NOTIFICATION_SOURCE } from "../src/ui/constants.js";

describe("task reminders", () => {
  beforeEach(() => {
    state.notificationCenterOpen = false;
    state.notificationCenterTab = "notifications";
    state.notificationActivityItems = [];
    state.tasksCache = [];
    state.rescheduleFallbackNoticeHydrated = true;
    state.rescheduleFallbackNoticeActive = false;
    state.rescheduleFallbackNoticeCount = 0;
    state.rescheduleFallbackNoticeMessage = "";
    state.rescheduleFallbackNoticeTaskIds = [];
    state.rescheduleFallbackNoticeSignature = "";
    state.rescheduleFallbackNoticeDismissedSignature = "";
  });

  it("builds a reminder update only when new reminder days are added", () => {
    const now = new Date("2026-04-15T12:00:00.000Z");
    const task = {
      id: "task-1",
      reminders: [
        {
          id: "existing-once",
          days: 2,
          remindAt: "2026-04-17T12:00:00.000Z",
          cadence: "once"
        }
      ]
    };

    const unchanged = buildReminderTaskUpdate(task, [2], [], now);
    assert.strictEqual(unchanged.changed, false);

    const updated = buildReminderTaskUpdate(task, [3], [5], now);
    assert.strictEqual(updated.changed, true);
    assert.strictEqual(updated.task.reminders.length, 3);
    assert.ok(updated.task.reminders.some((entry) => entry.days === 3));
    assert.ok(updated.task.reminders.some((entry) => entry.days === 5 && entry.cadence === "repeat"));
  });

  it("builds reminder updates across multiple selected tasks", () => {
    const now = new Date("2026-04-15T12:00:00.000Z");
    const tasks = [
      {
        id: "task-1",
        reminders: []
      },
      {
        id: "task-2",
        reminders: [
          {
            id: "existing",
            days: 4,
            remindAt: "2026-04-19T12:00:00.000Z",
            cadence: "once"
          }
        ]
      }
    ];

    const result = buildReminderTaskUpdates(tasks, ["task-1", "task-2", "task-1"], [4], [7], now);

    assert.strictEqual(result.changed, true);
    assert.strictEqual(result.updates.length, 2);
    assert.ok(result.updates.every((task) => task.reminders.some((entry) => entry.days === 7)));
    assert.strictEqual(
      result.updates.find((task) => task.id === "task-2").reminders.filter((entry) => entry.days === 4).length,
      1
    );
  });

  it("validates reminder add-button and save-button enablement", () => {
    assert.strictEqual(shouldEnableReminderAddButton({ value: "3" }), true);
    assert.strictEqual(shouldEnableReminderAddButton({ value: "0" }), false);
    assert.strictEqual(shouldEnableReminderAddButton({ value: "abc" }), false);

    const tasks = [{ id: "task-1", reminders: [] }];
    assert.strictEqual(shouldEnableReminderSaveButton(tasks, [], new Set([3]), new Set()), false);
    assert.strictEqual(shouldEnableReminderSaveButton([], ["task-1"], new Set([3]), new Set()), false);
    assert.strictEqual(
      shouldEnableReminderSaveButton(tasks, ["task-1"], new Set([3]), new Set()),
      true
    );
    assert.strictEqual(shouldEnableReminderSaveButton(tasks, ["task-1"], undefined, undefined), false);
  });

  it("formats reminder labels across offset and recurring variants", () => {
    assert.ok(
      buildReminderLabel({
        days: 10 / 86400,
        remindAt: "2026-04-15T12:00:10.000Z",
        cadence: "once"
      }).includes("In 10 seconds")
    );
    assert.ok(
      buildReminderLabel({
        days: (30 * 60) / 86400,
        remindAt: "2026-04-15T12:30:00.000Z",
        cadence: "once"
      }).includes("In 30 minutes")
    );
    assert.ok(
      buildReminderLabel({
        days: (2 * 60 * 60) / 86400,
        remindAt: "2026-04-15T14:00:00.000Z",
        cadence: "once"
      }).includes("In 2 hours")
    );
    assert.strictEqual(
      buildReminderLabel({
        days: 0,
        remindAt: "",
        cadence: "once"
      }),
      "Soon at Unknown date Unknown time"
    );
    assert.ok(
      buildReminderLabel({
        days: 1,
        remindAt: "2026-04-16T12:00:00.000Z",
        cadence: "repeat",
        repeatMode: "custom"
      }).includes("Every 1 day recurring")
    );
  });

  it("formats due soon notification banner copy with the nearest deadline", () => {
    const earlierDeadline = new Date(2026, 5, 14).toISOString();
    const laterDeadline = new Date(2026, 6, 1).toISOString();
    const deadlineLabel = formatDueSoonDeadlineDate(earlierDeadline);
    const counts = getOverdueReminderCounts([
      {
        deadline: laterDeadline,
        reminders: [
          { id: "normal", remindAt: "2026-06-13T10:00:00.000Z" },
          {
            id: "deadline-later",
            deadline: laterDeadline,
            source: TASK_DEADLINE_NOTIFICATION_SOURCE
          },
          {
            id: "deadline-earlier",
            deadline: earlierDeadline,
            source: TASK_DEADLINE_NOTIFICATION_SOURCE
          }
        ]
      }
    ], (task) => task.reminders);

    assert.strictEqual(counts.overdueReminders, 1);
    assert.strictEqual(counts.dueSoonNotifications, 2);
    assert.strictEqual(counts.earliestDueSoonDeadline, earlierDeadline);
    assert.strictEqual(getReminderCountTotal(counts), 3);
    assert.strictEqual(formatReminderBannerMessage(counts), `1 overdue reminder, Due soon: ${deadlineLabel}`);
    assert.strictEqual(
      formatReminderBannerMessage({ dueSoonNotifications: 1 }),
      "1 due soon notification"
    );
    assert.strictEqual(formatDueSoonDeadlineDate("not-a-date"), "");
  });

  it("updates the red counter without showing an automatic reminder banner", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const {
      openReminderNotifications,
      renderTaskReminderBadge
    } = await import("../src/ui/tasks/task-reminders.js");
    global.document = originalDocument;
    const originalGetElementById = global.document?.getElementById;
    if (global.document) {
      global.document.getElementById = () => null;
    }

    class FakeElement {
      constructor() {
        this._classSet = new Set(["hidden"]);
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
        this.textContent = "";
        this.onclick = null;
        this._listeners = new Map();
      }

      addEventListener(type, handler) {
        if (!this._listeners.has(type)) {
          this._listeners.set(type, new Set());
        }
        this._listeners.get(type).add(handler);
      }

      removeEventListener(type, handler) {
        this._listeners.get(type)?.delete(handler);
      }
    }

    const badge = new FakeElement();
    const banner = new FakeElement();
    const message = new FakeElement();
    const zoomButton = new FakeElement();
    const undoButton = new FakeElement();
    const closeButton = new FakeElement();
    const toggleButton = new FakeElement();
    const toggleBadge = new FakeElement();
    domRefs.taskReminderBadge = badge;
    domRefs.notificationBanner = banner;
    domRefs.notificationMessage = message;
    domRefs.notificationZoomButton = zoomButton;
    domRefs.notificationUndoButton = undoButton;
    domRefs.notificationCloseButton = closeButton;
    domRefs.notificationToggleButton = toggleButton;
    domRefs.notificationToggleBadge = toggleBadge;
    const past = new Date(Date.now() - 86400000).toISOString();
    state.reminderBannerActive = false;
    state.reminderBannerCount = 0;
    state.reminderBannerDismissedCount = 0;
    state.tasksCache = [
      {
        id: "task-zoom",
        section: "section-1",
        subsection: "sub-1",
        reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: "" }]
      }
    ];
    renderTaskReminderBadge([
      {
        id: "task-zoom",
        section: "section-1",
        subsection: "sub-1",
        reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: "" }]
      }
    ]);
    assert.strictEqual(badge.classList.contains("hidden"), true);
    assert.strictEqual(badge.textContent, "");
    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(message.textContent, "");
    assert.strictEqual(zoomButton.classList.contains("hidden"), true);
    assert.strictEqual(zoomButton._listeners.get("click")?.size || 0, 0);
    assert.strictEqual(toggleBadge.classList.contains("hidden"), false);

    assert.strictEqual(openReminderNotifications({ force: true }), true);
    assert.strictEqual(banner.classList.contains("hidden"), false);
    assert.strictEqual(message.textContent, "1 overdue reminder");
    assert.strictEqual(zoomButton.classList.contains("hidden"), false);
    assert.strictEqual(zoomButton._listeners.get("click")?.size, 1);

    closeButton.onclick?.();
    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(state.reminderBannerDismissedCount, 1);
    assert.strictEqual(openReminderNotifications(), false);
    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(openReminderNotifications({ force: true }), true);
    assert.strictEqual(banner.classList.contains("hidden"), false);

    state.tasksCache = [];
    assert.strictEqual(openReminderNotifications(), false);
    assert.strictEqual(banner.classList.contains("hidden"), true);

    renderTaskReminderBadge([
      {
        id: "task-zoom",
        section: "section-1",
        subsection: "sub-1",
        reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: past }]
      }
    ]);
    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(message.textContent, "1 overdue reminder");
    assert.strictEqual(zoomButton.classList.contains("hidden"), true);
    assert.strictEqual(zoomButton._listeners.get("click")?.size || 0, 0);

    renderTaskReminderBadge([
      {
        id: "task-zoom",
        completed: true,
        reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: "" }]
      }
    ]);
    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(message.textContent, "1 overdue reminder");
    assert.strictEqual(zoomButton.classList.contains("hidden"), true);

    state.tasksCache = [];
    assert.strictEqual(openReminderNotifications(), false);
    domRefs.notificationBanner = null;
    assert.strictEqual(openReminderNotifications({ force: true }), false);
    domRefs.notificationBanner = banner;
    if (global.document) {
      global.document.getElementById = originalGetElementById;
    }
  });

  it("keeps reminder counters out of automatic banners", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const { renderTaskReminderBadge } = await import("../src/ui/tasks/task-reminders.js");
    global.document = originalDocument;
    const originalGetElementById = global.document?.getElementById;
    if (global.document) {
      global.document.getElementById = () => null;
    }

    class FakeElement {
      constructor() {
        this._classSet = new Set(["hidden"]);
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
        this.textContent = "";
        this.onclick = null;
      }
    }

    const banner = new FakeElement();
    const message = new FakeElement();
    const undoButton = new FakeElement();
    const closeButton = new FakeElement();
    const toggleButton = new FakeElement();
    const toggleBadge = new FakeElement();
    domRefs.notificationBanner = banner;
    domRefs.notificationMessage = message;
    domRefs.notificationUndoButton = undoButton;
    domRefs.notificationCloseButton = closeButton;
    domRefs.notificationToggleButton = toggleButton;
    domRefs.notificationToggleBadge = toggleBadge;

    const past = new Date(Date.now() - 86400000).toISOString();
    state.reminderBannerActive = false;
    state.reminderBannerCount = 0;
    state.reminderBannerDismissedCount = 0;
    banner.classList.remove("hidden");
    message.textContent = "Existing notice";

    renderTaskReminderBadge([{ reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: "" }] }]);
    assert.strictEqual(message.textContent, "Existing notice");

    banner.classList.add("hidden");
    state.reminderBannerDismissedCount = 1;
    renderTaskReminderBadge([{ reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: "" }] }]);
    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(toggleBadge.classList.contains("hidden"), false);

    state.reminderBannerDismissedCount = 0;
    renderTaskReminderBadge([{ reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: "" }] }]);
    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(message.textContent, "Existing notice");
    assert.strictEqual(state.reminderBannerCount, 1);

    state.reminderBannerActive = true;
    banner.classList.remove("hidden");
    renderTaskReminderBadge([]);
    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(state.reminderBannerDismissedCount, 0);
    assert.strictEqual(toggleBadge.classList.contains("hidden"), true);
    if (global.document) {
      global.document.getElementById = originalGetElementById;
    }
  });

  it("keeps the zoom button hidden when no task id is available", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const { renderTaskReminderBadge } = await import("../src/ui/tasks/task-reminders.js");
    global.document = originalDocument;
    const originalGetElementById = global.document?.getElementById;
    if (global.document) {
      global.document.getElementById = () => null;
    }

    class FakeElement {
      constructor() {
        this._classSet = new Set(["hidden"]);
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
        this.textContent = "";
        this._listeners = new Map();
      }

      addEventListener(type, handler) {
        if (!this._listeners.has(type)) {
          this._listeners.set(type, new Set());
        }
        this._listeners.get(type).add(handler);
      }

      removeEventListener(type, handler) {
        this._listeners.get(type)?.delete(handler);
      }
    }

    const banner = new FakeElement();
    const message = new FakeElement();
    const zoomButton = new FakeElement();
    const undoButton = new FakeElement();
    const closeButton = new FakeElement();
    domRefs.notificationBanner = banner;
    domRefs.notificationMessage = message;
    domRefs.notificationZoomButton = zoomButton;
    domRefs.notificationUndoButton = undoButton;
    domRefs.notificationCloseButton = closeButton;

    const past = new Date(Date.now() - 86400000).toISOString();
    state.reminderBannerActive = false;
    state.reminderBannerDismissedCount = 0;
    renderTaskReminderBadge([
      { reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: "" }] }
    ]);

    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(zoomButton.classList.contains("hidden"), true);
    assert.strictEqual(zoomButton._listeners.get("click")?.size || 0, 0);
    if (global.document) {
      global.document.getElementById = originalGetElementById;
    }
  });

  it("keeps automatic reminder banners hidden when the zoom button is missing", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const { renderTaskReminderBadge } = await import("../src/ui/tasks/task-reminders.js");
    global.document = originalDocument;
    const originalGetElementById = global.document?.getElementById;
    if (global.document) {
      global.document.getElementById = () => null;
    }

    class FakeElement {
      constructor() {
        this._classSet = new Set(["hidden"]);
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
        this.textContent = "";
      }
    }

    const banner = new FakeElement();
    const message = new FakeElement();
    const undoButton = new FakeElement();
    const closeButton = new FakeElement();
    domRefs.notificationBanner = banner;
    domRefs.notificationMessage = message;
    domRefs.notificationZoomButton = null;
    domRefs.notificationUndoButton = undoButton;
    domRefs.notificationCloseButton = closeButton;

    const past = new Date(Date.now() - 86400000).toISOString();
    state.reminderBannerActive = false;
    state.reminderBannerDismissedCount = 0;
    renderTaskReminderBadge([
      { id: "task-zoom", reminders: [{ id: "r1", days: 1, remindAt: past, dismissedAt: "" }] }
    ]);

    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(message.textContent, "");
    if (global.document) {
      global.document.getElementById = originalGetElementById;
    }
  });

  it("hides the existing reminder list when empty", async () => {
    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.dataset = {};
        this.attributes = {};
        this.className = "";
        this._innerHTML = "";
        this.textContent = "";
        this.value = "";
        this._listeners = new Map();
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

      setAttribute(name, value) {
        this.attributes[name] = value;
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }

      addEventListener(type, handler) {
        if (!this._listeners.has(type)) {
          this._listeners.set(type, new Set());
        }
        this._listeners.get(type).add(handler);
      }

      removeEventListener(type, handler) {
        this._listeners.get(type)?.delete(handler);
      }

      focus() {}
    }

    const originalDocument = global.document;
    global.document = {
      body: new FakeElement("body"),
      createElement: (tag) => new FakeElement(tag),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.document.body.classList = {
      add: () => {},
      remove: () => {}
    };

    const taskReminderModal = new FakeElement("div");
    const taskReminderDays = new FakeElement("div");
    const taskReminderCustomInput = new FakeElement("input");
    taskReminderCustomInput.focusCount = 0;
    taskReminderCustomInput.focus = () => {
      taskReminderCustomInput.focusCount += 1;
    };
    const taskReminderCustomAdd = new FakeElement("button");
    const taskReminderRepeatInput = new FakeElement("input");
    taskReminderRepeatInput.focusCount = 0;
    taskReminderRepeatInput.focus = () => {
      taskReminderRepeatInput.focusCount += 1;
    };
    const taskReminderRepeatMode = new FakeElement("select");
    taskReminderRepeatMode.value = "last-reminded";
    const taskReminderRepeatAdd = new FakeElement("button");
    const taskReminderExistingWrap = new FakeElement("div");
    const taskReminderExistingList = new FakeElement("div");
    const taskReminderExistingEmpty = new FakeElement("p");
    const taskReminderSaveBtn = new FakeElement("button");
    const closeBtn = new FakeElement("button");

    domRefs.taskReminderModal = taskReminderModal;
    domRefs.taskReminderDays = taskReminderDays;
    domRefs.taskReminderCustomInput = taskReminderCustomInput;
    domRefs.taskReminderCustomAdd = taskReminderCustomAdd;
    domRefs.taskReminderRepeatInput = taskReminderRepeatInput;
    domRefs.taskReminderRepeatMode = taskReminderRepeatMode;
    domRefs.taskReminderRepeatAdd = taskReminderRepeatAdd;
    domRefs.taskReminderExistingWrap = taskReminderExistingWrap;
    domRefs.taskReminderExistingList = taskReminderExistingList;
    domRefs.taskReminderExistingEmpty = taskReminderExistingEmpty;
    domRefs.taskReminderSaveBtn = taskReminderSaveBtn;
    domRefs.taskReminderCloseButtons = [closeBtn];

    state.tasksCache = [{ id: "task-empty", reminders: [] }];

    const module = await import("../src/ui/tasks/task-reminders.js");
    module.initTaskReminderModal();
    module.openTaskReminderModal("task-empty");

    assert.strictEqual(taskReminderCustomAdd.disabled, true);
    assert.strictEqual(taskReminderRepeatAdd.disabled, true);
    assert.strictEqual(taskReminderSaveBtn.disabled, true);
    assert.strictEqual(taskReminderExistingWrap.classList.contains("hidden"), false);
    assert.strictEqual(taskReminderExistingList.classList.contains("hidden"), true);
    assert.strictEqual(taskReminderExistingEmpty.classList.contains("hidden"), false);

    const preset = taskReminderDays.children.find((button) => button.dataset.reminderDay === "5");
    const [handleDayClick] = taskReminderDays._listeners.get("click");
    const presetClick = { target: { closest: () => preset } };
    assert.strictEqual(preset.attributes["aria-pressed"], "false");
    handleDayClick(presetClick);
    assert.strictEqual(preset.attributes["aria-pressed"], "true");
    handleDayClick(presetClick);
    assert.strictEqual(preset.attributes["aria-pressed"], "false");

    module.cleanupTaskReminderModal();
    global.document = originalDocument;
  });

  it("opens the reminder modal and renders existing reminders", async () => {
    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.dataset = {};
        this.attributes = {};
        this.className = "";
        this.textContent = "";
        this.value = "";
        this._listeners = new Map();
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

      set innerHTML(value) {
        this._innerHTML = value;
        if (value === "") {
          this.children = [];
        }
      }

      get innerHTML() {
        return this._innerHTML;
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
      }

      addEventListener(type, handler) {
        if (!this._listeners.has(type)) {
          this._listeners.set(type, new Set());
        }
        this._listeners.get(type).add(handler);
      }

      removeEventListener(type, handler) {
        this._listeners.get(type)?.delete(handler);
      }

      focus() {}
    }

    const originalDocument = global.document;
    const originalSetTimeout = global.setTimeout;
    global.document = {
      body: new FakeElement("body"),
      createElement: (tag) => new FakeElement(tag),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.document.body.classList = {
      add: () => {},
      remove: () => {}
    };
    global.setTimeout = (handler) => {
      handler();
      return 0;
    };

    const taskReminderModal = new FakeElement("div");
    taskReminderModal.classList.add("hidden");
    const taskReminderDays = new FakeElement("div");
    const taskReminderCustomInput = new FakeElement("input");
    taskReminderCustomInput.focusCount = 0;
    taskReminderCustomInput.focus = () => {
      taskReminderCustomInput.focusCount += 1;
    };
    const taskReminderCustomAdd = new FakeElement("button");
    const taskReminderRepeatInput = new FakeElement("input");
    taskReminderRepeatInput.focusCount = 0;
    taskReminderRepeatInput.focus = () => {
      taskReminderRepeatInput.focusCount += 1;
    };
    const taskReminderRepeatMode = new FakeElement("select");
    taskReminderRepeatMode.value = "last-reminded";
    const taskReminderRepeatAdd = new FakeElement("button");
    const taskReminderExistingWrap = new FakeElement("div");
    const taskReminderExistingList = new FakeElement("div");
    const taskReminderExistingEmpty = new FakeElement("p");
    const taskReminderSaveBtn = new FakeElement("button");
    const closeBtn = new FakeElement("button");

    domRefs.taskReminderModal = taskReminderModal;
    domRefs.taskReminderDays = taskReminderDays;
    domRefs.taskReminderCustomInput = taskReminderCustomInput;
    domRefs.taskReminderCustomAdd = taskReminderCustomAdd;
    domRefs.taskReminderRepeatInput = taskReminderRepeatInput;
    domRefs.taskReminderRepeatMode = taskReminderRepeatMode;
    domRefs.taskReminderRepeatAdd = taskReminderRepeatAdd;
    domRefs.taskReminderExistingWrap = taskReminderExistingWrap;
    domRefs.taskReminderExistingList = taskReminderExistingList;
    domRefs.taskReminderExistingEmpty = taskReminderExistingEmpty;
    domRefs.taskReminderSaveBtn = taskReminderSaveBtn;
    domRefs.taskReminderCloseButtons = [closeBtn];

    function findByTestAttr(root, value) {
      if (!root) {return null;}
      if (root.attributes?.["data-test-skedpal"] === value) {return root;}
      for (const child of root.children || []) {
        const found = findByTestAttr(child, value);
        if (found) {return found;}
      }
      return null;
    }

    const fiveMinutesDays = (5 * 60) / 86400;
    const ninetyMinutesDays = (90 * 60) / 86400;
    state.tasksCache = [
      {
        id: "task-1",
        reminders: [
          { id: "r1", days: 2, remindAt: "2026-01-11T10:00:00.000Z", dismissedAt: "" },
          { id: "r2", days: 1, remindAt: "2026-01-10T10:00:00.000Z", dismissedAt: "" },
          { id: "r3", days: 4, remindAt: "2026-01-12T10:00:00.000Z", dismissedAt: "2026-01-09T10:00:00.000Z" },
          { id: "r4", days: 6, remindAt: "invalid-date", dismissedAt: "" },
          { id: "r5", days: fiveMinutesDays, remindAt: "2026-01-10T10:05:00.000Z", dismissedAt: "" },
          { id: "r6", days: ninetyMinutesDays, remindAt: "2026-01-10T11:30:00.000Z", dismissedAt: "" }
        ]
      }
    ];
    const savedTasks = [];
    let reloadCount = 0;

    const module = await import("../src/ui/tasks/task-reminders.js");
    module.initTaskReminderModal({
      persistence: {
        reloadTasksFn: async () => {
          reloadCount += 1;
        },
        saveTaskFn: async (task) => {
          state.tasksCache = [task];
          savedTasks.push(task);
        }
      }
    });
    module.openTaskReminderModal("task-1");

    assert.strictEqual(taskReminderModal.classList.contains("hidden"), false);
    assert.strictEqual(taskReminderRepeatInput.focusCount, 1);
    assert.strictEqual(taskReminderCustomInput.focusCount, 0);
    assert.strictEqual(taskReminderExistingList.children.length, 6);
    const removeBtn = findByTestAttr(taskReminderExistingList, "task-reminder-remove");
    assert.ok(removeBtn);
    assert.strictEqual(removeBtn.attributes["data-skedpal-tooltip"], "Remove reminder");
    assert.ok(removeBtn.children[0].innerHTML.includes("<svg"));
    assert.ok(
      (taskReminderExistingList.children[0].children[0].textContent || "").includes("In 1 day")
    );
    assert.ok(
      [...taskReminderExistingList.children].some((row) =>
        (row.children[0]?.textContent || "").includes("minutes")
      )
    );
    assert.ok(
      [...taskReminderExistingList.children].some((row) =>
        (row.children[0]?.textContent || "").includes("hours")
      )
    );
    assert.ok(findByTestAttr(taskReminderExistingList, "task-reminder-existing-dismissed"));
    const dayHandlers = taskReminderDays._listeners.get("click");
    const presetDayBtn = { dataset: { reminderDay: "5" } };
    [...dayHandlers][0]({
      target: {
        closest: (selector) => {
          if (selector === "[data-reminder-day], [data-reminder-seconds]") {return presetDayBtn;}
          return null;
        }
      }
    });
    assert.strictEqual(taskReminderSaveBtn.disabled, false);
    [...dayHandlers][0]({
      target: {
        closest: (selector) => {
          if (selector === "[data-reminder-day], [data-reminder-seconds]") {return presetDayBtn;}
          return null;
        }
      }
    });
    assert.strictEqual(taskReminderSaveBtn.disabled, true);

    assert.strictEqual(taskReminderCustomAdd.disabled, true);
    assert.strictEqual(taskReminderSaveBtn.disabled, true);
    taskReminderCustomInput.value = "1";
    [...(taskReminderCustomInput._listeners.get("input") || [])][0]();
    assert.strictEqual(taskReminderCustomAdd.disabled, false);
    assert.strictEqual(taskReminderSaveBtn.disabled, true);
    const addHandlers = taskReminderCustomAdd._listeners.get("click");
    [...addHandlers][0]();
    assert.strictEqual(taskReminderCustomAdd.disabled, true);
    assert.strictEqual(taskReminderSaveBtn.disabled, true);
    assert.strictEqual(findByTestAttr(taskReminderExistingList, "task-reminder-pending-item"), null);

    taskReminderCustomInput.value = "3";
    [...(taskReminderCustomInput._listeners.get("input") || [])][0]();
    assert.strictEqual(taskReminderCustomAdd.disabled, false);
    assert.strictEqual(taskReminderSaveBtn.disabled, true);
    [...addHandlers][0]();
    assert.strictEqual(taskReminderCustomAdd.disabled, true);
    assert.strictEqual(taskReminderSaveBtn.disabled, false);
    const pendingRow = findByTestAttr(taskReminderExistingList, "task-reminder-pending-item");
    assert.ok(pendingRow);
    const pendingBadge = findByTestAttr(pendingRow, "task-reminder-pending-badge");
    assert.strictEqual(pendingBadge?.textContent, "Unsaved");
    const pendingRemoveBtn = findByTestAttr(pendingRow, "task-reminder-remove");
    assert.ok(pendingRemoveBtn);
    const removeHandlers = taskReminderExistingList._listeners.get("click");
    [...removeHandlers][0]({
      target: {
        closest: (selector) => {
          if (selector === "[data-reminder-pending-day]") {return pendingRemoveBtn;}
          return null;
        }
      }
    });
    assert.strictEqual(findByTestAttr(taskReminderExistingList, "task-reminder-pending-item"), null);
    assert.strictEqual(state.tasksCache[0].reminders.length, 6);
    assert.strictEqual(taskReminderSaveBtn.disabled, true);
    await [...removeHandlers][0]({
      target: {
        closest: (selector) => {
          if (selector === "[data-reminder-remove-id]") {return removeBtn;}
          return null;
        }
      }
    });
    assert.strictEqual(savedTasks.length, 1);
    assert.strictEqual(reloadCount, 1);
    assert.strictEqual(state.tasksCache[0].reminders.length, 5);

    assert.strictEqual(taskReminderRepeatAdd.disabled, true);
    taskReminderRepeatInput.value = "4";
    [...(taskReminderRepeatInput._listeners.get("input") || [])][0]();
    assert.strictEqual(taskReminderRepeatAdd.disabled, false);
    const repeatHandlers = taskReminderRepeatAdd._listeners.get("click");
    [...repeatHandlers][0]();
    assert.strictEqual(taskReminderRepeatAdd.disabled, true);
    assert.strictEqual(taskReminderSaveBtn.disabled, false);
    assert.ok(
      [...taskReminderExistingList.children].some((row) =>
        (row.children[0]?.textContent || "").includes("Every 4 days from last reminded day")
      )
    );
    await [...(taskReminderSaveBtn._listeners.get("click") || [])][0]();
    assert.strictEqual(savedTasks.length, 2);
    assert.strictEqual(reloadCount, 2);
    assert.strictEqual(savedTasks[1].reminders.some((entry) => entry.days === 3), false);
    assert.ok(
      savedTasks[1].reminders.some((entry) => entry.days === 4 && entry.cadence === "repeat")
    );
    assert.strictEqual(taskReminderModal.classList.contains("hidden"), true);

    module.cleanupTaskReminderModal();
    global.document = originalDocument;
    global.setTimeout = originalSetTimeout;
  });

  it("keeps the reminder save button disabled in bulk mode until there is a real change", async () => {
    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.dataset = {};
        this.attributes = {};
        this.className = "";
        this.textContent = "";
        this.value = "";
        this._listeners = new Map();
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

      set innerHTML(value) {
        this._innerHTML = value;
        if (value === "") {
          this.children = [];
        }
      }

      get innerHTML() {
        return this._innerHTML;
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
      }

      addEventListener(type, handler) {
        if (!this._listeners.has(type)) {
          this._listeners.set(type, new Set());
        }
        this._listeners.get(type).add(handler);
      }

      removeEventListener(type, handler) {
        this._listeners.get(type)?.delete(handler);
      }

      focus() {}
    }

    const originalDocument = global.document;
    const originalSetTimeout = global.setTimeout;
    const originalWindow = global.window;
    global.document = {
      body: new FakeElement("body"),
      createElement: (tag) => new FakeElement(tag),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.document.body.classList = {
      add: () => {},
      remove: () => {}
    };
    global.setTimeout = () => 0;
    global.window = {
      clearTimeout: () => {},
      setTimeout: () => 0
    };

    const taskReminderModal = new FakeElement("div");
    taskReminderModal.classList.add("hidden");
    const taskReminderDays = new FakeElement("div");
    const taskReminderCustomInput = new FakeElement("input");
    taskReminderCustomInput.focusCount = 0;
    taskReminderCustomInput.focus = () => {
      taskReminderCustomInput.focusCount += 1;
    };
    const taskReminderCustomAdd = new FakeElement("button");
    const taskReminderRepeatInput = new FakeElement("input");
    taskReminderRepeatInput.focusCount = 0;
    taskReminderRepeatInput.focus = () => {
      taskReminderRepeatInput.focusCount += 1;
    };
    const taskReminderRepeatMode = new FakeElement("select");
    taskReminderRepeatMode.value = "last-reminded";
    const taskReminderRepeatAdd = new FakeElement("button");
    const taskReminderExistingWrap = new FakeElement("div");
    const taskReminderExistingList = new FakeElement("div");
    const taskReminderExistingEmpty = new FakeElement("p");
    const taskReminderSaveBtn = new FakeElement("button");
    const closeBtn = new FakeElement("button");
    const notificationBanner = new FakeElement("div");
    notificationBanner.classList.add("hidden");
    const notificationMessage = new FakeElement("div");
    const notificationUndoButton = new FakeElement("button");
    const notificationCloseButton = new FakeElement("button");

    domRefs.taskReminderModal = taskReminderModal;
    domRefs.taskReminderDays = taskReminderDays;
    domRefs.taskReminderCustomInput = taskReminderCustomInput;
    domRefs.taskReminderCustomAdd = taskReminderCustomAdd;
    domRefs.taskReminderRepeatInput = taskReminderRepeatInput;
    domRefs.taskReminderRepeatMode = taskReminderRepeatMode;
    domRefs.taskReminderRepeatAdd = taskReminderRepeatAdd;
    domRefs.taskReminderExistingWrap = taskReminderExistingWrap;
    domRefs.taskReminderExistingList = taskReminderExistingList;
    domRefs.taskReminderExistingEmpty = taskReminderExistingEmpty;
    domRefs.taskReminderSaveBtn = taskReminderSaveBtn;
    domRefs.taskReminderCloseButtons = [closeBtn];
    domRefs.notificationBanner = notificationBanner;
    domRefs.notificationMessage = notificationMessage;
    domRefs.notificationUndoButton = notificationUndoButton;
    domRefs.notificationCloseButton = notificationCloseButton;
    const savedTasks = [];
    let reloadCount = 0;

    state.tasksCache = [
      {
        id: "task-1",
        reminders: [{ id: "r1", days: 2, remindAt: "2026-01-12T10:00:00.000Z", dismissedAt: "" }]
      },
      {
        id: "task-2",
        reminders: [{ id: "r2", days: 2, remindAt: "2026-01-12T10:00:00.000Z", dismissedAt: "" }]
      }
    ];

    const module = await import("../src/ui/tasks/task-reminders.js");
    module.initTaskReminderModal({
      persistence: {
        reloadTasksFn: async () => {
          reloadCount += 1;
        },
        saveTaskFn: async (task) => {
          savedTasks.push(task);
        }
      }
    });
    module.openBulkTaskReminderModal(["task-1", "task-2"]);

    assert.strictEqual(taskReminderSaveBtn.disabled, true);
    taskReminderCustomInput.value = "2";
    [...(taskReminderCustomInput._listeners.get("input") || [])][0]();
    assert.strictEqual(taskReminderSaveBtn.disabled, true);
    [...(taskReminderCustomAdd._listeners.get("click") || [])][0]();
    assert.strictEqual(taskReminderSaveBtn.disabled, true);

    taskReminderCustomInput.value = "5";
    [...(taskReminderCustomInput._listeners.get("input") || [])][0]();
    assert.strictEqual(taskReminderSaveBtn.disabled, true);
    [...(taskReminderCustomAdd._listeners.get("click") || [])][0]();
    assert.strictEqual(taskReminderSaveBtn.disabled, false);
    await [...(taskReminderSaveBtn._listeners.get("click") || [])][0]();
    assert.strictEqual(savedTasks.length, 2);
    assert.strictEqual(reloadCount, 1);
    assert.strictEqual(notificationBanner.classList.contains("hidden"), false);
    assert.strictEqual(notificationMessage.textContent, "2 tasks reminded");

    module.cleanupTaskReminderModal();
    global.document = originalDocument;
    global.setTimeout = originalSetTimeout;
    global.window = originalWindow;
  });

  it("anchors the reminder modal near the click position", async () => {
    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.dataset = {};
        this.attributes = {};
        this.className = "";
        this.textContent = "";
        this.value = "";
        this.style = {};
        this._listeners = new Map();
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
        this.children.push(child);
        return child;
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
      }

      querySelector(selector) {
        if (selector === '[data-test-skedpal="task-reminder-panel"]') {
          return this.children.find(
            (child) => child.attributes?.["data-test-skedpal"] === "task-reminder-panel"
          );
        }
        return null;
      }

      addEventListener(type, handler) {
        if (!this._listeners.has(type)) {
          this._listeners.set(type, new Set());
        }
        this._listeners.get(type).add(handler);
      }

      removeEventListener(type, handler) {
        this._listeners.get(type)?.delete(handler);
      }
    }

    const originalDocument = global.document;
    const originalSetTimeout = global.setTimeout;
    const originalRaf = global.requestAnimationFrame;
    const originalWindow = global.window;
    const originalHTMLElement = global.HTMLElement;

    global.window = { innerWidth: 800, innerHeight: 600 };
    global.HTMLElement = FakeElement;
    global.requestAnimationFrame = (cb) => cb();
    global.document = {
      body: new FakeElement("body"),
      createElement: (tag) => new FakeElement(tag),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.document.body.classList = {
      add: () => {},
      remove: () => {}
    };
    global.setTimeout = (handler) => {
      handler();
      return 0;
    };

    const taskReminderModal = new FakeElement("div");
    taskReminderModal.classList.add("hidden");
    const taskReminderPanel = new FakeElement("div");
    taskReminderPanel.setAttribute("data-test-skedpal", "task-reminder-panel");
    taskReminderPanel.getBoundingClientRect = () => ({ width: 360, height: 420 });
    taskReminderModal.appendChild(taskReminderPanel);

    const taskReminderDays = new FakeElement("div");
    const taskReminderCustomInput = new FakeElement("input");
    const taskReminderCustomAdd = new FakeElement("button");
    const taskReminderExistingWrap = new FakeElement("div");
    const taskReminderExistingList = new FakeElement("div");
    const taskReminderExistingEmpty = new FakeElement("p");
    const taskReminderSaveBtn = new FakeElement("button");
    const closeBtn = new FakeElement("button");

    domRefs.taskReminderModal = taskReminderModal;
    domRefs.taskReminderDays = taskReminderDays;
    domRefs.taskReminderCustomInput = taskReminderCustomInput;
    domRefs.taskReminderCustomAdd = taskReminderCustomAdd;
    domRefs.taskReminderExistingWrap = taskReminderExistingWrap;
    domRefs.taskReminderExistingList = taskReminderExistingList;
    domRefs.taskReminderExistingEmpty = taskReminderExistingEmpty;
    domRefs.taskReminderSaveBtn = taskReminderSaveBtn;
    domRefs.taskReminderCloseButtons = [closeBtn];

    state.tasksCache = [{ id: "task-2", reminders: [] }];

    const module = await import("../src/ui/tasks/task-reminders.js");
    module.initTaskReminderModal();
    module.openTaskReminderModal("task-2", { event: { clientX: 200, clientY: 150 } });

    assert.strictEqual(taskReminderPanel.style.position, "fixed");
    assert.ok(taskReminderPanel.style.left);
    assert.ok(taskReminderPanel.style.top);

    module.cleanupTaskReminderModal();
    global.document = originalDocument;
    global.setTimeout = originalSetTimeout;
    global.requestAnimationFrame = originalRaf;
    global.window = originalWindow;
    global.HTMLElement = originalHTMLElement;
  });

  it("anchors the reminder modal using target bounds when click coords missing", async () => {
    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.dataset = {};
        this.attributes = {};
        this.className = "";
        this.textContent = "";
        this.value = "";
        this.style = {};
        this._listeners = new Map();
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
        this.children.push(child);
        return child;
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
      }

      querySelector(selector) {
        if (selector === '[data-test-skedpal="task-reminder-panel"]') {
          return this.children.find(
            (child) => child.attributes?.["data-test-skedpal"] === "task-reminder-panel"
          );
        }
        return null;
      }

      addEventListener(type, handler) {
        if (!this._listeners.has(type)) {
          this._listeners.set(type, new Set());
        }
        this._listeners.get(type).add(handler);
      }

      removeEventListener(type, handler) {
        this._listeners.get(type)?.delete(handler);
      }

      getBoundingClientRect() {
        return { left: 100, top: 120, width: 40, height: 20 };
      }
    }

    const originalDocument = global.document;
    const originalSetTimeout = global.setTimeout;
    const originalRaf = global.requestAnimationFrame;
    const originalWindow = global.window;
    const originalHTMLElement = global.HTMLElement;

    global.window = { innerWidth: 800, innerHeight: 600 };
    global.HTMLElement = FakeElement;
    global.requestAnimationFrame = (cb) => cb();
    global.document = {
      body: new FakeElement("body"),
      createElement: (tag) => new FakeElement(tag),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.document.body.classList = {
      add: () => {},
      remove: () => {}
    };
    global.setTimeout = (handler) => {
      handler();
      return 0;
    };

    const taskReminderModal = new FakeElement("div");
    taskReminderModal.classList.add("hidden");
    const taskReminderPanel = new FakeElement("div");
    taskReminderPanel.setAttribute("data-test-skedpal", "task-reminder-panel");
    taskReminderPanel.getBoundingClientRect = () => ({ width: 360, height: 420 });
    taskReminderModal.appendChild(taskReminderPanel);

    const taskReminderDays = new FakeElement("div");
    const taskReminderCustomInput = new FakeElement("input");
    const taskReminderCustomAdd = new FakeElement("button");
    const taskReminderExistingWrap = new FakeElement("div");
    const taskReminderExistingList = new FakeElement("div");
    const taskReminderExistingEmpty = new FakeElement("p");
    const taskReminderSaveBtn = new FakeElement("button");
    const closeBtn = new FakeElement("button");

    domRefs.taskReminderModal = taskReminderModal;
    domRefs.taskReminderDays = taskReminderDays;
    domRefs.taskReminderCustomInput = taskReminderCustomInput;
    domRefs.taskReminderCustomAdd = taskReminderCustomAdd;
    domRefs.taskReminderExistingWrap = taskReminderExistingWrap;
    domRefs.taskReminderExistingList = taskReminderExistingList;
    domRefs.taskReminderExistingEmpty = taskReminderExistingEmpty;
    domRefs.taskReminderSaveBtn = taskReminderSaveBtn;
    domRefs.taskReminderCloseButtons = [closeBtn];

    state.tasksCache = [{ id: "task-3", reminders: [] }];

    const module = await import("../src/ui/tasks/task-reminders.js");
    module.initTaskReminderModal();
    module.openTaskReminderModal("task-3", { event: { target: new FakeElement("button") } });

    assert.strictEqual(taskReminderPanel.style.position, "fixed");
    assert.ok(taskReminderPanel.style.left);
    assert.ok(taskReminderPanel.style.top);

    module.cleanupTaskReminderModal();
    global.document = originalDocument;
    global.setTimeout = originalSetTimeout;
    global.requestAnimationFrame = originalRaf;
    global.window = originalWindow;
    global.HTMLElement = originalHTMLElement;
  });

  it("filters overdue reminders and skips dismissed entries", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const { getOverdueReminders } = await import("../src/ui/tasks/task-reminders.js");
    global.document = originalDocument;

    const now = new Date("2026-01-10T10:00:00.000Z");
    const task = {
      reminders: [
        { id: "r1", days: 1, remindAt: "2026-01-09T10:00:00.000Z", dismissedAt: "" },
        { id: "r2", days: 1, remindAt: "2026-01-11T10:00:00.000Z", dismissedAt: "" },
        { id: "r3", days: 1, remindAt: "2026-01-08T10:00:00.000Z", dismissedAt: "2026-01-08T12:00:00.000Z" }
      ]
    };

    const overdue = getOverdueReminders(task, now);
    assert.strictEqual(overdue.length, 1);
    assert.strictEqual(overdue[0].id, "r1");

    const completedOverdue = getOverdueReminders({ ...task, completed: true }, now);
    assert.deepStrictEqual(completedOverdue, []);
  });

  it("returns empty overdue list for invalid dates", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const { getOverdueReminders } = await import("../src/ui/tasks/task-reminders.js");
    global.document = originalDocument;

    const overdue = getOverdueReminders({ reminders: [] }, "not-a-date");
    assert.deepStrictEqual(overdue, []);
  });

  it("dismisses overdue reminders and reloads tasks", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const module = await import("../src/ui/tasks/task-reminders.js?reminder-persistence=1");
    global.document = originalDocument;

    const now = new Date("2026-01-10T10:00:00.000Z");
    const originalTask = {
      id: "task-dismiss",
      reminders: [
        {
          id: "once-overdue",
          days: 1,
          remindAt: "2026-01-09T10:00:00.000Z",
          dismissedAt: "",
          cadence: "once"
        },
        {
          id: "repeat-overdue",
          days: 2,
          remindAt: "2026-01-08T10:00:00.000Z",
          dismissedAt: "",
          cadence: "repeat",
          repeatMode: "last-reminded"
        },
        {
          id: "future-reminder",
          days: 4,
          remindAt: "2026-01-12T10:00:00.000Z",
          dismissedAt: "",
          cadence: "once"
        }
      ]
    };
    state.tasksCache = [originalTask];
    const savedTasks = [];
    let reloadCount = 0;

    await module.dismissOverdueTaskReminders("task-dismiss", {
      nowFn: () => now,
      reloadTasksFn: async () => {
        reloadCount += 1;
      },
      saveTaskFn: async (task) => {
        savedTasks.push(task);
      }
    });

    assert.strictEqual(savedTasks.length, 1);
    assert.strictEqual(reloadCount, 1);
    const savedById = Object.fromEntries(savedTasks[0].reminders.map((entry) => [entry.id, entry]));
    assert.strictEqual(savedById["once-overdue"].dismissedAt, now.toISOString());
    assert.strictEqual(savedById["repeat-overdue"].dismissedAt, "");
    assert.strictEqual(savedById["repeat-overdue"].lastRemindedAt, now.toISOString());
    assert.strictEqual(
      savedById["repeat-overdue"].remindAt,
      new Date("2026-01-12T10:00:00.000Z").toISOString()
    );
    assert.strictEqual(
      savedById["future-reminder"].remindAt,
      originalTask.reminders[2].remindAt
    );
  });

  it("accepts one reminder and reloads tasks", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const module = await import("../src/ui/tasks/task-reminder-accept.js?reminder-accept=1");
    global.document = originalDocument;

    const now = new Date("2026-01-10T10:00:00.000Z");
    state.tasksCache = [
      {
        id: "task-accept",
        reminders: [
          {
            id: "repeat-accept",
            days: 2,
            remindAt: "2026-01-08T10:00:00.000Z",
            dismissedAt: "",
            cadence: "repeat",
            repeatMode: "last-reminded"
          },
          {
            id: "future-reminder",
            days: 4,
            remindAt: "2026-01-14T10:00:00.000Z",
            dismissedAt: "",
            cadence: "once"
          }
        ]
      }
    ];
    const savedTasks = [];
    let reloadCount = 0;
    let undoMessage = "";
    let undoHandler = null;

    const accepted = await module.acceptTaskReminder("task-accept", "repeat-accept", {
      nowFn: () => now,
      reloadTasksFn: async () => {
        reloadCount += 1;
      },
      saveTaskFn: async (task) => {
        savedTasks.push(task);
      },
      showUndoBannerFn: (message, handler) => {
        undoMessage = message;
        undoHandler = handler;
      }
    });

    assert.strictEqual(accepted, true);
    assert.strictEqual(savedTasks.length, 1);
    assert.strictEqual(reloadCount, 1);
    const savedById = Object.fromEntries(savedTasks[0].reminders.map((entry) => [entry.id, entry]));
    assert.strictEqual(savedById["repeat-accept"].lastRemindedAt, now.toISOString());
    assert.strictEqual(savedById["repeat-accept"].remindAt, "2026-01-12T10:00:00.000Z");
    assert.strictEqual(savedById["future-reminder"].remindAt, "2026-01-14T10:00:00.000Z");
    assert.strictEqual(undoMessage, "Reminder accepted");
    assert.ok(typeof undoHandler === "function");

    await undoHandler();
    assert.strictEqual(savedTasks.length, 2);
    assert.deepStrictEqual(savedTasks[1], state.tasksCache[0]);
    assert.strictEqual(reloadCount, 2);

    assert.strictEqual(await module.acceptTaskReminder("task-accept", "missing"), false);
  });

  it("dismisses only matching reminder sources when requested", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const module = await import("../src/ui/tasks/task-reminders.js?reminder-source-dismiss=1");
    global.document = originalDocument;

    const now = new Date("2026-01-10T10:00:00.000Z");
    state.tasksCache = [
      {
        id: "task-source-dismiss",
        reminders: [
          {
            id: "normal-overdue",
            days: 1,
            remindAt: "2026-01-09T10:00:00.000Z",
            dismissedAt: "",
            cadence: "once"
          },
          {
            id: "deadline-overdue",
            days: 1,
            remindAt: "2026-01-09T10:00:00.000Z",
            dismissedAt: "",
            cadence: "once",
            source: TASK_DEADLINE_NOTIFICATION_SOURCE
          }
        ]
      }
    ];
    const savedTasks = [];

    await module.dismissOverdueTaskReminders("task-source-dismiss", {
      nowFn: () => now,
      reloadTasksFn: async () => {},
      saveTaskFn: async (task) => {
        savedTasks.push(task);
      },
      source: TASK_DEADLINE_NOTIFICATION_SOURCE
    });

    assert.strictEqual(savedTasks.length, 1);
    const savedById = Object.fromEntries(savedTasks[0].reminders.map((entry) => [entry.id, entry]));
    assert.strictEqual(savedById["normal-overdue"].dismissedAt, "");
    assert.strictEqual(savedById["deadline-overdue"].dismissedAt, now.toISOString());
  });

  it("clears reminders and restores them through the undo callback", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const module = await import("../src/ui/tasks/task-reminders.js?reminder-persistence=2");
    global.document = originalDocument;

    const originalTask = {
      id: "task-clear",
      title: "Task with reminders",
      reminders: [
        {
          id: "clear-me",
          days: 3,
          remindAt: "2026-01-13T10:00:00.000Z",
          dismissedAt: "",
          cadence: "once"
        }
      ]
    };
    state.tasksCache = [originalTask];
    const savedTasks = [];
    let reloadCount = 0;
    let undoMessage = "";
    let undoHandler = null;
    let currentTask = originalTask;

    const result = await module.clearTaskReminders("task-clear", {
      reloadTasksFn: async () => {
        reloadCount += 1;
      },
      updateTaskRemindersFn: async (id, build) => {
        assert.strictEqual(id, originalTask.id);
        currentTask = { ...currentTask, reminders: build(currentTask) };
        savedTasks.push(currentTask);
        return true;
      },
      showUndoBannerFn: (message, handler) => {
        undoMessage = message;
        undoHandler = handler;
      }
    });

    assert.strictEqual(result, true);
    assert.strictEqual(savedTasks.length, 1);
    assert.deepStrictEqual(savedTasks[0].reminders, []);
    assert.strictEqual(reloadCount, 1);
    assert.strictEqual(undoMessage, "Reminders cleared");
    assert.ok(typeof undoHandler === "function");

    await undoHandler();

    assert.strictEqual(savedTasks.length, 2);
    assert.deepStrictEqual(savedTasks[1], originalTask);
    assert.strictEqual(reloadCount, 2);
  });

  it("summarizes the saved types using only active task reminders", () => {
    const once = { remindAt: "2026-12-03T10:00:00.000Z" };
    const repeat = { ...once, cadence: "repeat" };
    const deadline = { ...once, source: TASK_DEADLINE_NOTIFICATION_SOURCE };
    const dismissed = { ...repeat, dismissedAt: once.remindAt };
    assert.strictEqual(getActiveReminderTypeSummary({ reminders: [deadline, dismissed] }), "None");
    assert.strictEqual(getActiveReminderTypeSummary({ reminders: [once, dismissed] }), "One-time");
    assert.strictEqual(getActiveReminderTypeSummary({ reminders: [repeat, deadline] }), "Repeating");
    assert.strictEqual(getActiveReminderTypeSummary({ reminders: [once, repeat] }), "Both types");
  });

  it("can clear task reminders without removing the deadline notification", async () => {
    const { clearTaskReminders } = await import("../src/ui/tasks/task-reminders.js");
    const deadline = { id: "deadline", source: TASK_DEADLINE_NOTIFICATION_SOURCE };
    const task = { id: "task-clear", reminders: [{ id: "reminder" }, deadline] };
    state.tasksCache = [task];
    const saved = [];
    assert.strictEqual(await clearTaskReminders(task.id, {
      preserveDeadlineReminders: true,
      updateTaskRemindersFn: async (_id, build) => {
        saved.push({ ...task, reminders: build(task) });
        return true;
      },
      reloadTasksFn: async () => {},
      showUndoBannerFn: () => {}
    }), true);
    assert.deepStrictEqual(saved, [{ ...task, reminders: [deadline] }]);
  });

  it("removes a reminder by id", () => {
    const reminders = [
      { id: "r1", days: 1, remindAt: "2026-01-01T00:00:00.000Z" },
      { id: "r2", days: 2, remindAt: "2026-01-02T00:00:00.000Z" }
    ];

    const result = removeReminderEntry(reminders, "r1");

    assert.strictEqual(result.removed, true);
    assert.strictEqual(result.reminders.length, 1);
    assert.strictEqual(result.reminders[0].id, "r2");
  });

  it("merges reminder days without duplicating existing entries", () => {
    const now = new Date("2026-01-10T10:00:00.000Z");
    const existing = [
      { id: "r1", days: 2, remindAt: "2026-01-12T10:00:00.000Z", dismissedAt: "" }
    ];
    const result = mergeReminderEntries(existing, [2, 3], now);

    assert.strictEqual(result.added, true);
    assert.strictEqual(result.reminders.length, 2);
    assert.ok(result.reminders.some((entry) => entry.days === 3));
  });

  it("returns existing reminders when no new days are added", () => {
    const now = new Date("2026-01-10T10:00:00.000Z");
    const existing = [
      { id: "r1", days: 2, remindAt: "2026-01-12T10:00:00.000Z", dismissedAt: "" }
    ];
    const result = mergeReminderEntries(existing, [2], now);

    assert.strictEqual(result.added, false);
    assert.strictEqual(result.reminders.length, 1);
  });

  it("normalizes reminders and drops invalid entries", () => {
    const reminders = normalizeReminders([
      { id: "", days: 2, remindAt: "2026-01-12T10:00:00.000Z", dismissedAt: "" },
      { id: "r2", days: 0, remindAt: "", dismissedAt: "" }
    ]);
    assert.strictEqual(reminders.length, 1);
    assert.ok(reminders[0].id);
    assert.strictEqual(reminders[0].days, 2);
  });

  it("returns empty reminders when input is not an array", () => {
    const reminders = normalizeReminders(null);
    assert.deepStrictEqual(reminders, []);
  });

  it("builds reminder entries using non-Date inputs", () => {
    const entry = buildReminderEntry(1, "2026-01-10T10:00:00.000Z");
    assert.strictEqual(entry.days, 1);
    assert.ok(entry.remindAt);
    assert.ok(entry.createdAt);
  });

  it("ignores non-array reminder day inputs", () => {
    const existing = [
      { id: "r1", days: 2, remindAt: "2026-01-12T10:00:00.000Z", dismissedAt: "" }
    ];
    const result = mergeReminderEntries(existing, "bad");
    assert.strictEqual(result.added, false);
    assert.strictEqual(result.reminders.length, 1);
  });

  it("returns unchanged reminders when id is missing", () => {
    const reminders = [
      { id: "r1", days: 1, remindAt: "2026-01-01T00:00:00.000Z" }
    ];

    const result = removeReminderEntry(reminders, "");

    assert.strictEqual(result.removed, false);
    assert.strictEqual(result.reminders.length, 1);
    assert.strictEqual(result.reminders[0].id, "r1");
  });

  it("handles non-array reminder inputs", () => {
    const result = removeReminderEntry(null, "r1");
    assert.deepStrictEqual(result, { reminders: [], removed: false });
  });

  it("returns false when the reminder modal cannot open", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const module = await import("../src/ui/tasks/task-reminders.js?reminder-guards=1");
    global.document = originalDocument;

    domRefs.taskReminderModal = null;
    state.tasksCache = [];
    assert.strictEqual(module.openTaskReminderModal("missing"), false);

    domRefs.taskReminderModal = {};
    assert.strictEqual(module.openBulkTaskReminderModal(["missing"]), false);
  });

  it("returns early when clearing or dismissing reminders would change nothing", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const module = await import("../src/ui/tasks/task-reminders.js?reminder-guards=2");
    global.document = originalDocument;

    state.tasksCache = [];
    assert.strictEqual(await module.clearTaskReminders("missing", {
      updateTaskRemindersFn: async () => false
    }), false);
    await module.dismissOverdueTaskReminders("");
    await module.dismissOverdueTaskReminders("missing");

    state.tasksCache = [{ id: "task-1", reminders: [] }];
    assert.strictEqual(await module.clearTaskReminders("task-1", {
      updateTaskRemindersFn: async (_id, build) => Boolean(build(state.tasksCache[0]))
    }), false);
    await module.dismissOverdueTaskReminders("task-1");
  });

  it("tolerates missing modal refs during reminder modal setup and cleanup", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    };
    const module = await import("../src/ui/tasks/task-reminders.js?reminder-guards=3");
    global.document = originalDocument;

    domRefs.taskReminderModal = null;
    module.initTaskReminderModal();
    module.cleanupTaskReminderModal();

    domRefs.taskReminderModal = { dataset: { modalReady: "true" } };
    module.initTaskReminderModal();
    module.cleanupTaskReminderModal();
  });

  it("closes reminder saves when targets or selections are missing", async () => {
    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.dataset = {};
        this.attributes = {};
        this.className = "";
        this.textContent = "";
        this.value = "";
        this.innerHTML = "";
        this._listeners = new Map();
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

      appendChild(child) {
        if (!child) {return child;}
        this.children.push(child);
        return child;
      }

      setAttribute(name, value) {
        this.attributes[name] = String(value);
      }

      addEventListener(type, handler) {
        if (!this._listeners.has(type)) {this._listeners.set(type, new Set());}
        this._listeners.get(type).add(handler);
      }

      removeEventListener(type, handler) {
        this._listeners.get(type)?.delete(handler);
      }

      focus() {}
    }

    const originalDocument = global.document;
    const originalSetTimeout = global.setTimeout;
    const originalRaf = global.requestAnimationFrame;
    global.document = {
      body: new FakeElement("body"),
      createElement: (tag) => new FakeElement(tag),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.document.body.classList = {
      add: () => {},
      remove: () => {}
    };
    global.setTimeout = () => 0;
    global.requestAnimationFrame = (callback) => callback();
    try {
      const taskReminderModal = new FakeElement("div");
      const taskReminderDays = new FakeElement("div");
      const taskReminderCustomInput = new FakeElement("input");
      const taskReminderCustomAdd = new FakeElement("button");
      const taskReminderRepeatInput = new FakeElement("input");
      taskReminderRepeatInput.focus = () => {};
      const taskReminderRepeatAdd = new FakeElement("button");
      const taskReminderExistingWrap = new FakeElement("div");
      const taskReminderExistingList = new FakeElement("div");
      const taskReminderExistingEmpty = new FakeElement("p");
      const taskReminderSaveBtn = new FakeElement("button");

      domRefs.taskReminderModal = taskReminderModal;
      domRefs.taskReminderDays = taskReminderDays;
      domRefs.taskReminderCustomInput = taskReminderCustomInput;
      domRefs.taskReminderCustomAdd = taskReminderCustomAdd;
      domRefs.taskReminderRepeatInput = taskReminderRepeatInput;
      domRefs.taskReminderRepeatAdd = taskReminderRepeatAdd;
      domRefs.taskReminderExistingWrap = taskReminderExistingWrap;
      domRefs.taskReminderExistingList = taskReminderExistingList;
      domRefs.taskReminderExistingEmpty = taskReminderExistingEmpty;
      domRefs.taskReminderSaveBtn = taskReminderSaveBtn;
      domRefs.taskReminderCloseButtons = [];

      const module = await import("../src/ui/tasks/task-reminders.js?reminder-save-guards=1");
      module.initTaskReminderModal();
      const saveHandler = [...(taskReminderSaveBtn._listeners.get("click") || [])][0];

      taskReminderModal.classList.remove("hidden");
      await saveHandler();
      assert.strictEqual(taskReminderModal.classList.contains("hidden"), true);

      const task = { id: "task-1", reminders: [] };
      state.tasksCache = [task];
      taskReminderModal.classList.remove("hidden");
      module.openTaskReminderModal("task-1");
      assert.strictEqual(taskReminderModal._listeners.get("click")?.size || 0, 0);
      assert.strictEqual(taskReminderModal.classList.contains("hidden"), false);
      module.openTaskReminderModal("task-1");
      state.tasksCache = [];
      const dayHandler = [...(taskReminderDays._listeners.get("click") || [])][0];
      dayHandler({
        target: {
          closest: (selector) => {
            if (selector === "[data-reminder-day], [data-reminder-seconds]") {
              return { dataset: { reminderSeconds: "300" } };
            }
            return null;
          }
        }
      });
      await saveHandler();
      assert.strictEqual(taskReminderModal.classList.contains("hidden"), true);

      state.tasksCache = [task];
      taskReminderModal.classList.remove("hidden");
      module.openTaskReminderModal("task-1");
      await saveHandler();
      assert.strictEqual(taskReminderModal.classList.contains("hidden"), true);

      module.cleanupTaskReminderModal();
    } finally {
      global.document = originalDocument;
      global.setTimeout = originalSetTimeout;
      global.requestAnimationFrame = originalRaf;
    }
  });

  it("removes pending repeat reminders from the modal selection", async () => {
    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.dataset = {};
        this.attributes = {};
        this.className = "";
        this.textContent = "";
        this.value = "";
        this.innerHTML = "";
        this._listeners = new Map();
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

      appendChild(child) {
        if (!child) {return child;}
        this.children.push(child);
        return child;
      }

      setAttribute(name, value) {
        this.attributes[name] = String(value);
      }

      addEventListener(type, handler) {
        if (!this._listeners.has(type)) {this._listeners.set(type, new Set());}
        this._listeners.get(type).add(handler);
      }

      removeEventListener(type, handler) {
        this._listeners.get(type)?.delete(handler);
      }

      focus() {}
    }

    const originalDocument = global.document;
    const originalSetTimeout = global.setTimeout;
    const originalRaf = global.requestAnimationFrame;
    global.document = {
      body: new FakeElement("body"),
      createElement: (tag) => new FakeElement(tag),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.document.body.classList = {
      add: () => {},
      remove: () => {}
    };
    global.setTimeout = () => 0;
    global.requestAnimationFrame = (callback) => callback();

    try {
      const taskReminderModal = new FakeElement("div");
      const taskReminderDays = new FakeElement("div");
      const taskReminderCustomInput = new FakeElement("input");
      const taskReminderCustomAdd = new FakeElement("button");
      const taskReminderRepeatInput = new FakeElement("input");
      taskReminderRepeatInput.focus = () => {};
      const taskReminderRepeatAdd = new FakeElement("button");
      const taskReminderExistingWrap = new FakeElement("div");
      const taskReminderExistingList = new FakeElement("div");
      const taskReminderExistingEmpty = new FakeElement("p");
      const taskReminderSaveBtn = new FakeElement("button");

      domRefs.taskReminderModal = taskReminderModal;
      domRefs.taskReminderDays = taskReminderDays;
      domRefs.taskReminderCustomInput = taskReminderCustomInput;
      domRefs.taskReminderCustomAdd = taskReminderCustomAdd;
      domRefs.taskReminderRepeatInput = taskReminderRepeatInput;
      domRefs.taskReminderRepeatAdd = taskReminderRepeatAdd;
      domRefs.taskReminderExistingWrap = taskReminderExistingWrap;
      domRefs.taskReminderExistingList = taskReminderExistingList;
      domRefs.taskReminderExistingEmpty = taskReminderExistingEmpty;
      domRefs.taskReminderSaveBtn = taskReminderSaveBtn;
      domRefs.taskReminderCloseButtons = [];

      const module = await import("../src/ui/tasks/task-reminders.js?reminder-repeat-remove=1");
      module.initTaskReminderModal();
      state.tasksCache = [{ id: "task-1", reminders: [] }];
      module.openTaskReminderModal("task-1");

      taskReminderRepeatInput.value = "4";
      [...(taskReminderRepeatInput._listeners.get("input") || [])][0]();
      [...(taskReminderRepeatAdd._listeners.get("click") || [])][0]();
      assert.strictEqual(taskReminderSaveBtn.disabled, false);

      const removeHandler = [...(taskReminderExistingList._listeners.get("click") || [])][0];
      const repeatPendingBtn = {
        dataset: {
          reminderPendingDay: "4",
          reminderPendingCadence: "repeat"
        }
      };
      removeHandler({
        target: {
          closest: (selector) => {
            if (selector === "[data-reminder-pending-day]") {return repeatPendingBtn;}
            return null;
          }
        }
      });

      assert.strictEqual(taskReminderSaveBtn.disabled, true);
      module.cleanupTaskReminderModal();
    } finally {
      global.document = originalDocument;
      global.setTimeout = originalSetTimeout;
      global.requestAnimationFrame = originalRaf;
    }
  });
});
