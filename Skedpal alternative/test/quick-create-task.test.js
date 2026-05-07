import assert from "assert";
import { describe, it } from "mocha";
import {
  buildQuickCreateTask,
  quickCreateTask
} from "../src/background/quick-create-task.js";

describe("quick create task", () => {
  it("builds a default task at the end of the default section", () => {
    const now = new Date("2026-05-07T12:00:00.000Z");
    const task = buildQuickCreateTask({
      title: "Read docs",
      link: "https://example.com/docs",
      id: "task-quick",
      now,
      tasks: [
        { id: "task-1", section: "work", subsection: "", order: 3 },
        { id: "task-2", section: "other", subsection: "", order: 10 }
      ],
      settings: {
        sections: [{ id: "work", name: "Work" }],
        defaultTimeMapId: "tm-work"
      },
      timeMaps: [{ id: "tm-work" }]
    });

    assert.strictEqual(task.id, "task-quick");
    assert.strictEqual(task.title, "Read docs");
    assert.strictEqual(task.link, "https://example.com/docs");
    assert.strictEqual(task.section, "work");
    assert.strictEqual(task.order, 4);
    assert.deepStrictEqual(task.timeMapIds, ["tm-work"]);
    assert.strictEqual(task.createdAt, "2026-05-07T12:00:00.000Z");
    assert.strictEqual(task.scheduleStatus, "unscheduled");
    assert.deepStrictEqual(task.repeat, { type: "none" });
  });

  it("inherits subsection template defaults from matching reference links", () => {
    const now = new Date("2026-05-07T12:00:00.000Z");
    const task = buildQuickCreateTask({
      title: "Review PR comments",
      link: "https://example.com/pr/123",
      id: "task-reference",
      now,
      tasks: [{ id: "task-1", section: "s1", subsection: "sub1", order: 2 }],
      settings: {
        sections: [{ id: "s1", name: "Work" }],
        defaultTimeMapId: "tm-default",
        subsections: {
          s1: [
            {
              id: "sub1",
              name: "Reviews",
              template: {
                title: "Focus",
                link: "https://example.com/pr",
                durationMin: 45,
                minBlockMin: 30,
                priority: 2,
                deadline: "2026-05-10",
                startFrom: "2026-05-08",
                repeat: { type: "none" },
                timeMapIds: ["tm-review"],
                availabilityRules: [{ days: [1], startTime: "09:00", endTime: "11:00" }],
                timeMapOverrides: { "tm-review": { mode: "keep" } },
                subtaskScheduleMode: "sequential"
              }
            }
          ]
        }
      },
      timeMaps: [{ id: "tm-default" }, { id: "tm-review" }]
    });

    assert.strictEqual(task.title, "Focus Review PR comments");
    assert.strictEqual(task.link, "https://example.com/pr/123");
    assert.strictEqual(task.section, "s1");
    assert.strictEqual(task.subsection, "sub1");
    assert.strictEqual(task.order, 3);
    assert.strictEqual(task.durationMin, 45);
    assert.strictEqual(task.minBlockMin, 30);
    assert.strictEqual(task.priority, 2);
    assert.strictEqual(task.deadline, new Date(2026, 4, 10).toISOString());
    assert.strictEqual(task.startFrom, new Date(2026, 4, 8).toISOString());
    assert.deepStrictEqual(task.timeMapIds, ["tm-review"]);
    assert.deepStrictEqual(task.availabilityRules, [
      { days: [1], startTime: "09:00", endTime: "11:00" }
    ]);
    assert.deepStrictEqual(task.timeMapOverrides, { "tm-review": { mode: "keep" } });
    assert.strictEqual(task.subtaskScheduleMode, "sequential");
  });

  it("uses the most specific leaf subsection reference match", () => {
    const task = buildQuickCreateTask({
      title: "Review nested PR",
      link: "https://github.com/openai/openai/pull/123/files",
      id: "task-leaf",
      settings: {
        sections: [{ id: "s1", name: "Work" }],
        subsections: {
          s1: [
            {
              id: "parent",
              name: "GitHub",
              template: { title: "Parent", link: "https://github.com/openai" }
            },
            {
              id: "child",
              name: "PRs",
              parentId: "parent",
              template: { title: "PR", link: "github.com/openai/openai/pull" }
            },
            {
              id: "repo",
              name: "Repo",
              template: { title: "Repo", link: "https://github.com/openai/openai" }
            }
          ]
        }
      }
    });

    assert.strictEqual(task.title, "PR Review nested PR");
    assert.strictEqual(task.subsection, "child");
  });

  it("matches subsection references stored under section names and avoids duplicate title prefixes", () => {
    const task = buildQuickCreateTask({
      title: "Slack reply",
      link: "https://splunk.slack.com/archives/C071YKSMQ4X/p1776104663042989",
      id: "task-slack",
      settings: {
        sections: [{ id: "s1", name: "Work" }],
        subsections: {
          Work: [
            {
              id: "slack",
              name: "Slack",
              template: {
                title: "Slack",
                link: "https://app.slack.com/",
                durationMin: "bad",
                minBlockMin: 20,
                priority: 4,
                deadline: "not-a-date",
                startFrom: "2026-05-08",
                subtaskScheduleMode: "sequential-single"
              }
            }
          ]
        }
      }
    });

    assert.strictEqual(task.title, "Slack reply");
    assert.strictEqual(task.section, "s1");
    assert.strictEqual(task.subsection, "slack");
    assert.strictEqual(task.durationMin, 30);
    assert.strictEqual(task.minBlockMin, 20);
    assert.strictEqual(task.priority, 4);
    assert.strictEqual(task.deadline, null);
    assert.strictEqual(task.startFrom, new Date(2026, 4, 8).toISOString());
    assert.strictEqual(task.subtaskScheduleMode, "sequential-single");
  });

  it("supports plain-text reference links without matching partial words", () => {
    const matched = buildQuickCreateTask({
      title: "Item",
      link: "repo queue/123",
      id: "task-plain-match",
      settings: {
        sections: [{ id: "s1", name: "Work" }],
        subsections: {
          s1: [
            { id: "queue", name: "Queue", template: { title: "Queue", link: "repo queue" } },
            { id: "product", name: "Product", template: { title: "Product", link: "product" } }
          ]
        }
      }
    });
    const partial = buildQuickCreateTask({
      title: "Product page",
      link: "https://example.com/productivity/123",
      id: "task-partial",
      settings: {
        sections: [{ id: "work", name: "Work" }],
        subsections: {
          work: [
            { id: "product", name: "Product", template: { title: "Product", link: "https://example.com/product" } }
          ]
        }
      }
    });

    assert.strictEqual(matched.subsection, "queue");
    assert.strictEqual(matched.title, "Queue Item");
    assert.strictEqual(partial.section, "work");
    assert.strictEqual(partial.subsection, "");
    assert.strictEqual(partial.title, "Product page");
  });

  it("falls back to an untitled task and omits stale default TimeMaps", () => {
    const task = buildQuickCreateTask({
      title: "",
      link: "",
      id: "task-empty",
      tasks: [{ section: "", subsection: "", order: 2 }],
      settings: { sections: [], defaultTimeMapId: "missing" },
      timeMaps: []
    });

    assert.strictEqual(task.title, "Untitled task");
    assert.strictEqual(task.section, "");
    assert.strictEqual(task.order, 3);
    assert.deepStrictEqual(task.timeMapIds, []);
  });

  it("uses the link as the title when the page title is blank", () => {
    const task = buildQuickCreateTask({
      title: "   ",
      link: "https://example.com/fallback",
      id: "task-link-title",
      tasks: null,
      settings: null,
      timeMaps: null
    });

    assert.strictEqual(task.title, "https://example.com/fallback");
    assert.strictEqual(task.link, "https://example.com/fallback");
    assert.strictEqual(task.order, 1);
  });

  it("ignores tasks with non-numeric order values", () => {
    const task = buildQuickCreateTask({
      title: "Order test",
      id: "task-order",
      tasks: [
        { section: "work", subsection: "", order: "later" },
        { section: "work", subsection: "", order: 4 }
      ],
      settings: { sections: [{ id: "work" }] }
    });

    assert.strictEqual(task.order, 5);
  });

  it("saves a quick task through injected storage dependencies", async () => {
    const saved = [];
    const task = await quickCreateTask(
      { title: "Capture page", link: "https://example.com" },
      {
        now: new Date("2026-05-07T13:00:00.000Z"),
        getAllTasksFn: async () => [],
        getSettingsFn: async () => ({ sections: [{ id: "work" }] }),
        getAllTimeMapsFn: async () => [],
        saveTaskFn: async (value) => {
          saved.push(value);
          return value;
        }
      }
    );

    assert.strictEqual(saved.length, 1);
    assert.strictEqual(task, saved[0]);
    assert.strictEqual(task.title, "Capture page");
    assert.strictEqual(task.createdAt, "2026-05-07T13:00:00.000Z");
  });
});
