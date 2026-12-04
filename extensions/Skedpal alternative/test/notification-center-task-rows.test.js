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

function toLocalDateKey(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function installDomStubs() {
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    createTextNode: (textContent) => ({ textContent }),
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
  getAtRiskStreakCount,
  getNotificationTaskRows
} = await import("../src/ui/notification-center-task-rows.js");
const { state } = await import("../src/ui/state/page-state.js");
const {
  NOTIFICATION_TYPE_DUE_SOON,
  NOTIFICATION_TYPE_FIRST_UNSCHEDULED,
  NOTIFICATION_TYPE_MISSED,
  NOTIFICATION_TYPE_OVERDUE,
  NOTIFICATION_TYPE_REMINDER,
  NOTIFICATION_TYPE_STALE_ONE_OFF,
  NOTIFICATION_TYPE_STREAK,
  STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY,
  TASK_DEADLINE_NOTIFICATION_SOURCE
} = await import("../src/ui/constants.js");

describe("notification center task rows", () => {
  beforeEach(() => {
    installDomStubs();
    state.settingsCache = {
      sections: [{ id: "sec-1", name: "Work" }],
      subsections: { "sec-1": [{ id: "sub-1", name: "Inbox" }] },
      schedulingHorizonDays: 14
    };
    state.scheduleIssueNotificationsEnabled = false;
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
      firstOccurrenceUnscheduledOccurrenceDate: new Date(2026, 10, 4, 9, 0, 0),
      notificationSummaryTexts: ["Missed 1 of 2"]
    };

    const context = buildNotificationTaskRowContext([row]);
    const wrapper = buildNotificationCenterTaskRow(row, context);

    assert.strictEqual(findByTestId(wrapper, "notification-center-task-row").length, 1);
    const icon = findByTestId(wrapper, "notification-center-task-type-icon")[0];
    assert.strictEqual(icon.dataset.notificationType, NOTIFICATION_TYPE_FIRST_UNSCHEDULED);
    assert.strictEqual(icon.attributes["aria-label"], "Unscheduled occurrence");
    const [zoomButton] = findByTestId(wrapper, "notification-center-task-zoom");
    assert.strictEqual(zoomButton.dataset.zoomTask, row.id);
    assert.strictEqual(zoomButton.dataset.taskDragHandle, undefined);
    assert.strictEqual(zoomButton.attributes["aria-label"], "Zoom into task");
    assert.strictEqual(findByTestId(zoomButton, "notification-center-task-zoom-dot").length, 1);
    assert.strictEqual(findByTestId(wrapper, "task-drag-handle").length, 0);
    const firstUnscheduledLabel = findByTestId(
      wrapper,
      "notification-center-task-first-unscheduled"
    )[0];
    assert.ok(firstUnscheduledLabel);
    assert.strictEqual(
      firstUnscheduledLabel.textContent,
      "No available time slot on Wed, Nov 4, 2026"
    );
    assert.strictEqual(findByTestId(wrapper, "notification-center-task-delay").length, 1);
    const completeButton = findByTestId(wrapper, "task-complete-btn")[0];
    assert.strictEqual(completeButton.dataset.completeTask, "repeat-1");
    assert.strictEqual(completeButton.attributes["aria-label"], "Mark completed");
    assert.deepStrictEqual(completeButton.parentElement.children.slice(0, 2), [
      completeButton,
      findByTestId(wrapper, "task-title")[0]
    ]);
    assert.strictEqual(
      findByTestId(wrapper, "notification-center-task-summary-text-0")[0].textContent,
      "Missed 1 of 2"
    );
  });

  it("separates overdue reminder and due soon notification summaries", () => {
    const now = new Date(2026, 4, 1, 12, 0, 0);
    const past = new Date(now.getTime() - 3600000).toISOString();
    const deadline = new Date(2026, 5, 14).toISOString();
    const deadlineLabel = new Date(2026, 5, 14).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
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
        deadline,
        repeat: { type: "none" },
        reminders: [
          { id: "combo-reminder", remindAt: past, dismissedAt: "", message: "Bring <notes>\nAsk for an update" },
          {
            remindAt: past,
            dismissedAt: "",
            deadline,
            source: TASK_DEADLINE_NOTIFICATION_SOURCE
          }
        ]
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
        repeat: { type: "none" },
        reminders: [{ id: "future-reminder", remindAt: deadline }]
      },
      {
        reminders: [
          {
            remindAt: past,
            dismissedAt: "",
            deadline,
            source: TASK_DEADLINE_NOTIFICATION_SOURCE
          }
        ]
      }
    ], { now });

    const comboRow = rows.find((row) => row.id === "combo-task");
    const expectedRow = rows.find((row) => row.id === "expected-task");
    const reminderOnlyRow = rows.find((row) => row.id !== "combo-task" && row.id !== "expected-task");

    assert.deepStrictEqual(comboRow.notificationSummaryTexts, [
      "Missed 3",
      "1 overdue reminder",
      `Due soon: ${deadlineLabel}`
    ]);
    assert.deepStrictEqual(comboRow.notificationTypes, [
      NOTIFICATION_TYPE_MISSED,
      NOTIFICATION_TYPE_REMINDER,
      NOTIFICATION_TYPE_DUE_SOON
    ]);
    assert.strictEqual(comboRow.notificationReminderCount, 1);
    assert.strictEqual(comboRow.notificationDeadlineNotificationCount, 1);
    assert.deepStrictEqual(comboRow.notificationReminderMessages, ["Bring <notes>\nAsk for an update"]);
    assert.strictEqual(expectedRow.notificationSummaryTexts[0], "Missed 1 of 2");
    assert.strictEqual(reminderOnlyRow.title, "Untitled task");
    assert.strictEqual(reminderOnlyRow.notificationSummaryTexts[0], `Due soon: ${deadlineLabel}`);
    assert.deepStrictEqual(reminderOnlyRow.notificationTypes, [NOTIFICATION_TYPE_DUE_SOON]);
    assert.strictEqual(reminderOnlyRow.notificationReminderCount, 0);
    assert.strictEqual(reminderOnlyRow.notificationDeadlineNotificationCount, 1);
    assert.strictEqual(reminderOnlyRow.status, "unscheduled");
    assert.strictEqual(reminderOnlyRow.sectionLabel, "No section");
    assert.strictEqual(reminderOnlyRow.subsectionLabel, "No subsection");

    const wrapper = buildNotificationCenterTaskRow(
      reminderOnlyRow,
      buildNotificationTaskRowContext([reminderOnlyRow])
    );
    assert.strictEqual(
      findByTestId(
        wrapper,
        "notification-center-task-notification-dismiss"
      ).length,
      0
    );
    assert.strictEqual(
      findByTestId(
        wrapper,
        "notification-center-task-summary-text-0"
      )[0].textContent,
      `Due ${deadlineLabel}`
    );
    assert.strictEqual(
      findByTestId(wrapper, "notification-center-task-type-icon")[0].dataset.notificationType,
      NOTIFICATION_TYPE_DUE_SOON
    );
  });

  it("renders due reminder messages under the title and omits future or dismissed ones", () => {
    const now = new Date("2026-05-01T12:00:00Z");
    const [row] = getNotificationTaskRows([{
      id: "task-with-messages",
      reminders: [
        { id: "later", remindAt: "2026-05-01T11:00:00Z", message: "Read <draft>\nCall Alex" },
        { remindAt: "2026-05-01T10:00:00Z", message: "Read <draft>\nCall Alex" },
        { id: "earliest", remindAt: "2026-05-01T09:00:00Z", message: "Have the invoice ready" },
        { id: "future", remindAt: "2026-05-01T13:00:00Z", message: "Future message" },
        { id: "dismissed", remindAt: "2026-05-01T08:00:00Z", dismissedAt: "2026-05-01T10:00:00Z", message: "Dismissed message" },
        { remindAt: "2026-05-01T09:00:00Z", message: "  " }
      ]
    }], { now });
    const wrapper = buildNotificationCenterTaskRow(row, buildNotificationTaskRowContext([row]));
    const messages = findByTestId(wrapper, "notification-center-reminder-message");
    assert.deepStrictEqual(messages.map(({ textContent }) => textContent), [
      "Read <draft>\nCall Alex", "Have the invoice ready"
    ]);
    const [header] = findByTestId(wrapper, "task-title-row");
    const [meta] = findByTestId(wrapper, "notification-center-task-meta");
    assert.ok(header.parentElement.children.indexOf(meta) < header.parentElement.children.indexOf(header));
    assert.strictEqual(findByTestId(meta, "notification-center-task-reason")[0].textContent, "Reminder");
    const [timestamp] = findByTestId(meta, "notification-center-task-time");
    assert.strictEqual(timestamp.dateTime, "2026-05-01T09:00:00.000Z");
    assert.deepStrictEqual(header.children.map((child) => child.attributes["data-test-skedpal"]), [
      "task-title-cluster", "notification-center-reminder-message", "notification-center-reminder-message", "task-actions-wrap"
    ]);
    assert.strictEqual(findByTestId(wrapper, "task-reminder-accept").length, 0);
    assert.strictEqual(findByTestId(wrapper, "notification-center-task-summary").length, 0);
  });

  it("shows incomplete tasks with past deadlines as overdue notifications", () => {
    const now = new Date(2026, 6, 21, 12, 0, 0);
    const overdueDeadline = new Date(2026, 6, 20, 17, 0, 0).toISOString();
    const futureDeadline = new Date(2026, 6, 22, 17, 0, 0).toISOString();
    const overdueLabel = new Date(overdueDeadline).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
    const rows = getNotificationTaskRows([
      {
        id: "overdue-task",
        title: "File paperwork",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 30,
        timeMapIds: [],
        deadline: overdueDeadline,
        repeat: { type: "none" }
      },
      {
        id: "future-task",
        title: "Future paperwork",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 30,
        timeMapIds: [],
        deadline: futureDeadline,
        repeat: { type: "none" }
      },
      {
        id: "completed-overdue-task",
        title: "Done paperwork",
        completed: true,
        deadline: overdueDeadline,
        repeat: { type: "none" }
      }
    ], { now });

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "overdue-task");
    assert.deepStrictEqual(rows[0].notificationTypes, [NOTIFICATION_TYPE_OVERDUE]);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, [`Overdue: ${overdueLabel}`]);

    const wrapper = buildNotificationCenterTaskRow(
      rows[0],
      buildNotificationTaskRowContext(rows)
    );
    const icon = findByTestId(wrapper, "notification-center-task-type-icon")[0];
    assert.strictEqual(icon.dataset.notificationType, NOTIFICATION_TYPE_OVERDUE);
    assert.strictEqual(icon.attributes["aria-label"], "Overdue deadline");
    assert.strictEqual(
      findByTestId(wrapper, "notification-center-task-summary-text-0")[0].textContent,
      `Was due ${overdueLabel}`
    );
  });

  it("shows overdue subtask deadlines on their active parent", () => {
    const now = new Date(2026, 6, 21, 12, 0, 0);
    const firstDeadline = new Date(2026, 6, 19, 17, 0, 0).toISOString();
    const secondDeadline = new Date(2026, 6, 20, 17, 0, 0).toISOString();
    const firstLabel = new Date(firstDeadline).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
    const secondLabel = new Date(secondDeadline).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
    const rows = getNotificationTaskRows([
      {
        id: "parent-task",
        title: "File paperwork",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 30,
        timeMapIds: [],
        repeat: { type: "none" }
      },
      {
        id: "first-child-task",
        title: "Find forms",
        deadline: firstDeadline,
        subtaskParentId: "parent-task",
        repeat: { type: "none" }
      },
      {
        id: "second-child-task",
        title: "Submit forms",
        deadline: secondDeadline,
        subtaskParentId: "parent-task",
        repeat: { type: "none" }
      }
    ], { now });

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "parent-task");
    assert.strictEqual(rows[0].title, "File paperwork");
    assert.deepStrictEqual(rows[0].notificationTypes, [NOTIFICATION_TYPE_OVERDUE]);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, [
      `Overdue: ${firstLabel}`,
      `Overdue: ${secondLabel}`
    ]);
  });

  it("shows nested overdue subtask deadlines on the top-level active parent", () => {
    const now = new Date(2026, 6, 21, 12, 0, 0);
    const overdueDeadline = new Date(2026, 6, 20, 17, 0, 0).toISOString();
    const rows = getNotificationTaskRows([
      {
        id: "root-task",
        title: "Release preparation",
        repeat: { type: "none" }
      },
      {
        id: "parent-task",
        title: "Integration work",
        deadline: overdueDeadline,
        subtaskParentId: "root-task",
        repeat: { type: "none" }
      },
      {
        id: "child-task",
        title: "Verify preview",
        deadline: overdueDeadline,
        subtaskParentId: "parent-task",
        repeat: { type: "none" }
      }
    ], { now });

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "root-task");
    assert.strictEqual(rows[0].title, "Release preparation");
  });

  it("merges overdue deadline notifications into existing task rows", () => {
    const now = new Date(2026, 6, 21, 12, 0, 0);
    const overdueDeadline = new Date(2026, 6, 20, 17, 0, 0).toISOString();
    const pastReminder = new Date(now.getTime() - 3600000).toISOString();
    const overdueLabel = new Date(overdueDeadline).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
    const rows = getNotificationTaskRows([
      {
        id: "overdue-reminded-task",
        title: "Call insurance",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 30,
        timeMapIds: [],
        deadline: overdueDeadline,
        reminders: [{ remindAt: pastReminder, dismissedAt: "" }],
        repeat: { type: "none" }
      }
    ], { now });

    assert.strictEqual(rows.length, 1);
    assert.deepStrictEqual(rows[0].notificationTypes, [
      NOTIFICATION_TYPE_REMINDER,
      NOTIFICATION_TYPE_OVERDUE
    ]);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, [
      "1 overdue reminder",
      `Overdue: ${overdueLabel}`
    ]);
  });

  it("adds and merges at-risk streak summaries for streak-enabled repeat tasks", () => {
    const now = new Date(2026, 3, 12, 19, 0, 0);
    const yesterday = new Date(2026, 3, 11, 9, 0, 0);
    const pastReminder = new Date(now.getTime() - 3600000).toISOString();
    const rows = getNotificationTaskRows([
      {
        id: "streak-task",
        title: "Daily check-in",
        scheduleStatus: "unscheduled",
        priority: 1,
        durationMin: 20,
        timeMapIds: [],
        section: "sec-1",
        subsection: "sub-1",
        streakEnabled: true,
        repeatAnchor: yesterday.toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: [toLocalDateKey(yesterday)],
        reminders: [{ remindAt: pastReminder, dismissedAt: "" }]
      }
    ], { now });

    assert.strictEqual(rows.length, 1);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, [
      "1 overdue reminder",
      "At risk"
    ]);
    assert.deepStrictEqual(rows[0].notificationTypes, [
      NOTIFICATION_TYPE_REMINDER,
      NOTIFICATION_TYPE_STREAK
    ]);
  });

  it("skips missed notification rows when the missed count is zero", () => {
    const rows = getNotificationTaskRows([
      {
        id: "expected-only",
        title: "Expected only",
        scheduleStatus: "unscheduled",
        missedCount: 0,
        expectedCount: 0,
        missedLastRun: 0,
        priority: 1,
        durationMin: 20,
        timeMapIds: [],
        repeat: { type: "none" }
      }
    ]);

    assert.strictEqual(rows.length, 0);
  });

  it("skips stale missed notification rows for scheduled one-off tasks", () => {
    const rows = getNotificationTaskRows([
      {
        id: "scheduled-one-off",
        title: "Scheduled one-off",
        scheduleStatus: "scheduled",
        missedCount: 1,
        expectedCount: 0,
        missedLastRun: 0,
        priority: 1,
        durationMin: 20,
        timeMapIds: [],
        repeat: { type: "none" },
        scheduledStart: "2026-04-30T03:30:00.000Z",
        scheduledEnd: "2026-04-30T04:00:00.000Z"
      }
    ]);

    assert.strictEqual(rows.length, 0);
  });

  it("suggests reviewing old unscheduled one-off tasks", () => {
    const now = new Date(2026, 3, 20, 12, 0, 0);
    const rows = getNotificationTaskRows([
      {
        id: "old-one-off",
        title: "Renew license",
        scheduleStatus: "unscheduled",
        missedCount: 0,
        expectedCount: 0,
        missedLastRun: 0,
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
        repeat: { type: "none" }
      },
      {
        id: "future-one-off",
        title: "Future one-off",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        startFrom: new Date(2026, 3, 22, 9, 0, 0).toISOString(),
        repeat: { type: "none" }
      },
      {
        id: "scheduled-one-off",
        title: "Scheduled one-off",
        scheduleStatus: "scheduled",
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
        repeat: { type: "none" }
      }
    ], { now });

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "old-one-off");
    assert.strictEqual(rows[0].staleOneOffTask, true);
    assert.strictEqual(rows[0].staleOneOffTaskAgeDays, 19);
    assert.deepStrictEqual(rows[0].notificationTypes, [NOTIFICATION_TYPE_STALE_ONE_OFF]);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, [
      "This task has been in backlog for more than 14 days. Please schedule it, complete it, or remove it."
    ]);

    const wrapper = buildNotificationCenterTaskRow(
      rows[0],
      buildNotificationTaskRowContext(rows)
    );
    const icon = findByTestId(wrapper, "notification-center-task-type-icon")[0];
    assert.strictEqual(icon.dataset.notificationType, NOTIFICATION_TYPE_STALE_ONE_OFF);
    assert.strictEqual(icon.attributes["aria-label"], "Backlog review");
    assert.strictEqual(icon.attributes["data-skedpal-tooltip"], "Backlog review");
  });

  it("ages a one-off task from creation even with a backdated start", () => {
    const task = {
      id: "recent-one-off",
      title: "Backend MR",
      scheduleStatus: "unscheduled",
      createdAt: "2026-04-20T11:55:00.000Z",
      startFrom: "2026-04-01T09:00:00.000Z",
      repeat: { type: "none" }
    };

    assert.deepStrictEqual(getNotificationTaskRows([task], {
      now: new Date("2026-04-20T12:00:00.000Z")
    }), []);
    assert.deepStrictEqual(getNotificationTaskRows([task], {
      now: new Date("2026-05-04T11:54:59.999Z")
    }), []);

    const [row] = getNotificationTaskRows([task], {
      now: new Date("2026-05-04T11:55:00.000Z")
    });
    assert.deepStrictEqual(row.notificationTypes, [NOTIFICATION_TYPE_STALE_ONE_OFF]);
    assert.strictEqual(row.staleOneOffTaskAgeDays, 14);
  });

  it("shows the overdue deadline without a backlog alert for a newly created task", () => {
    const task = {
      id: "recent-overdue-one-off",
      title: "Backend MR",
      scheduleStatus: "unscheduled",
      createdAt: "2026-04-20T11:55:00.000Z",
      deadline: "2026-04-01T09:00:00.000Z",
      repeat: { type: "none" }
    };
    const [row] = getNotificationTaskRows([task], {
      now: new Date("2026-04-20T12:00:00.000Z")
    });

    assert.deepStrictEqual(row.notificationTypes, [NOTIFICATION_TYPE_OVERDUE]);
  });

  it("skips old one-off backlog alerts before a future start date", () => {
    const now = new Date(2026, 5, 29, 12, 0, 0);
    const rows = getNotificationTaskRows([
      {
        id: "future-start-one-off",
        title: "Capture 1231 loss when selling home",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 30,
        timeMapIds: [],
        createdAt: new Date(2026, 5, 14, 9, 51, 16).toISOString(),
        startFrom: new Date(2026, 11, 14, 12, 0, 0).toISOString(),
        repeat: { type: "none" }
      }
    ], { now });

    assert.deepStrictEqual(rows, []);
  });

  it("shows old one-off subtask backlog alerts on the parent task", () => {
    const now = new Date(2026, 3, 20, 12, 0, 0);
    const rows = getNotificationTaskRows([
      {
        id: "parent-task",
        title: "Launch prep",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        startFrom: new Date(2026, 3, 19, 9, 0, 0).toISOString(),
        repeat: { type: "none" }
      },
      {
        id: "child-task",
        title: "Old launch subtask",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
        repeat: { type: "none" },
        subtaskParentId: "parent-task"
      }
    ], { now });

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "parent-task");
    assert.strictEqual(rows[0].staleOneOffTask, true);
    assert.strictEqual(rows[0].staleOneOffTaskAgeDays, 19);
    assert.deepStrictEqual(rows[0].notificationTypes, [NOTIFICATION_TYPE_STALE_ONE_OFF]);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, [
      "This task has been in backlog for more than 14 days. Please schedule it, complete it, or remove it."
    ]);
  });

  it("merges old one-off subtask alerts into existing parent notifications", () => {
    const now = new Date(2026, 3, 20, 12, 0, 0);
    const parent = {
      id: "parent-task",
      title: "Launch prep",
      scheduleStatus: "unscheduled",
      priority: 2,
      durationMin: 20,
      timeMapIds: [],
      startFrom: new Date(2026, 3, 19, 9, 0, 0).toISOString(),
      reminders: [{ remindAt: new Date(2026, 3, 20, 10, 0, 0).toISOString() }],
      repeat: { type: "none" }
    };
    const child = {
      id: "child-task",
      title: "Old launch subtask",
      scheduleStatus: "unscheduled",
      priority: 2,
      durationMin: 20,
      timeMapIds: [],
      startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
      repeat: { type: "none" },
      subtaskParentId: "parent-task"
    };

    const rows = getNotificationTaskRows([parent, child], { now });

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "parent-task");
    assert.deepStrictEqual(rows[0].notificationTypes, [
      NOTIFICATION_TYPE_REMINDER,
      NOTIFICATION_TYPE_STALE_ONE_OFF
    ]);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, [
      "1 overdue reminder",
      "This task has been in backlog for more than 14 days. Please schedule it, complete it, or remove it."
    ]);

    const snoozedRows = getNotificationTaskRows([parent, child], {
      now,
      settings: {
        [STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY]: {
          "parent-task": {
            dismissedAt: now.toISOString(),
            snoozeDays: 14
          }
        }
      }
    });
    assert.strictEqual(snoozedRows.length, 1);
    assert.deepStrictEqual(snoozedRows[0].notificationTypes, [NOTIFICATION_TYPE_REMINDER]);
    assert.deepStrictEqual(snoozedRows[0].notificationSummaryTexts, ["1 overdue reminder"]);
  });

  it("keeps orphan or completed-parent old one-off subtasks on the child row", () => {
    const now = new Date(2026, 3, 20, 12, 0, 0);
    const oldStart = new Date(2026, 3, 1, 9, 0, 0).toISOString();
    const rows = getNotificationTaskRows([
      {
        id: "completed-parent",
        title: "Finished parent",
        completed: true,
        repeat: { type: "none" }
      },
      {
        id: "completed-parent-child",
        title: "Completed parent child",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        startFrom: oldStart,
        repeat: { type: "none" },
        subtaskParentId: "completed-parent"
      },
      {
        id: "orphan-child",
        title: "Orphan child",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        startFrom: oldStart,
        repeat: { type: "none" },
        subtaskParentId: "missing-parent"
      }
    ], { now });

    assert.deepStrictEqual(rows.map((row) => row.id), [
      "completed-parent-child",
      "orphan-child"
    ]);
  });

  it("merges old one-off root alerts into existing task notifications", () => {
    const now = new Date(2026, 3, 20, 12, 0, 0);
    const rows = getNotificationTaskRows([
      {
        id: "old-root",
        title: "Renew license",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
        reminders: [{ remindAt: new Date(2026, 3, 20, 10, 0, 0).toISOString() }],
        repeat: { type: "none" }
      }
    ], { now });

    assert.strictEqual(rows.length, 1);
    assert.deepStrictEqual(rows[0].notificationTypes, [
      NOTIFICATION_TYPE_REMINDER,
      NOTIFICATION_TYPE_STALE_ONE_OFF
    ]);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, [
      "1 overdue reminder",
      "This task has been in backlog for more than 14 days. Please schedule it, complete it, or remove it."
    ]);
  });

  it("skips scheduling issue alerts for Do Not Schedule subsection tasks", () => {
    const now = new Date(2026, 3, 20, 12, 0, 0);
    const settings = {
      sections: [{ id: "sec-1", name: "Focus" }],
      subsections: {
        Focus: [
          { id: "blocked", name: "Do Not Schedule", schedulingDisabled: true },
          { id: "blocked-child", name: "Deferred", parentId: "blocked" },
          { id: "open", name: "Inbox" }
        ]
      },
      schedulingHorizonDays: 14
    };
    const rows = getNotificationTaskRows([
      {
        id: "disabled-stale",
        title: "Parked idea",
        section: "sec-1",
        subsection: "blocked",
        scheduleStatus: "unscheduled",
        priority: 1,
        durationMin: 30,
        timeMapIds: [],
        startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
        repeat: { type: "none" }
      },
      {
        id: "disabled-missed-child",
        title: "Blocked follow-up",
        section: "Focus",
        subsection: "blocked-child",
        scheduleStatus: "unscheduled",
        missedCount: 2,
        missedLastRun: 0,
        expectedCount: 0,
        priority: 1,
        durationMin: 30,
        timeMapIds: [],
        repeat: { type: "none" }
      },
      {
        id: "open-stale",
        title: "Renew license",
        section: "Focus",
        subsection: "open",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
        repeat: { type: "none" }
      }
    ], { now, settings });

    const ids = rows.map((row) => row.id);
    assert.deepStrictEqual(ids, ["open-stale"]);
    assert.deepStrictEqual(rows[0].notificationTypes, [NOTIFICATION_TYPE_STALE_ONE_OFF]);
  });

  it("uses the configured old one-off task threshold", () => {
    const now = new Date(2026, 3, 20, 12, 0, 0);
    const task = {
      id: "custom-threshold-one-off",
      title: "Renew license",
      scheduleStatus: "unscheduled",
      priority: 2,
      durationMin: 20,
      timeMapIds: [],
      startFrom: new Date(2026, 3, 10, 9, 0, 0).toISOString(),
      repeat: { type: "none" }
    };

    assert.strictEqual(
      getNotificationTaskRows([task], { now, settings: { staleOneOffTaskDays: 14 } }).length,
      0
    );

    const rows = getNotificationTaskRows([task], {
      now,
      settings: { staleOneOffTaskDays: 7 }
    });
    assert.strictEqual(rows.length, 1);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, [
      "This task has been in backlog for more than 7 days. Please schedule it, complete it, or remove it."
    ]);
  });

  it("suppresses snoozed old one-off task suggestions until the snooze expires", () => {
    const dismissedAt = new Date(2026, 3, 20, 12, 0, 0);
    const task = {
      id: "snoozed-one-off",
      title: "Renew license",
      scheduleStatus: "unscheduled",
      priority: 2,
      durationMin: 20,
      timeMapIds: [],
      startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
      repeat: { type: "none" }
    };
    const settings = {
      staleOneOffTaskDays: 14,
      [STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY]: {
        "snoozed-one-off": {
          dismissedAt: dismissedAt.toISOString(),
          snoozeDays: 14
        }
      }
    };

    assert.strictEqual(
      getNotificationTaskRows([task], {
        now: new Date(2026, 3, 21, 12, 0, 0),
        settings
      }).length,
      0
    );
    assert.strictEqual(
      getNotificationTaskRows([task], {
        now: new Date(2026, 4, 4, 12, 1, 0),
        settings
      }).length,
      1
    );
  });

  it("suppresses old one-off task suggestions while a future reminder is active", () => {
    const now = new Date(2026, 3, 20, 12, 0, 0);
    const task = {
      id: "reminded-one-off",
      title: "Renew license",
      scheduleStatus: "unscheduled",
      priority: 2,
      durationMin: 20,
      timeMapIds: [],
      startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
      repeat: { type: "none" },
      reminders: [
        {
          id: "future-reminder",
          days: 1,
          remindAt: new Date(2026, 3, 21, 12, 0, 0).toISOString(),
          dismissedAt: ""
        }
      ]
    };

    assert.strictEqual(
      getNotificationTaskRows([task], { now, settings: { staleOneOffTaskDays: 14 } }).length,
      0
    );

    const rows = getNotificationTaskRows([task], {
      now: new Date(2026, 3, 21, 12, 1, 0),
      settings: { staleOneOffTaskDays: 14 }
    });
    assert.strictEqual(rows.length, 1);
    assert.ok(rows[0].notificationTypes.includes(NOTIFICATION_TYPE_REMINDER));
    assert.ok(rows[0].notificationSummaryTexts.includes("1 overdue reminder"));
  });

  it("uses fallback copy for unnamed one-off backlog alerts", () => {
    const now = new Date(2026, 3, 20, 12, 0, 0);
    const rows = getNotificationTaskRows([
      {
        id: "unnamed-one-off",
        title: "   ",
        scheduleStatus: "unscheduled",
        priority: 2,
        durationMin: 20,
        timeMapIds: [],
        startFrom: new Date(2026, 3, 18, 9, 0, 0).toISOString(),
        repeat: { type: "none" }
      }
    ], {
      now,
      settings: { staleOneOffTaskDays: 1 }
    });

    assert.strictEqual(rows.length, 1);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, [
      "This task has been in backlog for more than 1 day. Please schedule it, complete it, or remove it."
    ]);
  });

  it("includes first-occurrence unscheduled rows before missed counts accrue", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 21, 12, 0, 0, 0);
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
      const rows = getNotificationTaskRows([
        {
          id: "standup-notes",
          title: "Submit standup notes",
          scheduleStatus: "scheduled",
          priority: 3,
          durationMin: 15,
          timeMapIds: [],
          repeatAnchor: new OriginalDate(2026, 3, 21, 9, 0, 0, 0).toISOString(),
          repeat: { type: "custom", unit: "day", interval: 1 },
          completedOccurrences: [],
          scheduledInstances: [
            {
              start: new OriginalDate(2026, 3, 22, 9, 0, 0, 0).toISOString(),
              end: new OriginalDate(2026, 3, 22, 9, 15, 0, 0).toISOString(),
              occurrenceId: "standup-notes-2026-04-22"
            }
          ]
        }
      ], { now: fixedNow, scheduleIssueNotificationsEnabled: true });

      assert.strictEqual(rows.length, 1);
      assert.strictEqual(rows[0].id, "standup-notes");
      assert.strictEqual(rows[0].firstOccurrenceUnscheduled, true);
      assert.deepStrictEqual(rows[0].notificationTypes, [NOTIFICATION_TYPE_FIRST_UNSCHEDULED]);
      assert.deepStrictEqual(rows[0].notificationSummaryTexts, []);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("shows the task checklist on first-occurrence alerts after manual reschedule", () => {
    const now = new Date(2026, 3, 21, 12, 0, 0, 0);
    const task = {
      id: "quiet-repeat",
      title: "Quiet repeat",
      notes: "- [x] Write notes\n- [ ] Send update\n- [ ] Save transcript",
      scheduleStatus: "scheduled",
      priority: 3,
      durationMin: 15,
      timeMapIds: [],
      repeatAnchor: new Date(2026, 3, 21, 9, 0, 0, 0).toISOString(),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: [],
      scheduledInstances: [
        {
          start: new Date(2026, 3, 22, 9, 0, 0, 0).toISOString(),
          end: new Date(2026, 3, 22, 9, 15, 0, 0).toISOString(),
          occurrenceId: "quiet-repeat-2026-04-22"
        }
      ]
    };

    assert.deepStrictEqual(getNotificationTaskRows([task], { now }), []);

    const rows = getNotificationTaskRows([task], {
      now,
      scheduleIssueNotificationsEnabled: true
    });
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].id, "quiet-repeat");
    assert.strictEqual(rows[0].firstOccurrenceUnscheduled, true);
    const card = buildNotificationCenterTaskRow(rows[0], buildNotificationTaskRowContext(rows));
    const [title] = findByTestId(card, "task-title");
    assert.deepStrictEqual(findByTestId(title, "task-checklist-title-item").map((item) => item.textContent), [
      "Send update", "Save transcript", "Write notes"
    ]);
    assert.strictEqual(title.attributes["data-skedpal-tooltip"], "Quiet repeat: Send update, Save transcript, Write notes");

    const optedOutRows = getNotificationTaskRows([{ ...task, checklistTitleEnabled: false, checklistTitleOptOut: true }], {
      now,
      scheduleIssueNotificationsEnabled: true
    });
    const optedOutCard = buildNotificationCenterTaskRow(optedOutRows[0], buildNotificationTaskRowContext(optedOutRows));
    const [optedOutTitle] = findByTestId(optedOutCard, "task-title");
    assert.strictEqual(optedOutTitle.attributes["data-skedpal-tooltip"], "Quiet repeat");
    assert.strictEqual(findByTestId(optedOutTitle, "task-checklist-title-item").length, 0);
  });

  it("skips first-occurrence notifications for daily repeats on days outside assigned TimeMaps", () => {
    const now = new Date(2026, 4, 9, 12, 0, 0, 0);
    state.tasksTimeMapsCache = [
      {
        id: "workdays",
        rules: [
          { day: 1, startTime: "09:00", endTime: "17:00" },
          { day: 2, startTime: "09:00", endTime: "17:00" },
          { day: 3, startTime: "09:00", endTime: "17:00" },
          { day: 4, startTime: "09:00", endTime: "17:00" },
          { day: 5, startTime: "09:00", endTime: "17:00" }
        ]
      }
    ];

    const rows = getNotificationTaskRows([
      {
        id: "daily-weekday-map",
        title: "Track WDIO failures",
        scheduleStatus: "unscheduled",
        priority: 3,
        durationMin: 30,
        timeMapIds: ["workdays"],
        repeatAnchor: new Date(2026, 4, 9, 8, 0, 0, 0).toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: [],
        scheduledInstances: []
      }
    ], { now });

    assert.strictEqual(rows.length, 0);
  });

  it("skips first-occurrence notifications for daily repeats on holiday-skipped TimeMaps", () => {
    const now = new Date(2026, 4, 11, 12, 0, 0, 0);
    state.tasksTimeMapsCache = [
      {
        id: "workdays",
        skipHolidays: true,
        rules: [
          { day: 1, startTime: "09:00", endTime: "17:00" },
          { day: 2, startTime: "09:00", endTime: "17:00" },
          { day: 3, startTime: "09:00", endTime: "17:00" },
          { day: 4, startTime: "09:00", endTime: "17:00" },
          { day: 5, startTime: "09:00", endTime: "17:00" }
        ]
      }
    ];

    const rows = getNotificationTaskRows([
      {
        id: "daily-holiday-map",
        title: "Track WDIO failures",
        scheduleStatus: "unscheduled",
        priority: 3,
        durationMin: 30,
        timeMapIds: ["workdays"],
        repeatAnchor: new Date(2026, 4, 11, 8, 0, 0, 0).toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: [],
        scheduledInstances: []
      }
    ], {
      now,
      settings: { schedulingHorizonDays: 14, holidayDates: ["2026-05-11"] }
    });

    assert.strictEqual(rows.length, 0);
  });

  it("skips missed repeat notifications for holiday-skipped TimeMaps", () => {
    const now = new Date(2026, 6, 21, 23, 59, 59, 999);
    state.tasksTimeMapsCache = [
      {
        id: "work",
        skipHolidays: true,
        rules: [{ day: 2, startTime: "09:00", endTime: "17:00" }]
      }
    ];

    const rows = getNotificationTaskRows([
      {
        id: "internal-demo",
        title: "Book Internal Sprint Demo",
        scheduleStatus: "scheduled",
        priority: 3,
        durationMin: 15,
        timeMapIds: ["work"],
        repeatAnchor: new Date(2026, 6, 21, 9, 0, 0, 0).toISOString(),
        repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [2] },
        completedOccurrences: [],
        expectedCount: 99,
        missedLastRun: 99,
        missedCount: 99
      }
    ], {
      now,
      settings: {
        schedulingHorizonDays: 7,
        holidayDates: ["2026-07-21", "2026-07-28"]
      }
    });

    assert.strictEqual(rows.length, 0);
  });

  it("skips first-occurrence notifications for fallback-only repeat days", () => {
    const now = new Date(2026, 4, 9, 12, 0, 0, 0);
    state.tasksTimeMapsCache = [
      {
        id: "work",
        rules: [
          { day: 0, startTime: "07:00", endTime: "22:00", mode: "fallback" },
          { day: 1, startTime: "07:00", endTime: "18:00", mode: "regular" },
          { day: 2, startTime: "07:00", endTime: "18:00", mode: "regular" },
          { day: 3, startTime: "07:00", endTime: "18:00", mode: "regular" },
          { day: 4, startTime: "07:00", endTime: "18:00", mode: "regular" },
          { day: 5, startTime: "07:00", endTime: "18:00", mode: "regular" },
          { day: 6, startTime: "07:00", endTime: "22:00", mode: "fallback" }
        ]
      }
    ];

    const rows = getNotificationTaskRows([
      {
        id: "daily-work-map",
        title: "Track WDIO failures",
        scheduleStatus: "scheduled",
        priority: 3,
        durationMin: 30,
        timeMapIds: ["work"],
        repeatAnchor: new Date(2026, 4, 8, 16, 21, 50, 462).toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1, dayMode: "anchor" },
        completedOccurrences: [
          {
            occurrenceDate: "2026-05-09T06:59:59.999Z",
            completedAt: "2026-05-08T23:22:03.740Z"
          }
        ],
        scheduledInstances: [
          {
            start: new Date(2026, 4, 11, 7, 30, 0, 0).toISOString(),
            end: new Date(2026, 4, 11, 8, 0, 0, 0).toISOString(),
            occurrenceId: "daily-work-map-2026-05-11"
          }
        ]
      }
    ], { now });

    assert.strictEqual(rows.length, 0);
  });

  it("counts only open at-risk streak tasks", () => {
    const now = new Date(2026, 3, 12, 19, 0, 0);
    const yesterday = new Date(2026, 3, 11, 9, 0, 0);
    const twoDaysAgo = new Date(2026, 3, 10, 9, 0, 0);

    const count = getAtRiskStreakCount([
      {
        id: "at-risk",
        streakEnabled: true,
        repeatAnchor: yesterday.toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: ["2026-04-11"]
      },
      {
        id: "broken",
        streakEnabled: true,
        repeatAnchor: twoDaysAgo.toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: ["2026-04-10"]
      },
      {
        id: "done",
        completed: true,
        streakEnabled: true,
        repeatAnchor: yesterday.toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: ["2026-04-11"]
      }
    ], { now });

    assert.strictEqual(count, 1);
  });

  it("builds fallback last-chance streak rows without task ids", () => {
    const now = new Date(2026, 3, 12, 22, 30, 0);
    const yesterday = new Date(2026, 3, 11, 9, 0, 0);

    const rows = getNotificationTaskRows([
      {
        streakEnabled: true,
        repeatAnchor: yesterday.toISOString(),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: [toLocalDateKey(yesterday)]
      }
    ], { now: now.toISOString() });

    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].title, "Untitled task");
    assert.strictEqual(rows[0].status, "unscheduled");
    assert.deepStrictEqual(rows[0].notificationTypes, [NOTIFICATION_TYPE_STREAK]);
    assert.deepStrictEqual(rows[0].notificationSummaryTexts, ["Last chance"]);
  });
});
