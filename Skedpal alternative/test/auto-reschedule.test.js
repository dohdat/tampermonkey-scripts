import "fake-indexeddb/auto.js";
import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import {
  clearAutoRescheduleAlarm,
  ensureAutoRescheduleAlarmFromSettings,
  isAutoRescheduleAlarm,
  isAutoRescheduleEnabled,
  isAutoRescheduleRunDue,
  notifyAutoRescheduleLastRun,
  recordAutoRescheduleLastRun,
  scheduleAutoRescheduleAlarm,
  syncAutoRescheduleAlarm,
  syncAutoRescheduleAlarmFromSettings
} from "../src/background/auto-reschedule.js";
import {
  createAlarmHandler,
  initializeAutoReschedule,
  runDueAutoReschedule
} from "../src/background/background-lifecycle.js";
import {
  AUTO_RESCHEDULE_ALARM_NAME,
  AUTO_RESCHEDULE_INTERVAL_HOURS_LEGACY
} from "../src/core/constants.js";
import { DEFAULT_SETTINGS, getSettings, saveSettings } from "../src/data/db.js";

describe("auto reschedule alarms", () => {
  const originalChrome = globalThis.chrome;

  beforeEach(async () => {
    await saveSettings({ ...DEFAULT_SETTINGS });
  });

  afterEach(() => {
    globalThis.chrome = originalChrome;
  });

  it("recognizes the auto reschedule flag", () => {
    assert.strictEqual(isAutoRescheduleEnabled({ autoRescheduleIntervalHours: 3 }), true);
    assert.strictEqual(isAutoRescheduleEnabled({ autoReschedule: true }), true);
    assert.strictEqual(isAutoRescheduleEnabled({ autoRescheduleIntervalHours: 0 }), false);
    assert.strictEqual(isAutoRescheduleEnabled({}), false);
  });

  it("schedules a recurring alarm when enabled", () => {
    let created = null;
    globalThis.chrome = {
      alarms: {
        create(name, info) {
          created = { name, info };
        }
      }
    };

    const didSchedule = scheduleAutoRescheduleAlarm({ autoRescheduleIntervalHours: 3 }, 1000);

    assert.strictEqual(didSchedule, true);
    assert.deepStrictEqual(created, {
      name: AUTO_RESCHEDULE_ALARM_NAME,
      info: {
        when: 1000 + (3 * 60 * 60 * 1000),
        periodInMinutes: 180
      }
    });
  });

  it("clears the recurring alarm when disabled", () => {
    let clearedName = null;
    globalThis.chrome = {
      alarms: {
        clear(name) {
          clearedName = name;
        }
      }
    };

    const didClear = clearAutoRescheduleAlarm();

    assert.strictEqual(didClear, true);
    assert.strictEqual(clearedName, AUTO_RESCHEDULE_ALARM_NAME);
  });

  it("syncs the alarm state from settings", () => {
    const calls = [];
    globalThis.chrome = {
      alarms: {
        create(name, info) {
          calls.push({ type: "create", name, info });
        },
        clear(name) {
          calls.push({ type: "clear", name });
        }
      }
    };

    const enabled = syncAutoRescheduleAlarm({ autoRescheduleIntervalHours: 4 }, 5000);
    const disabled = syncAutoRescheduleAlarm({ autoRescheduleIntervalHours: 0 }, 5000);

    assert.strictEqual(enabled, true);
    assert.strictEqual(disabled, false);
    assert.deepStrictEqual(calls, [
      {
        type: "create",
        name: AUTO_RESCHEDULE_ALARM_NAME,
        info: {
          when: 5000 + (4 * 60 * 60 * 1000),
          periodInMinutes: 240
        }
      },
      {
        type: "clear",
        name: AUTO_RESCHEDULE_ALARM_NAME
      }
    ]);
  });

  it("reads persisted settings before syncing", async () => {
    let created = null;
    globalThis.chrome = {
      alarms: {
        create(name, info) {
          created = { name, info };
        },
        clear() {
          throw new Error("should not clear");
        }
      }
    };
    await saveSettings({ autoRescheduleIntervalHours: 5, autoReschedule: true });

    const enabled = await syncAutoRescheduleAlarmFromSettings(2500);
    const settings = await getSettings();

    assert.strictEqual(enabled, true);
    assert.strictEqual(settings.autoReschedule, true);
    assert.strictEqual(settings.autoRescheduleIntervalHours, 5);
    assert.deepStrictEqual(created, {
      name: AUTO_RESCHEDULE_ALARM_NAME,
      info: {
        when: 2500 + (5 * 60 * 60 * 1000),
        periodInMinutes: 300
      }
    });
  });

  it("maps legacy enabled settings to the old 2 hour interval", async () => {
    let created = null;
    globalThis.chrome = {
      alarms: {
        create(name, info) {
          created = { name, info };
        }
      }
    };
    await saveSettings({ autoReschedule: true, autoRescheduleIntervalHours: 0 });

    const enabled = await syncAutoRescheduleAlarmFromSettings(4000);

    assert.strictEqual(enabled, true);
    assert.deepStrictEqual(created, {
      name: AUTO_RESCHEDULE_ALARM_NAME,
      info: {
        when: 4000 + (AUTO_RESCHEDULE_INTERVAL_HOURS_LEGACY * 60 * 60 * 1000),
        periodInMinutes: AUTO_RESCHEDULE_INTERVAL_HOURS_LEGACY * 60
      }
    });
  });

  it("recreates the alarm when enabled settings load without a matching alarm", async () => {
    const calls = [];
    globalThis.chrome = {
      alarms: {
        get(name, callback) {
          calls.push({ type: "get", name });
          callback({
            name: AUTO_RESCHEDULE_ALARM_NAME,
            periodInMinutes: 60
          });
        },
        create(name, info) {
          calls.push({ type: "create", name, info });
        },
        clear() {
          throw new Error("should not clear");
        }
      },
      runtime: { lastError: null }
    };
    await saveSettings({ autoReschedule: true, autoRescheduleIntervalHours: 2 });

    const enabled = await ensureAutoRescheduleAlarmFromSettings(7000);

    assert.strictEqual(enabled, true);
    assert.deepStrictEqual(calls, [
      {
        type: "get",
        name: AUTO_RESCHEDULE_ALARM_NAME
      },
      {
        type: "create",
        name: AUTO_RESCHEDULE_ALARM_NAME,
        info: {
          when: 7000 + (2 * 60 * 60 * 1000),
          periodInMinutes: 120
        }
      }
    ]);
  });

  it("keeps an existing matching alarm when the background worker starts", async () => {
    const calls = [];
    globalThis.chrome = {
      alarms: {
        get(name, callback) {
          calls.push({ type: "get", name });
          callback({
            name: AUTO_RESCHEDULE_ALARM_NAME,
            periodInMinutes: 120
          });
        },
        create() {
          throw new Error("should not recreate matching alarm");
        },
        clear() {
          throw new Error("should not clear");
        }
      },
      runtime: { lastError: null }
    };
    await saveSettings({ autoReschedule: true, autoRescheduleIntervalHours: 2 });

    const enabled = await ensureAutoRescheduleAlarmFromSettings(7000);

    assert.strictEqual(enabled, true);
    assert.deepStrictEqual(calls, [
      {
        type: "get",
        name: AUTO_RESCHEDULE_ALARM_NAME
      }
    ]);
  });

  it("clears the alarm when disabled settings load on background startup", async () => {
    const calls = [];
    globalThis.chrome = {
      alarms: {
        get() {
          throw new Error("should not inspect disabled alarm");
        },
        create() {
          throw new Error("should not create disabled alarm");
        },
        clear(name) {
          calls.push({ type: "clear", name });
        }
      }
    };
    await saveSettings({ autoReschedule: false, autoRescheduleIntervalHours: 0 });

    const enabled = await ensureAutoRescheduleAlarmFromSettings(7000);

    assert.strictEqual(enabled, false);
    assert.deepStrictEqual(calls, [
      {
        type: "clear",
        name: AUTO_RESCHEDULE_ALARM_NAME
      }
    ]);
  });

  it("matches only the auto reschedule alarm name", () => {
    assert.strictEqual(isAutoRescheduleAlarm({ name: AUTO_RESCHEDULE_ALARM_NAME }), true);
    assert.strictEqual(isAutoRescheduleAlarm({ name: "different-alarm" }), false);
    assert.strictEqual(isAutoRescheduleAlarm(null), false);
  });

  it("detects when automatic scheduling is past the configured interval", () => {
    const settings = {
      autoReschedule: true,
      autoRescheduleIntervalHours: 2,
      autoRescheduleLastRunAt: "2026-05-13T19:21:00.000Z"
    };

    assert.strictEqual(
      isAutoRescheduleRunDue(settings, Date.parse("2026-05-13T21:21:00.000Z")),
      true
    );
    assert.strictEqual(
      isAutoRescheduleRunDue(
        { ...settings, autoRescheduleLastRunAt: new Date("2026-05-13T19:21:00.000Z") },
        new Date("2026-05-13T21:21:00.000Z")
      ),
      true
    );
    assert.strictEqual(
      isAutoRescheduleRunDue(settings, Date.parse("2026-05-13T21:20:59.000Z")),
      false
    );
    assert.strictEqual(
      isAutoRescheduleRunDue({
        ...settings,
        autoReschedule: false,
        autoRescheduleIntervalHours: 0
      }),
      false
    );
    assert.strictEqual(
      isAutoRescheduleRunDue({ ...settings, autoRescheduleLastRunAt: "bad" }),
      false
    );
  });

  it("skips automatic scheduling catch-up when there is no runner", async () => {
    const didRun = await runDueAutoReschedule(null);

    assert.strictEqual(didRun, false);
  });

  it("skips automatic scheduling catch-up when the last run is still fresh", async () => {
    await saveSettings({
      autoReschedule: true,
      autoRescheduleIntervalHours: 2,
      autoRescheduleLastRunAt: "2026-05-13T22:00:00.000Z"
    });

    const didRun = await runDueAutoReschedule(
      async () => {
        throw new Error("should not run");
      },
      Date.parse("2026-05-13T23:00:00.000Z")
    );

    assert.strictEqual(didRun, false);
  });

  it("runs and records automatic scheduling when startup finds a stale last run", async () => {
    const calls = [];
    const messages = [];
    globalThis.chrome = {
      alarms: {
        create(name, info) {
          calls.push({ type: "create", name, info });
        }
      },
      runtime: {
        sendMessage(message, callback) {
          messages.push(message);
          callback();
        },
        lastError: null
      }
    };
    await saveSettings({
      autoReschedule: true,
      autoRescheduleIntervalHours: 2,
      autoRescheduleLastRunAt: "2026-05-13T19:21:00.000Z"
    });

    let runCount = 0;
    const didRun = await runDueAutoReschedule(
      async () => {
        runCount += 1;
      },
      Date.parse("2026-05-13T23:00:00.000Z")
    );
    const settings = await getSettings();

    assert.strictEqual(didRun, true);
    assert.strictEqual(runCount, 1);
    assert.strictEqual(settings.autoRescheduleLastRunAt, "2026-05-13T23:00:00.000Z");
    assert.deepStrictEqual(messages, [
      {
        type: "auto-reschedule-last-run-updated",
        autoRescheduleLastRunAt: "2026-05-13T23:00:00.000Z"
      }
    ]);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].name, AUTO_RESCHEDULE_ALARM_NAME);
    assert.strictEqual(calls[0].info.periodInMinutes, 120);
  });

  it("deduplicates concurrent stale startup checks", async () => {
    const messages = [];
    globalThis.chrome = {
      alarms: {
        create() {}
      },
      runtime: {
        sendMessage(message, callback) {
          messages.push(message);
          callback();
        },
        lastError: null
      }
    };
    await saveSettings({
      autoReschedule: true,
      autoRescheduleIntervalHours: 2,
      autoRescheduleLastRunAt: "2026-05-13T19:21:00.000Z"
    });

    let finishRun;
    let runCount = 0;
    const runPromise = new Promise((resolve) => {
      finishRun = resolve;
    });
    const first = runDueAutoReschedule(async () => {
      runCount += 1;
      return runPromise;
    }, Date.parse("2026-05-13T23:00:00.000Z"));
    const second = runDueAutoReschedule(async () => {
      throw new Error("should share the active run");
    }, Date.parse("2026-05-13T23:00:00.000Z"));

    finishRun();
    const results = await Promise.all([first, second]);

    assert.deepStrictEqual(results, [true, true]);
    assert.strictEqual(runCount, 1);
    assert.strictEqual(messages.length, 1);
  });

  it("initializes automatic scheduling before checking for stale runs", async () => {
    const calls = [];
    globalThis.chrome = {
      alarms: {
        get(name, callback) {
          calls.push({ type: "get", name });
          callback(null);
        },
        create(name, info) {
          calls.push({ type: "create", name, info });
        }
      },
      runtime: { lastError: null }
    };
    await saveSettings({
      autoReschedule: true,
      autoRescheduleIntervalHours: 2,
      autoRescheduleLastRunAt: "2999-05-13T22:00:00.000Z"
    });

    const didRun = await initializeAutoReschedule(async () => {
      throw new Error("should not run");
    });

    assert.strictEqual(didRun, false);
    assert.strictEqual(calls[0].type, "get");
    assert.strictEqual(calls[1].type, "create");
  });

  it("records automatic scheduling when the alarm fires", async () => {
    const messages = [];
    let resolveNotification;
    const notificationPromise = new Promise((resolve) => {
      resolveNotification = resolve;
    });
    globalThis.chrome = {
      runtime: {
        sendMessage(message, callback) {
          messages.push(message);
          callback();
          resolveNotification();
        },
        lastError: null
      }
    };
    await saveSettings({ autoReschedule: true, autoRescheduleIntervalHours: 2 });
    let runCount = 0;
    const handler = createAlarmHandler(async () => {
      runCount += 1;
    });

    handler({ name: "different-alarm" });
    handler({ name: AUTO_RESCHEDULE_ALARM_NAME });
    await notificationPromise;
    const settings = await getSettings();

    assert.strictEqual(runCount, 1);
    assert.ok(settings.autoRescheduleLastRunAt);
    assert.strictEqual(messages.length, 1);
  });

  it("records the last completed automatic reschedule run", async () => {
    await saveSettings({ autoReschedule: true, autoRescheduleIntervalHours: 2 });

    const firstTimestamp = await recordAutoRescheduleLastRun(
      new Date("2026-05-08T14:30:00.000Z")
    );
    const timestamp = await recordAutoRescheduleLastRun("2026-05-08T15:30:00.000Z");
    const settings = await getSettings();

    assert.strictEqual(firstTimestamp, "2026-05-08T14:30:00.000Z");
    assert.strictEqual(timestamp, "2026-05-08T15:30:00.000Z");
    assert.strictEqual(settings.autoRescheduleLastRunAt, "2026-05-08T15:30:00.000Z");
    assert.strictEqual(settings.autoReschedule, true);
  });

  it("ignores invalid automatic reschedule run timestamps", async () => {
    await saveSettings({ autoRescheduleLastRunAt: null });

    const timestamp = await recordAutoRescheduleLastRun("bad");
    const settings = await getSettings();

    assert.strictEqual(timestamp, null);
    assert.strictEqual(settings.autoRescheduleLastRunAt, null);
  });

  it("notifies extension pages after an automatic run timestamp is recorded", () => {
    const messages = [];
    globalThis.chrome = {
      runtime: {
        sendMessage(message, callback) {
          messages.push(message);
          callback();
        },
        lastError: null
      }
    };

    const notified = notifyAutoRescheduleLastRun("2026-05-13T19:55:00.000Z");

    assert.strictEqual(notified, true);
    assert.deepStrictEqual(messages, [
      {
        type: "auto-reschedule-last-run-updated",
        autoRescheduleLastRunAt: "2026-05-13T19:55:00.000Z"
      }
    ]);
  });
});
