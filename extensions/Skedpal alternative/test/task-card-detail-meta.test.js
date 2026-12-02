import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { TASK_REPEAT_NONE } from "../src/ui/constants.js";
import {
  buildDetailItemElement,
  buildTaskMeta,
  detailClockIconSvg
} from "../src/ui/tasks/task-card-detail-meta.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function readProjectFile(...segments) {
  return fs.readFileSync(path.join(projectRoot, ...segments), "utf8");
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.value = "";
    this.disabled = false;
    this.style = {};
    this._handlers = new Map();
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes[name] = stringValue;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      this.dataset[key] = stringValue;
    }
  }

  addEventListener(type, handler) {
    if (!this._handlers.has(type)) {
      this._handlers.set(type, new Set());
    }
    this._handlers.get(type).add(handler);
  }

  removeEventListener(type, handler) {
    this._handlers.get(type)?.delete(handler);
  }
}

const originalDocument = global.document;

function findByTestAttr(root, value) {
  if (!root) {return null;}
  if (root.dataset?.testSkedpal === value) {return root;}
  for (const child of root.children || []) {
    const found = findByTestAttr(child, value);
    if (found) {return found;}
  }
  return null;
}

describe("task card detail meta", () => {
  beforeEach(() => {
    global.document = {
      createElement: (tagName) => new FakeElement(tagName)
    };
  });

  afterEach(() => {
    global.document = originalDocument;
  });

  it("builds a detail item element with test selectors", () => {
    const { item, valueEl } = buildDetailItemElement({
      key: "duration",
      label: "Duration",
      iconSvg: detailClockIconSvg,
      extraClass: "custom-class",
      valueTestId: "task-duration-value"
    });
    assert.ok(item.className.includes("custom-class"));
    assert.strictEqual(item.dataset.testSkedpal, "task-detail-duration");
    assert.strictEqual(valueEl.dataset.testSkedpal, "task-duration-value");
  });

  it("uses flat property controls and places duration sync beside min block", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.task-detail-duration-sync-slot\{[^}]*display:inline-flex/);
    assert.match(css, /\.task-duration-sync-btn--labeled>\.settings-switch__track\{display:inline-flex/);
    assert.doesNotMatch(css, /\.task-details__item\{[^}]*(?:background|border:)/);
    assert.match(css, /\.task-detail-select\{[^}]*padding:0 var\(--size-4px\);[^}]*text-overflow:ellipsis/);
    assert.match(css, /select\.task-detail-select\{[^}]*gap:var\(--space-0-5\)/);
    assert.match(css, /\.task-detail-select selectedcontent\{[^}]*min-inline-size:0;overflow:hidden;text-overflow:ellipsis/);
  });

  it("builds task meta in non-interactive mode and returns safe cleanup", () => {
    const task = {
      id: "task-1",
      deadline: "2026-02-15T12:00:00.000Z",
      startFrom: "2026-02-14T12:00:00.000Z",
      minBlockMin: 25,
      durationMin: 45,
      priority: 3,
      timeMapIds: ["tm-1"],
      repeat: { type: TASK_REPEAT_NONE },
      reminders: [
        { id: "r1", days: 1, remindAt: "2026-02-13T12:00:00.000Z", dismissedAt: "" }
      ]
    };
    const { meta, cleanup } = buildTaskMeta(
      task,
      [{ id: "tm-1", label: "Focus" }],
      "Does not repeat",
      null,
      { disableInteractions: true }
    );
    assert.strictEqual(meta.dataset.testSkedpal, "task-meta");
    assert.ok(meta.children.length >= 5);
    const durationIndex = meta.children.findIndex(
      (child) => child.dataset.testSkedpal === "task-detail-duration"
    );
    const minBlockIndex = meta.children.findIndex(
      (child) => child.dataset.testSkedpal === "task-detail-min-block"
    );
    const priorityIndex = meta.children.findIndex(
      (child) => child.dataset.testSkedpal === "task-detail-priority"
    );
    assert.ok(durationIndex !== -1 && minBlockIndex !== -1);
    assert.ok(priorityIndex !== -1);
    assert.ok(priorityIndex < durationIndex);
    assert.ok(durationIndex < minBlockIndex);
    const minBlockValue = findByTestAttr(meta.children[minBlockIndex], "task-min-block");
    assert.strictEqual(minBlockValue.children.at(-1).dataset.testSkedpal, "task-detail-duration-sync");
    assert.strictEqual(findByTestAttr(meta, "task-detail-start-from-label")?.textContent, "Start from");
    assert.strictEqual(findByTestAttr(meta, "task-detail-deadline-label")?.textContent, "Deadline");
    assert.strictEqual(findByTestAttr(meta, "task-detail-timemaps-label")?.textContent, "Allowed TimeMaps");
    assert.ok(findByTestAttr(meta, "task-detail-min-block-select"));
    assert.doesNotThrow(() => cleanup());
  });

  it("shows subtask schedule detail only for parent tasks", () => {
    const task = {
      id: "parent-task",
      durationMin: 30,
      minBlockMin: 30,
      priority: 2,
      timeMapIds: [],
      subtaskScheduleMode: "sequential-single",
      repeat: { type: TASK_REPEAT_NONE },
      reminders: []
    };
    const childless = buildTaskMeta(
      task,
      [],
      "Does not repeat",
      null,
      { disableInteractions: true }
    );
    assert.strictEqual(findByTestAttr(childless.meta, "task-detail-subtask-schedule"), null);
    childless.cleanup();

    const { meta, cleanup } = buildTaskMeta(
      task,
      [],
      "Does not repeat",
      null,
      { disableInteractions: true, hasChildren: true }
    );
    const detail = findByTestAttr(meta, "task-detail-subtask-schedule");
    const select = findByTestAttr(meta, "task-detail-subtask-schedule-select");
    assert.ok(detail);
    assert.ok(select);
    assert.strictEqual(select.value, "sequential-single");
    cleanup();
  });

  it("shows a read-only derived start from child tasks", () => {
    const task = {
      id: "parent-derived-start",
      minBlockMin: 25,
      durationMin: 45,
      priority: 3,
      timeMapIds: ["tm-1"],
      repeat: { type: TASK_REPEAT_NONE },
      reminders: []
    };
    const { meta } = buildTaskMeta(
      task,
      [{ id: "tm-1", label: "Focus" }],
      "Does not repeat",
      null,
      {
        disableInteractions: true,
        derivedStartFrom: {
          date: "2026-02-14T12:00:00.000Z",
          tooltip: "Subtasks start on different dates. Earliest: Sat, Feb 14"
        }
      }
    );
    const start = findByTestAttr(meta, "task-start-from");
    const value = findByTestAttr(meta, "task-start-from-value");

    assert.ok(start);
    assert.ok(value);
    assert.ok(value.textContent.includes("2026"));
    assert.strictEqual(findByTestAttr(meta, "task-start-from-edit"), null);
    assert.strictEqual(
      value.attributes["data-skedpal-tooltip"],
      "Subtasks start on different dates. Earliest: Sat, Feb 14"
    );
  });

  it("builds task meta in interactive mode and cleanup removes listeners", () => {
    const task = {
      id: "task-2",
      deadline: "2026-02-15T12:00:00.000Z",
      startFrom: "2026-02-14T12:00:00.000Z",
      minBlockMin: 15,
      durationMin: 30,
      priority: 2,
      timeMapIds: ["tm-1"],
      streakEnabled: true,
      repeat: { type: "custom", unit: "week" },
      reminders: []
    };
    const { meta, cleanup } = buildTaskMeta(
      task,
      [{ id: "tm-1", label: "Focus" }],
      "Every week",
      {
        current: 4,
        best: 7,
        dueAt: new Date("2026-02-16T23:59:59.999Z"),
        hasOpenCycle: true,
        isAtRisk: false,
        shouldDisplay: true
      }
    );
    assert.strictEqual(meta.dataset.testSkedpal, "task-meta");
    assert.ok(meta.children.length >= 4);
    assert.ok(meta.children.some((child) => child.dataset.testSkedpal === "task-detail-streak"));
    assert.doesNotThrow(() => cleanup());
  });

  it("omits streak detail when streak tracking is disabled", () => {
    const task = {
      id: "task-3",
      durationMin: 30,
      priority: 2,
      timeMapIds: ["tm-1"],
      streakEnabled: false,
      repeat: { type: "custom", unit: "week" },
      reminders: []
    };
    const { meta } = buildTaskMeta(
      task,
      [{ id: "tm-1", label: "Focus" }],
      "Every week",
      {
        current: 0,
        best: 0,
        shouldDisplay: false
      }
    );

    assert.strictEqual(
      meta.children.some((child) => child.dataset.testSkedpal === "task-detail-streak"),
      false
    );
  });

  it("renders multiple task links in details", () => {
    const task = {
      id: "task-links",
      durationMin: 30,
      priority: 2,
      timeMapIds: [],
      repeat: { type: TASK_REPEAT_NONE },
      reminders: [],
      link: "https://first.example\nhttps://second.example/spec"
    };
    const { meta } = buildTaskMeta(
      task,
      [],
      "Does not repeat",
      null,
      { disableInteractions: true }
    );

    const links = findByTestAttr(meta, "task-links");
    assert.ok(links);
    assert.strictEqual(links.children.length, 2);
    assert.strictEqual(links.children[0].dataset.testSkedpal, "task-link-0");
    assert.strictEqual(links.children[1].dataset.testSkedpal, "task-link-1");
  });

  it("renders titled task links in details", () => {
    const task = {
      id: "task-titled-link",
      durationMin: 30,
      priority: 2,
      timeMapIds: [],
      repeat: { type: TASK_REPEAT_NONE },
      reminders: [],
      link: "[Release Notes](https://release.example/notes)"
    };
    const { meta } = buildTaskMeta(
      task,
      [],
      "Does not repeat",
      null,
      { disableInteractions: true }
    );

    const links = findByTestAttr(meta, "task-links");
    assert.ok(links);
    assert.strictEqual(links.children[0].href, "https://release.example/notes");
    assert.strictEqual(links.children[0].textContent, "Release Notes");
    assert.strictEqual(links.children[0].title, "https://release.example/notes");
  });

  it("shows reset streak copy and wires repeat clear actions", () => {
    const task = {
      id: "task-4",
      durationMin: 30,
      priority: 2,
      timeMapIds: ["tm-1"],
      streakEnabled: true,
      repeat: { type: "custom", unit: "week" },
      reminders: []
    };
    const { meta } = buildTaskMeta(
      task,
      [{ id: "tm-1", label: "Focus" }],
      "Every week",
      {
        current: 0,
        best: 5,
        shouldDisplay: true
      }
    );

    const streak = findByTestAttr(meta, "task-streak");
    const clearBtn = findByTestAttr(meta, "task-repeat-clear");

    assert.ok(streak.textContent.includes("Reset"));
    assert.ok(clearBtn);
    assert.doesNotThrow(() =>
      clearBtn._handlers.get("click").values().next().value({
        preventDefault() {}
      })
    );
  });
});
