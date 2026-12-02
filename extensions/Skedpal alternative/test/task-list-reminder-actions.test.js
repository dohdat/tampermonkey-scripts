import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { REMINDER_CADENCE_REPEAT, TASK_DATED_REMINDER_SOURCE, TASK_DEADLINE_NOTIFICATION_SOURCE } from "../src/constants.js";

const originalDocument = global.document;

class FakeButton {
  constructor() {
    this.attributes = {};
    this.disabled = false;
    this._classes = new Set();
    this.classList = {
      add: (name) => this._classes.add(name),
      remove: (name) => this._classes.delete(name),
      toggle: (name, force) => {
        if (force) {
          this._classes.add(name);
        } else {
          this._classes.delete(name);
        }
      },
      contains: (name) => this._classes.has(name)
    };
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
}

function installDomStub() {
  global.document = {
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null
  };
}

describe("task list reminder actions", () => {
  beforeEach(() => {
    installDomStub();
  });

  afterEach(() => {
    global.document = originalDocument;
  });

  it("adds accepted feedback to the reminder button while accepting", async () => {
    const { handleReminderAction, hasReminderAction } = await import(
      "../src/ui/tasks/task-list-reminder-actions.js?accept-feedback=1"
    );
    const button = new FakeButton();
    const calls = [];

    assert.strictEqual(hasReminderAction({ acceptReminderTaskId: "task-1" }), true);
    await handleReminderAction(
      { acceptReminderTaskId: "task-1", acceptReminderId: "r1" },
      {
        triggerElement: button,
        acceptTaskReminderFn: async (...args) => {
          calls.push(args);
          return true;
        }
      }
    );

    assert.deepStrictEqual(calls, [["task-1", "r1"]]);
    assert.strictEqual(button.classList.contains("task-reminder-accept-btn--accepted"), true);
    assert.strictEqual(button.disabled, true);
    assert.strictEqual(button.attributes["aria-label"], "Accepted reminder");
    assert.strictEqual(button.attributes["data-skedpal-tooltip"], "Accepted");
  });

  it("resets accepted feedback when no reminder was accepted", async () => {
    const { handleReminderAction } = await import(
      "../src/ui/tasks/task-list-reminder-actions.js?accept-feedback=2"
    );
    const button = new FakeButton();

    await handleReminderAction(
      { acceptReminderTaskId: "task-1", acceptReminderId: "missing" },
      {
        triggerElement: button,
        acceptTaskReminderFn: async () => false
      }
    );

    assert.strictEqual(button.classList.contains("task-reminder-accept-btn--accepted"), false);
    assert.strictEqual(button.disabled, false);
    assert.strictEqual(button.attributes["aria-label"], "Accept reminder");
    assert.strictEqual(button.attributes["data-skedpal-tooltip"], "Accept reminder");
  });

  it("routes dismiss and clear actions and preserves deadline notifications from the quick menu", async () => {
    const { handleReminderAction, hasReminderAction } = await import(
      "../src/ui/tasks/task-list-reminder-actions.js?accept-feedback=3"
    );
    const calls = [];

    assert.strictEqual(hasReminderAction({}), false);
    await handleReminderAction(
      { dismissReminderTaskId: "task-dismiss", dismissReminderSource: "deadline" },
      {
        dismissOverdueTaskRemindersFn: async (taskId, options) =>
          calls.push(["dismiss", taskId, options])
      }
    );
    await handleReminderAction(
      { clearRemindersTaskId: "task-clear", preserveDeadlineReminders: true },
      {
        clearTaskRemindersFn: async (taskId, options) => calls.push(["clear", taskId, options])
      }
    );

    assert.deepStrictEqual(calls, [
      ["dismiss", "task-dismiss", { source: "deadline" }],
      ["clear", "task-clear", { preserveDeadlineReminders: true }]
    ]);
  });

  it("closes the menu and saves a quick reminder preset immediately", async () => {
    const { handleReminderAction, hasReminderAction } = await import("../src/ui/tasks/task-list-reminder-actions.js");
    const action = { addTaskReminderId: "task-1", reminderOffsetDays: "0" };
    const calls = [];
    assert.strictEqual(hasReminderAction(action), true);
    await handleReminderAction(action, {
      closeTaskActionMenusFn: () => calls.push("closed"),
      addQuickTaskReminderFn: async (...args) => calls.push(args)
    });
    assert.deepStrictEqual(calls, ["closed", ["task-1", { offsetDays: "0" }]]);
  });

  it("saves one-time dates and starts repeating reminders after the selected interval", async () => {
    const { addQuickTaskReminder } = await import("../src/ui/tasks/task-quick-reminder.js");
    const { buildReminderLabel } = await import("../src/ui/tasks/task-reminder-preview.js");
    const { resolveReminderOnDismiss } = await import("../src/ui/tasks/task-reminders-helpers.js");
    const task = {
      id: "task-1",
      reminders: [{ id: "repeating", days: 1, cadence: REMINDER_CADENCE_REPEAT, source: TASK_DATED_REMINDER_SOURCE, remindAt: "2026-12-02T17:00:00.000Z" }]
    };
    const messages = [];
    let reloads = 0;
    const options = {
      now: new Date("2026-12-01T16:00:00.000Z"),
      updateTaskRemindersFn: async (id, update) => {
        assert.strictEqual(id, task.id);
        const updated = update(task);
        if (updated) {task.reminders = updated;}
        return Boolean(updated);
      },
      reloadTasksFn: async () => {reloads += 1;},
      showNotificationBannerFn: (message) => messages.push(message)
    };
    const date = "2026-12-03T18:45:00.000Z";
    assert.strictEqual(await addQuickTaskReminder(task.id, { offsetDays: "0" }, options), true);
    assert.strictEqual(await addQuickTaskReminder(task.id, { offsetDays: "1" }, options), true);
    assert.strictEqual(await addQuickTaskReminder(task.id, { offsetDays: "1" }, options), false);
    assert.strictEqual(await addQuickTaskReminder(task.id, { date, message: "  Ask for the invoice  " }, options), true);
    assert.strictEqual(await addQuickTaskReminder(task.id, { date, message: "Ask for the invoice" }, options), false);
    assert.strictEqual(await addQuickTaskReminder(task.id, { repeatDays: 3, message: "Check for a reply" }, options), true);
    assert.strictEqual(await addQuickTaskReminder(task.id, { repeatDays: 3, message: "Check for a reply" }, options), false);
    assert.strictEqual(await addQuickTaskReminder(task.id, { repeatDays: 1 }, options), false);
    assert.strictEqual(await addQuickTaskReminder(task.id, { date: "2026-11-30" }, options), false);
    assert.strictEqual(await addQuickTaskReminder(task.id, { repeatDays: 0.5 }, options), false);
    assert.strictEqual(await addQuickTaskReminder(task.id, { offsetDays: "bad" }, options), false);
    assert.strictEqual(await addQuickTaskReminder("", { offsetDays: "1" }, options), false);
    assert.strictEqual(reloads, 4);
    assert.deepStrictEqual(task.reminders.map((entry) => entry.remindAt), [
      "2026-12-02T17:00:00.000Z", "2026-12-01T17:00:00.000Z", "2026-12-02T16:00:00.000Z", date, "2026-12-04T16:00:00.000Z"
    ]);
    const [oneTime, recurring] = task.reminders.slice(-2);
    assert.ok(task.reminders.slice(0, -2).every((entry) => !Object.hasOwn(entry, "message")));
    assert.strictEqual(oneTime.source, TASK_DATED_REMINDER_SOURCE);
    assert.strictEqual(oneTime.message, "Ask for the invoice");
    assert.match(buildReminderLabel(oneTime), /^On .+ at /);
    assert.strictEqual(recurring.cadence, REMINDER_CADENCE_REPEAT);
    assert.strictEqual(recurring.days, 3);
    const nextReminder = resolveReminderOnDismiss(recurring, new Date(recurring.remindAt));
    assert.strictEqual(nextReminder.remindAt, "2026-12-07T16:00:00.000Z");
    assert.strictEqual(nextReminder.message, "Check for a reply");
    assert.deepStrictEqual(messages.slice(0, 4), [
      "One-time reminder added", "One-time reminder added", "One-time reminder added", "Repeating reminder added"
    ]);
    assert.deepStrictEqual(messages.slice(-3), [
      "Choose a reminder date and time in the future", "Choose a valid repeat interval", "Choose a reminder date and time in the future"
    ]);
  });

  it("deletes only the selected active reminder and updates the task list", async () => {
    const { handleReminderAction, hasReminderAction, parseTaskReminderAction } = await import("../src/ui/tasks/task-list-reminder-actions.js");
    const { deleteQuickTaskReminder } = await import("../src/ui/tasks/task-quick-reminder.js");
    const remindAt = "2026-12-03T18:45:00.000Z";
    const other = { id: "keep", days: 3, remindAt };
    const deadline = { id: "deadline", days: 1, remindAt, source: TASK_DEADLINE_NOTIFICATION_SOURCE };
    const removed = { id: "remove", days: 1, remindAt };
    const task = { id: "task", title: "Pick up supplies", reminders: [other, removed, deadline] };
    const events = [];
    let undo;
    const deleteOptions = {
      updateTaskRemindersFn: async (taskId, update) => {
        assert.strictEqual(taskId, task.id);
        const result = update(task);
        if (result) {task.reminders = result;}
        return Boolean(result);
      },
      reloadTasksFn: async () => events.push("reloaded"),
      showUndoBannerFn: (message, handler, options) => {
        events.push(message);
        undo = handler;
        assert.strictEqual(options.activityMessage, 'Deleted a reminder for "Pick up supplies".');
        assert.deepStrictEqual(options.activityUndoAction.reminders, [removed]);
      }
    };
    const action = parseTaskReminderAction({ deleteTaskReminder: task.id, deleteTaskReminderId: "remove" });
    assert.strictEqual(hasReminderAction(action), true);
    await handleReminderAction(action, {
      closeTaskActionMenusFn: () => events.push("closed"),
      deleteQuickTaskReminderFn: (taskId, reminderId) => deleteQuickTaskReminder(taskId, reminderId, deleteOptions)
    });
    assert.strictEqual(await deleteQuickTaskReminder(task.id, "remove", deleteOptions), false);
    assert.strictEqual(await deleteQuickTaskReminder(task.id, deadline.id, deleteOptions), false);
    assert.deepStrictEqual(task.reminders, [other, deadline]);
    assert.deepStrictEqual(events, ["reloaded", "Reminder deleted"]);
    task.title = "Pick up paint";
    const newer = { id: "newer", days: 2, remindAt };
    task.reminders.push(newer);
    assert.strictEqual(await undo(), true);
    assert.strictEqual(await undo(), true);
    assert.strictEqual(task.title, "Pick up paint");
    assert.deepStrictEqual(task.reminders, [other, deadline, newer, removed]);
  });

  it("edits saved reminder ids in place and only reschedules when their timing changes", async () => {
    const { editQuickTaskReminder } = await import("../src/ui/tasks/task-quick-reminder.js");
    const date = "2026-12-01T14:00:29.053Z";
    const deadline = { id: "due", days: 1, remindAt: date, source: TASK_DEADLINE_NOTIFICATION_SOURCE };
    const once = { id: "once", days: 1, remindAt: date, createdAt: "2026-11-30T14:00:29.053Z", message: "Old" };
    const repeat = { id: "repeat", days: 2, cadence: REMINDER_CADENCE_REPEAT, remindAt: date, lastRemindedAt: once.createdAt };
    const task = { id: "task", reminders: [deadline, once, repeat] };
    const messages = [];
    let reloads = 0;
    const options = {
      now: new Date("2026-12-01T16:00:00.000Z"),
      updateTaskRemindersFn: async (id, build) => {
        assert.strictEqual(id, task.id);
        const updates = build(task);
        if (updates) {task.reminders = updates;}
        return Boolean(updates);
      },
      reloadTasksFn: async () => {reloads += 1;},
      showNotificationBannerFn: (message) => messages.push(message)
    };
    const edit = (entry, selection) => editQuickTaskReminder(task.id, entry.id, selection, options);
    assert.strictEqual(await edit(once, { date, message: "  Updated  " }), true);
    assert.deepStrictEqual(task.reminders[1], { ...once, message: "Updated" });
    assert.strictEqual(await edit(once, { date, message: "Updated" }), false);
    assert.strictEqual(await edit(repeat, { repeatDays: 2, message: "Check in" }), true);
    assert.deepStrictEqual(task.reminders[2], { ...repeat, message: "Check in" });
    assert.strictEqual(await edit(repeat, { repeatDays: 3 }), true);
    assert.strictEqual(task.reminders[2].remindAt, "2026-12-04T16:00:00.000Z");
    assert.strictEqual(Object.hasOwn(task.reminders[2], "message"), false);
    assert.strictEqual(task.reminders[2].lastRemindedAt, repeat.lastRemindedAt);
    assert.strictEqual(await edit(once, { repeatDays: 1 }), true);
    assert.strictEqual(task.reminders[1].cadence, REMINDER_CADENCE_REPEAT);
    assert.strictEqual(task.reminders[1].createdAt, once.createdAt);
    assert.strictEqual(await edit(once, { date: "2026-12-05T16:00:00.000Z" }), true);
    assert.strictEqual(task.reminders[1].source, TASK_DATED_REMINDER_SOURCE);
    assert.strictEqual(task.reminders[1].remindAt, "2026-12-05T16:00:00.000Z");
    assert.strictEqual(await edit(once, { date: "2026-11-30" }), false);
    assert.strictEqual(await edit(deadline, { date }), false);
    assert.deepStrictEqual(task.reminders.map((entry) => entry.id), ["due", "once", "repeat"]);
    assert.strictEqual(task.reminders[0], deadline);
    assert.strictEqual(reloads, 5);
    assert.deepStrictEqual(messages.slice(-2), [
      "Choose a reminder date and time in the future", "This reminder is no longer active"
    ]);
  });

  it("resets accepted feedback when accepting throws", async () => {
    const { handleReminderAction } = await import(
      "../src/ui/tasks/task-list-reminder-actions.js?accept-feedback=4"
    );
    const button = new FakeButton();
    const error = new Error("save failed");

    await assert.rejects(
      () => handleReminderAction(
        { acceptReminderTaskId: "task-1", acceptReminderId: "r1" },
        {
          triggerElement: button,
          acceptTaskReminderFn: async () => {
            throw error;
          }
        }
      ),
      error
    );

    assert.strictEqual(button.classList.contains("task-reminder-accept-btn--accepted"), false);
    assert.strictEqual(button.disabled, false);
    assert.strictEqual(button.attributes["aria-label"], "Accept reminder");
  });
});
