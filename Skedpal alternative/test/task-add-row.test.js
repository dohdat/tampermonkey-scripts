import assert from "assert";
import "fake-indexeddb/auto.js";
import { describe, it } from "mocha";
import { beforeEach } from "mocha";
import { DB_NAME } from "../src/constants.js";
import { getAllTasks, getSettings } from "../src/data/db.js";
import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  SUBTASK_SCHEDULE_SEQUENTIAL
} from "../src/ui/constants.js";
import {
  REMINDER_CADENCE_REPEAT,
  REMINDER_REPEAT_MODE_LAST_REMINDER,
  TASK_DEADLINE_NOTIFICATION_SOURCE
} from "../src/constants.js";
import {
  buildQuickAddTaskPayload,
  buildQuickAddTaskPayloadsFromTitles,
  handleAddTaskInputSubmit,
  parseClipboardTaskTitles
} from "../src/ui/tasks/task-add-row.js";
import {
  buildQuickAddTemplateSubtasks,
  saveQuickAddTaskWithTemplate
} from "../src/ui/tasks/task-quick-add-template.js";
import { parseLocalDateInput } from "../src/ui/utils.js";
import { state } from "../src/ui/state/page-state.js";
import { saveTask } from "../src/data/db.js";

function clearDb(dbName) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

