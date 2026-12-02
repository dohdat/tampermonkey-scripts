import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { REMINDER_CADENCE_REPEAT, TASK_DATED_REMINDER_SOURCE } from "../src/constants.js";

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
