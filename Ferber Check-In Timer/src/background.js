import {
  ALARM_NAME,
  BADGE_REFRESH_ALARM_NAME,
  BADGE_REFRESH_INTERVAL_MINUTES,
  CLOSE_TIMER_WINDOW_MESSAGE,
  DEFAULT_TIMER_STATE,
  NOTIFICATION_ID,
  NOTIFICATION_OPTIONS,
  STORAGE_KEY
} from "./core/constants.js";
import { getBadgeRefreshDelayMs, getTimerBadge } from "./core/badge.js";
import { shouldNotifyForTimerStateChange } from "./core/notifications.js";
import { findExtensionWindow } from "./core/window.js";

let badgeClockTimeoutId = null;
let timerWindowId = null;

function openTimerWindow() {
  const timerPageUrl = chrome.runtime.getURL("popup.html");
  return chrome.windows.getAll({ populate: true }).then((windows) => {
    const existingWindow = findExtensionWindow(windows, timerPageUrl);
    if (existingWindow) {
      timerWindowId = existingWindow.id;
      return chrome.windows.update(existingWindow.id, { focused: true });
    }

    return chrome.windows.create({
      url: timerPageUrl,
      type: "popup",
      width: 440,
      height: 800
    }).then((windowInfo) => {
      timerWindowId = windowInfo.id;
      return windowInfo;
    });
  }).catch(onTimerWindowError);
}

function closeTimerWindow(windowId) {
  if (windowId === undefined || windowId === chrome.windows.WINDOW_ID_NONE) {
    return;
  }

  chrome.windows.remove(windowId).catch(onTimerWindowError);
}

function onActionClicked() {
  openTimerWindow();
}

function onTimerWindowRemoved(windowId) {
  if (windowId === timerWindowId) {
    timerWindowId = null;
  }
}

function onRuntimeMessage(message, sender) {
  if (message?.type !== CLOSE_TIMER_WINDOW_MESSAGE) {
    return;
  }

  closeTimerWindow(sender.tab?.windowId);
}

function onTimerWindowError(error) {
  console.warn("Ferber timer window could not be opened or closed.", error);
}

function getStoredTimerState() {
  return chrome.storage.local.get(STORAGE_KEY).then((result) => ({
    ...DEFAULT_TIMER_STATE,
    ...(result[STORAGE_KEY] || {})
  }));
}

function saveTimerState(timerState) {
  return chrome.storage.local.set({ [STORAGE_KEY]: timerState });
}

function updateActionBadge(timerState) {
  const badge = getTimerBadge(timerState);
  return Promise.all([
    chrome.action.setBadgeText({ text: badge.text }),
    chrome.action.setBadgeBackgroundColor({ color: badge.color }),
    chrome.action.setTitle({ title: badge.title })
  ]);
}

function syncBadgeRefreshAlarm(timerState) {
  if (timerState.isRunning && !timerState.isPaused && !timerState.isDue) {
    chrome.alarms.create(BADGE_REFRESH_ALARM_NAME, { periodInMinutes: BADGE_REFRESH_INTERVAL_MINUTES });
    return Promise.resolve();
  }

  return chrome.alarms.clear(BADGE_REFRESH_ALARM_NAME);
}

function refreshActionBadge() {
  return getStoredTimerState().then((timerState) =>
    updateActionBadge(timerState).then(() => timerState)
  );
}

function onTimerStateChanged(timerState) {
  return Promise.all([
    updateActionBadge(timerState),
    syncBadgeRefreshAlarm(timerState),
    syncBadgeClock(timerState)
  ]);
}

function syncBadgeClock(timerState) {
  stopBadgeClock();
  if (!timerState.isRunning || timerState.isPaused || timerState.isDue || !timerState.endsAt) {
    return Promise.resolve();
  }

  const millisecondsUntilNextSecond = getBadgeRefreshDelayMs(timerState);
  if (millisecondsUntilNextSecond === null) {
    return Promise.resolve();
  }

  badgeClockTimeoutId = setTimeout(onBadgeClockTick, millisecondsUntilNextSecond);
  return Promise.resolve();
}

function stopBadgeClock() {
  if (badgeClockTimeoutId === null) {
    return;
  }

  clearTimeout(badgeClockTimeoutId);
  badgeClockTimeoutId = null;
}

function onBadgeClockTick() {
  badgeClockTimeoutId = null;
  refreshActionBadge().then(syncBadgeClock);
}

function onAlarm(alarm) {
  if (alarm.name === BADGE_REFRESH_ALARM_NAME) {
    refreshActionBadge().then(syncBadgeClock);
    return;
  }

  if (alarm.name !== ALARM_NAME) {
    return;
  }

  getStoredTimerState().then((timerState) => {
    if (!timerState.isRunning || timerState.isPaused || timerState.endsAt !== alarm.scheduledTime) {
      return;
    }

    return saveTimerState({ ...timerState, isDue: true, endsAt: null, remainingMs: 0 });
  });
}

function showCheckInNotification() {
  return chrome.notifications.create(NOTIFICATION_ID, NOTIFICATION_OPTIONS).catch(onNotificationError);
}

function onNotificationError(error) {
  console.warn("Ferber check-in notification could not be shown.", error);
}

function onStorageChanged(changes, areaName) {
  if (areaName !== "local" || !changes[STORAGE_KEY]) {
    return;
  }

  const previousTimerState = {
    ...DEFAULT_TIMER_STATE,
    ...(changes[STORAGE_KEY].oldValue || {})
  };
  const timerState = {
    ...DEFAULT_TIMER_STATE,
    ...(changes[STORAGE_KEY].newValue || {})
  };
  onTimerStateChanged(timerState).catch(onTimerStateUpdateError);
  if (shouldNotifyForTimerStateChange(previousTimerState, timerState)) {
    showCheckInNotification();
  }
}

function onTimerStateUpdateError(error) {
  console.warn("Ferber timer state update could not be completed.", error);
}

function addBackgroundListeners() {
  chrome.alarms.onAlarm.addListener(onAlarm);
  chrome.storage.onChanged.addListener(onStorageChanged);
  chrome.action.onClicked.addListener(onActionClicked);
  chrome.runtime.onMessage.addListener(onRuntimeMessage);
  chrome.windows.onRemoved.addListener(onTimerWindowRemoved);

  return removeBackgroundListeners;
}

function removeBackgroundListeners() {
  chrome.alarms.onAlarm.removeListener(onAlarm);
  chrome.storage.onChanged.removeListener(onStorageChanged);
  chrome.action.onClicked.removeListener(onActionClicked);
  chrome.runtime.onMessage.removeListener(onRuntimeMessage);
  chrome.windows.onRemoved.removeListener(onTimerWindowRemoved);
  stopBadgeClock();
}

addBackgroundListeners();
getStoredTimerState().then(onTimerStateChanged);
