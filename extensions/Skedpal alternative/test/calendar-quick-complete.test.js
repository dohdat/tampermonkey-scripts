import "fake-indexeddb/auto";
import assert from "assert";
import { describe, it, beforeEach } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.classList = {
      add: () => {},
      remove: () => {},
      contains: () => false
    };
    this.textContent = "";
    this.disabled = false;
    this.onclick = null;
  }
}

const elements = new Map();

function installDomStubs() {
  const handlers = {};
  global.document = {
    querySelectorAll: () => [],
    getElementById: (id) => {
      if (!elements.has(id)) {
        elements.set(id, new FakeElement());
      }
      return elements.get(id);
    }
  };
  const historyStub =
    global.history ||
    {
      replaceState: () => {},
      pushState: () => {}
    };
  global.window = {
    _handlers: handlers,
    location: { href: "https://example.com/app" },
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
    removeEventListener: (type) => {
      delete handlers[type];
    },
    dispatchEvent: (event) => {
      const handler = handlers[event.type];
      if (handler) {
        handler(event);
      }
      return true;
    },
    setTimeout: global.setTimeout,
    clearTimeout: global.clearTimeout,
    history: historyStub
  };
  global.history = historyStub;
  global.Event = class {
    constructor(type) {
      this.type = type;
    }
  };
  global.CustomEvent = class {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };
}

