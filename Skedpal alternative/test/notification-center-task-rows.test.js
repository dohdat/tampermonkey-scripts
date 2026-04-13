import assert from "assert";
import { beforeEach, describe, it } from "mocha";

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
    this.classList = {
      add: () => {},
      remove: () => {},
      toggle: () => {},
      contains: () => false
    };
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  insertBefore(child, referenceNode) {
    child.parentElement = this;
    const index = this.children.indexOf(referenceNode);
    if (index === -1) {
      this.children.push(child);
      return child;
    }
    this.children.splice(index, 0, child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  querySelector(selector) {
    if (!selector) {return null;}
    if (selector.startsWith(".")) {
      const className = selector.slice(1);
      if ((this.className || "").split(" ").includes(className)) {
        return this;
      }
    }
    const dataTestMatch = selector.match(/^\[data-test-skedpal=["'](.+)["']\]$/);
    if (dataTestMatch && this.attributes["data-test-skedpal"] === dataTestMatch[1]) {
      return this;
    }
    for (const child of this.children) {
      const match = child.querySelector?.(selector);
      if (match) {return match;}
    }
    return null;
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

function installDomStubs() {
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => []
  };
  global.window = {
    setTimeout: () => 1
  };
  global.clearTimeout = () => {};
  global.requestAnimationFrame = (cb) => cb();
}

installDomStubs();

const {
  buildNotificationCenterTaskRow,
  buildNotificationTaskRowContext,
  getNotificationTaskRows
} = await import("../src/ui/notification-center-task-rows.js");
const { state } = await import("../src/ui/state/page-state.js");

describe("notification center task rows", () => {
  beforeEach(() => {
    installDomStubs();
    state.settingsCache = {
      sections: [{ id: "sec-1", name: "Work" }],
      subsections: { "sec-1": [{ id: "sub-1", name: "Inbox" }] },
      schedulingHorizonDays: 14
    };
    state.tasksTimeMapsCache = [];
    state.expandedTaskDetails = new Set();
  });

  it("renders first-occurrence and delay affordances on notification task cards", () => {
    const row = {
      id: "repeat-1",
      title: "Repeat task",
      scheduleStatus: "unscheduled",
      priority: 1,
      durationMin: 30,
      timeMapIds: [],
      repeat: { type: "custom", unit: "week" },
      firstOccurrenceUnscheduled: true,
      notificationSummaryTexts: ["Missed 1 of 2"]
    };

    const context = buildNotificationTaskRowContext([row]);
    const wrapper = buildNotificationCenterTaskRow(row, context);

    assert.strictEqual(findByTestId(wrapper, "notification-center-task-row").length, 1);
    assert.strictEqual(findByTestId(wrapper, "notification-center-task-first-unscheduled").length, 1);
    assert.strictEqual(findByTestId(wrapper, "notification-center-task-delay").length, 1);
    assert.strictEqual(
      findByTestId(wrapper, "notification-center-task-summary-text-0")[0].textContent,
      "Missed 1 of 2"
    );
  });

  it("merges overdue reminder summaries into missed rows and fills reminder defaults", () => {
    const now = Date.now();
    const past = new Date(now - 3600000).toISOString();
    const rows = getNotificationTaskRows([
      {
        id: "combo-task",
        title: "Combo",
        scheduleStatus: "unscheduled",
        missedCount: 3,
        expectedCount: 0,
        missedLastRun: 0,
        priority: 1,
        durationMin: 25,
        timeMapIds: [],
        section: "sec-1",
        subsection: "sub-1",
        repeat: { type: "none" },
        reminders: [{ remindAt: past, dismissedAt: "" }]
      },
      {
        id: "expected-task",
        title: "Expected count",
        scheduleStatus: "unscheduled",
        missedCount: 0,
        expectedCount: 2,
        missedLastRun: 1,
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        repeat: { type: "none" }
      },
      {
        reminders: [{ remindAt: past, dismissedAt: "" }]
      }
    ]);

    const comboRow = rows.find((row) => row.id === "combo-task");
    const expectedRow = rows.find((row) => row.id === "expected-task");
    const reminderOnlyRow = rows.find((row) => row.id !== "combo-task" && row.id !== "expected-task");

    assert.deepStrictEqual(comboRow.notificationSummaryTexts, ["Missed 3", "1 overdue reminder"]);
    assert.strictEqual(expectedRow.notificationSummaryTexts[0], "Missed 1 of 2");
    assert.strictEqual(reminderOnlyRow.title, "Untitled task");
    assert.strictEqual(reminderOnlyRow.status, "unscheduled");
    assert.strictEqual(reminderOnlyRow.sectionLabel, "No section");
    assert.strictEqual(reminderOnlyRow.subsectionLabel, "No subsection");
  });
});
