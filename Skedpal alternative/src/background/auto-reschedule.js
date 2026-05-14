import { getSettings, saveSettings } from "../data/db.js";
import { MINUTES_PER_HOUR, MS_PER_MINUTE } from "../constants.js";
import { AUTO_RESCHEDULE_ALARM_NAME } from "../core/constants.js";
import {
  isAutoRescheduleEnabled,
  resolveAutoRescheduleIntervalHours
} from "../core/auto-reschedule.js";

export { isAutoRescheduleEnabled } from "../core/auto-reschedule.js";

export function isAutoRescheduleAlarm(alarm) {
  return alarm?.name === AUTO_RESCHEDULE_ALARM_NAME;
}

export function scheduleAutoRescheduleAlarm(settings = {}, now = Date.now()) {
  const intervalHours = resolveAutoRescheduleIntervalHours(settings);
  if (intervalHours <= 0) {return false;}
  const intervalMinutes = intervalHours * MINUTES_PER_HOUR;
  if (!globalThis.chrome?.alarms?.create) {return false;}
  chrome.alarms.create(AUTO_RESCHEDULE_ALARM_NAME, {
    when: now + (intervalMinutes * MS_PER_MINUTE),
    periodInMinutes: intervalMinutes
  });
  return true;
}

function getAutoRescheduleAlarm() {
  if (!globalThis.chrome?.alarms?.get) {return Promise.resolve(null);}
  return new Promise((resolve) => {
    chrome.alarms.get(AUTO_RESCHEDULE_ALARM_NAME, (alarm) => {
      void chrome.runtime?.lastError;
      resolve(alarm || null);
    });
  });
}

function hasMatchingAutoRescheduleAlarm(alarm, settings = {}) {
  const intervalHours = resolveAutoRescheduleIntervalHours(settings);
  return Number(alarm?.periodInMinutes) === intervalHours * MINUTES_PER_HOUR;
}

function resolveTimestampMs(value) {
  if (value instanceof Date) {return value.getTime();}
  const timestamp = Number(value);
  return Number.isFinite(timestamp) ? timestamp : Date.now();
}

function parseAutoRescheduleLastRunDate(value) {
  if (!value) {return null;}
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isAutoRescheduleRunDue(settings = {}, now = Date.now()) {
  if (!isAutoRescheduleEnabled(settings)) {return false;}
  const lastRunAt = parseAutoRescheduleLastRunDate(settings?.autoRescheduleLastRunAt);
  if (!lastRunAt) {return false;}
  const intervalMs =
    resolveAutoRescheduleIntervalHours(settings) * MINUTES_PER_HOUR * MS_PER_MINUTE;
  return resolveTimestampMs(now) - lastRunAt.getTime() >= intervalMs;
}

export function clearAutoRescheduleAlarm() {
  if (!globalThis.chrome?.alarms?.clear) {return false;}
  chrome.alarms.clear(AUTO_RESCHEDULE_ALARM_NAME);
  return true;
}

export function syncAutoRescheduleAlarm(settings = {}, now = Date.now()) {
  if (!isAutoRescheduleEnabled(settings)) {
    clearAutoRescheduleAlarm();
    return false;
  }
  scheduleAutoRescheduleAlarm(settings, now);
  return true;
}

export async function syncAutoRescheduleAlarmFromSettings(now = Date.now()) {
  const settings = await getSettings();
  return syncAutoRescheduleAlarm(settings, now);
}

export async function ensureAutoRescheduleAlarmFromSettings(now = Date.now()) {
  const settings = await getSettings();
  if (!isAutoRescheduleEnabled(settings)) {
    clearAutoRescheduleAlarm();
    return false;
  }
  const alarm = await getAutoRescheduleAlarm();
  if (hasMatchingAutoRescheduleAlarm(alarm, settings)) {
    return true;
  }
  return scheduleAutoRescheduleAlarm(settings, now);
}

export async function recordAutoRescheduleLastRun(runAt = new Date()) {
  const date = runAt instanceof Date ? runAt : new Date(runAt);
  if (Number.isNaN(date.getTime())) {return null;}
  const settings = await getSettings();
  const timestamp = date.toISOString();
  await saveSettings({
    ...settings,
    autoRescheduleLastRunAt: timestamp
  });
  return timestamp;
}

export function notifyAutoRescheduleLastRun(timestamp) {
  if (!timestamp || !globalThis.chrome?.runtime?.sendMessage) {return false;}
  chrome.runtime.sendMessage({
    type: "auto-reschedule-last-run-updated",
    autoRescheduleLastRunAt: timestamp
  }, () => {
    void chrome.runtime?.lastError;
  });
  return true;
}

export async function recordAndNotifyAutoRescheduleLastRun(runAt = new Date()) {
  const timestamp = await recordAutoRescheduleLastRun(runAt);
  notifyAutoRescheduleLastRun(timestamp);
  return timestamp;
}
