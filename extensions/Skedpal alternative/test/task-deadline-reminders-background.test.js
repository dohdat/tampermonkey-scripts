import assert from "assert";
import { describe, it } from "mocha";

import {
  TASK_DEADLINE_REMINDER_ALARM_NAME,
  TASK_REMINDERS_DUE_MESSAGE
} from "../src/core/constants.js";
import {
  createTaskReminderAlarmHandler,
  getDueTaskReminders,
  getNextTaskReminder,
  handleTaskReminderUpdatedMessage,
  showTaskReminderNotification,
  syncTaskReminderAlarm
} from "../src/background/task-deadline-reminders.js";
import {
  TASK_DATED_REMINDER_SOURCE,
  TASK_DEADLINE_NOTIFICATION_SOURCE
} from "../src/constants.js";
import {
  registerTaskRemindersDueListener,
  syncTaskRemindersFromBackground
} from "../src/ui/tasks/task-deadline-reminder-sync.js";

function buildTask(overrides = {}) {
  return {
    id: "task-1",
    title: "File taxes",
    completed: false,
    deadline: "2026-05-10T00:00:00.000Z",
    reminders: [],
    ...overrides
  };
}

function buildDeadlineReminder(overrides = {}) {
  return {
    id: "deadline-1",
    source: TASK_DEADLINE_NOTIFICATION_SOURCE,
    remindAt: "2026-05-09T00:00:00.000Z",
    deadline: "2026-05-10T00:00:00.000Z",
    dismissedAt: "",
    lastRemindedAt: "",
    ...overrides
  };
}

