import {
  ALARM_NAME,
  CLOCK_UPDATE_INTERVAL_MS,
  DEFAULT_TIMER_STATE,
  MAX_INTERVAL_MINUTES,
  MIN_INTERVAL_MINUTES,
  STORAGE_KEY
} from "./core/constants.js";
import {
  adjustActiveTimerInterval,
  buildNextTimerState,
  formatDuration,
  getCheckLabel,
  getIntervalMinutes,
  getRemainingMs,
  pauseTimerState,
  resumeTimerState
} from "./core/timer.js";

let timerState = { ...DEFAULT_TIMER_STATE };
let clockIntervalId = null;

const elements = {
  nightSelect: document.querySelector("#night-select"),
  checkLabel: document.querySelector("#check-label"),
  timerDisplay: document.querySelector("#timer-display"),
  timerStatus: document.querySelector("#timer-status"),
  startButton: document.querySelector("#start-button"),
  pauseButton: document.querySelector("#pause-button"),
  skipButton: document.querySelector("#skip-button"),
  checkInButton: document.querySelector("#check-in-button"),
  resetButton: document.querySelector("#reset-button"),
  firstInterval: document.querySelector("#first-interval"),
  secondInterval: document.querySelector("#second-interval"),
  thirdInterval: document.querySelector("#third-interval")
};

function getStoredTimerState() {
  return chrome.storage.local.get(STORAGE_KEY).then((result) => ({
    ...DEFAULT_TIMER_STATE,
    ...(result[STORAGE_KEY] || {})
  }));
}

function saveTimerState() {
  return chrome.storage.local.set({ [STORAGE_KEY]: timerState });
}

function scheduleCurrentAlarm() {
  if (!timerState.isRunning || timerState.isPaused || timerState.isDue || !timerState.endsAt) {
    return chrome.alarms.clear(ALARM_NAME);
  }

  chrome.alarms.create(ALARM_NAME, { when: timerState.endsAt });
  return Promise.resolve();
}

function getCurrentIntervals() {
  return timerState.customIntervalsByNight?.[timerState.selectedNight] || [];
}

function renderSchedule() {
  const currentIntervals = getCurrentIntervals();
  elements.firstInterval.value = String(getIntervalMinutes(timerState.selectedNight, 0, currentIntervals));
  elements.secondInterval.value = String(getIntervalMinutes(timerState.selectedNight, 1, currentIntervals));
  elements.thirdInterval.value = String(getIntervalMinutes(timerState.selectedNight, 2, currentIntervals));
}

function renderTimer() {
  const remainingMs = getRemainingMs(timerState);
  const isReady = timerState.isDue || (timerState.isRunning && !timerState.isPaused && remainingMs === 0);
  const isActive = timerState.isRunning && !timerState.isDue;
  const currentCheckLabel = getCheckLabel(timerState.checkIndex);
  const currentIntervalMinutes = getIntervalMinutes(timerState.selectedNight, timerState.checkIndex, getCurrentIntervals());

  elements.nightSelect.value = String(timerState.selectedNight);
  elements.nightSelect.disabled = timerState.isRunning;
  elements.checkLabel.textContent = isReady ? "Check-in time" : currentCheckLabel;
  elements.timerDisplay.textContent = isReady ? "Ready" : formatDuration(remainingMs || currentIntervalMinutes * 60 * 1000);
  elements.timerStatus.textContent = isReady
    ? "When you are ready, log this check-in to begin the next interval."
    : timerState.isPaused
      ? "Paused — your remaining time is saved."
      : isActive
        ? "Timer is running."
        : "Ready when you are.";
  elements.startButton.hidden = timerState.isRunning;
  elements.pauseButton.hidden = !isActive;
  elements.pauseButton.textContent = timerState.isPaused ? "Resume" : "Pause";
  elements.skipButton.hidden = !isActive;
  elements.checkInButton.hidden = !isReady;
  renderSchedule();
}

function startClockUpdates() {
  if (clockIntervalId !== null) {
    return;
  }

  clockIntervalId = window.setInterval(onClockTick, CLOCK_UPDATE_INTERVAL_MS);
}

function stopClockUpdates() {
  if (clockIntervalId === null) {
    return;
  }

  window.clearInterval(clockIntervalId);
  clockIntervalId = null;
}

function onClockTick() {
  if (!timerState.isRunning || timerState.isPaused || timerState.isDue) {
    return;
  }

  if (getRemainingMs(timerState) === 0) {
    timerState = { ...timerState, isDue: true, endsAt: null, remainingMs: 0 };
    saveTimerState().then(scheduleCurrentAlarm);
  }

  renderTimer();
}

