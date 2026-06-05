import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

const originalDocument = global.document;

function installDocumentStub() {
  global.document = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => []
  };
}

describe("codex chat actions", () => {
  beforeEach(() => {
    installDocumentStub();
  });

  afterEach(() => {
    global.document = originalDocument;
  });

  it("parses action markup and strips it from the visible reply", async () => {
    const {
      parseCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?parse=1");
    const parsed = parseCodexChatActions(
      'Done.\n<skedpal-actions>[{"type":"create_task","title":"Restart phone"}]</skedpal-actions>'
    );

    assert.strictEqual(parsed.reply, "Done.");
    assert.deepStrictEqual(parsed.actions, [{ type: "create_task", title: "Restart phone" }]);
  });

  it("creates tasks and subsections through extension-owned storage callbacks", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?apply=1");
    const savedTasks = [];
    const savedSettings = [];
    const settings = {
      sections: [{ id: "section-personal-default", name: "Personal" }],
      subsections: { "section-personal-default": [] }
    };
    const actions = [
      {
        type: "create_subsection",
        sectionId: "section-personal-default",
        name: "Maintenance",
        id: "sub-maintenance"
      },
      {
        type: "create_task",
        title: "Restart phone",
        sectionId: "section-personal-default",
        subsectionId: "sub-maintenance",
        durationMin: 10,
        priority: 2,
        deadline: "2026-06-05"
      }
    ];

    const summary = await applyCodexChatActions(actions, {
      tasks: [],
      settings,
      now: new Date("2026-06-04T12:00:00Z"),
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async (nextSettings) => savedSettings.push(nextSettings),
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(summary.skipped, []);
    assert.strictEqual(savedSettings.length, 1);
    assert.strictEqual(
      savedSettings[0].subsections["section-personal-default"][0].name,
      "Maintenance"
    );
    assert.strictEqual(savedTasks.length, 1);
    assert.strictEqual(savedTasks[0].title, "Restart phone");
    assert.strictEqual(savedTasks[0].subsection, "sub-maintenance");
    assert.strictEqual(savedTasks[0].priority, 2);
    assert.strictEqual(savedTasks[0].scheduleStatus, "unscheduled");
    assert.ok(summary.applied.some((line) => line.includes("Created task")));
    assert.deepStrictEqual(summary.undo.createdTaskIds, [savedTasks[0].id]);
    assert.ok(summary.undo.previousSettings);
  });

  it("undoes Codex-created tasks, task updates, and settings changes", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?undo=1");
    const {
      formatCodexUndoSummary,
      undoCodexChatActions
    } = await import("../src/ui/codex-chat-undo.js?undo=1");
    const deletedTaskIds = [];
    const restoredTasks = [];
    const savedSettings = [];
    const settings = {
      sections: [{ id: "section-personal-default", name: "Personal" }],
      subsections: { "section-personal-default": [] }
    };
    const tasks = [
      {
        id: "task-existing",
        title: "Restart phone",
        section: "section-personal-default",
        priority: 4,
        durationMin: 15
      }
    ];

    const summary = await applyCodexChatActions([
      {
        type: "create_subsection",
        sectionId: "section-personal-default",
        id: "sub-maintenance",
        name: "Maintenance"
      },
      {
        type: "update_task",
        taskId: "task-existing",
        title: "Restart phone weekly",
        subsectionId: "sub-maintenance",
        priority: 1
      },
      {
        type: "create_task",
        title: "Clean keyboard",
        sectionId: "section-personal-default",
        subsectionId: "sub-maintenance"
      }
    ], {
      tasks,
      settings,
      saveTaskFn: async () => {},
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.strictEqual(summary.undo.createdTaskIds.length, 1);
    assert.deepStrictEqual(summary.undo.updatedTasks.map((task) => task.id), ["task-existing"]);
    assert.strictEqual(summary.undo.previousSettings.subsections["section-personal-default"].length, 0);

    const undoSummary = await undoCodexChatActions(summary.undo, {
      deleteTaskFn: async (taskId) => deletedTaskIds.push(taskId),
      saveTaskFn: async (task) => restoredTasks.push(task),
      saveSettingsFn: async (nextSettings) => savedSettings.push(nextSettings),
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(deletedTaskIds, summary.undo.createdTaskIds);
    assert.strictEqual(restoredTasks[0].title, "Restart phone");
    assert.strictEqual(restoredTasks[0].priority, 4);
    assert.strictEqual(savedSettings[0].subsections["section-personal-default"].length, 0);
    assert.ok(formatCodexUndoSummary(undoSummary).includes("Undone: Removed 1 created task."));
  });

  it("handles empty and plural Codex undo payloads", async () => {
    const {
      formatCodexActivityMessage,
      formatCodexUndoSummary,
      showCodexChatUndoBanner,
      undoCodexChatActions
    } = await import("../src/ui/codex-chat-undo.js?undo-empty=1");
    const { state } = await import("../src/ui/state/page-state.js");

    const emptySummary = await undoCodexChatActions({
      createdTaskIds: "bad",
      updatedTasks: [{}],
      previousSettings: null
    }, {
      loadTasksFn: async () => {}
    });
    assert.deepStrictEqual(emptySummary, { undone: [], skipped: ["No Codex changes to undo."] });
    assert.strictEqual(
      formatCodexUndoSummary(emptySummary),
      "Skipped: No Codex changes to undo."
    );
    assert.strictEqual(showCodexChatUndoBanner({}), false);
    assert.strictEqual(formatCodexUndoSummary({}), "");
    assert.strictEqual(formatCodexActivityMessage(), "Codex changes applied.");
    assert.strictEqual(
      formatCodexActivityMessage([
        'Created task "Restart phone".',
        'Updated subsection "Maintenance"'
      ]),
      'Codex changed: Created task "Restart phone". Updated subsection "Maintenance".'
    );

    const restored = [];
    state.tasksCache = null;
    const pluralSummary = await undoCodexChatActions({
      updatedTasks: [{ id: "task-a", title: "A" }, { id: "task-b", title: "B" }]
    }, {
      saveTaskFn: async (task) => restored.push(task),
      loadTasksFn: async () => {}
    });

    assert.strictEqual(restored.length, 2);
    assert.deepStrictEqual(state.tasksCache.map((task) => task.id), ["task-a", "task-b"]);
    assert.ok(formatCodexUndoSummary(pluralSummary).includes("Restored 2 tasks."));
    state.tasksCache = [];
  });

  it("updates an existing task by id and clears stale schedule fields", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?update=1");
    const savedTasks = [];
    const settings = {
      sections: [{ id: "section-work-default", name: "Work" }],
      subsections: {
        "section-work-default": [{ id: "sub-admin", name: "Admin", parentId: "" }]
      }
    };
    const tasks = [
      {
        id: "task-1",
        title: "Clean inbox",
        section: "section-work-default",
        subsection: "",
        durationMin: 30,
        minBlockMin: 15,
        priority: 4,
        scheduledStart: "2026-06-04T16:00:00.000Z",
        scheduledEnd: "2026-06-04T16:30:00.000Z",
        scheduledTimeMapId: "tm-1",
        scheduledInstances: [{ start: "old" }]
      }
    ];

    const summary = await applyCodexChatActions([
      {
        type: "update_task",
        taskId: "task-1",
        title: "Clean inbox and file receipts",
        subsectionId: "sub-admin",
        priority: 1
      }
    ], {
      tasks,
      settings,
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(summary.skipped, []);
    assert.strictEqual(savedTasks.length, 1);
    assert.strictEqual(savedTasks[0].title, "Clean inbox and file receipts");
    assert.strictEqual(savedTasks[0].subsection, "sub-admin");
    assert.strictEqual(savedTasks[0].scheduledStart, null);
    assert.deepStrictEqual(savedTasks[0].scheduledInstances, []);
  });

  it("creates repeating tasks from repeat text and title repeat hints", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?repeat=1");
    const savedTasks = [];
    const settings = {
      sections: [{ id: "section-personal-default", name: "Personal" }],
      subsections: { "section-personal-default": [] }
    };

    const summary = await applyCodexChatActions([
      {
        type: "create_task",
        title: "Restart phone",
        sectionId: "section-personal-default",
        repeatText: "daily",
        deadline: "2026-06-05"
      },
      {
        type: "create_task",
        title: "Clean desk weekly",
        sectionId: "section-personal-default"
      },
      {
        type: "create_task",
        title: "Water plants",
        sectionId: "section-personal-default",
        repeat: {
          unit: "week",
          interval: 2,
          daysOfWeek: [1, 2, 9],
          weeklyMode: "all",
          end: { type: "after", count: 3 }
        }
      },
      {
        type: "create_task",
        title: "Monthly budget",
        sectionId: "section-personal-default",
        repeat: {
          unit: "month",
          every: 2,
          end: { type: "on", date: "2026-08-01" }
        }
      },
      {
        type: "create_task",
        title: "One-off errand",
        sectionId: "section-personal-default",
        repeat: null
      },
      {
        type: "create_task",
        title: "Fallback repeat wording",
        sectionId: "section-personal-default",
        repeatText: "not a repeat phrase"
      },
      {
        type: "create_task",
        title: "Unknown repeat end",
        sectionId: "section-personal-default",
        repeat: {
          unit: "day",
          end: { type: "later" }
        }
      },
      {
        type: "create_task",
        title: "Empty repeat text",
        sectionId: "section-personal-default",
        repeatText: ""
      }
    ], {
      tasks: [],
      settings,
      now: new Date("2026-06-04T12:00:00Z"),
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(summary.skipped, []);
    assert.strictEqual(savedTasks[0].repeat.type, "custom");
    assert.strictEqual(savedTasks[0].repeat.unit, "day");
    assert.strictEqual(savedTasks[0].repeat.dayMode, "completion");
    assert.ok(savedTasks[0].repeatAnchor);
    assert.strictEqual(savedTasks[1].title, "Clean desk");
    assert.strictEqual(savedTasks[1].repeat.unit, "week");
    assert.deepStrictEqual(savedTasks[2].repeat.weeklyDays, [1, 2, 9]);
    assert.strictEqual(savedTasks[2].repeat.weeklyMode, "all");
    assert.deepStrictEqual(savedTasks[2].repeat.end, { type: "after", count: 3 });
    assert.strictEqual(savedTasks[3].repeat.unit, "month");
    assert.strictEqual(savedTasks[3].repeat.interval, 2);
    assert.strictEqual(savedTasks[3].repeat.end.type, "on");
    assert.strictEqual(savedTasks[4].repeat.type, "none");
    assert.strictEqual(savedTasks[5].repeat.type, "none");
    assert.strictEqual(savedTasks[6].repeat.end.type, "later");
    assert.strictEqual(savedTasks[7].repeat.type, "none");
  });

  it("inherits subsection template scheduling defaults for new Codex tasks", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?template-defaults=1");
    const savedTasks = [];
    const templateRepeat = { type: "custom", unit: "week", interval: 1, weeklyDays: [1], weeklyMode: "any" };
    const settings = {
      defaultTimeMapId: "tm-default",
      sections: [{ id: "section-personal-default", name: "Personal" }],
      subsections: {
        "section-personal-default": [
          {
            id: "sub-maintenance",
            name: "Maintenance",
            parentId: "",
            template: {
              durationMin: 15,
              minBlockMin: 5,
              priority: 4,
              deadline: "2026-06-07",
              startFrom: "2026-06-05",
              timeMapIds: ["tm-maintenance"],
              availabilityRules: [{ date: "2026-06-05", enabled: true }],
              timeMapOverrides: { "tm-maintenance": { mode: "extra" } },
              repeat: templateRepeat,
              streakEnabled: true,
              notes: "Template notes"
            }
          }
        ]
      }
    };

    const summary = await applyCodexChatActions([
      {
        type: "create_task",
        title: "Restart phone",
        sectionId: "section-personal-default",
        subsectionId: "sub-maintenance"
      },
      {
        type: "create_task",
        title: "Restart router",
        sectionId: "section-personal-default",
        subsectionId: "sub-maintenance",
        durationMin: 5,
        timeMapId: "tm-router",
        repeatText: "daily"
      },
      {
        type: "create_task",
        title: "Default map task",
        sectionId: "section-personal-default"
      }
    ], {
      tasks: [],
      settings,
      now: new Date("2026-06-04T12:00:00Z"),
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(summary.skipped, []);
    assert.deepStrictEqual(savedTasks[0].timeMapIds, ["tm-maintenance"]);
    assert.strictEqual(savedTasks[0].durationMin, 15);
    assert.strictEqual(savedTasks[0].minBlockMin, 5);
    assert.strictEqual(savedTasks[0].priority, 4);
    assert.ok(savedTasks[0].deadline);
    assert.ok(savedTasks[0].startFrom);
    assert.deepStrictEqual(savedTasks[0].availabilityRules, [{ date: "2026-06-05", enabled: true }]);
    assert.deepStrictEqual(savedTasks[0].timeMapOverrides, { "tm-maintenance": { mode: "extra" } });
    assert.deepStrictEqual(savedTasks[0].repeat, templateRepeat);
    assert.strictEqual(savedTasks[0].streakEnabled, true);
    assert.strictEqual(savedTasks[0].notes, "Template notes");
    assert.deepStrictEqual(savedTasks[1].timeMapIds, ["tm-router"]);
    assert.strictEqual(savedTasks[1].durationMin, 5);
    assert.strictEqual(savedTasks[1].repeat.unit, "day");
    assert.deepStrictEqual(savedTasks[2].timeMapIds, ["tm-default"]);
  });

  it("keeps existing task time maps on update unless Codex explicitly changes them", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?update-timemap-defaults=1");
    const savedTasks = [];
    const settings = {
      defaultTimeMapId: "tm-default",
      sections: [{ id: "section-personal-default", name: "Personal" }],
      subsections: {
        "section-personal-default": [
          { id: "sub-maintenance", name: "Maintenance", parentId: "", template: { timeMapIds: ["tm-template"] } }
        ]
      }
    };
    const tasks = [
      {
        id: "task-1",
        title: "Restart phone",
        section: "section-personal-default",
        subsection: "",
        timeMapIds: ["tm-existing"],
        durationMin: 5,
        minBlockMin: 5
      }
    ];

    await applyCodexChatActions([
      {
        type: "update_task",
        taskId: "task-1",
        subsectionId: "sub-maintenance",
        priority: 2
      },
      {
        type: "update_task",
        taskId: "task-1",
        timeMapIds: ["tm-explicit"]
      }
    ], {
      tasks,
      settings,
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(savedTasks[0].timeMapIds, ["tm-existing"]);
    assert.deepStrictEqual(savedTasks[1].timeMapIds, ["tm-explicit"]);
  });

  it("returns skipped summaries for ambiguous or unsupported actions", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?skip=1");
    const summary = await applyCodexChatActions([
      { type: "archive_task", taskId: "task-1" },
      { type: "update_task", title: "Duplicate" }
    ], {
      tasks: [
        { id: "task-1", title: "Duplicate" },
        { id: "task-2", title: "Duplicate" }
      ],
      settings: { sections: [{ id: "section-work-default", name: "Work" }], subsections: {} },
      saveTaskFn: async () => {},
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.strictEqual(summary.applied.length, 0);
    assert.ok(summary.skipped.some((line) => line.includes("Unsupported action")));
    assert.ok(summary.skipped.some((line) => line.includes("matching active task")));
  });

  it("deletes tasks, sections, and subsections with undo snapshots", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?delete=1");
    const deletedTaskIds = [];
    const savedTasks = [];
    const savedSettings = [];
    const settings = {
      sections: [
        { id: "section-personal-default", name: "Personal" },
        { id: "section-temp", name: "Temp" }
      ],
      subsections: {
        "section-personal-default": [
          { id: "sub-parent", name: "Parent", parentId: "" },
          { id: "sub-extra", name: "Extra", parentId: "sub-parent" },
          { id: "sub-child", name: "Child", parentId: "sub-extra" }
        ],
        "section-temp": [{ id: "sub-temp", name: "Temp Sub", parentId: "" }]
      }
    };
    const tasks = [
      { id: "task-extra", title: "Extra task", section: "section-personal-default", subsection: "sub-extra" },
      { id: "task-delete", title: "Delete me", section: "section-personal-default", subsection: "" },
      { id: "task-temp", title: "Temp task", section: "section-temp", subsection: "sub-temp" }
    ];

    const summary = await applyCodexChatActions([
      { type: "delete_subsection", sectionId: "section-personal-default", subsectionId: "sub-extra" },
      { type: "delete_task", taskId: "task-delete" },
      { type: "delete_section", sectionId: "section-temp" },
      { type: "delete_section", sectionId: "section-personal-default" }
    ], {
      tasks,
      settings,
      deleteTaskFn: async (taskId) => deletedTaskIds.push(taskId),
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async (nextSettings) => savedSettings.push(nextSettings),
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(deletedTaskIds, ["task-delete"]);
    assert.strictEqual(savedTasks.find((task) => task.id === "task-extra").subsection, "sub-parent");
    assert.strictEqual(savedTasks.find((task) => task.id === "task-temp").section, "");
    assert.strictEqual(savedSettings[0].subsections["section-personal-default"].some((sub) => sub.id === "sub-extra"), false);
    assert.strictEqual(savedSettings[0].subsections["section-personal-default"].find((sub) => sub.id === "sub-child").parentId, "sub-parent");
    assert.strictEqual(savedSettings[0].sections.some((section) => section.id === "section-temp"), false);
    assert.ok(summary.applied.some((line) => line.includes("Deleted subsection")));
    assert.ok(summary.applied.some((line) => line.includes("Deleted task")));
    assert.ok(summary.applied.some((line) => line.includes("Deleted section")));
    assert.ok(summary.skipped.some((line) => line.includes("Cannot delete default section")));
    assert.deepStrictEqual(
      summary.undo.updatedTasks.map((task) => task.id).sort(),
      ["task-delete", "task-extra", "task-temp"]
    );
    assert.ok(summary.undo.previousSettings.subsections["section-personal-default"].some((sub) => sub.id === "sub-extra"));
  });

  it("creates and updates sections and subsections", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?sections=1");
    const savedSettings = [];
    const settings = {
      sections: [{ id: "section-work-default", name: "Work", favorite: false }],
      subsections: {
        "section-work-default": [
          { id: "sub-admin", name: "Admin", parentId: "", favorite: false }
        ]
      }
    };

    const summary = await applyCodexChatActions([
      { type: "create_section", id: "section-home", name: "Home", favorite: true },
      { type: "update_section", sectionId: "section-home", name: "House", favorite: false },
      {
        type: "create_subsection",
        sectionId: "section-work-default",
        id: "sub-email",
        name: "Email",
        parentSubsectionId: "sub-admin",
        favorite: true,
        template: { durationMin: 20 }
      },
      {
        type: "update_subsection",
        sectionId: "section-work-default",
        subsectionId: "sub-email",
        name: "Inbox",
        schedulingDisabled: true
      }
    ], {
      tasks: [],
      settings,
      saveTaskFn: async () => {},
      saveSettingsFn: async (nextSettings) => savedSettings.push(nextSettings),
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(summary.skipped, []);
    assert.strictEqual(savedSettings.length, 1);
    assert.strictEqual(savedSettings[0].sections[1].name, "House");
    const inbox = savedSettings[0].subsections["section-work-default"][1];
    assert.strictEqual(inbox.name, "Inbox");
    assert.strictEqual(inbox.parentId, "sub-admin");
    assert.strictEqual(inbox.schedulingDisabled, true);
  });

  it("skips invalid section and subsection requests", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?invalid-sections=1");
    const settings = {
      sections: [{ id: "section-work-default", name: "Work" }],
      subsections: {
        "section-work-default": [
          { id: "sub-admin", name: "Admin", parentId: "" },
          { id: "sub-child", name: "Child", parentId: "" }
        ]
      }
    };

    const summary = await applyCodexChatActions([
      { type: "create_section", name: "Work" },
      { type: "update_section", sectionId: "missing", name: "Nope" },
      { type: "create_subsection", sectionId: "section-work-default", name: "Admin" },
      { type: "update_subsection", sectionId: "section-work-default", subsectionId: "missing", name: "Missing" },
      {
        type: "update_subsection",
        sectionId: "section-work-default",
        subsectionId: "sub-admin",
        name: "Admin",
        parentSubsectionId: "sub-admin"
      },
      { type: "create_task", title: "Needs bad subsection", subsectionId: "missing" },
      { type: "create_task", title: "" }
    ], {
      tasks: [],
      settings,
      saveTaskFn: async () => {},
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.ok(summary.skipped.some((line) => line.includes("already exists")));
    assert.ok(summary.skipped.some((line) => line.includes("matching section")));
    assert.ok(summary.skipped.some((line) => line.includes("matching subsection")));
    assert.ok(summary.skipped.some((line) => line.includes("valid parent")));
    assert.ok(summary.skipped.some((line) => line.includes("Unknown subsection")));
    assert.ok(summary.skipped.some((line) => line.includes("Task title is required")));
  });

  it("handles malformed action markup and object-wrapped action arrays", async () => {
    const {
      formatCodexActionSummary,
      parseCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?parse-more=1");

    assert.deepStrictEqual(parseCodexChatActions("plain reply").actions, []);
    assert.deepStrictEqual(
      parseCodexChatActions("<skedpal-actions>not-json</skedpal-actions>").actions,
      []
    );
    assert.deepStrictEqual(
      parseCodexChatActions(
        'Before<skedpal-actions>{"actions":[{"type":"create_section","name":"Errands"}]}</skedpal-actions>After'
      ),
      {
        reply: "BeforeAfter",
        actions: [{ type: "create_section", name: "Errands" }]
      }
    );
    assert.deepStrictEqual(
      parseCodexChatActions('Reply<skedpal-actions>{"actions":"bad"}</skedpal-actions>'),
      { reply: "Reply", actions: [] }
    );
    assert.strictEqual(formatCodexActionSummary(), "");
    assert.strictEqual(
      formatCodexActionSummary({ skipped: ["Could not find it."] }),
      "Skipped: Could not find it."
    );
  });

  it("updates a task by unique title and resolves a unique subsection name globally", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?title-update=1");
    const savedTasks = [];
    const settings = {
      sections: [
        { id: "section-work-default", name: "Work" },
        { id: "section-personal-default", name: "Personal" }
      ],
      subsections: {
        "section-work-default": [{ id: "sub-admin", name: "Admin", parentId: "" }],
        "section-personal-default": [{ id: "sub-maint", name: "Maintenance", parentId: "" }]
      }
    };
    const tasks = [
      { id: "done", title: "Restart phone", completed: true },
      { id: "task-1", title: "Restart phone", section: "section-work-default" }
    ];

    const summary = await applyCodexChatActions([
      {
        type: "update-task",
        taskTitle: "Restart phone",
        section: "Personal",
        subsectionName: "Maintenance",
        priority: 9,
        deadline: null,
        start_from: "not a date",
        durationMinutes: 0
      }
    ], {
      tasks,
      settings,
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(summary.skipped, []);
    assert.strictEqual(savedTasks[0].section, "section-personal-default");
    assert.strictEqual(savedTasks[0].subsection, "sub-maint");
    assert.strictEqual(savedTasks[0].priority, 5);
    assert.strictEqual(savedTasks[0].deadline, null);
    assert.strictEqual(savedTasks[0].durationMin, 30);
  });

  it("uses default settings when action options omit settings", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?defaults=1");
    const savedTasks = [];

    const summary = await applyCodexChatActions([
      { action: "create_task", title: "Default location task", priority: "bad" }
    ], {
      tasks: [],
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(summary.skipped, []);
    assert.strictEqual(savedTasks.length, 1);
    assert.ok(savedTasks[0].section);
    assert.strictEqual(savedTasks[0].priority, 3);
  });

  it("skips create task when no section exists and parses incomplete action tags as plain text", async () => {
    const {
      applyCodexChatActions,
      parseCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?edge=1");

    const summary = await applyCodexChatActions([
      { type: "create_task", title: "No section task" }
    ], {
      tasks: [],
      settings: { sections: [], subsections: { unused: {} } },
      saveTaskFn: async () => {},
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.ok(summary.skipped.some((line) => line.includes("No section")));
    assert.deepStrictEqual(
      parseCodexChatActions("Reply </skedpal-actions>"),
      { reply: "Reply </skedpal-actions>", actions: [] }
    );
  });

  it("handles no-op action lists without refresh callbacks", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?noop=1");

    assert.deepStrictEqual(await applyCodexChatActions([]), { applied: [], skipped: [] });
    assert.deepStrictEqual(await applyCodexChatActions("not-actions"), { applied: [], skipped: [] });
    assert.deepStrictEqual(
      await applyCodexChatActions([{ type: "unknown_action" }]),
      { applied: [], skipped: ['Unsupported action "unknown_action".'] }
    );
    assert.deepStrictEqual(
      await applyCodexChatActions([{ type: "unknown_action" }], {
        tasks: [],
        settings: { sections: [], subsections: {} },
        saveTaskFn: async () => {},
        saveSettingsFn: async () => {}
      }),
      { applied: [], skipped: ['Unsupported action "unknown_action".'] }
    );
  });

  it("updates a unique subsection without a section and handles boolean aliases", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?subsection-global=1");
    const savedSettings = [];
    const settings = {
      sections: [{ id: "section-work-default", name: "Work" }],
      subsections: {
        "section-work-default": [
          { id: "sub-root", name: "Root", parentId: "" },
          { id: "sub-admin", name: "Admin", parentId: "" }
        ]
      }
    };

    const summary = await applyCodexChatActions([
      {
        type: "update_subsection",
        subsectionName: "Admin",
        newName: "Admin Updated",
        parentSubsection: "Root",
        favorite: false,
        scheduling_disabled: false
      }
    ], {
      tasks: [],
      settings,
      saveTaskFn: async () => {},
      saveSettingsFn: async (nextSettings) => savedSettings.push(nextSettings),
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(summary.skipped, []);
    const updated = savedSettings[0].subsections["section-work-default"][1];
    assert.strictEqual(updated.name, "Admin Updated");
    assert.strictEqual(updated.parentId, "sub-root");
    assert.strictEqual(updated.schedulingDisabled, false);
  });

  it("normalizes task dates, completion state, and min-block fallback values", async () => {
    const {
      applyCodexChatActions
    } = await import("../src/ui/codex-chat-actions.js?task-fields=1");
    const savedTasks = [];

    const summary = await applyCodexChatActions([
      {
        type: "create_task",
        title: "Prepare packet",
        sectionName: "Work",
        min_block_min: -1,
        startFrom: "2026-06-06T09:30:00.000Z",
        deadline: "",
        completed: true,
        notes: "  "
      }
    ], {
      tasks: [],
      settings: {
        sections: [{ id: "section-work-default", name: "Work" }],
        subsections: { "section-work-default": [] }
      },
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.deepStrictEqual(summary.skipped, []);
    assert.strictEqual(savedTasks[0].deadline, null);
    assert.strictEqual(savedTasks[0].startFrom, "2026-06-06T09:30:00.000Z");
    assert.strictEqual(savedTasks[0].minBlockMin, 15);
    assert.strictEqual(savedTasks[0].completed, true);
    assert.strictEqual(savedTasks[0].notes, "");
  });
});