describe("task add row helpers", () => {
  beforeEach(async () => {
    await clearDb(DB_NAME);
    state.taskTemplatesCache = [];
    state.collapsedTasks = new Set();
    state.pendingSettingsSave = null;
    state.settingsCache = { ...state.settingsCache, autoSortNewTasks: false };
    global.window = {
      dispatchEvent: () => true
    };
  });

  it("builds a quick-add payload with defaults and ordering", () => {
    const now = new Date("2026-04-30T17:30:00.000Z");
    const payload = buildQuickAddTaskPayload({
      id: "task-new",
      title: "  Quick add  ",
      sectionId: "section-a",
      subsectionId: "",
      tasks: [
        { id: "task-1", section: "section-a", subsection: "", order: 2 }
      ],
      settings: { defaultTimeMapId: "tm-default" },
      now
    });

    assert.strictEqual(payload.id, "task-new");
    assert.strictEqual(payload.title, "Quick add");
    assert.strictEqual(payload.createdAt, now.toISOString());
    assert.strictEqual(payload.section, "section-a");
    assert.strictEqual(payload.subsection, "");
    assert.strictEqual(payload.order, 3);
    assert.strictEqual(payload.durationMin, DEFAULT_TASK_DURATION_MIN);
    assert.strictEqual(payload.minBlockMin, DEFAULT_TASK_MIN_BLOCK_MIN);
    assert.strictEqual(payload.priority, DEFAULT_TASK_PRIORITY);
    assert.strictEqual(payload.streakEnabled, false);
    assert.deepStrictEqual(payload.timeMapIds, ["tm-default"]);
  });

  it("respects subsection template fields when provided", () => {
    const template = {
      durationMin: 45,
      minBlockMin: 30,
      priority: 5,
      calendarPattern: "church",
      deadline: "2026-01-10",
      startFrom: "2026-01-09",
      reminderDays: [3],
      streakEnabled: true,
      repeat: { type: "custom", interval: 2 },
      timeMapIds: ["tm-a"],
      availabilityRules: [{ days: [1], startTime: "09:00", endTime: "10:00" }],
      timeMapOverrides: {
        "tm-a": {
          rules: [{ day: 2, startTime: "11:00", endTime: "12:00" }]
        }
      },
      guestEmails: ["Guest@example.com", "guest@example.com"],
      scheduleGroupId: "group-1",
      scheduleGroupName: "Parents errands",
      scheduleGroupMode: "same-day",
      subtaskScheduleMode: SUBTASK_SCHEDULE_SEQUENTIAL,
      link: "https://example.com/task"
    };
    const payload = buildQuickAddTaskPayload({
      id: "task-template",
      title: "Template task",
      sectionId: "section-b",
      subsectionId: "sub-1",
      tasks: [],
      template,
      settings: {}
    });

    assert.strictEqual(payload.durationMin, 45);
    assert.strictEqual(payload.calendarPattern, "church");
    assert.strictEqual(payload.minBlockMin, 30);
    assert.strictEqual(payload.priority, 5);
    assert.strictEqual(payload.link, "");
    assert.strictEqual(payload.streakEnabled, true);
    assert.deepStrictEqual(payload.timeMapIds, ["tm-a"]);
    assert.deepStrictEqual(payload.availabilityRules, template.availabilityRules);
    assert.deepStrictEqual(payload.timeMapOverrides, template.timeMapOverrides);
    assert.deepStrictEqual(payload.guestEmails, ["guest@example.com"]);
    assert.strictEqual(payload.scheduleGroupId, "group-1");
    assert.strictEqual(payload.scheduleGroupName, "Parents errands");
    assert.strictEqual(payload.scheduleGroupMode, "same-day");
    assert.deepStrictEqual(payload.repeat, template.repeat);
    assert.strictEqual(payload.subtaskScheduleMode, SUBTASK_SCHEDULE_SEQUENTIAL);
    assert.strictEqual(payload.deadline, parseLocalDateInput(template.deadline));
    assert.strictEqual(payload.startFrom, parseLocalDateInput(template.startFrom));
    assert.strictEqual(payload.reminders.length, 1);
    assert.strictEqual(payload.reminders[0].days, 3);
    assert.strictEqual(payload.reminders[0].cadence, REMINDER_CADENCE_REPEAT);
    assert.strictEqual(payload.reminders[0].repeatMode, REMINDER_REPEAT_MODE_LAST_REMINDER);
  });

  it("resolves a relative subsection deadline when creating a task", () => {
    const now = new Date(2026, 6, 10, 15, 30);
    const expected = new Date(now.getTime());
    expected.setHours(0, 0, 0, 0);
    expected.setDate(expected.getDate() + 14);
    const payload = buildQuickAddTaskPayload({
      id: "task-relative-deadline",
      title: "Task with relative deadline",
      sectionId: "section-b",
      subsectionId: "sub-1",
      template: { deadlineMode: "days", deadlineDays: 14 },
      settings: {},
      now
    });

    assert.strictEqual(payload.deadline, expected.toISOString());
  });

  it("parses clipboard text into task titles", () => {
    const titles = parseClipboardTaskTitles(" - Alpha \n2) Beta\n\nGamma");
    assert.deepStrictEqual(titles, ["Alpha", "Beta", "Gamma"]);
  });

  it("returns an empty list for empty clipboard text", () => {
    assert.deepStrictEqual(parseClipboardTaskTitles(""), []);
  });

  it("builds sequential quick-add payloads for multiple titles", () => {
    const now = new Date("2026-04-30T17:35:00.000Z");
    const payloads = buildQuickAddTaskPayloadsFromTitles({
      titles: ["First", "Second"],
      sectionId: "section-a",
      subsectionId: "",
      tasks: [{ id: "task-1", section: "section-a", subsection: "", order: 2 }],
      now
    });

    assert.strictEqual(payloads.length, 2);
    assert.strictEqual(payloads[0].order, 3);
    assert.strictEqual(payloads[1].order, 4);
    assert.strictEqual(payloads[0].createdAt, now.toISOString());
    assert.strictEqual(payloads[1].createdAt, now.toISOString());
  });

  it("uses subsection templates when available", () => {
    const previousSettings = state.settingsCache;
    state.settingsCache = {
      ...state.settingsCache,
      subsections: {
        sectionX: [
          {
            id: "subX",
            name: "Sub",
            template: {
              durationMin: 50,
              minBlockMin: 20,
              priority: 4,
              timeMapIds: ["tm-template"],
              deadline: "2026-01-20",
              guestEmails: ["Owner@example.com"],
              reminderDays: [2]
            }
          }
        ]
      }
    };
    const payload = buildQuickAddTaskPayload({
      id: "task-from-template",
      title: "Template-based",
      sectionId: "sectionX",
      subsectionId: "subX",
      tasks: []
    });
    assert.strictEqual(payload.durationMin, 50);
    assert.strictEqual(payload.minBlockMin, 20);
    assert.strictEqual(payload.priority, 4);
    assert.deepStrictEqual(payload.timeMapIds, ["tm-template"]);
    assert.deepStrictEqual(payload.guestEmails, ["owner@example.com"]);
    assert.strictEqual(payload.deadline, parseLocalDateInput("2026-01-20"));
    assert.strictEqual(payload.reminders.length, 1);
    assert.strictEqual(payload.reminders[0].days, 2);
    assert.strictEqual(payload.reminders[0].cadence, REMINDER_CADENCE_REPEAT);
    state.settingsCache = previousSettings;
  });

  it("merges subsection default reminders with parsed title reminders", () => {
    const template = {
      reminderDays: [3]
    };
    const payload = buildQuickAddTaskPayload({
      id: "task-template-reminders",
      title: "Template task remind me in 2 days",
      sectionId: "section-b",
      subsectionId: "sub-1",
      tasks: [],
      template,
      settings: {}
    });

    const reminderDays = payload.reminders.map((entry) => entry.days).sort((a, b) => a - b);
    assert.deepStrictEqual(reminderDays, [2, 3]);
    const recurringReminder = payload.reminders.find((entry) => entry.days === 3);
    const oneTimeReminder = payload.reminders.find((entry) => entry.days === 2);
    assert.strictEqual(recurringReminder.cadence, REMINDER_CADENCE_REPEAT);
    assert.strictEqual(recurringReminder.repeatMode, REMINDER_REPEAT_MODE_LAST_REMINDER);
    assert.notStrictEqual(oneTimeReminder.cadence, REMINDER_CADENCE_REPEAT);
  });

  it("adds the default deadline notification for quick-add timed due dates", () => {
    const now = new Date(2026, 6, 17, 9, 0, 0);
    const payload = buildQuickAddTaskPayload({
      id: "task-timed-deadline",
      title: "Test task due next week 6pm",
      sectionId: "section-b",
      subsectionId: "sub-1",
      tasks: [],
      settings: {},
      now
    });
    const expectedDeadline = new Date(2026, 6, 24, 18, 0, 0).toISOString();
    const deadlineReminder = payload.reminders.find(
      (entry) => entry.source === TASK_DEADLINE_NOTIFICATION_SOURCE
    );

    assert.strictEqual(payload.title, "Test task");
    assert.strictEqual(parseLocalDateInput(payload.deadline), expectedDeadline);
    assert.ok(deadlineReminder);
    assert.strictEqual(deadlineReminder.offsetValue, 1);
    assert.strictEqual(deadlineReminder.offsetUnit, "days");
    assert.strictEqual(deadlineReminder.deadline, expectedDeadline);
    assert.strictEqual(
      deadlineReminder.remindAt,
      new Date(new Date(expectedDeadline).getTime() - 24 * 60 * 60 * 1000).toISOString()
    );
  });

  it("adds the default deadline notification for quick-add date-only due dates", () => {
    const now = new Date(2026, 6, 17, 9, 0, 0);
    const payload = buildQuickAddTaskPayload({
      id: "task-date-only-deadline",
      title: "Test task due next week",
      sectionId: "section-b",
      subsectionId: "sub-1",
      tasks: [],
      settings: {},
      now
    });
    const expectedDeadline = new Date(2026, 6, 24, 0, 0, 0).toISOString();
    const deadlineReminder = payload.reminders.find(
      (entry) => entry.source === TASK_DEADLINE_NOTIFICATION_SOURCE
    );

    assert.strictEqual(payload.title, "Test task");
    assert.strictEqual(parseLocalDateInput(payload.deadline), expectedDeadline);
    assert.ok(deadlineReminder);
    assert.strictEqual(deadlineReminder.offsetValue, 1);
    assert.strictEqual(deadlineReminder.offsetUnit, "days");
    assert.strictEqual(deadlineReminder.deadline, expectedDeadline);
    assert.strictEqual(
      deadlineReminder.remindAt,
      new Date(new Date(expectedDeadline).getTime() - 24 * 60 * 60 * 1000).toISOString()
    );
  });

  it("builds quick-add subtasks from a subsection default template", () => {
    const previousSettings = state.settingsCache;
    const previousTemplates = state.taskTemplatesCache;
    state.settingsCache = {
      ...state.settingsCache,
      subsections: {
        sectionX: [
          {
            id: "subX",
            name: "Sub",
            template: {
              taskTemplateId: "tpl-1"
            }
          }
        ]
      }
    };
    state.taskTemplatesCache = [
      {
        id: "tpl-1",
        title: "Parent template",
        subtasks: [{ id: "tpl-sub-1", title: "Child template", durationMin: 15 }]
      }
    ];

    const created = buildQuickAddTemplateSubtasks(
      {
        id: "task-parent",
        title: "Parent task",
        createdAt: "2026-04-30T17:40:00.000Z",
        section: "sectionX",
        subsection: "subX",
        timeMapIds: ["tm-1"]
      },
      []
    );

    assert.strictEqual(created.length, 1);
    assert.strictEqual(created[0].title, "Child template");
    assert.strictEqual(created[0].subtaskParentId, "task-parent");
    assert.strictEqual(created[0].section, "sectionX");
    assert.strictEqual(created[0].subsection, "subX");
    assert.strictEqual(created[0].createdAt, "2026-04-30T17:40:00.000Z");
    state.settingsCache = previousSettings;
    state.taskTemplatesCache = previousTemplates;
  });

  it("returns no quick-add template subtasks when task location is missing", () => {
    const created = buildQuickAddTemplateSubtasks({
      id: "task-parent",
      title: "Parent task",
      section: "",
      subsection: ""
    });

    assert.deepStrictEqual(created, []);
  });

  it("returns no quick-add template subtasks when the subsection template is unavailable", () => {
    const previousSettings = state.settingsCache;
    const previousTemplates = state.taskTemplatesCache;
    state.settingsCache = {
      ...state.settingsCache,
      subsections: {
        sectionX: [
          {
            id: "subX",
            name: "Sub",
            template: { taskTemplateId: "missing-template" }
          }
        ]
      }
    };
    state.taskTemplatesCache = null;

    const created = buildQuickAddTemplateSubtasks({
      id: "task-parent",
      title: "Parent task",
      section: "sectionX",
      subsection: "subX"
    });

    assert.deepStrictEqual(created, []);
    state.settingsCache = previousSettings;
    state.taskTemplatesCache = previousTemplates;
  });

  it("does not build quick-add template subtasks for subtasks", () => {
    const previousSettings = state.settingsCache;
    const previousTemplates = state.taskTemplatesCache;
    state.settingsCache = {
      ...state.settingsCache,
      subsections: {
        sectionX: [
          {
            id: "subX",
            name: "Sub",
            template: { taskTemplateId: "tpl-1" }
          }
        ]
      }
    };
    state.taskTemplatesCache = [
      {
        id: "tpl-1",
        title: "Parent template",
        subtasks: [{ id: "tpl-sub-1", title: "Child template", durationMin: 15 }]
      }
    ];

    const created = buildQuickAddTemplateSubtasks({
      id: "task-subtask",
      title: "Subtask",
      section: "sectionX",
      subsection: "subX",
      subtaskParentId: "parent-task",
      timeMapIds: ["tm-1"]
    });

    assert.deepStrictEqual(created, []);
    state.settingsCache = previousSettings;
    state.taskTemplatesCache = previousTemplates;
  });

  it("handles non-array task snapshots when building quick-add template subtasks", () => {
    const previousSettings = state.settingsCache;
    const previousTemplates = state.taskTemplatesCache;
    state.settingsCache = {
      ...state.settingsCache,
      subsections: {
        sectionX: [
          {
            id: "subX",
            name: "Sub",
            template: { taskTemplateId: "tpl-1" }
          }
        ]
      }
    };
    state.taskTemplatesCache = [
      {
        id: "tpl-1",
        title: "Parent template",
        subtasks: [{ id: "tpl-sub-1", title: "Child template", durationMin: 15 }]
      }
    ];

    const created = buildQuickAddTemplateSubtasks(
      {
        id: "task-parent",
        title: "Parent task",
        section: "sectionX",
        subsection: "subX",
        timeMapIds: ["tm-1"]
      },
      null
    );

    assert.strictEqual(created.length, 1);
    assert.strictEqual(created[0].subtaskParentId, "task-parent");
    state.settingsCache = previousSettings;
    state.taskTemplatesCache = previousTemplates;
  });

  it("saves quick-add template subtasks when the subsection has a default template", async () => {
    const previousSettings = state.settingsCache;
    const previousTemplates = state.taskTemplatesCache;
    state.settingsCache = {
      ...state.settingsCache,
      subsections: {
        sectionX: [
          {
            id: "subX",
            name: "Sub",
            template: { taskTemplateId: "tpl-1" }
          }
        ]
      }
    };
    state.taskTemplatesCache = [
      {
        id: "tpl-1",
        title: "Parent template",
        subtasks: [{ id: "tpl-sub-1", title: "Child template", durationMin: 15 }]
      }
    ];

    const created = await saveQuickAddTaskWithTemplate(
      {
        id: "task-parent",
        title: "Parent task",
        section: "sectionX",
        subsection: "subX",
        timeMapIds: ["tm-1"]
      },
      []
    );

    const savedTasks = await getAllTasks();
    const settings = await getSettings();
    assert.strictEqual(created.length, 2);
    assert.ok(savedTasks.find((task) => task.id === "task-parent"));
    assert.ok(savedTasks.find((task) => task.subtaskParentId === "task-parent"));
    assert.deepStrictEqual(settings.collapsedTasks, ["task-parent"]);
    assert.strictEqual(state.collapsedTasks.has("task-parent"), true);
    state.settingsCache = previousSettings;
    state.taskTemplatesCache = previousTemplates;
  });

  it("returns only the parent when saving quick-add tasks without a default template", async () => {
    const created = await saveQuickAddTaskWithTemplate(
      {
        id: "task-parent-no-template",
        title: "Parent task",
        section: "sectionX",
        subsection: "subX",
        timeMapIds: ["tm-1"]
      },
      []
    );

    const savedTasks = await getAllTasks();
    assert.strictEqual(created.length, 1);
    assert.strictEqual(savedTasks.filter((task) => task.id === "task-parent-no-template").length, 1);
  });

  it("persists a default deadline notification for quick-add deadline tasks", async () => {
    const deadline = new Date(2026, 6, 24, 0, 0, 0).toISOString();
    const created = await saveQuickAddTaskWithTemplate(
      {
        id: "task-quick-add-deadline",
        title: "Parent task",
        section: "sectionX",
        subsection: "subX",
        timeMapIds: ["tm-1"],
        createdAt: new Date(2026, 6, 17, 9, 0, 0).toISOString(),
        deadline,
        reminders: []
      },
      []
    );

    const savedTasks = await getAllTasks();
    const savedTask = savedTasks.find((task) => task.id === "task-quick-add-deadline");
    const deadlineReminder = savedTask.reminders.find(
      (entry) => entry.source === TASK_DEADLINE_NOTIFICATION_SOURCE
    );

    assert.strictEqual(created.length, 1);
    assert.ok(deadlineReminder);
    assert.strictEqual(deadlineReminder.offsetValue, 1);
    assert.strictEqual(deadlineReminder.offsetUnit, "days");
    assert.strictEqual(deadlineReminder.deadline, deadline);
  });

  it("keeps existing quick-add deadline notification values when saving", async () => {
    const deadline = new Date(2026, 6, 24, 0, 0, 0).toISOString();
    await saveQuickAddTaskWithTemplate(
      {
        id: "task-existing-deadline-notification",
        title: "Parent task",
        section: "sectionX",
        subsection: "subX",
        timeMapIds: ["tm-1"],
        createdAt: new Date(2026, 6, 17, 9, 0, 0).toISOString(),
        deadline,
        reminders: [
          {
            id: "custom-deadline-reminder",
            days: 2 / 24,
            remindAt: new Date(new Date(deadline).getTime() - 2 * 60 * 60 * 1000).toISOString(),
            source: TASK_DEADLINE_NOTIFICATION_SOURCE,
            offsetValue: 2,
            offsetUnit: "hours"
          }
        ]
      },
      []
    );

    const savedTasks = await getAllTasks();
    const savedTask = savedTasks.find((task) => task.id === "task-existing-deadline-notification");
    const deadlineReminders = savedTask.reminders.filter(
      (entry) => entry.source === TASK_DEADLINE_NOTIFICATION_SOURCE
    );

    assert.strictEqual(deadlineReminders.length, 1);
    assert.strictEqual(deadlineReminders[0].id, "custom-deadline-reminder");
    assert.strictEqual(deadlineReminders[0].offsetValue, 2);
    assert.strictEqual(deadlineReminders[0].offsetUnit, "hours");
  });

  it("returns an empty list when quick-add save is called without a task", async () => {
    const created = await saveQuickAddTaskWithTemplate(null, []);
    assert.deepStrictEqual(created, []);
  });

  it("builds payloads for parent tasks", () => {
    const parentTask = {
      id: "parent-task",
      section: "sec-parent",
      subsection: "sub-parent",
      order: 1,
      repeatAnchor: "2026-01-01"
    };
    const payload = buildQuickAddTaskPayload({
      id: "child-task",
      title: "Follow up soon",
      parentTask,
      tasks: [parentTask]
    });
    assert.strictEqual(payload.subtaskParentId, parentTask.id);
    assert.strictEqual(payload.section, "sec-parent");
    assert.strictEqual(payload.subsection, "sub-parent");
  });

  it("does not auto-sort root siblings after quick-adding a subtask", async () => {
    const parent = {
      id: "parent-task",
      title: "Parent task",
      section: "section-a",
      subsection: "sub-a",
      order: 1,
      priority: 3
    };
    const sibling = {
      id: "higher-priority-root",
      title: "Higher priority root",
      section: "section-a",
      subsection: "sub-a",
      order: 2,
      priority: 5
    };
    await saveTask(parent);
    await saveTask(sibling);
    state.tasksCache = [parent, sibling];
    state.settingsCache = { ...state.settingsCache, autoSortNewTasks: true };
    const row = {
      dataset: {},
      querySelector: () => null,
      removeAttribute: () => {}
    };
    const input = {
      value: "Child task",
      dataset: {
        addTaskSection: "section-a",
        addTaskSubsection: "sub-a",
        addTaskParent: "parent-task"
      },
      closest: () => row
    };

    const didSubmit = await handleAddTaskInputSubmit(input);
    const tasks = await getAllTasks();
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const child = tasks.find((task) => task.title === "Child task");

    assert.strictEqual(didSubmit, true);
    assert.strictEqual(byId.get("parent-task").order, 1);
    assert.strictEqual(byId.get("higher-priority-root").order, 2);
    assert.strictEqual(child.subtaskParentId, "parent-task");
  });

  it("defaults quick-add daily repeats to last completed day", () => {
    const payload = buildQuickAddTaskPayload({
      id: "task-repeat-daily",
      title: "Stretch every 5 days",
      tasks: []
    });

    assert.strictEqual(payload.repeat.unit, "day");
    assert.strictEqual(payload.repeat.interval, 5);
    assert.strictEqual(payload.repeat.dayMode, "completion");
  });

  it("handles non-array task lists when building payloads", () => {
    const payloads = buildQuickAddTaskPayloadsFromTitles({
      titles: ["One", "", "Two"],
      tasks: null
    });
    assert.strictEqual(payloads.length, 2);
    assert.strictEqual(payloads[0].order, 1);
    assert.strictEqual(payloads[1].order, 2);
  });
});
