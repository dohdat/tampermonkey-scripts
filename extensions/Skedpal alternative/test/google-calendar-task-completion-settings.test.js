import assert from "assert";
import { describe, it } from "mocha";
import { persistGoogleCalendarTaskStateSettings } from "../src/ui/google-calendar-task-completion-settings.js";

describe("google calendar task completion settings", () => {
  it("persists remembered completions and clears pending save state", async () => {
    const saves = [];
    const fakeState = {
      settingsCache: { completedGoogleCalendarTasks: {} },
      pendingSettingsSave: null
    };

    await persistGoogleCalendarTaskStateSettings(
      [
        {
          id: "google-calendar-task:cal-1:evt-1",
          completed: true,
          completedAt: "2026-04-16T10:00:00.000Z"
        }
      ],
      {
        state: fakeState,
        saveSettings: async (settings) => {
          saves.push(settings);
        },
        now: new Date("2026-04-16T12:00:00.000Z")
      }
    );

    assert.strictEqual(saves.length, 1);
    assert.strictEqual(
      saves[0].completedGoogleCalendarTasks["google-calendar-task:cal-1:evt-1"],
      "2026-04-16T10:00:00.000Z"
    );
    assert.strictEqual(fakeState.pendingSettingsSave, null);
  });

  it("persists deletion tombstones for imported tasks", async () => {
    const saves = [];
    const fakeState = {
      settingsCache: { completedGoogleCalendarTasks: {}, deletedGoogleCalendarTasks: {} },
      pendingSettingsSave: null
    };

    await persistGoogleCalendarTaskStateSettings(
      [
        {
          id: "google-calendar-task:cal-1:evt-2",
          deleted: true,
          deletedAt: "2026-04-16T10:00:00.000Z"
        }
      ],
      {
        state: fakeState,
        saveSettings: async (settings) => {
          saves.push(settings);
        },
        now: new Date("2026-04-16T12:00:00.000Z")
      }
    );

    assert.strictEqual(saves.length, 1);
    assert.strictEqual(
      saves[0].deletedGoogleCalendarTasks["google-calendar-task:cal-1:evt-2"],
      "2026-04-16T10:00:00.000Z"
    );
    assert.strictEqual(fakeState.pendingSettingsSave, null);
  });
});
