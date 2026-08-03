import "fake-indexeddb/auto.js";
import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

const originalChrome = globalThis.chrome;

const { DB_NAME, SUBSECTION_HOLD_UNTIL_RELEASE } = await import("../src/constants.js");
const { getAllTasks, saveTask } = await import("../src/data/db.js");
const { state } = await import("../src/ui/state/page-state.js");
const { clearSchedulesForActiveHolds } = await import("../src/ui/tasks/scheduling-hold-clear.js");

function clearDb() {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

describe("scheduling hold schedule clearing", () => {
  beforeEach(async () => {
    await clearDb();
    state.tasksCache = [];
    state.settingsCache = {
      sections: [],
      subsections: {}
    };
    globalThis.chrome = undefined;
  });

  afterEach(async () => {
    globalThis.chrome = originalChrome;
    await clearDb();
  });

  it("clears persisted schedules for tasks in active held subsections", async () => {
    const messages = [];
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (message, callback) => {
          messages.push(message);
          callback({ ok: true });
        }
      }
    };
    const heldTask = {
      id: "held-subsection-task",
      title: "Held subsection task",
      section: "section-a",
      subsection: "sub-a",
      completed: false,
      scheduleStatus: "scheduled",
      scheduledStart: "2026-05-02T16:00:00.000Z",
      scheduledEnd: "2026-05-02T17:00:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [
        { start: "2026-05-02T16:00:00.000Z", end: "2026-05-02T17:00:00.000Z" }
      ]
    };
    const otherTask = {
      id: "other-subsection-task",
      title: "Other subsection task",
      section: "section-a",
      subsection: "sub-b",
      completed: false,
      scheduleStatus: "scheduled",
      scheduledStart: "2026-05-03T16:00:00.000Z",
      scheduledEnd: "2026-05-03T17:00:00.000Z",
      scheduledTimeMapId: "tm-1",
      scheduledInstances: [
        { start: "2026-05-03T16:00:00.000Z", end: "2026-05-03T17:00:00.000Z" }
      ]
    };
    state.settingsCache = {
      sections: [{ id: "section-a", name: "Section A" }],
      subsections: {
        "section-a": [
          { id: "sub-a", name: "Sub A", schedulingHoldUntil: SUBSECTION_HOLD_UNTIL_RELEASE },
          { id: "sub-b", name: "Sub B" }
        ]
      }
    };
    state.tasksCache = [heldTask, otherTask];
    await Promise.all([saveTask(heldTask), saveTask(otherTask)]);

    const cleared = await clearSchedulesForActiveHolds();

    assert.deepStrictEqual(cleared.map((task) => task.id), [heldTask.id]);
    const saved = await getAllTasks();
    const savedHeld = saved.find((task) => task.id === heldTask.id);
    const savedOther = saved.find((task) => task.id === otherTask.id);
    assert.strictEqual(savedHeld?.scheduleStatus, "unscheduled");
    assert.strictEqual(savedHeld?.scheduledStart, null);
    assert.deepStrictEqual(savedHeld?.scheduledInstances, []);
    assert.strictEqual(savedOther?.scheduleStatus, "scheduled");
    assert.strictEqual(savedOther?.scheduledStart, otherTask.scheduledStart);
    assert.deepStrictEqual(messages, [{ type: "calendar-sync-start" }]);
  });
});
