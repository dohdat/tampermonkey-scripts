import assert from "assert";
import { describe, it, beforeEach } from "mocha";
import { setTestCrypto } from "./test-crypto.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.value = "";
    this.innerHTML = "";
    this.textContent = "";
    this.attributes = {};
    this.dataset = {};
    this._handlers = {};
    this._classSet = new Set();
    this._className = "";
    this.focused = false;
    this.classList = {
      add: (...names) => {
        names.forEach((name) => this._classSet.add(name));
        this._className = Array.from(this._classSet).join(" ");
      },
      remove: (...names) => {
        names.forEach((name) => this._classSet.delete(name));
        this._className = Array.from(this._classSet).join(" ");
      },
      toggle: (name, force) => {
        if (typeof force === "boolean") {
          if (force) {
            this._classSet.add(name);
          } else {
            this._classSet.delete(name);
          }
          this._className = Array.from(this._classSet).join(" ");
          return force;
        }
        if (this._classSet.has(name)) {
          this._classSet.delete(name);
          this._className = Array.from(this._classSet).join(" ");
          return false;
        }
        this._classSet.add(name);
        this._className = Array.from(this._classSet).join(" ");
        return true;
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  set className(value) {
    this._className = value;
    this._classSet = new Set(String(value).split(/\s+/).filter(Boolean));
  }

  get className() {
    return this._className;
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  replaceChildren(...children) {
    this.children.forEach((child) => {
      child.parentNode = null;
    });
    this.children = [];
    children.forEach((child) => this.appendChild(child));
  }

  remove() {
    if (!this.parentNode) {return;}
    this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
    this.parentNode = null;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name === "data-test-skedpal") {
      this.dataset.testSkedpal = value;
    }
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {
      delete this._handlers[type];
    }
  }

  matches(selector) {
    const dataTestMatch = selector.match(/^\[data-test-skedpal="([^"]+)"\]$/);
    if (dataTestMatch) {
      return this.attributes["data-test-skedpal"] === dataTestMatch[1];
    }
    if (selector === "[data-deadline-notification-step]") {
      return Boolean(this.dataset.deadlineNotificationStep);
    }
    if (selector.startsWith(".")) {
      return this.classList.contains(selector.slice(1));
    }
    return this.tagName === selector.toUpperCase();
  }

  querySelectorAll(selector) {
    const results = [];
    const visit = (element) => {
      element.children.forEach((child) => {
        if (child.matches(selector)) {
          results.push(child);
        }
        visit(child);
      });
    };
    visit(this);
    return results;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  closest(selector) {
    let current = this;
    while (current) {
      if (current.matches(selector)) {
        return current;
      }
      current = current.parentNode;
    }
    return null;
  }

  focus() {
    this.focused = true;
  }
}

const elementIds = [
  "task-deadline",
  "task-deadline-notification-field",
  "task-deadline-notification-wrap",
  "task-deadline-notification-add",
  "date-picker-modal"
];
const elementMap = new Map(elementIds.map((id) => [id, new FakeElement("div")]));
elementMap.set("task-deadline", new FakeElement("input"));
elementMap.set("task-deadline-notification-add", new FakeElement("button"));

function installDocumentStub() {
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    getElementById: (id) => elementMap.get(id) || null,
    querySelectorAll: () => [],
    querySelector: () => null
  };
}

installDocumentStub();
setTestCrypto({ randomUUID: () => "deadline-reminder-id" });

const { domRefs, TASK_DEADLINE_NOTIFICATION_SOURCE } = await import("../src/ui/constants.js");
const {
  buildDeadlineNotificationReminder,
  hideTaskDeadlineNotificationRow,
  populateTaskDeadlineNotification,
  readTaskDeadlineNotificationState,
  resetTaskDeadlineNotificationUi,
  resolveDeadlineNotificationReminders,
  setupTaskDeadlineNotificationListeners,
  showTaskDeadlineNotificationRow,
  syncTaskDeadlineNotificationUi
} = await import("../src/ui/tasks/task-deadline-notifications.js");

function resetElements() {
  installDocumentStub();
  for (const element of elementMap.values()) {
    element.children = [];
    element.parentNode = null;
    element.value = "";
    element.innerHTML = "";
    element.textContent = "";
    element.attributes = {};
    element.dataset = {};
    element._handlers = {};
    element._classSet = new Set();
    element._className = "";
    element.focused = false;
  }
  elementMap.get("task-deadline-notification-field").classList.add("hidden");
  elementMap.get("task-deadline-notification-wrap").classList.add("hidden");
  elementMap.get("task-deadline-notification-add").classList.add("hidden");
  elementMap.get("date-picker-modal").classList.add("hidden");
  domRefs.taskDeadlineInput = elementMap.get("task-deadline");
}

function getNotificationRows() {
  return elementMap
    .get("task-deadline-notification-wrap")
    .querySelectorAll('[data-test-skedpal="task-deadline-notification-row"]');
}

function getRowValue(row) {
  return row.querySelector('[data-test-skedpal="task-deadline-notification-value"]');
}

function getRowUnit(row) {
  return row.querySelector('[data-test-skedpal="task-deadline-notification-unit"]');
}

function getRowIncrease(row) {
  return row.querySelector('[data-test-skedpal="task-deadline-notification-increase"]');
}

function getRowDecrease(row) {
  return row.querySelector('[data-test-skedpal="task-deadline-notification-decrease"]');
}

describe("task deadline notifications", () => {
  beforeEach(() => {
    resetElements();
  });

  it("builds a reminder before the selected deadline", () => {
    const reminder = buildDeadlineNotificationReminder(
      "2026-05-04",
      { enabled: true, value: 2, unit: "hours" },
      new Date("2026-04-20T08:00:00.000Z")
    );
    assert.ok(reminder.id);
    assert.strictEqual(reminder.source, TASK_DEADLINE_NOTIFICATION_SOURCE);
    assert.strictEqual(reminder.offsetValue, 2);
    assert.strictEqual(reminder.offsetUnit, "hours");
    assert.strictEqual(
      reminder.remindAt,
      new Date(new Date(2026, 4, 4).getTime() - 2 * 60 * 60 * 1000).toISOString()
    );
    assert.strictEqual(buildDeadlineNotificationReminder("bad", {}, new Date()), null);
  });

  it("merges deadline notification reminders into existing reminder lists", () => {
    const base = [
      { id: "keep", days: 1, remindAt: "2026-05-01T00:00:00.000Z" },
      {
        id: "replace",
        days: 1,
        remindAt: "2026-05-02T00:00:00.000Z",
        source: TASK_DEADLINE_NOTIFICATION_SOURCE
      }
    ];
    assert.strictEqual(resolveDeadlineNotificationReminders(base, {}, new Date()), base);
    assert.deepStrictEqual(
      resolveDeadlineNotificationReminders(base, {
        deadlineNotification: { enabled: false }
      }, new Date()).map((entry) => entry.id),
      ["keep"]
    );
    assert.deepStrictEqual(
      resolveDeadlineNotificationReminders("bad", {
        deadlineNotification: { enabled: true },
        deadline: "bad"
      }, new Date()),
      []
    );
    const merged = resolveDeadlineNotificationReminders(base, {
      deadlineNotification: {
        enabled: true,
        notifications: [
          { value: 1, unit: "days" },
          { value: 2, unit: "hours" }
        ]
      },
      deadline: "2026-05-04"
    }, new Date("2026-04-20T08:00:00.000Z"));
    assert.deepStrictEqual(
      merged.map((entry) => entry.id),
      ["keep", merged[1].id, merged[2].id]
    );
    assert.deepStrictEqual(
      merged.map((entry) => entry.source || ""),
      ["", TASK_DEADLINE_NOTIFICATION_SOURCE, TASK_DEADLINE_NOTIFICATION_SOURCE]
    );
    assert.deepStrictEqual(
      merged.slice(1).map((entry) => [entry.offsetValue, entry.offsetUnit]),
      [[1, "days"], [2, "hours"]]
    );
  });

  it("shows add controls only when a deadline exists", () => {
    syncTaskDeadlineNotificationUi();
    assert.strictEqual(elementMap.get("task-deadline-notification-field").classList.contains("hidden"), true);
    assert.strictEqual(elementMap.get("task-deadline-notification-add").classList.contains("hidden"), true);

    elementMap.get("task-deadline").value = "2026-05-04";
    syncTaskDeadlineNotificationUi();
    assert.strictEqual(elementMap.get("task-deadline-notification-field").classList.contains("hidden"), false);
    assert.strictEqual(elementMap.get("task-deadline-notification-wrap").classList.contains("hidden"), true);
    assert.strictEqual(elementMap.get("task-deadline-notification-add").classList.contains("hidden"), false);
  });

  it("reads enabled state from visible notification rows", () => {
    elementMap.get("task-deadline").value = "2026-05-04";
    const firstRow = showTaskDeadlineNotificationRow();
    const secondRow = showTaskDeadlineNotificationRow();
    getRowValue(firstRow).value = "3";
    getRowUnit(firstRow).value = "days";
    getRowValue(secondRow).value = "2";
    getRowUnit(secondRow).value = "hours";

    assert.deepStrictEqual(readTaskDeadlineNotificationState(), {
      enabled: true,
      value: 3,
      unit: "days",
      notifications: [
        { value: 3, unit: "days" },
        { value: 2, unit: "hours" }
      ]
    });

    hideTaskDeadlineNotificationRow();
    assert.deepStrictEqual(readTaskDeadlineNotificationState(), {
      enabled: false,
      value: 1,
      unit: "days",
      notifications: []
    });
  });

  it("restores deadline notification values from existing reminders", () => {
    elementMap.get("task-deadline").value = "2026-05-04";
    populateTaskDeadlineNotification([
      {
        id: "deadline",
        days: 2,
        remindAt: "2026-05-02T00:00:00.000Z",
        source: TASK_DEADLINE_NOTIFICATION_SOURCE,
        offsetValue: 2,
        offsetUnit: "weeks"
      },
      {
        id: "deadline-2",
        days: 1,
        remindAt: "2026-05-03T00:00:00.000Z",
        source: TASK_DEADLINE_NOTIFICATION_SOURCE,
        offsetValue: 3,
        offsetUnit: "days"
      }
    ]);
    const rows = getNotificationRows();
    assert.strictEqual(rows.length, 2);
    assert.strictEqual(getRowValue(rows[0]).value, "2");
    assert.strictEqual(getRowUnit(rows[0]).value, "weeks");
    assert.strictEqual(getRowValue(rows[1]).value, "3");
    assert.strictEqual(getRowUnit(rows[1]).value, "days");
    assert.strictEqual(elementMap.get("task-deadline-notification-wrap").classList.contains("hidden"), false);

    populateTaskDeadlineNotification(null);
    assert.strictEqual(elementMap.get("task-deadline-notification-wrap").classList.contains("hidden"), true);
    assert.strictEqual(getNotificationRows().length, 0);
  });

  it("defaults a deadline notification row when editing a deadline task without reminders", () => {
    elementMap.get("task-deadline").value = "2026-05-04";
    populateTaskDeadlineNotification([], { ensureDefaultForDeadline: true });

    const rows = getNotificationRows();
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(getRowValue(rows[0]).value, "1");
    assert.strictEqual(getRowUnit(rows[0]).value, "days");
    assert.ok(rows[0].querySelector('[data-test-skedpal="task-deadline-notification-value-wrap"]'));
    assert.ok(rows[0].querySelector('[data-test-skedpal="task-deadline-notification-stepper"]'));
    assert.ok(getRowIncrease(rows[0]));
    assert.ok(getRowDecrease(rows[0]));
    assert.strictEqual(elementMap.get("task-deadline-notification-wrap").classList.contains("hidden"), false);
  });

  it("wires add and remove listeners with cleanup", () => {
    const cleanupFns = [];
    elementMap.get("task-deadline").value = "2026-05-04";
    setupTaskDeadlineNotificationListeners(cleanupFns);

    elementMap.get("task-deadline-notification-add")._handlers.click();
    elementMap.get("task-deadline-notification-add")._handlers.click();
    assert.strictEqual(elementMap.get("task-deadline-notification-wrap").classList.contains("hidden"), false);
    assert.strictEqual(getNotificationRows().length, 2);
    assert.strictEqual(getRowValue(getNotificationRows()[1]).focused, true);

    const firstRemove = getNotificationRows()[0]
      .querySelector('[data-test-skedpal="task-deadline-notification-remove"]');
    elementMap.get("task-deadline-notification-wrap")._handlers.click({ target: firstRemove });
    assert.strictEqual(getNotificationRows().length, 1);
    assert.strictEqual(elementMap.get("task-deadline-notification-wrap").classList.contains("hidden"), false);
    const lastRemove = getNotificationRows()[0]
      .querySelector('[data-test-skedpal="task-deadline-notification-remove"]');
    elementMap.get("task-deadline-notification-wrap")._handlers.click({ target: lastRemove });
    assert.strictEqual(elementMap.get("task-deadline-notification-wrap").classList.contains("hidden"), true);
    assert.strictEqual(elementMap.get("task-deadline-notification-add").focused, true);

    cleanupFns.forEach((cleanup) => cleanup());
    assert.deepStrictEqual(elementMap.get("task-deadline")._handlers, {});
    assert.deepStrictEqual(elementMap.get("task-deadline-notification-add")._handlers, {});
    assert.deepStrictEqual(elementMap.get("task-deadline-notification-wrap")._handlers, {});
  });

  it("adds a default one-day notification when a deadline is set", () => {
    const cleanupFns = [];
    setupTaskDeadlineNotificationListeners(cleanupFns);

    elementMap.get("task-deadline").value = "2026-05-04";
    elementMap.get("task-deadline")._handlers.input();

    assert.strictEqual(getNotificationRows().length, 1);
    assert.strictEqual(getRowValue(getNotificationRows()[0]).value, "1");
    assert.strictEqual(getRowUnit(getNotificationRows()[0]).value, "days");
    assert.strictEqual(elementMap.get("task-deadline-notification-wrap").classList.contains("hidden"), false);

    elementMap.get("task-deadline")._handlers.change();
    assert.strictEqual(getNotificationRows().length, 1);

    const remove = getNotificationRows()[0]
      .querySelector('[data-test-skedpal="task-deadline-notification-remove"]');
    elementMap.get("task-deadline-notification-wrap")._handlers.click({ target: remove });
    assert.strictEqual(getNotificationRows().length, 0);

    elementMap.get("task-deadline").value = "2026-05-05";
    elementMap.get("task-deadline")._handlers.input();
    assert.strictEqual(getNotificationRows().length, 1);

    cleanupFns.forEach((cleanup) => cleanup());
  });

  it("shows notifications while the deadline date picker is open", () => {
    const cleanupFns = [];
    setupTaskDeadlineNotificationListeners(cleanupFns);
    const datePickerModal = elementMap.get("date-picker-modal");
    datePickerModal.dataset.datePickerActiveInputId = "task-deadline";
    datePickerModal.classList.remove("hidden");

    elementMap.get("task-deadline")._handlers["date-picker-open"]();

    assert.strictEqual(elementMap.get("task-deadline-notification-field").classList.contains("hidden"), false);
    assert.strictEqual(elementMap.get("task-deadline-notification-add").classList.contains("hidden"), false);
    assert.strictEqual(getNotificationRows().length, 1);

    elementMap.get("task-deadline-notification-add")._handlers.click();
    assert.strictEqual(getNotificationRows().length, 2);

    datePickerModal.classList.add("hidden");
    elementMap.get("task-deadline")._handlers["date-picker-close"]();
    assert.strictEqual(elementMap.get("task-deadline-notification-field").classList.contains("hidden"), true);

    cleanupFns.forEach((cleanup) => cleanup());
  });

  it("steps the deadline notification amount with compact controls", () => {
    const cleanupFns = [];
    elementMap.get("task-deadline").value = "2026-05-04";
    setupTaskDeadlineNotificationListeners(cleanupFns);
    elementMap.get("task-deadline-notification-add")._handlers.click();

    const row = getNotificationRows()[0];
    const value = getRowValue(row);
    const increase = getRowIncrease(row);
    const decrease = getRowDecrease(row);

    elementMap.get("task-deadline-notification-wrap")._handlers.click({ target: increase });
    assert.strictEqual(value.value, "2");
    assert.strictEqual(value.focused, true);

    elementMap.get("task-deadline-notification-wrap")._handlers.click({ target: decrease });
    elementMap.get("task-deadline-notification-wrap")._handlers.click({ target: decrease });
    assert.strictEqual(value.value, "1");

    cleanupFns.forEach((cleanup) => cleanup());
  });

  it("resets values and hides the controls", () => {
    elementMap.get("task-deadline").value = "2026-05-04";
    const row = showTaskDeadlineNotificationRow();
    getRowValue(row).value = "5";
    getRowUnit(row).value = "weeks";

    resetTaskDeadlineNotificationUi();
    assert.strictEqual(getNotificationRows().length, 0);
    assert.strictEqual(elementMap.get("task-deadline-notification-wrap").classList.contains("hidden"), true);
    assert.strictEqual(elementMap.get("task-deadline-notification-add").classList.contains("hidden"), true);
  });
});