function onNightChange(event) {
  timerState = {
    ...DEFAULT_TIMER_STATE,
    selectedNight: Number(event.target.value),
    customIntervalsByNight: timerState.customIntervalsByNight || {}
  };
  saveTimerState().then(renderTimer);
}

function onStartClick() {
  timerState = buildNextTimerState(timerState, Date.now(), getCurrentIntervals());
  saveTimerState().then(scheduleCurrentAlarm).then(renderTimer);
}

function onPauseClick() {
  timerState = timerState.isPaused ? resumeTimerState(timerState) : pauseTimerState(timerState);
  saveTimerState().then(scheduleCurrentAlarm).then(renderTimer);
}

function onCheckInClick() {
  timerState = buildNextTimerState(timerState, Date.now(), getCurrentIntervals());
  saveTimerState().then(scheduleCurrentAlarm).then(renderTimer);
}

function onSkipClick() {
  timerState = buildNextTimerState({ ...timerState, isDue: true }, Date.now(), getCurrentIntervals());
  saveTimerState().then(scheduleCurrentAlarm).then(renderTimer);
}

function onResetClick() {
  timerState = {
    ...DEFAULT_TIMER_STATE,
    selectedNight: timerState.selectedNight,
    customIntervalsByNight: timerState.customIntervalsByNight || {}
  };
  saveTimerState().then(scheduleCurrentAlarm).then(renderTimer);
}

function onIntervalChange() {
  const inputElements = [elements.firstInterval, elements.secondInterval, elements.thirdInterval];
  const previousIntervals = getCurrentIntervals();
  const updatedIntervals = inputElements.map(normalizeIntervalInput);
  timerState = {
    ...timerState,
    customIntervalsByNight: {
      ...(timerState.customIntervalsByNight || {}),
      [timerState.selectedNight]: updatedIntervals
    }
  };
  timerState = adjustActiveTimerInterval(timerState, previousIntervals, updatedIntervals);
  saveTimerState().then(scheduleCurrentAlarm).then(renderTimer);
}

function normalizeIntervalInput(input) {
  const parsedValue = Number(input.value);
  const fallbackValue = getIntervalMinutes(timerState.selectedNight, inputElementsIndex(input), getCurrentIntervals());
  const validValue = Number.isFinite(parsedValue) ? Math.round(parsedValue) : fallbackValue;
  return Math.min(MAX_INTERVAL_MINUTES, Math.max(MIN_INTERVAL_MINUTES, validValue));
}

function inputElementsIndex(input) {
  return [elements.firstInterval, elements.secondInterval, elements.thirdInterval].indexOf(input);
}

function addListeners() {
  elements.nightSelect.addEventListener("change", onNightChange);
  elements.startButton.addEventListener("click", onStartClick);
  elements.pauseButton.addEventListener("click", onPauseClick);
  elements.skipButton.addEventListener("click", onSkipClick);
  elements.checkInButton.addEventListener("click", onCheckInClick);
  elements.resetButton.addEventListener("click", onResetClick);
  elements.firstInterval.addEventListener("change", onIntervalChange);
  elements.secondInterval.addEventListener("change", onIntervalChange);
  elements.thirdInterval.addEventListener("change", onIntervalChange);
  window.addEventListener("pagehide", teardown);

  return removeListeners;
}

function removeListeners() {
  elements.nightSelect.removeEventListener("change", onNightChange);
  elements.startButton.removeEventListener("click", onStartClick);
  elements.pauseButton.removeEventListener("click", onPauseClick);
  elements.skipButton.removeEventListener("click", onSkipClick);
  elements.checkInButton.removeEventListener("click", onCheckInClick);
  elements.resetButton.removeEventListener("click", onResetClick);
  elements.firstInterval.removeEventListener("change", onIntervalChange);
  elements.secondInterval.removeEventListener("change", onIntervalChange);
  elements.thirdInterval.removeEventListener("change", onIntervalChange);
  window.removeEventListener("pagehide", teardown);
}

function teardown() {
  stopClockUpdates();
  removeListeners();
}

function initialize() {
  getStoredTimerState().then((storedTimerState) => {
    timerState = storedTimerState;
    if (timerState.isRunning && !timerState.isPaused && !timerState.isDue && getRemainingMs(timerState) === 0) {
      timerState = { ...timerState, isDue: true, endsAt: null, remainingMs: 0 };
      saveTimerState().then(scheduleCurrentAlarm);
    }

    renderTimer();
    startClockUpdates();
    addListeners();
  });
}

function onDomContentLoaded() {
  document.removeEventListener("DOMContentLoaded", onDomContentLoaded);
  initialize();
}

document.addEventListener("DOMContentLoaded", onDomContentLoaded);