function clearDb(dbName) {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

installDomStubs();

const { DB_NAME, TASK_STATUS_COMPLETED } = await import("../src/constants.js");
const { TASK_COMPLETE_FEEDBACK_HOLD_MS } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const { completeScheduledTask } = await import("../src/ui/calendar.js");
const { getScheduledEvents } = await import("../src/ui/calendar-helpers.js");
const { getAllTasks, getSettings, saveTask } = await import("../src/data/db.js");
const { hydrateNotificationActivities } = await import("../src/ui/notification-activity.js");
const { showUndoBanner, undoNotificationActivity } = await import("../src/ui/notifications.js");
const { handleRepeatOccurrenceCompleteAction } = await import("../src/ui/tasks/repeat-occurrence-actions.js");
const { updateTaskNotesDraft } = await import("../src/ui/tasks/task-detail-updates.js");

describe("calendar quick complete", () => {
  beforeEach(async () => {
    await clearDb(DB_NAME);
    installDomStubs();
    state.tasksCache = [];
  });

  it("reloads partial checklist progress from storage after an unfinished repeat rolls forward", async () => {
    const taskId = "checklist-rollover";
    const buildInstance = (day) => ({
      occurrenceId: `${taskId}-2026-01-${day}`,
      start: new Date(2026, 0, day, 12).toISOString(),
      end: new Date(2026, 0, day, 13).toISOString()
    });
    const yesterday = buildInstance(6);
    const task = {
      id: taskId,
      title: "Cleaning",
      notes: "[ ] Tubs\n[ ] Upstairs\n[ ] Downstairs",
      scheduleStatus: "scheduled",
      scheduledInstances: [yesterday],
      repeat: { type: "custom", unit: "day", dayMode: "completion" }
    };
    state.tasksCache = [task];
    const partialNotes = "[ ] Tubs\n[x] Upstairs\n[x] Downstairs";
    await updateTaskNotesDraft(task, partialNotes, {
      occurrence: yesterday,
      shouldDeferTitleUpdates: () => true
    });

    const savedTask = (await getAllTasks()).find(({ id }) => id === taskId);
    await saveTask({ ...savedTask, scheduledInstances: [buildInstance(7)] });
    const rolledTask = (await getAllTasks()).find(({ id }) => id === taskId);
    assert.strictEqual(getScheduledEvents([rolledTask])[0]?.notes, partialNotes);
  });

  it("checks the selected repeat occurrence before dispatching completion", async () => {
    const start = new Date(2026, 0, 6, 12, 0, 0);
    const end = new Date(2026, 0, 6, 13, 0, 0);
    const occurrenceId = "task-repeat-2026-01-06";
    const task = {
      id: "task-repeat",
      notes: "[ ] Pack",
      repeat: { type: "custom", unit: "week" },
      checklistNotesByOccurrence: { [occurrenceId]: "[x] Pack" }
    };
    state.tasksCache = [task];
    const completed = [];
    function trackCompletion(event) { completed.push(event.detail); }
    window.addEventListener("skedpal:repeat-occurrence-complete", trackCompletion);

    await completeScheduledTask({ taskId: task.id, start, end, occurrenceId: "other-occurrence" });
    await completeScheduledTask({ taskId: task.id, start, end, occurrenceId });

    window.removeEventListener("skedpal:repeat-occurrence-complete", trackCompletion);
    assert.deepStrictEqual(completed.map((event) => event.occurrenceId), [occurrenceId]);
  });

  it("saves and completes a TimeMap checklist without changing the base task notes", async () => {
    const instance = {
      start: new Date(2026, 0, 6, 12),
      end: new Date(2026, 0, 6, 13),
      occurrenceId: "time-map-checklist-2026-01-06",
      timeMapId: "custom"
    };
    const task = {
      id: "time-map-checklist",
      title: "Prep",
      notes: "[x] Done in base checklist\n[ ] Default item",
      repeat: { type: "custom", unit: "week" },
      scheduleStatus: "scheduled",
      scheduledInstances: [instance],
      timeMapOverrides: {
        custom: { rules: [{ day: 2, startTime: "11:00", endTime: "14:00", notesOverride: "[-] Custom item" }] }
      }
    };
    const event = { ...instance, taskId: task.id };
    state.tasksCache = [task];
    const completed = [];
    function trackCompletion({ detail }) { completed.push(detail); }
    window.addEventListener("skedpal:repeat-occurrence-complete", trackCompletion);
    try {
      assert.strictEqual(getScheduledEvents([task])[0]?.checklistNotes, "[ ] Custom item");
      await completeScheduledTask(event);
      assert.deepStrictEqual(completed, []);
      await updateTaskNotesDraft(task, "[-] Custom item", { occurrence: event, shouldDeferTitleUpdates: () => true });
      const [saved] = await getAllTasks();
      assert.strictEqual(saved.notes, "[x] Done in base checklist\n[ ] Default item");
      assert.strictEqual(getScheduledEvents([saved])[0]?.checklistNotes, "[-] Custom item");
      state.tasksCache = [saved];
      await completeScheduledTask(event);
      assert.deepStrictEqual(completed.map(({ scheduledOccurrence }) => scheduledOccurrence), [event]);
      await handleRepeatOccurrenceCompleteAction({
        ...completed[0],
        tasksCache: state.tasksCache,
        saveTask,
        loadTasks: async () => {},
        closeRepeatCompleteModal: () => {},
        showUndoBanner: () => {}
      });
      const [completedTask] = await getAllTasks();
      assert.strictEqual(completedTask.completedOccurrences.length, 1);
      assert.strictEqual(completedTask.notes, saved.notes);
      assert.deepStrictEqual(completedTask.timeMapNotesByOccurrence, saved.timeMapNotesByOccurrence);
    } finally {
      window.removeEventListener("skedpal:repeat-occurrence-complete", trackCompletion);
    }
  });

  it("completes a scheduled task subtree and emits updates", async () => {
    let tasksUpdated = false;
    const handleTasksUpdated = () => {
      tasksUpdated = true;
    };
    window.addEventListener("skedpal:tasks-updated", handleTasksUpdated);
    const start = new Date("2026-01-06T12:00:00.000Z");
    const end = new Date("2026-01-06T13:00:00.000Z");
    const root = {
      id: "task-root",
      title: "Root task",
      scheduleStatus: "scheduled",
      completed: false,
      scheduledInstances: [{ start: start.toISOString(), end: end.toISOString() }]
    };
    const child = {
      id: "task-child",
      title: "Child task",
      subtaskParentId: "task-root",
      scheduleStatus: "scheduled",
      completed: false,
      scheduledInstances: [{ start: start.toISOString(), end: end.toISOString() }]
    };
    state.tasksCache = [root, child];

    await completeScheduledTask({ taskId: "task-root", start, end });

    const saved = await getAllTasks();
    const savedRoot = saved.find((t) => t.id === "task-root");
    const savedChild = saved.find((t) => t.id === "task-child");
    assert.strictEqual(savedRoot.completed, true);
    assert.strictEqual(savedRoot.scheduleStatus, TASK_STATUS_COMPLETED);
    assert.strictEqual(savedChild.completed, true);
    assert.strictEqual(savedChild.scheduleStatus, TASK_STATUS_COMPLETED);
    assert.strictEqual(tasksUpdated, true);
    window.removeEventListener("skedpal:tasks-updated", handleTasksUpdated);
  });

  it("undoes a hydrated completion by task ID while preserving later title edits", async () => {
    const start = new Date("2026-01-06T12:00:00.000Z");
    const end = new Date("2026-01-06T13:00:00.000Z");
    const task = { id: "activity-calendar-complete", title: "Test", completed: false, scheduleStatus: "scheduled" };
    const namesake = { ...task, id: "activity-calendar-namesake", completed: true };
    state.tasksCache = [task, namesake];
    state.settingsCache = await getSettings();
    state.notificationActivityItems = [];
    await saveTask(namesake);

    await completeScheduledTask({ taskId: task.id, start, end });
    await state.pendingSettingsSave;
    const saved = (await getAllTasks()).find(({ id }) => id === task.id);
    await saveTask({ ...saved, title: "Edited after completion" });

    hydrateNotificationActivities(await getSettings());
    const [activity] = state.notificationActivityItems;
    assert.strictEqual(activity.message, 'Completed "Test".');
    assert.strictEqual(await undoNotificationActivity(activity.id), true);
    const tasks = new Map((await getAllTasks()).map((entry) => [entry.id, entry]));
    assert.deepStrictEqual(tasks.get(task.id), { ...task, title: "Edited after completion" });
    assert.deepStrictEqual(tasks.get(namesake.id), namesake);
    hydrateNotificationActivities(await getSettings());
    assert.strictEqual(state.notificationActivityItems[0].undoHandler, null);
  });

  it("undoes an older repeat completion without removing a later occurrence", async () => {
    const task = { id: "activity-repeat-undo", title: "Prep", repeat: { type: "daily" }, notes: "[x] Pack" };
    const firstDate = "2026-01-06T12:00:00.000Z";
    const secondDate = "2026-01-07T12:00:00.000Z";
    state.settingsCache = await getSettings();
    state.notificationActivityItems = [];

    await handleRepeatOccurrenceCompleteAction({
      taskId: task.id,
      occurrenceIso: firstDate,
      tasksCache: [task],
      saveTask,
      loadTasks: async () => {},
      closeRepeatCompleteModal: () => {},
      showUndoBanner,
      now: firstDate
    });
    await state.pendingSettingsSave;
    const saved = (await getAllTasks()).find(({ id }) => id === task.id);
    const laterCompletion = { occurrenceDate: secondDate, completedAt: secondDate };
    await saveTask({ ...saved, completedOccurrences: [...saved.completedOccurrences, laterCompletion], notes: "Updated notes" });

    hydrateNotificationActivities(await getSettings());
    const [activity] = state.notificationActivityItems;
    assert.strictEqual(activity.message, 'Added completion for "Prep".');
    assert.strictEqual(await undoNotificationActivity(activity.id), true);
    const restored = (await getAllTasks()).find(({ id }) => id === task.id);
    assert.deepStrictEqual(restored.completedOccurrences, [laterCompletion]);
    assert.strictEqual(restored.notes, "Updated notes");
  });

  it("returns early when no matching task exists", async () => {
    const before = await getAllTasks();
    await completeScheduledTask({
      taskId: "missing-task",
      start: new Date("2026-01-06T12:00:00.000Z"),
      end: new Date("2026-01-06T13:00:00.000Z")
    });
    const after = await getAllTasks();
    assert.strictEqual(after.length, before.length);
  });

  it("does not complete a scheduled task with unchecked checklist items", async () => {
    const start = new Date("2026-01-06T12:00:00.000Z");
    const end = new Date("2026-01-06T13:00:00.000Z");
    state.tasksCache = [{
      id: "task-incomplete-checklist",
      title: "Finish report",
      notes: "[ ] Gather data",
      completed: false,
      scheduledInstances: [{ start: start.toISOString(), end: end.toISOString() }]
    }];

    await completeScheduledTask({ taskId: "task-incomplete-checklist", start, end });

    assert.strictEqual((await getAllTasks()).length, 0);
    assert.strictEqual(state.tasksCache[0].completed, false);
  });

  it("holds calendar completion updates until visual feedback can play", async () => {
    const originalSetTimeout = globalThis.setTimeout;
    let capturedCallback = null;
    let capturedDelay = null;
    let tasksUpdated = false;
    const handleTasksUpdated = () => {
      tasksUpdated = true;
    };
    globalThis.setTimeout = (callback, delay) => {
      capturedCallback = callback;
      capturedDelay = delay;
      return 1;
    };
    window.addEventListener("skedpal:tasks-updated", handleTasksUpdated);
    const start = new Date("2026-01-06T12:00:00.000Z");
    const end = new Date("2026-01-06T13:00:00.000Z");
    state.tasksCache = [
      {
        id: "task-feedback",
        title: "Feedback task",
        scheduleStatus: "scheduled",
        completed: false,
        scheduledInstances: [{ start: start.toISOString(), end: end.toISOString() }]
      }
    ];

    try {
      const pending = completeScheduledTask(
        { taskId: "task-feedback", start, end },
        { completeBtn: new FakeElement("button") }
      );
      await Promise.resolve();

      assert.strictEqual(capturedDelay, TASK_COMPLETE_FEEDBACK_HOLD_MS);
      assert.ok(typeof capturedCallback === "function");
      assert.deepStrictEqual(await getAllTasks(), []);
      assert.strictEqual(tasksUpdated, false);

      capturedCallback();
      await pending;

      const saved = await getAllTasks();
      assert.strictEqual(saved[0].completed, true);
      assert.strictEqual(tasksUpdated, true);
    } finally {
      globalThis.setTimeout = originalSetTimeout;
      window.removeEventListener("skedpal:tasks-updated", handleTasksUpdated);
    }
  });

  it("skips repeat completion when the start time is invalid", async () => {
    const repeatTask = {
      id: "task-repeat-invalid",
      title: "Repeating",
      scheduleStatus: "scheduled",
      repeat: { type: "daily" },
      scheduledInstances: []
    };
    state.tasksCache = [repeatTask];

    const before = await getAllTasks();
    await completeScheduledTask({
      taskId: "task-repeat-invalid",
      start: "not-a-date",
      end: "not-a-date"
    });

    const saved = await getAllTasks();
    assert.strictEqual(saved.length, before.length);
  });

  it("dispatches repeat occurrence completion for repeating tasks", async () => {
    let repeatEvent = null;
    const handleRepeatComplete = (event) => {
      repeatEvent = event;
    };
    window.addEventListener("skedpal:repeat-occurrence-complete", handleRepeatComplete);
    const start = new Date("2026-01-07T09:00:00.000Z");
    const end = new Date("2026-01-07T10:00:00.000Z");
    const repeatTask = {
      id: "task-repeat",
      title: "Repeating",
      scheduleStatus: "scheduled",
      repeat: { type: "daily" },
      scheduledInstances: [{ start: start.toISOString(), end: end.toISOString() }]
    };
    state.tasksCache = [repeatTask];

    await completeScheduledTask({ taskId: "task-repeat", start, end });

    assert.ok(repeatEvent);
    assert.strictEqual(repeatEvent.detail.taskId, "task-repeat");
    assert.strictEqual(typeof repeatEvent.detail.occurrenceIso, "string");
    window.removeEventListener("skedpal:repeat-occurrence-complete", handleRepeatComplete);
  });

  it("keeps a one-off task open with only the unscheduled duration remaining", async () => {
    const start = new Date("2026-01-07T09:00:00.000Z");
    const end = new Date("2026-01-07T09:30:00.000Z");
    state.tasksCache = [{
      id: "task-partial",
      title: "Long task",
      durationMin: 60,
      minBlockMin: 30,
      scheduleStatus: "scheduled",
      completed: false,
      scheduledInstances: [{ start: start.toISOString(), end: end.toISOString() }]
    }];

    await completeScheduledTask({ taskId: "task-partial", start, end });

    const [saved] = await getAllTasks();
    assert.strictEqual(saved.completed, false);
    assert.strictEqual(saved.remainingDurationMin, 30);
    assert.deepStrictEqual(saved.scheduledInstances, []);
    assert.strictEqual(saved.scheduleStatus, "unscheduled");
  });

  it("dispatches the selected calendar day for completion-based daily repeats", async () => {
    let repeatEvent = null;
    const handleRepeatComplete = (event) => {
      repeatEvent = event;
    };
    window.addEventListener("skedpal:repeat-occurrence-complete", handleRepeatComplete);
    const start = new Date("2026-05-25T09:00:00.000Z");
    const end = new Date("2026-05-25T09:30:00.000Z");
    const completedAt = new Date("2026-05-23T16:56:00.000Z");
    const expected = new Date(start);
    expected.setHours(23, 59, 59, 999);
    state.tasksCache = [
      {
        id: "task-completion-repeat",
        title: "Completion repeat",
        scheduleStatus: "scheduled",
        repeat: { type: "custom", unit: "day", interval: 2, dayMode: "completion" },
        scheduledInstances: [{ start: start.toISOString(), end: end.toISOString() }]
      }
    ];

    await completeScheduledTask(
      { taskId: "task-completion-repeat", start, end },
      { now: completedAt }
    );

    assert.ok(repeatEvent);
    assert.strictEqual(repeatEvent.detail.taskId, "task-completion-repeat");
    assert.strictEqual(repeatEvent.detail.occurrenceIso, expected.toISOString());
    window.removeEventListener("skedpal:repeat-occurrence-complete", handleRepeatComplete);
  });
});
