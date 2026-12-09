import assert from "assert";
import { describe, it } from "mocha";
import {
  buildQuickCreateTask,
  quickCreateTask
} from "../src/background/quick-create-task.js";
import {
  buildQuickCreateTemplateSubtasks,
  collapseQuickCreateTemplateSubtasks,
  shouldCollapseQuickCreateTemplateSubtasks
} from "../src/background/quick-create-template.js";

describe("quick create task", () => {
  it("uses Jira priority and dates ahead of matching subsection defaults", () => {
    const issueUrl = "https://splunk.atlassian.net/browse/ALAC-872";
    const settings = {
      sections: [{ id: "work", name: "Work" }],
      subsections: {
        work: [{
          id: "jira",
          template: { link: issueUrl, priority: 2, startFrom: "2026-11-01", deadline: "2026-11-30" }
        }]
      }
    };
    const markedLink = `${issueUrl}?salesforceCase=0123456&priority=P2&dueDate=2026-11-20&startDate=2026-11-04#details`;
    const markedTask = buildQuickCreateTask({ link: markedLink, settings });
    assert.strictEqual(markedTask.subsection, "jira");
    assert.strictEqual(markedTask.priority, 4);
    assert.strictEqual(markedTask.deadline, new Date(2026, 10, 20).toISOString());
    assert.strictEqual(markedTask.startFrom, new Date(2026, 10, 4).toISOString());
    assert.strictEqual(markedTask.link, markedLink);

    const unmarkedTask = buildQuickCreateTask({ link: `${issueUrl}?priority=P8&dueDate=2026-02-30`, settings });
    assert.strictEqual(unmarkedTask.priority, 2);
    assert.strictEqual(unmarkedTask.deadline, new Date(2026, 10, 30).toISOString());
    assert.strictEqual(unmarkedTask.startFrom, new Date(2026, 10, 1).toISOString());
  });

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
                calendarPattern: "study",
                deadline: "2026-05-10",
                startFrom: "2026-05-08",
                repeat: { type: "none" },
                timeMapIds: ["tm-review"],
                availabilityRules: [{ days: [1], startTime: "09:00", endTime: "11:00" }],
                timeMapOverrides: { "tm-review": { mode: "keep" } },
                scheduleGroupId: "group-1",
                scheduleGroupName: "Parents errands",
                scheduleGroupMode: "same-day",
                subtaskScheduleMode: "sequential",
                reminderDays: [2]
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
    assert.strictEqual(task.calendarPattern, "study");
    assert.strictEqual(task.deadline, new Date(2026, 4, 10).toISOString());
    assert.strictEqual(task.startFrom, new Date(2026, 4, 8).toISOString());
    assert.deepStrictEqual(task.timeMapIds, ["tm-review"]);
    assert.deepStrictEqual(task.availabilityRules, [
      { days: [1], startTime: "09:00", endTime: "11:00" }
    ]);
    assert.deepStrictEqual(task.timeMapOverrides, { "tm-review": { mode: "keep" } });
    assert.strictEqual(task.scheduleGroupId, "group-1");
    assert.strictEqual(task.scheduleGroupName, "Parents errands");
    assert.strictEqual(task.scheduleGroupMode, "same-day");
    assert.strictEqual(task.subtaskScheduleMode, "sequential");
    assert.strictEqual(task.reminders.length, 1);
    assert.strictEqual(task.reminders[0].days, 2);
    assert.strictEqual(task.reminders[0].remindAt, "2026-05-09T12:00:00.000Z");
    assert.strictEqual(task.reminders[0].createdAt, "2026-05-07T12:00:00.000Z");
    assert.strictEqual(task.reminders[0].cadence, "repeat");
    assert.strictEqual(task.reminders[0].repeatMode, "last-reminded");
  });

  it("matches subsection reference links separated by commas or newlines", () => {
    const task = buildQuickCreateTask({
      title: "Review alert",
      link: "https://observability.example.com/alerts/123",
      id: "task-multiple-references",
      settings: {
        sections: [{ id: "s1", name: "Work" }],
        subsections: {
          s1: [{
            id: "observability",
            name: "Observability",
            template: {
              title: "Observe",
              link: "https://observability.example.com/dashboards, https://example.com/docs\nhttps://observability.example.com/alerts"
            }
          }, {
            id: "no-reference",
            name: "No reference",
            template: {}
          }]
        }
      }
    });

    assert.strictEqual(task.section, "s1");
    assert.strictEqual(task.subsection, "observability");
    assert.strictEqual(task.title, "Observe Review alert");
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

  it("matches wildcard reference links and prefers them over generic prefixes", () => {
    const task = buildQuickCreateTask({
      title: "Investigate escalation",
      link: "https://splunk.atlassian.net/browse/ITSI-45056?salesforceCase=4049584",
      id: "task-salesforce-case",
      settings: {
        sections: [{ id: "s1", name: "Work" }],
        subsections: {
          s1: [
            {
              id: "story-bugs",
              name: "Story/Bug fixes",
              template: {
                title: "Bug",
                link: "https://splunk.atlassian.net/browse/"
              }
            },
            {
              id: "customer-waiting",
              name: "Waiting",
              template: {
                title: "Customer Ticket -",
                link: "https://splunk.atlassian.net/browse/*?salesforceCase=*"
              }
            }
          ]
        }
      }
    });

    assert.strictEqual(task.subsection, "customer-waiting");
    assert.strictEqual(task.title, "Customer Ticket - Investigate escalation");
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

  it("builds default template subtasks for right-click quick create", () => {
    const parent = buildQuickCreateTask({
      title: "Review PR",
      link: "https://github.com/acme/repo/pull/123",
      id: "task-parent",
      now: new Date("2026-05-07T13:00:00.000Z"),
      settings: {
        sections: [{ id: "work", name: "Work" }],
        subsections: {
          Work: [
            {
              id: "prs",
              name: "PRs",
              template: {
                title: "PR",
                link: "github.com/acme/repo/pull",
                taskTemplateId: "tpl-review",
                durationMin: 45,
                priority: 2
              }
            }
          ]
        }
      }
    });
    const ids = ["child-1", "child-2"];
    const subtasks = buildQuickCreateTemplateSubtasks({
      task: parent,
      taskTemplate: {
        id: "tpl-review",
        title: "Review",
        subtasks: [
          { id: "tpl-child-1", title: "Read diff" },
          { id: "tpl-child-2", title: "Leave notes", subtaskParentId: "tpl-child-1" }
        ]
      },
      idFn: () => ids.shift()
    });

    assert.strictEqual(subtasks.length, 2);
    assert.strictEqual(subtasks[0].id, "child-1");
    assert.strictEqual(subtasks[0].title, "Read diff");
    assert.strictEqual(subtasks[0].subtaskParentId, "task-parent");
    assert.strictEqual(subtasks[0].section, "work");
    assert.strictEqual(subtasks[0].subsection, "prs");
    assert.strictEqual(subtasks[0].durationMin, 45);
    assert.strictEqual(subtasks[1].subtaskParentId, "child-1");
  });

  it("places right-click quick-create template subtasks after existing siblings", () => {
    const parent = {
      id: "task-parent",
      title: "Parent",
      section: "work",
      subsection: "prs",
      order: 2,
      durationMin: 30,
      minBlockMin: 15,
      priority: 2,
      repeat: { type: "none" },
      createdAt: "2026-05-07T13:00:00.000Z"
    };
    const subtasks = buildQuickCreateTemplateSubtasks({
      task: parent,
      tasks: [
        { id: "sibling-b", title: "B", section: "work", subsection: "prs", subtaskParentId: "task-parent", order: 5 },
        { id: "sibling-a", title: "A", section: "work", subsection: "prs", subtaskParentId: "task-parent", order: 5 }
      ],
      taskTemplate: {
        id: "tpl-review",
        subtasks: [{ id: "tpl-child", title: "Next child" }]
      },
      idFn: () => "child-next"
    });

    assert.strictEqual(subtasks[0].order, 5.01);
  });

  it("orders right-click quick-create template subtasks after the latest sibling order", () => {
    const parent = {
      id: "task-parent",
      section: "work",
      subsection: "prs",
      order: 2,
      durationMin: 30,
      minBlockMin: 15,
      priority: 2,
      createdAt: "2026-05-07T13:00:00.000Z"
    };
    const subtasks = buildQuickCreateTemplateSubtasks({
      task: parent,
      tasks: [
        { id: "older", section: "work", subsection: "prs", subtaskParentId: "task-parent", order: 4 },
        { id: "newer", section: "work", subsection: "prs", subtaskParentId: "task-parent", order: 6 }
      ],
      taskTemplate: { id: "tpl-review", subtasks: [{ id: "tpl-child", title: "Next child" }] },
      idFn: () => "child-next"
    });

    assert.strictEqual(subtasks[0].order, 6.01);
  });

  it("returns no right-click quick-create subtasks without a usable template", () => {
    assert.deepStrictEqual(buildQuickCreateTemplateSubtasks({}), []);
    assert.deepStrictEqual(
      buildQuickCreateTemplateSubtasks({
        task: { id: "child-parent", subtaskParentId: "root" },
        taskTemplate: { subtasks: [{ title: "Skip" }] },
        idFn: () => "child"
      }),
      []
    );
    assert.deepStrictEqual(
      buildQuickCreateTemplateSubtasks({
        task: { id: "task-parent" },
        taskTemplate: null,
        idFn: () => "child"
      }),
      []
    );
  });

  it("falls back to template subtask fields when parent fields are missing", () => {
    const subtasks = buildQuickCreateTemplateSubtasks({
      task: { id: "task-parent" },
      tasks: null,
      taskTemplate: {
        id: "tpl-review",
        subtasks: [
          {
            id: "tpl-child",
            title: "Template child",
            durationMin: 20,
            minBlockMin: 10,
            priority: 3
          }
        ]
      },
      idFn: () => "child-1"
    });

    assert.strictEqual(subtasks[0].section, "");
    assert.strictEqual(subtasks[0].subsection, "");
    assert.strictEqual(subtasks[0].durationMin, 20);
    assert.strictEqual(subtasks[0].priority, 0);
    assert.ok(subtasks[0].createdAt);
  });

  it("skips duplicate template subtask ids during right-click quick create", () => {
    let nextId = 1;
    const subtasks = buildQuickCreateTemplateSubtasks({
      task: {
        id: "task-parent",
        section: "work",
        subsection: "prs",
        order: 1,
        durationMin: 30,
        minBlockMin: 15,
        priority: 2,
        repeat: { type: "none" },
        createdAt: "2026-05-07T13:00:00.000Z"
      },
      taskTemplate: {
        id: "tpl-review",
        subtasks: [
          { id: "dup", title: "First" },
          { id: "dup", title: "Second" },
          { title: "No id" }
        ]
      },
      idFn: () => `child-${nextId++}`
    });

    assert.strictEqual(subtasks.length, 2);
    assert.strictEqual(subtasks[0].title, "First");
    assert.strictEqual(subtasks[1].title, "No id");
  });

  it("skips collapsing right-click quick-create parents when subtasks are unrelated", async () => {
    const settings = { collapsedTasks: ["existing"] };
    let saveCalled = false;
    const result = await collapseQuickCreateTemplateSubtasks(
      { id: "task-parent" },
      [{ id: "child", subtaskParentId: "other" }],
      settings,
      async () => {
        saveCalled = true;
      }
    );

    assert.strictEqual(result, settings);
    assert.strictEqual(saveCalled, false);
    assert.strictEqual(shouldCollapseQuickCreateTemplateSubtasks(null, []), false);
    assert.strictEqual(shouldCollapseQuickCreateTemplateSubtasks({ id: "task-parent" }, null), false);
  });

  it("collapses right-click quick-create parents with empty settings", async () => {
    let savedSettings = null;
    const result = await collapseQuickCreateTemplateSubtasks(
      { id: "task-parent" },
      [{ id: "child", subtaskParentId: "task-parent" }],
      null,
      async (value) => {
        savedSettings = value;
      }
    );

    assert.deepStrictEqual(result.collapsedTasks, ["task-parent"]);
    assert.deepStrictEqual(savedSettings.collapsedTasks, ["task-parent"]);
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

  it("applies template organization in right-click quick create and collapses the subtasks", async () => {
    const savedTasks = [];
    let savedSettings = null;
    const task = await quickCreateTask(
      {
        id: "task-parent",
        title: "Review PR",
        link: "https://github.com/acme/repo/pull/123"
      },
      {
        now: new Date("2026-05-07T13:00:00.000Z"),
        idFn: () => "child-1",
        getAllTasksFn: async () => [],
        getSettingsFn: async () => ({
          collapsedTasks: ["existing"],
          sections: [{ id: "work", name: "Work" }],
          subsections: {
            work: [
              {
                id: "prs",
                name: "PRs",
                template: {
                  title: "PR",
                  link: "github.com/acme/repo/pull",
                  taskTemplateId: "tpl-review"
                }
              }
            ]
          }
        }),
        getAllTimeMapsFn: async () => [],
        getAllTaskTemplatesFn: async () => [
          {
            id: "tpl-review",
            title: "Review",
            calendarPattern: "shopping",
            scheduleGroupId: "reviews",
            scheduleGroupName: "Reviews",
            subtasks: [{ id: "tpl-child-1", title: "Read diff", calendarPattern: "study" }]
          }
        ],
        saveTaskFn: async (value) => {
          savedTasks.push(value);
          return value;
        },
        saveSettingsFn: async (value) => {
          savedSettings = value;
          return value;
        }
      }
    );

    assert.strictEqual(task.id, "task-parent");
    assert.strictEqual(savedTasks.length, 2);
    assert.strictEqual(savedTasks[0].id, "task-parent");
    assert.strictEqual(savedTasks[0].calendarPattern, "shopping");
    assert.strictEqual(savedTasks[0].scheduleGroupId, "reviews");
    assert.strictEqual(savedTasks[1].id, "child-1");
    assert.strictEqual(savedTasks[1].subtaskParentId, "task-parent");
    assert.strictEqual(savedTasks[1].calendarPattern, "study");
    assert.deepStrictEqual(savedSettings.collapsedTasks, ["existing", "task-parent"]);
  });
});
