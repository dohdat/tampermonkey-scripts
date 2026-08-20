import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

const originalDocument = global.document;
const originalWindow = global.window;

function createElementStub() {
  return {
    dataset: {},
    style: {},
    classList: {
      add: () => {},
      remove: () => {},
      toggle: () => {}
    },
    appendChild: () => {},
    setAttribute: () => {}
  };
}

describe("task calendar actions", () => {
  beforeEach(() => {
    global.document = {
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener: () => {},
      removeEventListener: () => {},
      createElement: createElementStub
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      location: { href: "https://example.com/" },
      history: {
        pushState: () => {},
        replaceState: () => {}
      }
    };
  });

  afterEach(() => {
    global.document = originalDocument;
    global.window = originalWindow;
  });

  it("resolves a clicked repeat occurrence from the scheduled instance metadata", async () => {
    const { resolveRequestedCalendarTarget } =
      await import("../src/ui/tasks/task-calendar-actions.js");
    const clickedStart = new Date(2026, 7, 18, 19, 30, 0).toISOString();
    const earlierStart = new Date(2026, 7, 18, 7, 30, 0).toISOString();

    const target = resolveRequestedCalendarTarget(
      {
        id: "repeat-task",
        scheduledInstances: [
          { start: earlierStart, occurrenceId: "repeat-task-2026-08-18-morning" },
          { start: clickedStart, occurrenceId: "repeat-task-2026-08-18-evening" }
        ]
      },
      {
        scheduledStart: clickedStart,
        occurrenceId: "repeat-task-2026-08-18-evening"
      }
    );

    assert.strictEqual(target.anchorDate.toISOString(), clickedStart);
    assert.strictEqual(target.occurrenceId, "repeat-task-2026-08-18-evening");
    assert.strictEqual(target.dateKey, "2026-08-18");
    assert.strictEqual(target.hasScheduledMatch, true);
  });
});
