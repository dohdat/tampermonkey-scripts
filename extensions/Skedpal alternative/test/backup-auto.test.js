import "fake-indexeddb/auto.js";
import FDBFactoryModule from "fake-indexeddb/build/FDBFactory.js";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "mocha";
import { MS_PER_DAY, MS_PER_HOUR } from "../src/constants.js";
import {
  BACKUP_AUTO_ALARM_NAME,
  BACKUP_AUTO_INTERVAL_DAYS,
  BACKUP_AUTO_SAVED_MESSAGE
} from "../src/core/constants.js";
import { parseBackupIntervalDays } from "../src/core/backup-schedule.js";
import { captureBackupSnapshot } from "../src/data/backup-snapshot.js";
import { getLatestBackup, saveBackup, saveSettings, saveTask, saveTaskImage, saveChatSkill } from "../src/data/db.js";
import { handleAutomaticBackupSettingsUpdated, syncAutomaticBackup } from "../src/background/automatic-backup.js";
import { createAlarmHandler } from "../src/background/background-lifecycle.js";

describe("automatic backup", () => {
  const now = Date.parse("2026-03-31T10:00:00.000Z");
  const originalIndexedDB = globalThis.indexedDB;
  const originalChrome = globalThis.chrome;
  const originalNow = Date.now;

  beforeEach(() => {
    globalThis.indexedDB = new FDBFactoryModule.default();
  });

  afterEach(() => {
    globalThis.indexedDB = originalIndexedDB;
    globalThis.chrome = originalChrome;
    Date.now = originalNow;
  });

  it("only accepts positive whole numbers of days", () => {
    for (const value of [0, -1, 1.5, "", "abc", Infinity, Number.MAX_SAFE_INTEGER, true]) {
      assert.equal(parseBackupIntervalDays(value), null);
    }
    assert.equal(parseBackupIntervalDays("1"), 1);
    assert.equal(parseBackupIntervalDays(30), 30);
  });

  it("backs up on the previous 14-day schedule for legacy settings", async () => {
    await saveSettings({ themeId: "dark-graphite" });
    const interval = BACKUP_AUTO_INTERVAL_DAYS * MS_PER_DAY;
    const createdAt = new Date(now - interval + 1).toISOString();
    await saveBackup({ createdAt });
    assert.deepEqual(await captureBackupSnapshot({ automatic: true, now }), {
      snapshot: null,
      nextRunAt: now + 1
    });
    assert.equal((await getLatestBackup()).createdAt, createdAt);

    const result = await captureBackupSnapshot({ automatic: true, now: now + 1 });
    assert.equal(result.snapshot.createdAt, new Date(now + 1).toISOString());
    assert.equal(result.nextRunAt, now + 1 + interval);
  });

  it("saves an overdue snapshot once when concurrent checks use the configured interval", async () => {
    await saveSettings({ backupIntervalDays: 3 });
    await saveBackup({ createdAt: new Date(now - 3 * MS_PER_DAY).toISOString() });
    const task = { id: "task-1" };
    const image = { id: "image-1", taskId: task.id };
    const skill = { id: "skill-1" };
    await Promise.all([saveTask(task), saveTaskImage(image), saveChatSkill(skill)]);
    const results = await Promise.all([
      captureBackupSnapshot({ automatic: true, now }),
      captureBackupSnapshot({ automatic: true, now })
    ]);
    assert.equal(results.filter(({ snapshot }) => snapshot).length, 1);
    for (const { nextRunAt } of results) {
      assert.equal(nextRunAt, now + 3 * MS_PER_DAY);
    }
    const saved = await getLatestBackup();
    assert.deepEqual(saved.tasks, [task]);
    assert.deepEqual(saved.taskImages, [image]);
    assert.deepEqual(saved.chatSkills, [skill]);
    assert.equal(saved.settings.backupIntervalDays, 3);
  });

  it("uses a manual local backup as the starting point and leaves it in place when exporting", async () => {
    await saveSettings({ backupIntervalDays: 2 });
    const { snapshot } = await captureBackupSnapshot({ save: true, now });
    const exported = await captureBackupSnapshot({ now: now + MS_PER_DAY });
    assert.notEqual(exported.snapshot.createdAt, snapshot.createdAt);
    assert.equal((await getLatestBackup()).createdAt, snapshot.createdAt);
    assert.deepEqual(await captureBackupSnapshot({ automatic: true, now: now + MS_PER_DAY }), {
      snapshot: null,
      nextRunAt: now + 2 * MS_PER_DAY
    });
  });

  it("recreates a missing alarm, catches up with no page, and moves the alarm after a setting change", async () => {
    let alarm;
    const notifications = [];
    Date.now = () => now;
    globalThis.chrome = {
      alarms: {
        get: async () => alarm,
        create: async (name, info) => { alarm = { name, ...info }; }
      },
      runtime: {
        sendMessage(message, callback) {
          notifications.push(message);
          callback();
        }
      }
    };
    await saveSettings({ backupIntervalDays: 2 });
    await saveBackup({ createdAt: "malformed" });
    await syncAutomaticBackup({ ensure: true });
    assert.deepEqual(alarm, { name: BACKUP_AUTO_ALARM_NAME, when: now + 2 * MS_PER_DAY });
    assert.deepEqual(notifications, [{
      type: BACKUP_AUTO_SAVED_MESSAGE,
      createdAt: new Date(now).toISOString()
    }]);
    const existingAlarm = alarm;
    await syncAutomaticBackup({ ensure: true });
    assert.equal(alarm, existingAlarm);

    await saveSettings({ backupIntervalDays: 5 });
    const response = await new Promise((resolve) => {
      assert.equal(handleAutomaticBackupSettingsUpdated({}, resolve), true);
    });
    assert.deepEqual(response, { ok: true });
    assert.equal(alarm.when, now + 5 * MS_PER_DAY);
    assert.equal(notifications.length, 1);
  });

  it("runs a due Chrome alarm without calling the task scheduler and arms the next backup", async () => {
    Date.now = () => now;
    const alarms = [];
    let notify;
    const notified = new Promise((resolve) => { notify = resolve; });
    globalThis.chrome = {
      alarms: { create: async (_name, info) => { alarms.push(info); } },
      runtime: {
        sendMessage(message, callback) {
          callback();
          notify(message);
        }
      }
    };
    await saveSettings({ backupIntervalDays: 4 });
    await saveBackup({ createdAt: new Date(now - 4 * MS_PER_DAY).toISOString() });
    const handleAlarm = createAlarmHandler(() => assert.fail("Backup should not reschedule tasks"));
    handleAlarm({ name: BACKUP_AUTO_ALARM_NAME });
    const message = await notified;
    assert.equal(message.type, BACKUP_AUTO_SAVED_MESSAGE);
    assert.equal((await getLatestBackup()).createdAt, new Date(now).toISOString());
    assert.deepEqual(alarms, [{ when: now + 4 * MS_PER_DAY }]);
  });

  it("schedules a retry when updating the alarm fails", async () => {
    const originalWarn = console.warn;
    const attempts = [];
    Date.now = () => now;
    globalThis.chrome = {
      alarms: {
        create: async (_name, { when }) => {
          attempts.push(when);
          if (attempts.length === 1) {throw new Error("Alarm creation failed");}
        }
      }
    };
    console.warn = () => {};
    try {
      await assert.rejects(syncAutomaticBackup(), /Alarm creation failed/);
      assert.deepEqual(attempts, [now + BACKUP_AUTO_INTERVAL_DAYS * MS_PER_DAY, now + MS_PER_HOUR]);
    } finally {
      console.warn = originalWarn;
    }
  });
});
