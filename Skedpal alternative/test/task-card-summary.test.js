import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import {
  buildRepeatStreakBadge,
  buildSummaryIconFlags,
  buildTaskSummaryRow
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
      showOutOfRangeIcon: false,
      showUnscheduledIcon: false
    });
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

    const row = buildTaskSummaryRow({
      id: "scheduled-task",
      scheduledStart: "2026-04-18T17:30:00.000Z"
    });

    assert.ok(row);
    assert.ok(row.className.includes("task-summary-row--stacked"));
    assert.strictEqual(row.style.marginLeft, "0");
    assert.ok(row.children.some((child) => child.dataset?.testSkedpal === "task-summary-scheduled-time"));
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
