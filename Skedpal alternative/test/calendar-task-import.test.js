import assert from "assert";
import { describe, it } from "mocha";
import {
  buildCalendarTaskUpdates,
  buildCalendarTaskPayload,
  buildGoogleCalendarTaskId,
  getCalendarTaskCalendarIds,
  getCalendarTaskSettings
} from "../src/ui/calendar-task-import.js";
import { GOOGLE_CALENDAR_TASK_IMPORT_LOOKBACK_DAYS } from "../src/core/constants.js";
import { TASK_STATUS_COMPLETED, TASK_STATUS_SCHEDULED } from "../src/constants.js";

describe("calendar task import", () => {
  it("builds stable task ids for calendar events", () => {
    const id = buildGoogleCalendarTaskId("cal-1", "evt-1");
    assert.strictEqual(id, "google-calendar-task:cal-1:evt-1");
  });

  it("collects treated calendar ids", () => {
    const ids = getCalendarTaskCalendarIds({
      googleCalendarTaskSettings: {
        "cal-1": { treatAsTasks: true },
        "cal-2": { treatAsTasks: false }
      }
    });
    assert.deepStrictEqual([...ids], ["cal-1"]);
  });

  it("returns defaults when calendar id is missing", () => {
    const settings = {
      googleCalendarTaskSettings: { "cal-1": { treatAsTasks: true } }
    };
    assert.deepStrictEqual(getCalendarTaskSettings(settings, ""), {
      treatAsTasks: false,
      sectionId: "",
      subsectionId: "",
      taskLookbackDays: GOOGLE_CALENDAR_TASK_IMPORT_LOOKBACK_DAYS
    });
  });

  it("uses the configured task lookback when present", () => {
    const settings = {
      googleCalendarTaskSettings: {
        "cal-1": { treatAsTasks: true, taskLookbackDays: 2 }
      }
    };
    assert.deepStrictEqual(getCalendarTaskSettings(settings, "cal-1"), {
      treatAsTasks: true,
      sectionId: "",
      subsectionId: "",
      taskLookbackDays: 2
    });
  });

  it("builds task payloads for treated calendars", () => {
    const start = new Date("2026-01-10T09:00:00Z");
    const end = new Date("2026-01-10T10:00:00Z");
    const settings = {
      defaultTimeMapId: "tm-default",
      googleCalendarTaskSettings: {
        "cal-1": { treatAsTasks: true, sectionId: "sec-1", subsectionId: "sub-1" }
      },
      subsections: {
        "sec-1": [
          {
            id: "sub-1",
            name: "Sub",
            template: { timeMapIds: ["tm-template"], priority: 4, durationMin: 45, calendarPattern: "important" }
          }
        ]
      }
    };
    const { tasksToSave, treatedCalendarIds } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-1",
          calendarId: "cal-1",
          title: "Planning",
          description: "Planning notes\nBring roadmap links",
          createdAt: "2026-01-08T10:00:00.000Z",
          link: "https://calendar.google.com",
          start,
          end
        }
      ],
      settings,
      tasks: [],
      now: new Date("2026-01-09T12:00:00Z")
    });
    assert.strictEqual(tasksToSave.length, 1);
    assert.ok(treatedCalendarIds.has("cal-1"));
    const task = tasksToSave[0];
    assert.strictEqual(task.section, "sec-1");
    assert.strictEqual(task.subsection, "sub-1");
    assert.strictEqual(task.calendarPattern, "important");
    assert.deepStrictEqual(task.timeMapIds, ["tm-template"]);
    assert.strictEqual(task.title, "Planning");
    assert.strictEqual(task.externalTitle, "Planning");
    assert.strictEqual(task.notes, "<p>Planning notes<br>Bring roadmap links</p>");
    assert.strictEqual(task.externalDescription, "<p>Planning notes<br>Bring roadmap links</p>");
    assert.strictEqual(task.createdAt, "2026-01-08T10:00:00.000Z");
    assert.strictEqual(task.durationMin, 45);
  });

  it("uses the import time when a calendar task has no event creation timestamp", () => {
    const now = new Date("2026-01-09T12:00:00Z");
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-no-created",
          calendarId: "cal-1",
          title: "No created timestamp",
          link: "",
          start: new Date("2026-01-10T09:00:00Z"),
          end: new Date("2026-01-10T10:00:00Z")
        }
      ],
      settings: {
        googleCalendarTaskSettings: {
          "cal-1": { treatAsTasks: true }
        }
      },
      tasks: [],
      now
    });
    assert.strictEqual(tasksToSave.length, 1);
    assert.strictEqual(tasksToSave[0].createdAt, now.toISOString());
  });

  it("imports to the first section when the configured destination was deleted", () => {
    const start = new Date("2026-01-10T09:00:00Z");
    const end = new Date("2026-01-10T10:00:00Z");
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [{ id: "event", calendarId: "calendar", title: "Planning", start, end }],
      settings: {
        sections: [{ id: "work", name: "Work" }, { id: "personal", name: "Personal" }],
        googleCalendarTaskSettings: {
          calendar: { treatAsTasks: true, sectionId: "deleted", subsectionId: "stale" }
        }
      },
      now: start
    });
    assert.strictEqual(tasksToSave[0].section, "work");
    assert.strictEqual(tasksToSave[0].subsection, "");
  });

  it("backfills missing creation timestamps on existing imported calendar tasks", () => {
    const taskId = buildGoogleCalendarTaskId("cal-1", "evt-existing-no-created");
    const now = new Date("2026-01-09T12:00:00Z");
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-existing-no-created",
          calendarId: "cal-1",
          title: "Existing missing created",
          link: "",
          start: new Date("2026-01-10T09:00:00Z"),
          end: new Date("2026-01-10T10:00:00Z")
        }
      ],
      settings: {
        googleCalendarTaskSettings: {
          "cal-1": { treatAsTasks: true }
        }
      },
      tasks: [
        {
          id: taskId,
          title: "Existing missing created",
          externalTitle: "Existing missing created",
          timeMapIds: [],
          scheduleStatus: "unscheduled"
        }
      ],
      now
    });
    assert.strictEqual(tasksToSave.length, 1);
    assert.strictEqual(tasksToSave[0].createdAt, now.toISOString());
  });

  it("keeps existing task placement choices", () => {
    const start = new Date("2026-01-11T13:00:00Z");
    const end = new Date("2026-01-11T14:30:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-2", "evt-2");
    const existingTask = {
      id: taskId,
      title: "Old",
      section: "custom-sec",
      subsection: "",
      timeMapIds: ["tm-custom"],
      priority: 2,
      minBlockMin: 10,
      completed: false,
      scheduleStatus: "unscheduled",
      scheduledInstances: []
    };
    const settings = {
      defaultTimeMapId: "tm-default",
      googleCalendarTaskSettings: {
        "cal-2": { treatAsTasks: true, sectionId: "sec-2", subsectionId: "sub-2" }
      }
    };
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-2",
          calendarId: "cal-2",
          title: "Updated",
          link: "",
          start,
          end
        }
      ],
      settings,
      tasks: [existingTask]
    });
    assert.strictEqual(tasksToSave.length, 1);
    assert.strictEqual(tasksToSave[0].section, "custom-sec");
    assert.deepStrictEqual(tasksToSave[0].timeMapIds, ["tm-custom"]);
  });

  it("skips calendars not marked as tasks", () => {
    const start = new Date("2026-01-12T08:00:00Z");
    const end = new Date("2026-01-12T09:00:00Z");
    const { tasksToSave, treatedCalendarIds } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-4",
          calendarId: "cal-3",
          title: "Ignored",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-3": { treatAsTasks: false } }
      },
      tasks: []
    });
    assert.strictEqual(tasksToSave.length, 0);
    assert.strictEqual(treatedCalendarIds.size, 0);
  });

  it("imports new tasks for events that ended within the lookback window", () => {
    const now = new Date("2026-01-12T12:00:00Z");
    const start = new Date("2026-01-12T08:00:00Z");
    const end = new Date("2026-01-12T09:00:00Z");
    const { tasksToSave, treatedCalendarIds } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-past",
          calendarId: "cal-3",
          title: "Already over",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-3": { treatAsTasks: true } }
      },
      tasks: [],
      now
    });
    assert.strictEqual(tasksToSave.length, 1);
    assert.ok(treatedCalendarIds.has("cal-3"));
    assert.strictEqual(tasksToSave[0].title, "Already over");
  });

  it("does not recreate new task imports for events older than the lookback window", () => {
    const start = new Date("2026-01-01T08:00:00Z");
    const end = new Date("2026-01-01T09:00:00Z");
    const { tasksToSave, treatedCalendarIds } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-too-old",
          calendarId: "cal-3",
          title: "Too old",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-3": { treatAsTasks: true } }
      },
      tasks: [],
      now: new Date(
        end.getTime() + (GOOGLE_CALENDAR_TASK_IMPORT_LOOKBACK_DAYS + 1) * 24 * 60 * 60 * 1000
      )
    });
    assert.strictEqual(tasksToSave.length, 0);
    assert.strictEqual(treatedCalendarIds.size, 0);
  });

  it("uses a calendar-specific lookback window when importing ended events", () => {
    const start = new Date("2026-01-01T08:00:00Z");
    const end = new Date("2026-01-01T09:00:00Z");
    const now = new Date("2026-01-05T12:00:00Z");
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-custom-lookback",
          calendarId: "cal-9",
          title: "Within custom lookback",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: {
          "cal-9": { treatAsTasks: true, taskLookbackDays: 5 }
        }
      },
      tasks: [],
      now
    });
    assert.strictEqual(tasksToSave.length, 1);
  });

  it("still updates existing imported tasks for events that already ended", () => {
    const now = new Date("2026-01-12T12:00:00Z");
    const start = new Date("2026-01-12T08:00:00Z");
    const end = new Date("2026-01-12T09:00:00Z");
    const existingTask = {
      id: buildGoogleCalendarTaskId("cal-3", "evt-past"),
      title: "Before update",
      externalTitle: "Before update",
      timeMapIds: ["tm-1"],
      completed: false,
      scheduleStatus: "unscheduled"
    };
    const { tasksToSave, treatedCalendarIds } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-past",
          calendarId: "cal-3",
          title: "After update",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-3": { treatAsTasks: true } }
      },
      tasks: [existingTask],
      now
    });
    assert.strictEqual(tasksToSave.length, 1);
    assert.ok(treatedCalendarIds.has("cal-3"));
    assert.strictEqual(tasksToSave[0].title, "After update");
    assert.strictEqual(tasksToSave[0].externalTitle, "After update");
  });

  it("preserves schedule fields for completed tasks", () => {
    const start = new Date("2026-01-13T10:00:00Z");
    const end = new Date("2026-01-13T11:00:00Z");
    const existingTask = {
      id: buildGoogleCalendarTaskId("cal-4", "evt-5"),
      completed: true,
      scheduleStatus: TASK_STATUS_COMPLETED,
      scheduledStart: "2026-01-13T10:00:00.000Z",
      scheduledEnd: "2026-01-13T11:00:00.000Z",
      scheduledInstances: [{ start: "2026-01-13T10:00:00.000Z", end: "2026-01-13T11:00:00.000Z" }]
    };
    const payload = buildCalendarTaskPayload({
      event: {
        id: "evt-5",
        calendarId: "cal-4",
        title: "Done",
        link: "",
        start,
        end
      },
      settings: {},
      sectionId: "",
      subsectionId: "",
      existingTask
    });
    assert.strictEqual(payload.scheduleStatus, TASK_STATUS_COMPLETED);
    assert.strictEqual(payload.scheduledStart, existingTask.scheduledStart);
    assert.strictEqual(payload.scheduledEnd, existingTask.scheduledEnd);
  });

  it("preserves schedule fields for active imported tasks", () => {
    const start = new Date("2026-01-13T10:00:00Z");
    const end = new Date("2026-01-13T11:00:00Z");
    const existingTask = {
      id: buildGoogleCalendarTaskId("cal-4", "evt-active"),
      completed: false,
      scheduleStatus: TASK_STATUS_SCHEDULED,
      scheduledStart: "2026-01-13T10:00:00.000Z",
      scheduledEnd: "2026-01-13T11:00:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [
        {
          start: "2026-01-13T10:00:00.000Z",
          end: "2026-01-13T11:00:00.000Z",
          timeMapId: "tm-1"
        }
      ]
    };
    const payload = buildCalendarTaskPayload({
      event: {
        id: "evt-active",
        calendarId: "cal-4",
        title: "Active",
        link: "",
        start,
        end
      },
      settings: {},
      sectionId: "",
      subsectionId: "",
      existingTask
    });
    assert.strictEqual(payload.scheduleStatus, TASK_STATUS_SCHEDULED);
    assert.strictEqual(payload.scheduledStart, existingTask.scheduledStart);
    assert.strictEqual(payload.scheduledEnd, existingTask.scheduledEnd);
    assert.strictEqual(payload.scheduledTimeMapId, "tm-1");
    assert.deepStrictEqual(payload.scheduledInstances, existingTask.scheduledInstances);
  });

  it("keeps active imported task schedule when external title changes", () => {
    const start = new Date("2026-01-13T10:00:00Z");
    const end = new Date("2026-01-13T11:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-4", "evt-title-refresh");
    const existingTask = {
      id: taskId,
      title: "Old title",
      externalTitle: "Old title",
      completed: false,
      timeMapIds: ["tm-1"],
      scheduleStatus: TASK_STATUS_SCHEDULED,
      scheduledStart: "2026-01-13T10:00:00.000Z",
      scheduledEnd: "2026-01-13T11:00:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [
        {
          start: "2026-01-13T10:00:00.000Z",
          end: "2026-01-13T11:00:00.000Z",
          timeMapId: "tm-1"
        }
      ]
    };
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-title-refresh",
          calendarId: "cal-4",
          title: "New title",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-4": { treatAsTasks: true } }
      },
      tasks: [existingTask]
    });

    assert.strictEqual(tasksToSave.length, 1);
    assert.strictEqual(tasksToSave[0].scheduleStatus, TASK_STATUS_SCHEDULED);
    assert.strictEqual(tasksToSave[0].scheduledStart, existingTask.scheduledStart);
    assert.strictEqual(tasksToSave[0].scheduledEnd, existingTask.scheduledEnd);
    assert.strictEqual(tasksToSave[0].scheduledTimeMapId, "tm-1");
    assert.deepStrictEqual(tasksToSave[0].scheduledInstances, existingTask.scheduledInstances);
  });

  it("updates imported task notes when the Google Calendar description changes", () => {
    const start = new Date("2026-01-13T10:00:00Z");
    const end = new Date("2026-01-13T11:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-4", "evt-description-refresh");
    const existingTask = {
      id: taskId,
      title: "Planning",
      externalTitle: "Planning",
      notes: "<p>Old Google notes</p>",
      externalDescription: "<p>Old Google notes</p>",
      timeMapIds: [],
      scheduleStatus: "unscheduled"
    };
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-description-refresh",
          calendarId: "cal-4",
          title: "Planning",
          description: "New Google notes",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-4": { treatAsTasks: true } }
      },
      tasks: [existingTask]
    });

    assert.strictEqual(tasksToSave.length, 1);
    assert.strictEqual(tasksToSave[0].notes, "<p>New Google notes</p>");
    assert.strictEqual(tasksToSave[0].externalDescription, "<p>New Google notes</p>");
  });

  it("backfills Google Calendar descriptions for legacy imported tasks without notes", () => {
    const start = new Date("2026-01-13T10:00:00Z");
    const end = new Date("2026-01-13T11:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-4", "evt-description-backfill");
    const existingTask = {
      id: taskId,
      title: "Planning",
      externalTitle: "Planning",
      timeMapIds: [],
      scheduleStatus: "unscheduled"
    };
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-description-backfill",
          calendarId: "cal-4",
          title: "Planning",
          description: "Google notes added later",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-4": { treatAsTasks: true } }
      },
      tasks: [existingTask]
    });

    assert.strictEqual(tasksToSave.length, 1);
    assert.strictEqual(tasksToSave[0].notes, "<p>Google notes added later</p>");
    assert.strictEqual(tasksToSave[0].externalDescription, "<p>Google notes added later</p>");
  });

  it("does not recreate trimmed imported tasks that were remembered as completed", () => {
    const start = new Date("2026-01-13T10:00:00Z");
    const end = new Date("2026-01-13T11:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-4", "evt-remembered");
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-remembered",
          calendarId: "cal-4",
          title: "Done elsewhere",
          link: "",
          start,
          end
        }
      ],
      settings: {
        completedGoogleCalendarTasks: {
          [taskId]: "2026-01-13T11:30:00.000Z"
        },
        googleCalendarTaskSettings: { "cal-4": { treatAsTasks: true } }
      },
      tasks: [],
      now: new Date("2026-01-14T12:00:00Z")
    });

    assert.strictEqual(tasksToSave.length, 0);
  });

  it("does not recreate trimmed imported tasks that were remembered as deleted", () => {
    const start = new Date("2026-01-13T10:00:00Z");
    const end = new Date("2026-01-13T11:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-4", "evt-deleted");
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-deleted",
          calendarId: "cal-4",
          title: "Deleted elsewhere",
          link: "",
          start,
          end
        }
      ],
      settings: {
        deletedGoogleCalendarTasks: {
          [taskId]: "2026-01-13T11:30:00.000Z"
        },
        googleCalendarTaskSettings: { "cal-4": { treatAsTasks: true } }
      },
      tasks: [],
      now: new Date("2026-01-14T12:00:00Z")
    });

    assert.strictEqual(tasksToSave.length, 0);
  });

  it("reapplies remembered completion to an existing imported task", () => {
    const start = new Date("2026-01-13T10:00:00Z");
    const end = new Date("2026-01-13T11:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-4", "evt-existing");
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-existing",
          calendarId: "cal-4",
          title: "Done elsewhere",
          link: "",
          start,
          end
        }
      ],
      settings: {
        completedGoogleCalendarTasks: {
          [taskId]: "2026-01-13T11:30:00.000Z"
        },
        googleCalendarTaskSettings: { "cal-4": { treatAsTasks: true } }
      },
      tasks: [
        {
          id: taskId,
          title: "Done elsewhere",
          externalTitle: "Done elsewhere",
          completed: false,
          completedAt: null,
          scheduleStatus: "unscheduled",
          timeMapIds: []
        }
      ],
      now: new Date("2026-01-14T12:00:00Z")
    });

    assert.strictEqual(tasksToSave.length, 1);
    assert.strictEqual(tasksToSave[0].completed, true);
    assert.strictEqual(tasksToSave[0].completedAt, "2026-01-13T11:30:00.000Z");
    assert.strictEqual(tasksToSave[0].scheduleStatus, TASK_STATUS_COMPLETED);
  });

  it("updates tasks when time map defaults change", () => {
    const start = new Date("2026-01-14T07:00:00Z");
    const end = new Date("2026-01-14T08:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-5", "evt-6");
    const existingTask = {
      id: taskId,
      title: "Old",
      timeMapIds: [],
      scheduleStatus: "unscheduled"
    };
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-6",
          calendarId: "cal-5",
          title: "Old",
          link: "",
          start,
          end
        }
      ],
      settings: {
        defaultTimeMapId: "tm-default",
        googleCalendarTaskSettings: { "cal-5": { treatAsTasks: true } }
      },
      tasks: [existingTask]
    });
    assert.strictEqual(tasksToSave.length, 1);
    assert.deepStrictEqual(tasksToSave[0].timeMapIds, ["tm-default"]);
  });

  it("updates tasks when time map ids are missing", () => {
    const start = new Date("2026-01-15T09:00:00Z");
    const end = new Date("2026-01-15T10:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-6", "evt-7");
    const existingTask = {
      id: taskId,
      title: "Missing maps",
      timeMapIds: null,
      scheduleStatus: "unscheduled"
    };
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-7",
          calendarId: "cal-6",
          title: "Missing maps",
          link: "",
          start,
          end
        }
      ],
      settings: {
        defaultTimeMapId: "tm-default",
        googleCalendarTaskSettings: { "cal-6": { treatAsTasks: true } }
      },
      tasks: [existingTask]
    });
    assert.strictEqual(tasksToSave.length, 1);
    assert.deepStrictEqual(tasksToSave[0].timeMapIds, ["tm-default"]);
  });

  it("skips saving when an imported task is unchanged", () => {
    const start = new Date("2026-01-16T09:00:00Z");
    const end = new Date("2026-01-16T10:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-7", "evt-unchanged");
    const existingTask = {
      id: taskId,
      title: "Stable",
      externalTitle: "Stable",
      durationMin: null,
      minBlockMin: null,
      priority: 3,
      deadline: null,
      startFrom: null,
      link: "",
      createdAt: "2026-01-16T08:00:00.000Z",
      section: "section-work-default",
      subsection: "",
      timeMapIds: [],
      scheduleStatus: "unscheduled"
    };
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-unchanged",
          calendarId: "cal-7",
          title: "Stable",
          createdAt: "2026-01-16T08:00:00.000Z",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-7": { treatAsTasks: true } }
      },
      tasks: [existingTask]
    });
    assert.strictEqual(tasksToSave.length, 0);
  });

  it("skips saving when missing time map ids normalize to the same empty list", () => {
    const start = new Date("2026-01-17T09:00:00Z");
    const end = new Date("2026-01-17T10:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-8", "evt-empty-maps");
    const existingTask = {
      id: taskId,
      title: "Stable missing maps",
      externalTitle: "Stable missing maps",
      durationMin: null,
      minBlockMin: null,
      priority: 3,
      deadline: null,
      startFrom: null,
      link: "",
      createdAt: "2026-01-17T08:00:00.000Z",
      section: "section-work-default",
      subsection: "",
      timeMapIds: null,
      scheduleStatus: "unscheduled"
    };
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-empty-maps",
          calendarId: "cal-8",
          title: "Stable missing maps",
          createdAt: "2026-01-17T08:00:00.000Z",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-8": { treatAsTasks: true } }
      },
      tasks: [existingTask]
    });
    assert.strictEqual(tasksToSave.length, 0);
  });

  it("preserves user title overrides for calendar tasks", () => {
    const start = new Date("2026-01-16T09:00:00Z");
    const end = new Date("2026-01-16T10:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-7", "evt-8");
    const existingTask = {
      id: taskId,
      title: "My override",
      externalTitle: "Original title",
      timeMapIds: ["tm-default"],
      scheduleStatus: "unscheduled"
    };
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-8",
          calendarId: "cal-7",
          title: "External updated",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-7": { treatAsTasks: true } }
      },
      tasks: [existingTask]
    });
    assert.strictEqual(tasksToSave.length, 1);
    assert.strictEqual(tasksToSave[0].title, "My override");
    assert.strictEqual(tasksToSave[0].externalTitle, "External updated");
  });

  it("preserves user-edited fields when refreshing imported calendar tasks", () => {
    const start = new Date("2026-01-16T09:00:00Z");
    const end = new Date("2026-01-16T10:00:00Z");
    const taskId = buildGoogleCalendarTaskId("cal-7", "evt-linked");
    const availabilityRules = [{ days: [1, 2], startTime: "09:00", endTime: "11:00" }];
    const timeMapOverrides = {
      "tm-default": { rules: [{ day: 1, startTime: "10:00", endTime: "12:00" }] }
    };
    const repeat = { type: "weekly", interval: 1, days: [1] };
    const existingTask = {
      id: taskId,
      title: "Linked task",
      externalTitle: "Linked task",
      externalDescription: "<p>Previous Google notes</p>",
      link: "https://example.com/task-details",
      notes: "<p>Keep these notes</p>",
      deadline: "2026-01-20T08:00:00.000Z",
      startFrom: "2026-01-19T08:00:00.000Z",
      availabilityRules,
      timeMapOverrides,
      repeat,
      repeatAnchor: "2026-01-19T08:00:00.000Z",
      streakEnabled: true,
      timeMapIds: ["tm-default"],
      scheduleStatus: "unscheduled"
    };
    const { tasksToSave } = buildCalendarTaskUpdates({
      events: [
        {
          id: "evt-linked",
          calendarId: "cal-7",
          title: "Linked task updated",
          description: "Latest Google notes",
          link: "",
          start,
          end
        }
      ],
      settings: {
        googleCalendarTaskSettings: { "cal-7": { treatAsTasks: true } }
      },
      tasks: [existingTask]
    });
    assert.strictEqual(tasksToSave.length, 1);
    assert.strictEqual(tasksToSave[0].link, "https://example.com/task-details");
    assert.strictEqual(tasksToSave[0].notes, "<p>Keep these notes</p>");
    assert.strictEqual(tasksToSave[0].externalDescription, "<p>Latest Google notes</p>");
    assert.strictEqual(tasksToSave[0].deadline, "2026-01-20T08:00:00.000Z");
    assert.strictEqual(tasksToSave[0].startFrom, "2026-01-19T08:00:00.000Z");
    assert.deepStrictEqual(tasksToSave[0].availabilityRules, availabilityRules);
    assert.deepStrictEqual(tasksToSave[0].timeMapOverrides, timeMapOverrides);
    assert.deepStrictEqual(tasksToSave[0].repeat, repeat);
    assert.strictEqual(tasksToSave[0].repeatAnchor, "2026-01-19T08:00:00.000Z");
    assert.strictEqual(tasksToSave[0].streakEnabled, true);
    assert.deepStrictEqual(tasksToSave[0].timeMapIds, ["tm-default"]);
    assert.strictEqual(tasksToSave[0].externalTitle, "Linked task updated");
  });
});
