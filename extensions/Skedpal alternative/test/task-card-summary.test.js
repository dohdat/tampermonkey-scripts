import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import { TASK_CARD_MISSED_COLOR, TASK_CARD_WARNING_COLOR, outOfRangeIconSvg } from "../src/ui/constants.js";
import {
  buildTaskDueReminderBadge,
  buildTaskScheduleGroupBadge,
  buildTaskMissedBadge,
  buildRepeatStreakBadge,
  buildSummaryIconFlags,
  buildTaskSummaryRow,
  getTaskDueReminderLabel,
  getTaskMissedBadgeLabel,
  resolveFutureStartSummary
} from "../src/ui/tasks/task-card-summary.js";
import { state } from "../src/ui/state/page-state.js";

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
      add: (...tokens) => {
        const current = new Set(String(this.className || "").split(/\s+/u).filter(Boolean));
        tokens.forEach((token) => current.add(token));
        this.className = [...current].join(" ");
      }
    };
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      this.dataset[key] = String(value);
    }
  }
}

const originalDocument = global.document;

describe("task card summary", () => {
  beforeEach(() => {
    global.document = {
      createElement: (tagName) => new FakeElement(tagName)
    };
  });

  afterEach(() => {
    global.document = originalDocument;
    state.tasksCalendarSplit = true;
  });

  it("returns null when no summary content is available", () => {
    const row = buildTaskSummaryRow({ id: "t1" });
    assert.strictEqual(row, null);
  });

  it("shows whether a linked calendar repeat has been checked and whether a match was found", () => {
    const now = new Date(2026, 11, 4, 9);
    const repeat = { unit: "calendar-event", calendarId: "work", matchMode: "title", matchTitle: "Sprint Demos" };
    const task = { id: "prep", repeat };
    const label = () => buildTaskSummaryRow(task, { now }).children[0];
    assert.strictEqual(label().dataset.testSkedpal, "task-summary-calendar-repeat");
    assert.strictEqual(label().textContent, "Calendar not checked");
    assert.match(label().attributes["data-skedpal-tooltip"], /Reschedule Now/);

    task.calendarRepeatOccurrences = { calendarId: "work", matchTitle: "Sprint Demos", instances: [] };
    const noMatch = label();
    assert.strictEqual(noMatch.attributes["aria-label"], "No match in range");
    assert.strictEqual(noMatch.attributes.role, "img");
    assert.match(noMatch.innerHTML, /data-test-skedpal="calendar-no-match-cross"/);
    assert.notStrictEqual(noMatch.innerHTML, outOfRangeIconSvg);
    assert.strictEqual(noMatch.style.color, TASK_CARD_WARNING_COLOR);
    assert.match(noMatch.attributes["data-skedpal-tooltip"], /No matching calendar event/);
    task.calendarRepeatOccurrences.refreshFailed = true;
    assert.strictEqual(label().textContent, "Calendar check failed");
    task.repeat = { ...repeat, matchTitle: "Another meeting" };
    assert.strictEqual(label().textContent, "Calendar not checked");
  });

  it("shows the next event and the prep placement for that event", () => {
    const now = new Date(2026, 11, 4, 9);
    const eventStart = new Date(2026, 11, 15, 10, 15);
    const prepStart = new Date(2026, 11, 14, 9);
    const prepEnd = new Date(2026, 11, 14, 10);
    const occurrenceId = "prep-calendar-event:demo";
    const task = {
      id: "prep",
      repeat: { unit: "calendar-event", calendarId: "work", seriesId: "sprint-demos", daysBefore: 1 },
      calendarRepeatOccurrences: {
        calendarId: "work", seriesId: "sprint-demos",
        instances: [{ id: "demo", start: eventStart.toISOString() }]
      },
      scheduledInstances: [{ occurrenceId: "different-match", start: prepStart.toISOString(), end: prepEnd.toISOString() }],
      scheduledStart: prepStart.toISOString()
    };
    let row = buildTaskSummaryRow(task, { now });
    assert.match(row.children[0].textContent, /^Match .* · Not scheduled$/);
    assert.strictEqual(row.children.length, 1);

    task.scheduledInstances[0].occurrenceId = occurrenceId;
    row = buildTaskSummaryRow(task, { now });
    const prepTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(prepStart);
    assert.strictEqual(row.children[0].textContent, prepTime);
    assert.strictEqual(row.children[0].dataset.testSkedpal, "task-summary-scheduled-time");
    assert.match(row.children[0].attributes["data-skedpal-tooltip"], /^Match .* · Prep /);
    assert.strictEqual(row.children[1].dataset.testSkedpal, "task-summary-view-calendar");
    assert.strictEqual(row.children[1].dataset.viewCalendarOccurrenceId, occurrenceId);

    task.calendarRepeatOccurrences.refreshFailed = true;
    row = buildTaskSummaryRow(task, { now });
    assert.strictEqual(row.children[0].textContent, prepTime);
    assert.match(row.children[0].attributes["data-skedpal-tooltip"], /^Last match /);
    task.completedOccurrences = [{ occurrenceId, occurrenceDate: prepStart.toISOString() }];
    row = buildTaskSummaryRow(task, { now });
    assert.match(row.children[0].textContent, /Prep done$/);

    delete task.calendarRepeatOccurrences.refreshFailed;
    task.repeat.end = { type: "on", date: "2026-12-14" };
    row = buildTaskSummaryRow(task, { now });
    assert.strictEqual(row.children[0].attributes["aria-label"], "Outside repeat limit");
  });

  it("formats due reminder labels for deadlines within three days", () => {
    const now = new Date(2026, 4, 7, 12, 0, 0, 0);

    assert.strictEqual(
      getTaskDueReminderLabel({ deadline: new Date(2026, 4, 7).toISOString() }, now),
      "Due today"
    );
    assert.strictEqual(
      getTaskDueReminderLabel({ deadline: new Date(2026, 4, 8).toISOString() }, now),
      "Due tomorrow"
    );
    assert.strictEqual(
      getTaskDueReminderLabel({ deadline: new Date(2026, 4, 10).toISOString() }, now),
      "Due in 3 days"
    );
    assert.strictEqual(
      getTaskDueReminderLabel({ deadline: new Date(2026, 4, 11).toISOString() }, now),
      ""
    );
    assert.strictEqual(
      getTaskDueReminderLabel({ deadline: new Date(2026, 4, 6).toISOString() }, now),
      ""
    );
  });

  it("builds the due reminder badge for task cards", () => {
    const badge = buildTaskDueReminderBadge(
      { deadline: new Date(2026, 4, 8).toISOString() },
      new Date(2026, 4, 7, 12, 0, 0, 0)
    );

    assert.ok(badge);
    assert.strictEqual(badge.dataset.testSkedpal, "task-due-reminder");
    assert.strictEqual(badge.attributes["data-skedpal-tooltip"], "Due tomorrow");
    assert.strictEqual(badge.style.color, TASK_CARD_WARNING_COLOR);
    assert.strictEqual(badge.children[0].dataset.testSkedpal, "task-due-reminder-dot");
    assert.strictEqual(badge.children[0].style.backgroundColor, TASK_CARD_WARNING_COLOR);
    assert.strictEqual(badge.children[1].textContent, "Due tomorrow");
    assert.strictEqual(buildTaskDueReminderBadge({ deadline: "" }), null);
  });

  it("builds missed badges for task cards", () => {
    assert.strictEqual(
      getTaskMissedBadgeLabel({ expectedCount: 4, missedLastRun: 2, missedCount: 10 }),
      "Missed 2 of 4"
    );
    assert.strictEqual(
      getTaskMissedBadgeLabel({ expectedCount: 0, missedLastRun: 0, missedCount: 1 }),
      "Missed 1"
    );
    assert.strictEqual(getTaskMissedBadgeLabel({ expectedCount: 3, missedLastRun: 0 }), "");

    const badge = buildTaskMissedBadge({ expectedCount: 4, missedLastRun: 2 });
    assert.ok(badge);
    assert.strictEqual(badge.dataset.testSkedpal, "task-missed-badge");
    assert.strictEqual(badge.attributes["data-skedpal-tooltip"], "Missed 2 of 4");
    assert.strictEqual(badge.style.color, TASK_CARD_MISSED_COLOR);
    assert.strictEqual(badge.children[0].dataset.testSkedpal, "task-missed-badge-dot");
    assert.strictEqual(badge.children[0].style.backgroundColor, TASK_CARD_MISSED_COLOR);
    assert.strictEqual(badge.children[1].textContent, "Missed 2 of 4");
    assert.strictEqual(buildTaskMissedBadge({ expectedCount: 4, missedLastRun: 0 }), null);
  });

  it("builds schedule group badges for grouped task cards", () => {
    const badge = buildTaskScheduleGroupBadge({
      scheduleGroupId: "parents-errands",
      scheduleGroupName: "Parents errands"
    });

    assert.ok(badge);
    assert.strictEqual(badge.dataset.testSkedpal, "task-schedule-group-badge");
    assert.strictEqual(
      badge.attributes["data-skedpal-tooltip"],
      "Same-day group: Parents errands"
    );
    assert.strictEqual(badge.children[0].dataset.testSkedpal, "task-schedule-group-badge-dot");
    assert.strictEqual(badge.children[1].textContent, "Parents errands");
    assert.strictEqual(buildTaskScheduleGroupBadge({ scheduleGroupName: "No id" }), null);
  });

  it("uses the same warning color for due and out-of-range task indicators", () => {
    const badge = buildTaskDueReminderBadge(
      { deadline: new Date(2026, 4, 8).toISOString() },
      new Date(2026, 4, 7, 12, 0, 0, 0)
    );
    const row = buildTaskSummaryRow(
      { id: "outside-horizon" },
      {
        showOutOfRangeIcon: true
      }
    );
    const outOfRangeIcon = row.children.find(
      (child) => child.dataset?.testSkedpal === "task-summary-out-of-range"
    );

    assert.ok(outOfRangeIcon);
    assert.strictEqual(outOfRangeIcon.style.color, TASK_CARD_WARNING_COLOR);
    assert.strictEqual(outOfRangeIcon.style.borderColor, TASK_CARD_WARNING_COLOR);
    assert.strictEqual(badge.style.color, TASK_CARD_WARNING_COLOR);
    assert.strictEqual(badge.children[0].style.backgroundColor, TASK_CARD_WARNING_COLOR);
  });

  it("suppresses summary icons for repeating parent tasks", () => {
    const flags = buildSummaryIconFlags(
      {
        id: "parent",
        repeat: { type: "custom", unit: "week", interval: 1 }
      },
      {
        hasChildren: true,
        now: new Date("2026-04-12T09:00:00.000Z"),
        context: {
          firstOccurrenceOutOfRangeByTaskId: new Map([["parent", true]]),
          firstOccurrenceUnscheduledByTaskId: new Map([["parent", true]])
        }
      }
    );

    assert.deepStrictEqual(flags, {
      showFutureStartIcon: false,
      futureStartTooltip: "",
      futureStartDate: null,
      futureStartDerived: false,
      showOutOfRangeIcon: false,
      showUnscheduledIcon: false,
      unscheduledOccurrenceDate: null
    });
  });

  it("summarizes the earliest future start from active child tasks", () => {
    const now = new Date("2026-04-12T09:00:00.000Z");
    const parent = { id: "parent" };
    const childTasks = [
      {
        id: "child-later",
        subtaskParentId: "parent",
        scheduledStart: "2026-04-18T10:00:00.000Z",
        startFrom: "2026-04-18T09:00:00.000Z"
      },
      {
        id: "child-earliest",
        subtaskParentId: "parent",
        startFrom: "2026-04-14T09:00:00.000Z"
      },
      {
        id: "child-completed",
        subtaskParentId: "parent",
        completed: true
      }
    ];

    const summary = resolveFutureStartSummary(parent, { childTasks, now });
    const flags = buildSummaryIconFlags(parent, {
      childTasks,
      hasChildren: true,
      now,
      context: {
        firstOccurrenceOutOfRangeByTaskId: new Map(),
        firstOccurrenceUnscheduledByTaskId: new Map()
      }
    });
    const row = buildTaskSummaryRow(parent, {
      showFutureStartIcon: flags.showFutureStartIcon,
      futureStartTooltip: flags.futureStartTooltip
    });
    const futureIcon = row.children.find(
      (child) => child.dataset?.testSkedpal === "task-summary-future-start"
    );

    assert.ok(summary);
    assert.strictEqual(summary.date.toISOString(), "2026-04-14T09:00:00.000Z");
    assert.strictEqual(summary.derived, true);
    assert.ok(summary.tooltip.includes("Earliest"));
    assert.strictEqual(flags.showFutureStartIcon, true);
    assert.strictEqual(flags.futureStartTooltip, summary.tooltip);
    assert.strictEqual(flags.futureStartDate.toISOString(), "2026-04-14T09:00:00.000Z");
    assert.strictEqual(flags.futureStartDerived, true);
    assert.ok(futureIcon);
    assert.strictEqual(futureIcon.attributes["data-skedpal-tooltip"], summary.tooltip);
  });

  it("derives a parent future start when any active child starts later", () => {
    const now = new Date("2026-04-12T09:00:00.000Z");
    const summary = resolveFutureStartSummary(
      { id: "parent" },
      {
        childTasks: [
          {
            id: "child-now",
            subtaskParentId: "parent"
          },
          {
            id: "child-later",
            subtaskParentId: "parent",
            startFrom: "2026-04-18T09:00:00.000Z"
          }
        ],
        now
      }
    );

    assert.ok(summary);
    assert.strictEqual(summary.date.toISOString(), "2026-04-18T09:00:00.000Z");
    assert.strictEqual(summary.tooltip, "Some subtasks start later. Earliest: Sat, Apr 18");
    assert.strictEqual(summary.derived, true);
  });

  it("suppresses first-occurrence unscheduled icons when repeat alerts are skipped", () => {
    const flags = buildSummaryIconFlags(
      {
        id: "repeat-skip-alerts",
        repeat: { type: "custom", unit: "day", interval: 1 },
        suppressMissedRepeatNotifications: true
      },
      {
        hasChildren: false,
        now: new Date("2026-04-12T09:00:00.000Z"),
        context: {
          firstOccurrenceOutOfRangeByTaskId: new Map(),
          firstOccurrenceUnscheduledByTaskId: new Map([["repeat-skip-alerts", true]])
        }
      }
    );

    assert.strictEqual(flags.showUnscheduledIcon, false);
  });

  it("builds streak badges for at-risk, last-chance, and steady streaks", () => {
    const atRisk = buildRepeatStreakBadge({
      current: 4,
      shouldDisplay: true,
      isAtRisk: true,
      isLastChance: false,
      hasOpenCycle: true,
      dueAt: "2026-04-15T23:59:59.999Z"
    });
    const lastChance = buildRepeatStreakBadge({
      current: 5,
      shouldDisplay: true,
      isAtRisk: true,
      isLastChance: true,
      hasOpenCycle: true,
      dueAt: "2026-04-15T23:59:59.999Z"
    });
    const dueSoon = buildRepeatStreakBadge({
      current: 4,
      shouldDisplay: true,
      isAtRisk: false,
      isLastChance: false,
      hasOpenCycle: true,
      dueAt: "2026-04-15T23:59:59.999Z"
    });
    const steady = buildRepeatStreakBadge({
      current: 7,
      shouldDisplay: true,
      isAtRisk: false,
      isLastChance: false,
      hasOpenCycle: false,
      dueAt: null
    });

    assert.ok(atRisk);
    assert.ok(atRisk.attributes["data-skedpal-tooltip"].includes("At risk"));
    assert.ok(lastChance);
    assert.ok(lastChance.attributes["data-skedpal-tooltip"].includes("Last chance"));
    assert.ok(dueSoon);
    assert.ok(dueSoon.attributes["data-skedpal-tooltip"].includes("Due"));
    assert.ok(steady);
    assert.strictEqual(steady.attributes["data-skedpal-tooltip"], "Streak 7.");
    assert.strictEqual(steady.className.includes("rounded-full"), false);
    assert.ok(steady.className.includes("task-repeat-streak-badge"));
    assert.strictEqual(steady.style.backgroundColor, undefined);
    assert.strictEqual(steady.style["--task-repeat-streak-fill"], "#fbbf251a");
    assert.strictEqual(steady.style.borderRadius, "var(--radius-ui-sm)");
    assert.strictEqual(steady.children[1].textContent, "7");
  });

  it("returns null when there is no active streak to display", () => {
    assert.strictEqual(buildRepeatStreakBadge({ current: 0 }), null);
    assert.strictEqual(buildRepeatStreakBadge({ current: 4, shouldDisplay: false }), null);
  });

  it("stacks the summary row in split mode", () => {
    state.tasksCalendarSplit = true;
    const scheduledStart = new Date(2026, 3, 18, 17, 30, 0).toISOString();

    const row = buildTaskSummaryRow({
      id: "scheduled-task",
      scheduledStart,
      scheduledInstances: [
        {
          start: scheduledStart,
          occurrenceId: "scheduled-task-2026-04-18"
        }
      ]
    });
    const viewCalendarButton = row.children.find(
      (child) => child.dataset?.testSkedpal === "task-summary-view-calendar"
    );
    const scheduledDate = new Date(scheduledStart);
    const expectedTooltip = `${scheduledDate.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric"
    })}, ${scheduledDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;

    assert.ok(row);
    assert.ok(row.className.includes("task-summary-row--stacked"));
    assert.strictEqual(row.style.marginLeft, "0");
    assert.ok(row.children.some((child) => child.dataset?.testSkedpal === "task-summary-scheduled-time"));
    assert.ok(viewCalendarButton);
    assert.strictEqual(viewCalendarButton.dataset.viewCalendarStart, scheduledStart);
    assert.strictEqual(
      viewCalendarButton.dataset.viewCalendarOccurrenceId,
      "scheduled-task-2026-04-18"
    );
    assert.strictEqual(viewCalendarButton.attributes["data-skedpal-tooltip"], expectedTooltip);
    assert.strictEqual(viewCalendarButton.attributes["aria-label"], `View on calendar: ${expectedTooltip}`);
  });

  it("keeps the summary row inline outside split mode", () => {
    state.tasksCalendarSplit = false;

    const row = buildTaskSummaryRow({
      id: "scheduled-task",
      scheduledStart: "2026-04-18T17:30:00.000Z"
    });

    assert.ok(row);
    assert.ok(!row.className.includes("task-summary-row--stacked"));
    assert.strictEqual(row.style.marginLeft, "auto");
    assert.ok(row.children.some((child) => child.dataset?.testSkedpal === "task-summary-scheduled-time"));
  });
});
