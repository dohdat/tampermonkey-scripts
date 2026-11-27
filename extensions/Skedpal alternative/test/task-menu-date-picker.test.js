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
});
