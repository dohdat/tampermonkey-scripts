import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.listeners = new Map();
    this.type = "";
    this.value = "";
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    this.children = this.children.filter((entry) => entry !== child);
    child.parentNode = null;
    return child;
  }

  remove() {
    this.parentNode?.removeChild?.(this);
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (!name.startsWith("data-")) {return;}
    const key = name
      .slice(5)
      .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    this.dataset[key] = String(value);
  }

  addEventListener(type, handler) {
    const handlers = this.listeners.get(type) || new Set();
    handlers.add(handler);
    this.listeners.set(type, handlers);
  }

  removeEventListener(type, handler) {
    this.listeners.get(type)?.delete(handler);
  }

  dispatch(type) {
    [...(this.listeners.get(type) || [])].forEach((handler) => handler());
  }
}

function installDomStubs() {
  const body = new FakeElement("body");
  global.document = {
    body,
    getElementById: () => null,
    querySelectorAll: () => [],
    createElement: (tag) => new FakeElement(tag)
  };
  return { body };
}

installDomStubs();

const {
  handleTaskMenuDatePickerAction,
  promptForTaskMenuDate
} = await import("../src/ui/tasks/task-menu-date-picker.js");

describe("task menu date picker prompt", () => {
  beforeEach(() => {
    installDomStubs();
  });

  it("opens a hidden date input and resolves the selected value", async () => {
    let openedInput = null;
    const prompt = promptForTaskMenuDate("2026-05-01T07:00:00.000Z", {
      ariaLabel: "Pick task due date",
      testId: "task-menu-due-date-input",
      className: "task-menu-due-date-input sr-only",
      openDatePickerForInputFn: (input) => {
        openedInput = input;
        return true;
      }
    });

    assert.strictEqual(openedInput?.value, "2026-05-01T07:00:00.000Z");
    assert.strictEqual(openedInput.dataset.datePicker, "true");
    assert.strictEqual(openedInput.dataset.datePickerHours, "true");
    assert.strictEqual(openedInput.dataset.datePickerTimeEnabled, "false");
    assert.strictEqual(openedInput.dataset.datePickerManual, "true");
    assert.strictEqual(openedInput.attributes["aria-label"], "Pick task due date");
    assert.strictEqual(openedInput.attributes["data-test-skedpal"], "task-menu-due-date-input");
    assert.strictEqual(document.body.children.includes(openedInput), true);

    openedInput.value = "2026-05-08";
    openedInput.dispatch("change");

    assert.strictEqual(await prompt, "2026-05-08");
    assert.strictEqual(document.body.children.includes(openedInput), false);
    assert.strictEqual(openedInput.listeners.get("change")?.size, 0);
    assert.strictEqual(openedInput.listeners.get("date-picker-close")?.size, 0);
  });

  it("resolves null and cleans up when the picker closes or cannot open", async () => {
    let closeInput = null;
    const closePrompt = promptForTaskMenuDate("", {
      openDatePickerForInputFn: (input) => {
        closeInput = input;
        return true;
      }
    });
    closeInput.dispatch("date-picker-close");

    assert.strictEqual(await closePrompt, null);
    assert.strictEqual(document.body.children.includes(closeInput), false);

    const unavailablePrompt = promptForTaskMenuDate("", {
      openDatePickerForInputFn: () => false
    });

    assert.strictEqual(await unavailablePrompt, null);
    assert.strictEqual(document.body.children.length, 0);
  });

  it("settles the previous prompt when a second picker opens", async () => {
    const openedInputs = [];
    const firstPrompt = promptForTaskMenuDate("2026-05-01", {
      openDatePickerForInputFn: (input) => {
        openedInputs.push(input);
        return true;
      }
    });
    const secondPrompt = promptForTaskMenuDate("2026-05-02", {
      openDatePickerForInputFn: (input) => {
        openedInputs.push(input);
        return true;
      }
    });

    assert.strictEqual(await firstPrompt, null);
    assert.strictEqual(document.body.children.includes(openedInputs[0]), false);

    openedInputs[1].value = "2026-05-09";
    openedInputs[1].dispatch("change");

    assert.strictEqual(await secondPrompt, "2026-05-09");
  });

  it("supports parent-node removal when the hidden input has no remove helper", async () => {
    let openedInput = null;
    const prompt = promptForTaskMenuDate("", {
      openDatePickerForInputFn: (input) => {
        openedInput = input;
        openedInput.remove = undefined;
        return true;
      }
    });

    openedInput.value = "2026-05-11";
    openedInput.dispatch("change");

    assert.strictEqual(await prompt, "2026-05-11");
    assert.strictEqual(document.body.children.includes(openedInput), false);
  });

  it("handles start-from and due picker menu actions", async () => {
    const task = {
      id: "task-date-picker",
      startFrom: "2026-05-01T07:00:00.000Z",
      deadline: "2026-05-10T07:00:00.000Z"
    };
    const applied = [];
    let closedCount = 0;
    let openedInput = null;

    const startPrompt = promptForTaskMenuDateAction({
      openTaskStartFromPickerId: task.id
    });
    openedInput.value = "2026-05-03";
    openedInput.dispatch("change");

    assert.strictEqual(await startPrompt, true);
    assert.strictEqual(closedCount, 1);
    assert.deepStrictEqual(applied, [["start", task.id, "2026-05-03"]]);

    const duePrompt = promptForTaskMenuDateAction({
      openTaskDeadlinePickerId: task.id
    });
    openedInput.value = "2026-05-12";
    openedInput.dispatch("change");

    assert.strictEqual(await duePrompt, true);
    assert.strictEqual(closedCount, 2);
    assert.deepStrictEqual(applied[1], ["due", task.id, "2026-05-12"]);
    assert.strictEqual(
      await promptForTaskMenuDateAction({ openTaskStartFromPickerId: "missing-task" }),
      false
    );
    assert.strictEqual(await promptForTaskMenuDateAction({}), false);

    function promptForTaskMenuDateAction(action) {
      return handleTaskMenuDatePickerAction(action, {
        tasks: [task],
        closeTaskActionMenusFn: () => {
          closedCount += 1;
        },
        applyStartFromUpdateFn: async (taskId, value) => {
          applied.push(["start", taskId, value]);
        },
        applyDeadlineUpdateFn: async (taskId, value) => {
          applied.push(["due", taskId, value]);
        },
        openDatePickerForInputFn: (input) => {
          openedInput = input;
          return true;
        }
      });
    }
  });

  it("passes the schedule and optional message from the shared reminder picker", async () => {
    const task = { id: "task-reminder" };
    const actions = [];
    let input;
    const prompt = handleTaskMenuDatePickerAction({ openTaskReminderPickerId: task.id }, {
      tasks: [task],
      closeTaskActionMenusFn: () => actions.push("closed"),
      applyReminderDateFn: (...args) => actions.push(args),
      openDatePickerForInputFn: (element) => {
        input = element;
        return true;
      }
    });
    assert.strictEqual(input.dataset.datePickerTimeEnabled, "true");
    assert.strictEqual(input.dataset.datePickerReminder, "true");
    assert.strictEqual(input.attributes["data-test-skedpal"], "task-menu-reminder-date-input");
    assert.match(input.value, /\d{4}-\d{2}-\d{2} \d{1,2}:\d{2} (AM|PM)/);
    input.value = "2027-02-01 3:30 PM";
    input.dataset.datePickerReminderRepeatDays = "5";
    input.dataset.datePickerReminderMessage = "Check for a reply";
    input.dispatch("change");
    assert.strictEqual(await prompt, true);
    assert.deepStrictEqual(actions, ["closed", [task.id, { repeatDays: 5, message: "Check for a reply" }]]);

    const oneTimePrompt = handleTaskMenuDatePickerAction({ openTaskReminderPickerId: task.id }, {
      tasks: [task],
      applyReminderDateFn: (...args) => actions.push(args),
      openDatePickerForInputFn: (element) => {
        input = element;
        return true;
      }
    });
    input.value = "2027-02-01 3:30 PM";
    input.dataset.datePickerReminderMessage = "Ask for the invoice";
    input.dispatch("change");
    assert.strictEqual(await oneTimePrompt, true);
    assert.deepStrictEqual(actions.at(-1), [task.id, {
      date: "2027-02-01 3:30 PM", message: "Ask for the invoice"
    }]);
  });

  it("prefills the saved reminder and sends an edit for its id", async () => {
    const [once, repeat] = [
      { id: "once", remindAt: "2027-02-01T09:12:35.123Z", message: "Existing message" },
      { id: "repeat", remindAt: "2027-02-03T09:12:35.123Z", cadence: "repeat", days: 3 }
    ];
    const task = { id: "edit-task", reminders: [once, repeat] };
    const edits = [];
    let input;
    const options = {
      tasks: [task],
      applyReminderDateFn: () => assert.fail("An edit added a new reminder"),
      applyReminderEditFn: (...args) => edits.push(args),
      openDatePickerForInputFn: (element) => {
        input = element;
        return true;
      }
    };
    const open = (id) => handleTaskMenuDatePickerAction({
      openTaskReminderPickerId: task.id, editTaskReminderId: id
    }, options);
    const editDate = open(once.id);
    assert.strictEqual(input.dataset.datePickerReminderInitialMessage, once.message);
    assert.strictEqual(input.dataset.datePickerReminderEditAt, once.remindAt);
    input.dataset.datePickerReminderMessage = "Updated message";
    input.dispatch("change");
    assert.strictEqual(await editDate, true);
    assert.deepStrictEqual(edits, [[task.id, once.id, { date: once.remindAt, message: "Updated message" }]]);

    const editRepeat = open(repeat.id);
    assert.strictEqual(input.dataset.datePickerReminderInitialRepeatDays, "3");
    input.dispatch("date-picker-close");
    assert.strictEqual(await editRepeat, true);
    assert.strictEqual(edits.length, 1);
    assert.strictEqual(await open("missing"), false);
  });

  it("seeds the saved repeat interval and message in Edit reminder", async () => {
    const { syncDatePickerReminderRepeatField } = await import("../src/ui/date-picker-custom-options.js");
    const repeat = { checked: false };
    const nodes = {
      reminderRepeatField: { querySelector: (selector) => selector === 'input[value="repeat"]' ? repeat : null },
      reminderInterval: { value: "1", defaultValue: "1" },
      reminderMessageField: { hidden: true },
      reminderMessageToggle: { checked: false },
      reminderMessage: { value: "" },
      reminderPreview: { textContent: "" },
      title: { textContent: "" }
    };
    syncDatePickerReminderRepeatField(nodes, { dataset: {
      datePickerReminder: "true",
      datePickerReminderEditAt: "2027-02-03T09:12:35.123Z",
      datePickerReminderInitialRepeatDays: "3",
      datePickerReminderInitialMessage: "Check replies"
    } });
    assert.strictEqual(nodes.title.textContent, "Edit reminder");
    assert.strictEqual(repeat.checked, true);
    assert.strictEqual(nodes.reminderInterval.value, "3");
    assert.match(nodes.reminderPreview.textContent, /^Next reminder · /);
    assert.strictEqual(nodes.reminderMessageToggle.checked, true);
    assert.strictEqual(nodes.reminderMessage.value, "Check replies");
  });

  it("starts in one-time mode and only reads the interval while repeating is selected", async () => {
    const { syncDatePickerReminderRepeatField, captureDatePickerReminderOptions } = await import("../src/ui/date-picker-custom-options.js");
    const interval = { value: "5", defaultValue: "1", reportValidity() {return this.value !== "0";} };
    const oneTime = { checked: false };
    const repeating = { checked: false };
    const field = {
      hidden: false,
      querySelector(selector) {
        if (selector === 'input[value="once"]') {return oneTime;}
        return repeating.checked ? repeating : null;
      }
    };
    const title = {};
    const applyBtn = {};
    const messageField = { hidden: false };
    const messageToggle = { checked: true };
    const messageInput = { value: "A previous draft" };
    const nodes = {
      reminderRepeatField: field,
      reminderInterval: interval,
      reminderMessageField: messageField,
      reminderMessageToggle: messageToggle,
      reminderMessage: messageInput,
      title,
      applyBtn
    };
    const due = { dataset: {} };
    const reminder = { dataset: { datePickerReminder: "true" } };

    syncDatePickerReminderRepeatField(nodes, due);
    assert.strictEqual(field.hidden, true);
    assert.strictEqual(messageField.hidden, true);
    assert.strictEqual(title.textContent, "Choose a date");
    assert.strictEqual(applyBtn.textContent, "Apply");
    assert.strictEqual(captureDatePickerReminderOptions(nodes, due), true);
    assert.deepStrictEqual(due.dataset, {});

    syncDatePickerReminderRepeatField(nodes, reminder);
    assert.strictEqual(field.hidden, false);
    assert.strictEqual(messageField.hidden, false);
    assert.strictEqual(messageToggle.checked, false);
    assert.strictEqual(messageInput.value, "");
    assert.strictEqual(oneTime.checked, true);
    assert.strictEqual(interval.value, "1");
    assert.strictEqual(title.textContent, "Add reminder");
    assert.strictEqual(applyBtn.textContent, "Save reminder");
    messageToggle.checked = true;
    messageInput.value = "  Follow up\nBring the notes  ";
    assert.strictEqual(captureDatePickerReminderOptions(nodes, reminder), true);
    assert.strictEqual(reminder.dataset.datePickerReminderRepeatDays, undefined);
    assert.strictEqual(reminder.dataset.datePickerReminderMessage, "Follow up\nBring the notes");

    repeating.checked = true;
    interval.value = "0";
    assert.strictEqual(captureDatePickerReminderOptions(nodes, reminder), false);
    interval.value = "3";
    assert.strictEqual(captureDatePickerReminderOptions(nodes, reminder), true);
    assert.strictEqual(reminder.dataset.datePickerReminderRepeatDays, "3");
    assert.strictEqual(reminder.dataset.datePickerReminderMessage, "Follow up\nBring the notes");
    repeating.checked = false;
    messageToggle.checked = false;
    assert.strictEqual(captureDatePickerReminderOptions(nodes, reminder), true);
    assert.strictEqual(reminder.dataset.datePickerReminderRepeatDays, undefined);
    assert.strictEqual(reminder.dataset.datePickerReminderMessage, undefined);
  });

  it("keeps the one-time height and refreshes the repeat preview until teardown", async () => {
    const { bindDatePickerReminderControls } = await import("../src/ui/date-picker-custom-options.js");
    const { DATE_PICKER_ONE_TIME_HEIGHT_PROPERTY } = await import("../src/constants.js");
    const panel = {};
    const properties = new Map();
    let resized;
    let disconnected = false;
    class ResizeObserver {
      constructor(callback) {resized = callback;}
      observe(element, options) {
        assert.strictEqual(element, panel);
        assert.strictEqual(options.box, "border-box");
      }
      disconnect() {disconnected = true;}
    }
    const field = { hidden: false, repeating: false, querySelector() {return this.repeating;} };
    const modal = {
      ownerDocument: { defaultView: { ResizeObserver } },
      querySelector: () => panel,
      style: {
        setProperty: (key, value) => properties.set(key, value),
        removeProperty: (key) => properties.delete(key)
      }
    };
    const interval = new FakeElement("input");
    const preview = {};
    const cleanup = bindDatePickerReminderControls({
      modal, reminderRepeatField: field, reminderInterval: interval, reminderPreview: preview
    });
    resized([{ borderBoxSize: [{ blockSize: 580.5 }] }]);
    assert.strictEqual(properties.get(DATE_PICKER_ONE_TIME_HEIGHT_PROPERTY), "580.5px");
    field.repeating = true;
    resized([{ borderBoxSize: [{ blockSize: 209 }] }]);
    assert.strictEqual(properties.get(DATE_PICKER_ONE_TIME_HEIGHT_PROPERTY), "580.5px");
    interval.value = "1";
    interval.dispatch("input");
    assert.strictEqual(preview.textContent, "First reminder after 1 day");
    interval.value = "3";
    interval.dispatch("input");
    assert.strictEqual(preview.textContent, "First reminder after 3 days");
    interval.value = "";
    interval.dispatch("input");
    assert.strictEqual(preview.textContent, "");
    cleanup();
    assert.strictEqual(interval.listeners.get("input").size, 0);
    assert.strictEqual(disconnected, true);
    assert.strictEqual(properties.has(DATE_PICKER_ONE_TIME_HEIGHT_PROPERTY), false);
  });
});
