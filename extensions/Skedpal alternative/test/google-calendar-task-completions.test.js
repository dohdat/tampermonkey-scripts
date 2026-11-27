import assert from "assert";
import { describe, it } from "mocha";
import {
  getCompletedGoogleCalendarTaskTimestamp,
  getDeletedGoogleCalendarTaskTimestamp,
  isGoogleCalendarImportedTask,
  normalizeCompletedGoogleCalendarTasks,
  normalizeDeletedGoogleCalendarTasks,
  pruneGoogleCalendarTaskStateSettings,
  pruneCompletedGoogleCalendarTaskSettings,
  updateGoogleCalendarTaskStateSettings,
  updateCompletedGoogleCalendarTaskSettings
} from "../src/core/google-calendar-task-completions.js";

describe("google calendar task completions", () => {
  it("recognizes imported calendar tasks", () => {
    assert.strictEqual(
      isGoogleCalendarImportedTask({ id: "google-calendar-task:cal-1:evt-1" }),
      true
    );
    assert.strictEqual(
      isGoogleCalendarImportedTask({ id: "local-1", externalSource: "google-calendar" }),
      true
    );
    assert.strictEqual(isGoogleCalendarImportedTask({ id: "local-1" }), false);
  });

  it("stores and clears completion markers for imported tasks", () => {
    const settings = updateCompletedGoogleCalendarTaskSettings(
      { completedGoogleCalendarTasks: {} },
      [
        {
          id: "google-calendar-task:cal-1:evt-1",
          completed: true,
          completedAt: "2026-04-16T10:00:00.000Z"
        }
      ],
      new Date("2026-04-16T12:00:00.000Z")
    );

    assert.strictEqual(
      settings.completedGoogleCalendarTasks["google-calendar-task:cal-1:evt-1"],
      "2026-04-16T10:00:00.000Z"
    );

    const cleared = updateCompletedGoogleCalendarTaskSettings(
      settings,
      [
        {
          id: "google-calendar-task:cal-1:evt-1",
          completed: false,
          completedAt: null
        }
      ],
      new Date("2026-04-16T13:00:00.000Z")
    );

    assert.deepStrictEqual(cleared.completedGoogleCalendarTasks, {});
  });

  it("stores and clears deletion tombstones for imported tasks", () => {
    const settings = updateGoogleCalendarTaskStateSettings(
      { completedGoogleCalendarTasks: {}, deletedGoogleCalendarTasks: {} },
      [
        {
          id: "google-calendar-task:cal-1:evt-2",
          deleted: true,
          deletedAt: "2026-04-16T10:00:00.000Z"
        }
      ],
      new Date("2026-04-16T12:00:00.000Z")
    );

    assert.strictEqual(
      settings.deletedGoogleCalendarTasks["google-calendar-task:cal-1:evt-2"],
      "2026-04-16T10:00:00.000Z"
    );

    const cleared = updateGoogleCalendarTaskStateSettings(
      settings,
      [
        {
          id: "google-calendar-task:cal-1:evt-2",
          completed: false,
          deleted: false,
          deletedAt: null
        }
      ],
      new Date("2026-04-16T13:00:00.000Z")
    );

    assert.deepStrictEqual(cleared.deletedGoogleCalendarTasks, {});
  });

  it("prunes expired completion markers by retention", () => {
    const pruned = pruneCompletedGoogleCalendarTaskSettings(
      {
        completedGoogleCalendarTasks: {
          "google-calendar-task:cal-1:evt-old": "2025-12-01T10:00:00.000Z",
          "google-calendar-task:cal-1:evt-fresh": "2026-04-01T10:00:00.000Z"
        }
      },
      new Date("2026-04-16T12:00:00.000Z")
    );

    assert.deepStrictEqual(pruned.completedGoogleCalendarTasks, {
      "google-calendar-task:cal-1:evt-fresh": "2026-04-01T10:00:00.000Z"
    });
  });

  it("prunes expired deletion tombstones by retention", () => {
    const pruned = pruneGoogleCalendarTaskStateSettings(
      {
        completedGoogleCalendarTasks: {},
        deletedGoogleCalendarTasks: {
          "google-calendar-task:cal-1:evt-old": "2025-12-01T10:00:00.000Z",
          "google-calendar-task:cal-1:evt-fresh": "2026-04-01T10:00:00.000Z"
        }
      },
      new Date("2026-04-16T12:00:00.000Z")
    );

    assert.deepStrictEqual(pruned.deletedGoogleCalendarTasks, {
      "google-calendar-task:cal-1:evt-fresh": "2026-04-01T10:00:00.000Z"
    });
  });

  it("ignores invalid and non-imported completion markers", () => {
    const normalized = normalizeCompletedGoogleCalendarTasks(
      {
        "google-calendar-task:cal-1:evt-good": "2026-04-01T10:00:00.000Z",
        "google-calendar-task:cal-1:evt-bad": "not-a-date",
        "local-task-1": "2026-04-01T10:00:00.000Z"
      },
      new Date("2026-04-16T12:00:00.000Z")
    );

    assert.deepStrictEqual(normalized, {
      "google-calendar-task:cal-1:evt-good": "2026-04-01T10:00:00.000Z"
    });
  });

  it("ignores invalid and non-imported deletion markers", () => {
    const normalized = normalizeDeletedGoogleCalendarTasks(
      {
        "google-calendar-task:cal-1:evt-good": "2026-04-01T10:00:00.000Z",
        "google-calendar-task:cal-1:evt-bad": "not-a-date",
        "local-task-1": "2026-04-01T10:00:00.000Z"
      },
      new Date("2026-04-16T12:00:00.000Z")
    );

    assert.deepStrictEqual(normalized, {
      "google-calendar-task:cal-1:evt-good": "2026-04-01T10:00:00.000Z"
    });
  });

  it("returns remembered completion timestamps within retention", () => {
    const timestamp = getCompletedGoogleCalendarTaskTimestamp(
      {
        completedGoogleCalendarTasks: {
          "google-calendar-task:cal-1:evt-1": "2026-04-16T10:00:00.000Z"
        }
      },
      "google-calendar-task:cal-1:evt-1",
      new Date("2026-04-16T12:00:00.000Z")
    );

    assert.strictEqual(timestamp, "2026-04-16T10:00:00.000Z");
  });

  it("returns remembered deletion timestamps within retention", () => {
    const timestamp = getDeletedGoogleCalendarTaskTimestamp(
      {
        deletedGoogleCalendarTasks: {
          "google-calendar-task:cal-1:evt-1": "2026-04-16T10:00:00.000Z"
        }
      },
      "google-calendar-task:cal-1:evt-1",
      new Date("2026-04-16T12:00:00.000Z")
    );

    assert.strictEqual(timestamp, "2026-04-16T10:00:00.000Z");
  });

  it("returns null timestamps for blank or expired ids", () => {
    assert.strictEqual(
      getCompletedGoogleCalendarTaskTimestamp({}, "", new Date("2026-04-16T12:00:00.000Z")),
      null
    );
    assert.strictEqual(
      getDeletedGoogleCalendarTaskTimestamp(
        {
          deletedGoogleCalendarTasks: {
            "google-calendar-task:cal-1:evt-old": "2025-12-01T10:00:00.000Z"
          }
        },
        "google-calendar-task:cal-1:evt-old",
        new Date("2026-04-16T12:00:00.000Z")
      ),
      null
    );
  });

  it("returns the original settings object when pruning does not change either map", () => {
    const settings = {
      completedGoogleCalendarTasks: {
        "google-calendar-task:cal-1:evt-1": "2026-04-10T10:00:00.000Z"
      },
      deletedGoogleCalendarTasks: {
        "google-calendar-task:cal-1:evt-2": "2026-04-11T10:00:00.000Z"
      }
    };

    const pruned = pruneGoogleCalendarTaskStateSettings(
      settings,
      new Date("2026-04-16T12:00:00.000Z")
    );

    assert.strictEqual(pruned, settings);
  });

  it("ignores invalid completion timestamps and non-imported tasks during updates", () => {
    const settings = {
      completedGoogleCalendarTasks: {
        "google-calendar-task:cal-1:evt-1": "2026-04-16T10:00:00.000Z"
      },
      deletedGoogleCalendarTasks: {}
    };

    const updated = updateGoogleCalendarTaskStateSettings(
      settings,
      [
        {
          id: "google-calendar-task:cal-1:evt-2",
          completed: true,
          completedAt: "not-a-date"
        },
        {
          id: "local-task-1",
          completed: true,
          completedAt: "2026-04-16T11:00:00.000Z"
        }
      ],
      new Date("2026-04-16T12:00:00.000Z")
    );

    assert.strictEqual(updated, settings);
  });

  it("uses deletedOn and falls back to now when storing deletion tombstones", () => {
    const now = new Date("2026-04-16T12:00:00.000Z");
    const settings = updateGoogleCalendarTaskStateSettings(
      { completedGoogleCalendarTasks: {}, deletedGoogleCalendarTasks: {} },
      [
        {
          id: "google-calendar-task:cal-1:evt-deleted-on",
          deleted: true,
          deletedOn: "2026-04-16T09:00:00.000Z"
        },
        {
          id: "google-calendar-task:cal-1:evt-fallback",
          deleted: true
        }
      ],
      now
    );

    assert.strictEqual(
      settings.deletedGoogleCalendarTasks["google-calendar-task:cal-1:evt-deleted-on"],
      "2026-04-16T09:00:00.000Z"
    );
    assert.strictEqual(
      settings.deletedGoogleCalendarTasks["google-calendar-task:cal-1:evt-fallback"],
      now.toISOString()
    );
  });
});
