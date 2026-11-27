import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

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

  it("routes reminder modal, dismiss, and clear actions", async () => {
    const { handleReminderAction, hasReminderAction } = await import(
      "../src/ui/tasks/task-list-reminder-actions.js?accept-feedback=3"
    );
    const calls = [];
    const event = { clientX: 10 };

    assert.strictEqual(hasReminderAction({}), false);
    await handleReminderAction(
      { remindTaskId: "task-open" },
      {
        event,
        openTaskReminderModalFn: (taskId, options) => calls.push(["open", taskId, options])
      }
    );
    await handleReminderAction(
      { dismissReminderTaskId: "task-dismiss", dismissReminderSource: "deadline" },
      {
        dismissOverdueTaskRemindersFn: async (taskId, options) =>
          calls.push(["dismiss", taskId, options])
      }
    );
    await handleReminderAction(
      { clearRemindersTaskId: "task-clear" },
      {
        clearTaskRemindersFn: async (taskId) => calls.push(["clear", taskId])
      }
    );

    assert.deepStrictEqual(calls, [
      ["open", "task-open", { event }],
      ["dismiss", "task-dismiss", { source: "deadline" }],
      ["clear", "task-clear"]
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
