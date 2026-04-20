import assert from "assert";
import { beforeEach, describe, it } from "mocha";

import {
  buildReminderTaskUpdate,
  buildReminderTaskUpdates,
  buildReminderEntry,
  mergeReminderEntries,
  normalizeReminders,
  removeReminderEntry
} from "../src/ui/tasks/task-reminders-helpers.js";
import { state } from "../src/ui/state/page-state.js";
import { domRefs } from "../src/ui/constants.js";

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

  it("shows a notification banner when overdue reminders exist", async () => {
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
    assert.strictEqual(banner.classList.contains("hidden"), false);
    assert.strictEqual(message.textContent, "1 overdue reminder");
    assert.strictEqual(zoomButton.classList.contains("hidden"), false);
    assert.strictEqual(zoomButton._listeners.get("click")?.size, 1);
    assert.strictEqual(toggleBadge.classList.contains("hidden"), false);

    closeButton.onclick?.();
    assert.strictEqual(banner.classList.contains("hidden"), true);
    assert.strictEqual(openReminderNotifications({ force: true }), true);
    assert.strictEqual(banner.classList.contains("hidden"), false);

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
    if (global.document) {
      global.document.getElementById = originalGetElementById;
    }
  });

  it("respects existing notification banners and dismissal state", async () => {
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
    assert.strictEqual(banner.classList.contains("hidden"), false);
    assert.strictEqual(message.textContent, "1 overdue reminder");

    closeButton.onclick?.();
    assert.strictEqual(state.reminderBannerDismissedCount, 1);
    assert.strictEqual(banner.classList.contains("hidden"), true);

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

    assert.strictEqual(banner.classList.contains("hidden"), false);
    assert.strictEqual(zoomButton.classList.contains("hidden"), true);
    assert.strictEqual(zoomButton._listeners.get("click")?.size || 0, 0);
    if (global.document) {
      global.document.getElementById = originalGetElementById;
    }
  });

  it("shows reminder banners even when the zoom button is missing", async () => {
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

    assert.strictEqual(banner.classList.contains("hidden"), false);
    assert.strictEqual(message.textContent, "1 overdue reminder");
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

    const module = await import("../src/ui/tasks/task-reminders.js");
    module.initTaskReminderModal();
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

    assert.strictEqual(taskReminderRepeatAdd.disabled, true);
    taskReminderRepeatInput.value = "4";
    [...(taskReminderRepeatInput._listeners.get("input") || [])][0]();
    assert.strictEqual(taskReminderRepeatAdd.disabled, false);
    assert.strictEqual(taskReminderSaveBtn.disabled, true);
    const repeatHandlers = taskReminderRepeatAdd._listeners.get("click");
    [...repeatHandlers][0]();
    assert.strictEqual(taskReminderRepeatAdd.disabled, true);
    assert.strictEqual(taskReminderSaveBtn.disabled, false);
    assert.ok(
      [...taskReminderExistingList.children].some((row) =>
        (row.children[0]?.textContent || "").includes("Every 4 days from last reminded day")
      )
    );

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
    module.initTaskReminderModal();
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

    module.cleanupTaskReminderModal();
    global.document = originalDocument;
    global.setTimeout = originalSetTimeout;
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
    assert.strictEqual(await module.clearTaskReminders("missing"), false);
    await module.dismissOverdueTaskReminders("");
    await module.dismissOverdueTaskReminders("missing");

    state.tasksCache = [{ id: "task-1", reminders: [] }];
    assert.strictEqual(await module.clearTaskReminders("task-1"), false);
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
});
