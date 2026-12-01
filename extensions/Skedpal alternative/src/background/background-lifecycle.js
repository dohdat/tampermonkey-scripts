import { getCalendarSyncTargets } from "./calendar-sync.js";
import { getSettings } from "../data/db.js";
import { BACKUP_AUTO_ALARM_NAME } from "../core/constants.js";
import { syncAutomaticBackup } from "./automatic-backup.js";
import {
  ensureAutoRescheduleAlarmFromSettings,
  isAutoRescheduleAlarm,
  isAutoRescheduleRunDue,
  recordAndNotifyAutoRescheduleLastRun,
  syncAutoRescheduleAlarmFromSettings
} from "./auto-reschedule.js";

export {
  ensureAutoRescheduleAlarmFromSettings,
  syncAutoRescheduleAlarmFromSettings
} from "./auto-reschedule.js";

let activeDueAutoReschedulePromise = null;

export async function runDueAutoReschedule(runRescheduleOnce, now = Date.now()) {
  if (activeDueAutoReschedulePromise) {return activeDueAutoReschedulePromise;}
  if (typeof runRescheduleOnce !== "function") {return false;}
  const promise = (async () => {
    const settings = await getSettings();
    if (!isAutoRescheduleRunDue(settings, now)) {return false;}
    await runRescheduleOnce();
    await recordAndNotifyAutoRescheduleLastRun(new Date(now));
    await syncAutoRescheduleAlarmFromSettings(Date.now());
    return true;
  })();
  activeDueAutoReschedulePromise = promise;
  try {
    return await promise;
  } finally {
    if (activeDueAutoReschedulePromise === promise) {
      activeDueAutoReschedulePromise = null;
    }
  }
}

export async function initializeAutoReschedule(runRescheduleOnce) {
  await ensureAutoRescheduleAlarmFromSettings();
  return runDueAutoReschedule(runRescheduleOnce);
}

export function getCalendarTaskIdSet(settings) {
  const ids = new Set();
  const map = settings?.googleCalendarTaskSettings;
  if (!map || typeof map !== "object") {
    return ids;
  }
  Object.entries(map).forEach(([calendarId, entry]) => {
    if (calendarId && entry?.treatAsTasks) {
      ids.add(calendarId);
    }
  });
  return ids;
}

export function getCalendarSyncIdSet(settings) {
  return new Set(getCalendarSyncTargets(settings).map((entry) => entry.calendarId));
}

export function initializeBackgroundState({
  ensureContextMenu,
  runBackgroundPrune,
  resumeCalendarSyncJob,
  runRescheduleOnce,
  syncGoogleCalendarEventReminderFromSettings,
  syncTaskDeadlineReminderAlarm
}) {
  ensureContextMenu();
  runBackgroundPrune();
  resumeCalendarSyncJob().catch((error) => {
    console.warn("Failed to resume calendar sync.", error);
  });
  initializeAutoReschedule(runRescheduleOnce).catch((error) => {
    console.warn("Failed to initialize auto-reschedule.", error);
  });
  syncGoogleCalendarEventReminderFromSettings?.().catch((error) => {
    console.warn("Failed to sync Google Calendar event reminder.", error);
  });
  syncTaskDeadlineReminderAlarm?.().catch((error) => {
    console.warn("Failed to sync task deadline reminder.", error);
  });
}

export function createAlarmHandler(runRescheduleOnce) {
  return (alarm) => {
    if (alarm?.name === BACKUP_AUTO_ALARM_NAME) {
      void syncAutomaticBackup();
      return;
    }
    if (!isAutoRescheduleAlarm(alarm)) {return;}
    runRescheduleOnce()
      .then(() => recordAndNotifyAutoRescheduleLastRun())
      .catch((error) => {
        console.warn("Failed to auto-reschedule tasks.", error);
      });
  };
}
