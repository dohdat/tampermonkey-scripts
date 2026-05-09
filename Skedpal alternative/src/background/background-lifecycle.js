import { getCalendarSyncTargets } from "./calendar-sync.js";
import {
  isAutoRescheduleAlarm,
  recordAutoRescheduleLastRun,
  syncAutoRescheduleAlarmFromSettings
} from "./auto-reschedule.js";

export { syncAutoRescheduleAlarmFromSettings } from "./auto-reschedule.js";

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
  syncGoogleCalendarEventReminderFromSettings,
  syncTaskDeadlineReminderAlarm
}) {
  ensureContextMenu();
  runBackgroundPrune();
  resumeCalendarSyncJob().catch((error) => {
    console.warn("Failed to resume calendar sync.", error);
  });
  syncAutoRescheduleAlarmFromSettings().catch((error) => {
    console.warn("Failed to sync auto-reschedule alarm.", error);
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
    if (!isAutoRescheduleAlarm(alarm)) {return;}
    runRescheduleOnce()
      .then(() => recordAutoRescheduleLastRun())
      .catch((error) => {
        console.warn("Failed to auto-reschedule tasks.", error);
      });
  };
}