describe("task background reminders", () => {
  const originalChrome = globalThis.chrome;

  afterEach(() => {
    globalThis.chrome = originalChrome;
  });

  it("selects due deadline notifications and skips dismissed or already delivered entries", () => {
    const tasks = [
      buildTask({
        reminders: [
          buildDeadlineReminder(),
          buildDeadlineReminder({ id: "future", remindAt: "2026-05-09T02:00:00.000Z" }),
          buildDeadlineReminder({ id: "done", dismissedAt: "2026-05-08T00:00:00.000Z" }),
          buildDeadlineReminder({ id: "shown", lastRemindedAt: "2026-05-08T00:00:00.000Z" })
        ]
      }),
      buildTask({ id: "completed", completed: true, reminders: [buildDeadlineReminder()] })
    ];

    const due = getDueTaskReminders(tasks, Date.parse("2026-05-09T00:30:00.000Z"));

    assert.deepStrictEqual(due.map((entry) => entry.reminderKey), ["deadline-1"]);
    assert.strictEqual(getNextTaskReminder(tasks).reminderKey, "deadline-1");
  });

  it("falls back when task or reminder metadata is missing", () => {
    const due = getDueTaskReminders([
      null,
      buildTask({
        id: "",
        title: "",
        reminders: [buildDeadlineReminder({ id: "", deadline: "" })]
      })
    ], Date.parse("2026-05-09T00:30:00.000Z"));

    assert.strictEqual(due.length, 1);
    assert.strictEqual(due[0].taskId, "");
    assert.strictEqual(due[0].taskTitle, "Untitled task");
    assert.strictEqual(due[0].reminderKey, "2026-05-09T00:00:00.000Z:");
    assert.strictEqual(due[0].deadline, "2026-05-10T00:00:00.000Z");
  });

  it("schedules the next task deadline alarm at the reminder time", async () => {
    let createdAlarm = null;
    const result = await syncTaskReminderAlarm({
      tasks: [
        buildTask({
          reminders: [buildDeadlineReminder({ remindAt: "2026-05-09T12:00:00.000Z" })]
        })
      ],
      nowMs: Date.parse("2026-05-09T08:00:00.000Z"),
      createAlarmFn: (name, info) => {
        createdAlarm = { name, info };
      }
    });

    assert.strictEqual(result.scheduled, true);
    assert.strictEqual(createdAlarm.name, TASK_DEADLINE_REMINDER_ALARM_NAME);
    assert.strictEqual(createdAlarm.info.when, Date.parse("2026-05-09T12:00:00.000Z"));
  });

  it("clears the task deadline alarm when no reminders are pending", async () => {
    let clearedAlarm = null;
    const result = await syncTaskReminderAlarm({
      tasks: [],
      clearAlarmFn: (name) => {
        clearedAlarm = name;
      }
    });

    assert.deepStrictEqual(result, { scheduled: false, reason: "no-reminders" });
    assert.strictEqual(clearedAlarm, TASK_DEADLINE_REMINDER_ALARM_NAME);
  });

  it("reports unavailable alarms without throwing", async () => {
    globalThis.chrome = {};
    const result = await syncTaskReminderAlarm({
      tasks: [buildTask({ reminders: [buildDeadlineReminder()] })],
      nowMs: Date.parse("2026-05-09T08:00:00.000Z")
    });

    assert.strictEqual(result.scheduled, false);
    assert.strictEqual(result.reason, "alarms-unavailable");
    assert.strictEqual(result.reminder.reminderKey, "deadline-1");
  });

  it("clamps overdue deadline alarms to an immediate wakeup", async () => {
    let createdAlarm = null;
    await syncTaskReminderAlarm({
      tasks: [buildTask({ reminders: [buildDeadlineReminder()] })],
      nowMs: Date.parse("2026-05-09T08:00:00.000Z"),
      createAlarmFn: (_name, info) => {
        createdAlarm = info;
      }
    });

    assert.strictEqual(createdAlarm.when, Date.parse("2026-05-09T08:00:01.000Z"));
  });

  it("creates a Chrome notification for the task deadline", async () => {
    const notifications = [];
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `chrome-extension://id/${path}`
      },
      notifications: {
        create(id, payload) {
          notifications.push({ id, payload });
        }
      }
    };

    const shown = await showTaskReminderNotification({
      taskId: "task-1",
      reminderKey: "deadline-1",
      taskTitle: "File taxes",
      isDeadline: true,
      deadline: "2026-05-10T00:00:00.000Z"
    });

    assert.strictEqual(shown, true);
    assert.strictEqual(notifications.length, 1);
    assert.strictEqual(notifications[0].payload.title, "Task due soon");
    assert.ok(notifications[0].payload.message.includes("Complete \"File taxes\" by"));
    assert.strictEqual(notifications[0].payload.iconUrl, "chrome-extension://id/icons/icon128.png");
  });

  it("handles missing notification APIs and invalid deadline labels", async () => {
    assert.strictEqual(await showTaskReminderNotification(null), false);
    globalThis.chrome = {
      notifications: {
        create(_id, payload) {
          globalThis.__taskDeadlinePayload = payload;
        }
      }
    };

    assert.strictEqual(await showTaskReminderNotification({
      taskId: "task-1",
      reminderKey: "deadline-1",
      taskTitle: "",
      isDeadline: true,
      deadline: "bad"
    }), true);
    assert.strictEqual(
      globalThis.__taskDeadlinePayload.message,
      "Complete \"Untitled task\" by the deadline."
    );
    delete globalThis.__taskDeadlinePayload;
  });

  it("marks fired reminders as delivered and schedules the next reminder", async () => {
    const saved = [];
    const shown = [];
    let nextAlarm = null;
    let task = buildTask({
      reminders: [
        buildDeadlineReminder(),
        buildDeadlineReminder({ id: "later", remindAt: "2026-05-10T00:00:00.000Z" })
      ]
    });
    const handler = createTaskReminderAlarmHandler({
      nowMs: Date.parse("2026-05-09T08:00:00.000Z"),
      getAllTasksFn: async () => [task],
      updateTasksRemindersFn: async (ids, buildReminders) => {
        assert.deepStrictEqual(ids, [task.id]);
        task = { ...task, reminders: buildReminders(task) };
        saved.push(task);
      },
      showNotification: (reminder) => {
        shown.push(reminder.reminderKey);
      },
      createAlarmFn: (_name, info) => {
        nextAlarm = info;
      }
    });

    await handler({ name: TASK_DEADLINE_REMINDER_ALARM_NAME });

    assert.deepStrictEqual(shown, ["deadline-1"]);
    assert.strictEqual(saved.length, 1);
    assert.strictEqual(
      saved[0].reminders[0].lastRemindedAt,
      "2026-05-09T08:00:00.000Z"
    );
    assert.strictEqual(nextAlarm.when, Date.parse("2026-05-10T00:00:00.000Z"));
  });

  it("delivers custom reminders once per scheduled time and signals the open app", async () => {
    const remindAt = "2026-05-09T10:38:00.000Z";
    const oneTime = { id: "custom", source: TASK_DATED_REMINDER_SOURCE, remindAt };
    const repeating = { id: "repeat", cadence: "repeat", remindAt, message: "Call the accountant" };
    let task = buildTask({ reminders: [oneTime, repeating] });
    const messages = [];
    const desktop = [];
    const alarms = [];
    globalThis.chrome = {
      runtime: { sendMessage: (message, callback) => { messages.push(message); callback(); } },
      notifications: { create: (id, payload) => desktop.push({ id, ...payload }) }
    };
    const getAllTasksFn = async () => [task];
    const createAlarmFn = (_name, info) => alarms.push(info.when);
    await syncTaskReminderAlarm({ getAllTasksFn, createAlarmFn, nowMs: Date.parse(remindAt) - 60_000 });
    assert.deepStrictEqual(alarms, [Date.parse(remindAt)]);

    const options = {
      getAllTasksFn,
      createAlarmFn,
      updateTasksRemindersFn: async (_ids, buildReminders) => {
        task = { ...task, reminders: buildReminders(task) };
      }
    };
    const alarm = { name: TASK_DEADLINE_REMINDER_ALARM_NAME };
    const handler = createTaskReminderAlarmHandler({ ...options, nowMs: Date.parse(remindAt) });
    await Promise.all([handler(alarm), handler(alarm)]);
    assert.deepStrictEqual(messages, [{ type: TASK_REMINDERS_DUE_MESSAGE }]);
    assert.deepStrictEqual(desktop.map(({ title, message }) => [title, message]), [
      ["Task reminder", "File taxes"],
      ["Task reminder", "File taxes — Call the accountant"]
    ]);
    assert.deepStrictEqual(task.reminders, [oneTime, repeating].map((entry) => ({ ...entry, lastNotifiedFor: remindAt })));

    const nextRepeat = "2026-05-10T10:38:00.000Z";
    task.reminders[1].remindAt = nextRepeat;
    await createTaskReminderAlarmHandler({ ...options, nowMs: Date.parse(nextRepeat) })(alarm);
    assert.strictEqual(desktop.length, 3);
    assert.strictEqual(task.reminders[1].lastNotifiedFor, nextRepeat);
  });

  it("refreshes the app on a due reminder message and removes the listener on cleanup", () => {
    const listeners = new Set();
    let refreshes = 0;
    globalThis.chrome = { runtime: { onMessage: {
      addListener: (listener) => listeners.add(listener),
      removeListener: (listener) => listeners.delete(listener)
    } } };
    const cleanup = registerTaskRemindersDueListener(() => { refreshes += 1; });
    listeners.forEach((listener) => listener({ type: "other" }));
    assert.strictEqual(refreshes, 0);
    listeners.forEach((listener) => listener({ type: TASK_REMINDERS_DUE_MESSAGE }));
    assert.strictEqual(refreshes, 1);
    cleanup();
    assert.strictEqual(listeners.size, 0);
  });

  it("ignores unrelated alarms and reschedules when no deadline reminder is due", async () => {
    let getCalls = 0;
    let nextAlarm = null;
    const handler = createTaskReminderAlarmHandler({
      nowMs: Date.parse("2026-05-09T08:00:00.000Z"),
      getAllTasksFn: async () => {
        getCalls += 1;
        return [
          buildTask({
            reminders: [buildDeadlineReminder({ remindAt: "2026-05-10T00:00:00.000Z" })]
          })
        ];
      },
      createAlarmFn: (_name, info) => {
        nextAlarm = info;
      }
    });

    handler({ name: "other" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.strictEqual(getCalls, 0);

    handler({ name: TASK_DEADLINE_REMINDER_ALARM_NAME });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.strictEqual(getCalls, 1);
    assert.strictEqual(nextAlarm.when, Date.parse("2026-05-10T00:00:00.000Z"));
  });

  it("responds to deadline reminder sync messages", async () => {
    let clearedAlarm = null;
    globalThis.chrome = {
      alarms: {
        clear(name) {
          clearedAlarm = name;
        }
      }
    };

    const response = await new Promise((resolve) => {
      const returned = handleTaskReminderUpdatedMessage({}, resolve, { tasks: [] });
      assert.strictEqual(returned, true);
    });

    assert.strictEqual(response.ok, true);
    assert.strictEqual(response.scheduled, false);
    assert.strictEqual(clearedAlarm, TASK_DEADLINE_REMINDER_ALARM_NAME);
  });

  it("reports sync message failures and logs alarm failures", async () => {
    const originalWarn = console.warn;
    const warnings = [];
    console.warn = (...args) => warnings.push(args);
    try {
      const response = await new Promise((resolve) => {
        handleTaskReminderUpdatedMessage({}, resolve, {
          getAllTasksFn: async () => {
            throw new Error("db failed");
          }
        });
      });
      assert.deepStrictEqual(response, { ok: false, error: "db failed" });

      const handler = createTaskReminderAlarmHandler({
        getAllTasksFn: async () => {
          throw new Error("alarm failed");
        }
      });
      handler({ name: TASK_DEADLINE_REMINDER_ALARM_NAME });
      await new Promise((resolve) => setTimeout(resolve, 20));
      assert.strictEqual(warnings.length, 1);
      assert.strictEqual(warnings[0][0], "Failed to show task reminder.");
    } finally {
      console.warn = originalWarn;
    }
  });

  it("asks the background worker to resync after task saves", () => {
    const messages = [];
    globalThis.chrome = {
      runtime: {
        sendMessage(message, callback) {
          messages.push(message);
          callback();
        },
        lastError: null
      }
    };

    assert.strictEqual(syncTaskRemindersFromBackground(), true);
    assert.deepStrictEqual(messages, [{ type: "task-deadline-reminders-updated" }]);

    globalThis.chrome = {};
    assert.strictEqual(syncTaskRemindersFromBackground(), false);

    globalThis.chrome = {
      runtime: {
        sendMessage() {
          throw new Error("closed");
        }
      }
    };
    assert.strictEqual(syncTaskRemindersFromBackground(), false);
  });
});
