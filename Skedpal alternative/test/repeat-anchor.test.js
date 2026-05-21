import assert from "assert";
import { describe, it } from "mocha";

import {
  ensureRepeatAnchorForTask,
  ensureRepeatAnchors
} from "../src/background/repeat-anchor.js";

describe("repeat anchor normalization", () => {
  it("sets a missing repeat anchor without throwing on null fields", () => {
    const now = new Date("2026-05-21T08:00:00.000Z");
    const task = {
      id: "daily-repeat",
      repeat: { type: "custom", unit: "day", interval: 1 },
      repeatAnchor: null,
      startFrom: null,
      deadline: null,
      completedOccurrences: [],
      scheduledStart: null,
      scheduledInstances: []
    };

    assert.strictEqual(ensureRepeatAnchorForTask(task, now), true);
    assert.strictEqual(task.repeatAnchor, now.toISOString());
  });

  it("uses completed occurrence objects before falling back to now", () => {
    const now = new Date("2026-05-21T08:00:00.000Z");
    const task = {
      id: "weekly-repeat",
      repeat: { type: "custom", unit: "week", interval: 1 },
      repeatAnchor: null,
      completedOccurrences: [
        { occurrenceDate: "2026-05-01" },
        { occurrenceDate: "2026-05-10" }
      ]
    };

    assert.strictEqual(ensureRepeatAnchors([task], now), true);
    assert.strictEqual(task.repeatAnchor, new Date(2026, 4, 10).toISOString());
  });

  it("uses the first scheduled instance when earlier anchor sources are missing", () => {
    const now = new Date("2026-05-21T08:00:00.000Z");
    const task = {
      id: "monthly-repeat",
      repeat: { type: "custom", unit: "month", interval: 1 },
      repeatAnchor: null,
      completedOccurrences: [],
      scheduledInstances: [
        { start: "2026-05-12T09:00:00.000Z" }
      ]
    };

    assert.strictEqual(ensureRepeatAnchorForTask(task, now), true);
    assert.strictEqual(task.repeatAnchor, "2026-05-12T09:00:00.000Z");
  });

  it("leaves non-repeating tasks and existing anchors unchanged", () => {
    const now = new Date("2026-05-21T08:00:00.000Z");
    const nonRepeatingTask = {
      id: "one-off",
      repeat: { type: "none", unit: "none" },
      repeatAnchor: null
    };
    const anchoredTask = {
      id: "anchored-repeat",
      repeat: { type: "custom", unit: "week", interval: 1 },
      repeatAnchor: "2026-05-01T00:00:00.000Z"
    };

    assert.strictEqual(ensureRepeatAnchorForTask(nonRepeatingTask, now), false);
    assert.strictEqual(nonRepeatingTask.repeatAnchor, null);
    assert.strictEqual(ensureRepeatAnchorForTask(anchoredTask, now), false);
    assert.strictEqual(anchoredTask.repeatAnchor, "2026-05-01T00:00:00.000Z");
  });
});
