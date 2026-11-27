import assert from "assert";
import { describe, it } from "mocha";
import {
  buildHiddenGoogleCalendarSettingsPatch,
  buildSkedpalSetupCalendarSettingsPatch,
  getCalendarTaskSettingsById,
  filterVisibleGoogleCalendars,
  formatLoadedCalendarStatus,
  formatSelectedCalendarStatus,
  getHiddenGoogleCalendarIds,
  isGoogleCalendarHidden,
  normalizeCalendarTaskSetting,
  resolveCalendarTaskSetting,
  resolveSkedpalSetupCalendarNeeds
} from "../src/ui/settings-google-calendar-task-settings.js";

describe("settings google calendar task settings", () => {
  it("returns hidden calendar ids defensively", () => {
    assert.deepStrictEqual(getCalendarTaskSettingsById(), {});
    assert.deepStrictEqual(
      getCalendarTaskSettingsById({ googleCalendarTaskSettings: { "cal-1": { treatAsTasks: true } } }),
      { "cal-1": { treatAsTasks: true } }
    );
    assert.deepStrictEqual(getHiddenGoogleCalendarIds(), []);
    assert.deepStrictEqual(
      getHiddenGoogleCalendarIds({ hiddenGoogleCalendarIds: ["cal-1", "", null] }),
      ["cal-1"]
    );
    assert.strictEqual(isGoogleCalendarHidden({ hiddenGoogleCalendarIds: ["cal-1"] }, ""), false);
    assert.strictEqual(isGoogleCalendarHidden({ hiddenGoogleCalendarIds: ["cal-1"] }, "cal-1"), true);
    assert.strictEqual(isGoogleCalendarHidden({ hiddenGoogleCalendarIds: ["cal-1"] }, "cal-2"), false);
  });

  it("filters hidden calendars from the rendered list", () => {
    const calendars = [
      { id: "cal-1", summary: "Visible" },
      { id: "cal-2", summary: "Hidden" },
      { id: "", summary: "Invalid" }
    ];
    assert.deepStrictEqual(
      filterVisibleGoogleCalendars({ hiddenGoogleCalendarIds: ["cal-2"] }, calendars),
      [{ id: "cal-1", summary: "Visible" }]
    );
    assert.deepStrictEqual(
      filterVisibleGoogleCalendars({}, calendars),
      [
        { id: "cal-1", summary: "Visible" },
        { id: "cal-2", summary: "Hidden" }
      ]
    );
    assert.deepStrictEqual(filterVisibleGoogleCalendars({}, null), []);
  });

  it("builds a removal patch that clears selection and per-calendar settings", () => {
    const patch = buildHiddenGoogleCalendarSettingsPatch(
      {
        googleCalendarIds: ["cal-1", "cal-2"],
        defaultGoogleCalendarId: "cal-2",
        hiddenGoogleCalendarIds: ["cal-0"],
        googleCalendarTaskSettings: {
          "cal-1": { treatAsTasks: true },
          "cal-2": { syncScheduledEvents: true }
        }
      },
      "cal-2"
    );

    assert.deepStrictEqual(patch.googleCalendarIds, ["cal-1"]);
    assert.strictEqual(patch.defaultGoogleCalendarId, "cal-1");
    assert.deepStrictEqual(patch.hiddenGoogleCalendarIds.sort(), ["cal-0", "cal-2"]);
    assert.deepStrictEqual(patch.googleCalendarTaskSettings, {
      "cal-1": { treatAsTasks: true }
    });
    assert.deepStrictEqual(
      buildHiddenGoogleCalendarSettingsPatch(
        {
          googleCalendarIds: ["cal-1", "cal-2"],
          defaultGoogleCalendarId: "cal-1",
          googleCalendarTaskSettings: {
            "cal-1": { treatAsTasks: true }
          }
        },
        "cal-2"
      ),
      {
        googleCalendarIds: ["cal-1"],
        defaultGoogleCalendarId: "cal-1",
        googleCalendarTaskSettings: {
          "cal-1": { treatAsTasks: true }
        },
        hiddenGoogleCalendarIds: ["cal-2"]
      }
    );
    assert.deepStrictEqual(
      buildHiddenGoogleCalendarSettingsPatch({ hiddenGoogleCalendarIds: ["cal-9"] }),
      { hiddenGoogleCalendarIds: ["cal-9"] }
    );
  });

  it("formats loaded calendar status text", () => {
    assert.strictEqual(formatLoadedCalendarStatus(null, null), "No calendars available.");
    assert.strictEqual(formatLoadedCalendarStatus([], []), "No calendars available.");
    assert.strictEqual(
      formatLoadedCalendarStatus([{ id: "cal-1" }, { id: "cal-2" }], []),
      "2 calendars available. No calendars selected."
    );
    assert.strictEqual(
      formatLoadedCalendarStatus([{ id: "cal-1" }, { id: "cal-2" }], ["cal-1"]),
      "2 calendars available. 1 calendar selected."
    );
    assert.strictEqual(formatSelectedCalendarStatus(2), "2 calendars selected.");
  });

  it("normalizes calendar task settings and resolves per-calendar values", () => {
    assert.deepStrictEqual(normalizeCalendarTaskSetting(null, 14), {
      treatAsTasks: false,
      showInAllowedTimeMaps: true,
      sectionId: "",
      subsectionId: "",
      syncScheduledEvents: false,
      syncDays: 14
    });

    assert.deepStrictEqual(
      normalizeCalendarTaskSetting(
        {
          treatAsTasks: 1,
          showInAllowedTimeMaps: false,
          sectionId: "section-1",
          subsectionId: "sub-1",
          syncScheduledEvents: "yes",
          syncDays: 0
        },
        14
      ),
      {
        treatAsTasks: true,
        showInAllowedTimeMaps: false,
        sectionId: "section-1",
        subsectionId: "sub-1",
        syncScheduledEvents: true,
        syncDays: 1
      }
    );

    assert.deepStrictEqual(resolveCalendarTaskSetting({}, "", 7), {
      treatAsTasks: false,
      showInAllowedTimeMaps: true,
      sectionId: "",
      subsectionId: "",
      syncScheduledEvents: false,
      syncDays: 7
    });

    assert.deepStrictEqual(
      resolveCalendarTaskSetting(
        {
          googleCalendarTaskSettings: {
            "cal-1": { treatAsTasks: true, syncDays: 3 }
          }
        },
        "cal-1",
        14
      ),
      {
        treatAsTasks: true,
        showInAllowedTimeMaps: true,
        sectionId: "",
        subsectionId: "",
        syncScheduledEvents: false,
        syncDays: 3
      }
    );
  });

  it("builds setup patches for missing Skedpal sync and task calendars", () => {
    const patch = buildSkedpalSetupCalendarSettingsPatch(
      {
        googleCalendarIds: ["personal"],
        defaultGoogleCalendarId: "",
        hiddenGoogleCalendarIds: ["sync-cal"],
        googleCalendarTaskSettings: {}
      },
      [
        { id: "sync-cal", summary: "Skedpal Sync" },
        { id: "tasks-cal", summary: "Skedpal Tasks" }
      ],
      14
    );
    assert.deepStrictEqual(patch.googleCalendarIds, ["personal", "sync-cal", "tasks-cal"]);
    assert.strictEqual(patch.defaultGoogleCalendarId, "sync-cal");
    assert.strictEqual(patch.googleCalendarTaskSettings["sync-cal"].syncScheduledEvents, true);
    assert.strictEqual(patch.googleCalendarTaskSettings["sync-cal"].showInAllowedTimeMaps, false);
    assert.strictEqual(patch.googleCalendarTaskSettings["sync-cal"].syncDays, 14);
    assert.strictEqual(patch.googleCalendarTaskSettings["tasks-cal"].treatAsTasks, true);
    assert.deepStrictEqual(patch.hiddenGoogleCalendarIds, []);
  });

  it("only requests and configures missing Skedpal setup roles", () => {
    const settings = {
      googleCalendarIds: ["custom-sync"],
      defaultGoogleCalendarId: "custom-sync",
      googleCalendarTaskSettings: {
        "custom-sync": { syncScheduledEvents: true, syncDays: 3 }
      }
    };
    assert.deepStrictEqual(resolveSkedpalSetupCalendarNeeds(settings), { sync: false, tasks: true });
    const patch = buildSkedpalSetupCalendarSettingsPatch(
      settings,
      [
        { id: "sync-cal", summary: "Skedpal Sync" },
        { id: "tasks-cal", summary: "Skedpal Tasks" }
      ],
      14
    );
    assert.deepStrictEqual(patch.googleCalendarIds, ["custom-sync", "tasks-cal"]);
    assert.strictEqual(patch.defaultGoogleCalendarId, "custom-sync");
    assert.strictEqual(patch.googleCalendarTaskSettings["custom-sync"].syncScheduledEvents, true);
    assert.strictEqual(patch.googleCalendarTaskSettings["tasks-cal"].treatAsTasks, true);
  });

  it("skips setup patches when both Skedpal calendar roles already exist", () => {
    const settings = {
      googleCalendarTaskSettings: {
        "custom-sync": { syncScheduledEvents: true },
        "custom-tasks": { treatAsTasks: true }
      }
    };
    assert.deepStrictEqual(resolveSkedpalSetupCalendarNeeds(settings), { sync: false, tasks: false });
    assert.strictEqual(
      buildSkedpalSetupCalendarSettingsPatch(settings, [{ id: "sync-cal", summary: "Skedpal Sync" }], 14),
      null
    );
  });

  it("skips setup patches when missing role calendars are not available", () => {
    assert.deepStrictEqual(resolveSkedpalSetupCalendarNeeds({}), { sync: true, tasks: true });
    assert.strictEqual(buildSkedpalSetupCalendarSettingsPatch({}, [], 14), null);
    assert.strictEqual(
      buildSkedpalSetupCalendarSettingsPatch(
        { googleCalendarTaskSettings: { "sync-cal": { syncScheduledEvents: true } } },
        [{ id: "", summary: "Skedpal Tasks" }],
        14
      ),
      null
    );
  });
});
