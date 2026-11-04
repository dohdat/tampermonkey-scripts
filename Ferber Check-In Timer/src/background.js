import {
  ALARM_NAME,
  DEFAULT_TIMER_STATE,
  NOTIFICATION_ID,
  NOTIFICATION_OPTIONS,
  STORAGE_KEY
} from "./core/constants.js";

function getStoredTimerState() {
  return chrome.storage.local.get(STORAGE_KEY).then((result) => ({
    ...DEFAULT_TIMER_STATE,
    ...(result[STORAGE_KEY] || {})
  }));
}

function saveTimerState(timerState) {
  return chrome.storage.local.set({ [STORAGE_KEY]: timerState });
}

function onAlarm(alarm) {
  if (alarm.name !== ALARM_NAME) {
    return;
  }

  getStoredTimerState().then((timerState) => {
    if (!timerState.isRunning || timerState.isPaused || timerState.endsAt !== alarm.scheduledTime) {
      return;
    }

    return saveTimerState({ ...timerState, isDue: true, endsAt: null, remainingMs: 0 })
      .then(showCheckInNotification);
  });
}

function showCheckInNotification() {
  return chrome.notifications.create(NOTIFICATION_ID, NOTIFICATION_OPTIONS);
}

chrome.alarms.onAlarm.addListener(onAlarm);
