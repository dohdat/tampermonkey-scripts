import assert from "assert";
import { beforeEach, describe, it } from "mocha";

global.document = {
  getElementById: () => null,
  querySelectorAll: () => []
};

const { state } = await import("../src/ui/state/page-state.js");
const { completeCalendarEventModalTask } = await import("../src/ui/calendar-event-modal-complete.js");

describe("calendar event modal completion", () => {
  let dispatchedEvents = null;

  beforeEach(() => {
    dispatchedEvents = [];
    global.window = {
      dispatchEvent: (event) => {
        dispatchedEvents.push(event);
        return true;
      }
    };
    global.CustomEvent = class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail || null;
      }
    };
    state.tasksCache = [];
  });

  it("uses the current cached occurrence checklist when the modal task is stale", async () => {
    const start = new Date(2026, 0, 6, 20, 30, 0);
    const repeat = { type: "custom", unit: "day", interval: 1, dayMode: "completion" };
    const activeTask = {
      id: "task-repeat",
      repeat,
      notes: "[ ] Breast milk",
      checklistNotesByOccurrence: { "2026-01-06": "[ ] Breast milk" }
    };
    state.tasksCache = [{
      ...activeTask,
      notes: "[x] Breast milk",
      checklistNotesByOccurrence: { "2026-01-06": "[x] Breast milk" }
    }];
    const notifications = [];

    await completeCalendarEventModalTask({
      activeTask,
      activeEventMeta: { start },
      closeModal: () => {},
      notify: (message) => notifications.push(message)
    });

    assert.deepStrictEqual(notifications, []);
    assert.strictEqual(dispatchedEvents[0]?.type, "skedpal:repeat-occurrence-complete");
    assert.strictEqual(dispatchedEvents[0]?.detail.taskId, "task-repeat");
  });
});
