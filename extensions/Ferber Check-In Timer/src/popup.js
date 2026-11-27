import {
  ALARM_NAME,
  CLOCK_UPDATE_INTERVAL_MS,
  CLOSE_TIMER_WINDOW_MESSAGE,
  DEFAULT_TIMER_STATE,
  HISTORY_STORAGE_KEY,
  MAX_INTERVAL_MINUTES,
  MIN_INTERVAL_MINUTES,
  STORAGE_KEY
} from "./core/constants.js";
import {
  adjustActiveTimerInterval,
  buildNextTimerState,
  completeTimerSession,
  formatDuration,
  getCheckLabel,
  getIntervalMinutes,
  getRemainingMs,
  pauseTimerState,
  resumeTimerState
} from "./core/timer.js";
import {
  createCheckInHistoryEntry,
  formatWaitDuration,
  getDailyHistorySummaries,
  getElapsedWaitMs,
  getLocalDateKey,
  getRecentDailyHistorySummaries
} from "./core/history.js";

let timerState = { ...DEFAULT_TIMER_STATE };
let checkInHistory = [];
let clockIntervalId = null;
let isCompletingDone = false;

const elements = {
  nightSelect: document.querySelector("#night-select"),
  checkLabel: document.querySelector("#check-label"),
  timerDisplay: document.querySelector("#timer-display"),
  timerStatus: document.querySelector("#timer-status"),
  doneButton: document.querySelector("#done-button"),
  startButton: document.querySelector("#start-button"),
  pauseButton: document.querySelector("#pause-button"),
  skipButton: document.querySelector("#skip-button"),
  checkInButton: document.querySelector("#check-in-button"),
  resetButton: document.querySelector("#reset-button"),
  firstInterval: document.querySelector("#first-interval"),
  secondInterval: document.querySelector("#second-interval"),
  thirdInterval: document.querySelector("#third-interval"),
  historySummary: document.querySelector("#history-summary"),
  historyChart: document.querySelector("#history-chart"),
  historyList: document.querySelector("#history-list")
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

function getStoredCheckInHistory() {
  return chrome.storage.local.get(HISTORY_STORAGE_KEY).then((result) =>
    Array.isArray(result[HISTORY_STORAGE_KEY]) ? result[HISTORY_STORAGE_KEY] : []
  );
}

function saveCheckInHistory() {
  return chrome.storage.local.set({ [HISTORY_STORAGE_KEY]: checkInHistory });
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
  renderHistory();
}

function renderHistory() {
  const summaries = getDailyHistorySummaries(checkInHistory);
  const todayKey = getLocalDateKey(Date.now());
  const todaySummary = summaries.find((summary) => summary.dateKey === todayKey);

  elements.historySummary.textContent = todaySummary
    ? `Today: ${formatCheckInCount(todaySummary.checkInCount)} · ${formatWaitDuration(todaySummary.totalWaitedMs)} waiting.`
    : "No check-ins logged today.";
  renderHistoryChart();
  elements.historyList.replaceChildren(...summaries.map(createHistoryRow));
}

function renderHistoryChart() {
  const chartSummaries = getRecentDailyHistorySummaries(checkInHistory);
  const maxCheckInCount = Math.max(1, ...chartSummaries.map((summary) => summary.checkInCount));

  elements.historyChart.replaceChildren(
    ...chartSummaries.map((summary) => createHistoryChartColumn(summary, maxCheckInCount))
  );
}

function createHistoryChartColumn(summary, maxCheckInCount) {
  const column = document.createElement("li");
  const value = document.createElement("span");
  const track = document.createElement("span");
  const bar = document.createElement("span");
  const label = document.createElement("span");
  const barHeight = summary.checkInCount === 0
    ? 0
    : Math.max(18, (summary.checkInCount / maxCheckInCount) * 100);

  column.className = "history-chart-column";
  column.dataset.testSkedpal = "ferber-history-chart-column";
  column.title = `${formatHistoryDate(summary.dateKey)}: ${formatCheckInCount(summary.checkInCount)} · ${formatWaitDuration(summary.totalWaitedMs)}`;
  value.className = "history-chart-value";
  value.dataset.testSkedpal = "ferber-history-chart-value";
  value.textContent = String(summary.checkInCount);
  track.className = "history-chart-bar-track";
  track.dataset.testSkedpal = "ferber-history-chart-track";
  bar.className = `history-chart-bar${summary.checkInCount === 0 ? " is-empty" : ""}`;
  bar.dataset.testSkedpal = "ferber-history-chart-bar";
  bar.style.setProperty("--history-chart-bar-height", `${barHeight}%`);
  label.className = "history-chart-label";
  label.dataset.testSkedpal = "ferber-history-chart-label";
  label.textContent = formatHistoryChartDay(summary.dateKey);
  track.append(bar);
  column.append(value, track, label);
  return column;
}

function createHistoryRow(summary) {
  const row = document.createElement("li");
  const date = document.createElement("strong");
  const details = document.createElement("span");

  row.className = "history-row";
  row.dataset.testSkedpal = "ferber-history-row";
  date.dataset.testSkedpal = "ferber-history-date";
  details.dataset.testSkedpal = "ferber-history-details";
  date.textContent = formatHistoryDate(summary.dateKey);
  details.textContent = `${formatCheckInCount(summary.checkInCount)} · ${formatWaitDuration(summary.totalWaitedMs)}`;
  row.append(date, details);
  return row;
}

function formatCheckInCount(checkInCount) {
  return `${checkInCount} ${checkInCount === 1 ? "check-in" : "check-ins"}`;
}

function formatHistoryDate(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" })
    .format(new Date(year, month - 1, day));
}

function formatHistoryChartDay(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { weekday: "short" })
    .format(new Date(year, month - 1, day));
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

function closeTimerWindow() {
  chrome.runtime.sendMessage({ type: CLOSE_TIMER_WINDOW_MESSAGE });
}

function onDoneClick() {
  if (isCompletingDone) {
    return;
  }

  if (!timerState.isRunning) {
    closeTimerWindow();
    return;
  }

  isCompletingDone = true;
  elements.doneButton.disabled = true;
  const checkedInAt = Date.now();
  const intervals = getCurrentIntervals();
  const waitedMs = getElapsedWaitMs(timerState, intervals, checkedInAt);
  if (waitedMs > 0) {
    checkInHistory = [
      createCheckInHistoryEntry(timerState, intervals, checkedInAt, waitedMs),
      ...checkInHistory
    ];
  }
  timerState = completeTimerSession(timerState);
  Promise.all([saveTimerState(), saveCheckInHistory()])
    .then(scheduleCurrentAlarm)
    .then(closeTimerWindow)
    .catch(onDoneSaveError);
}

function onDoneSaveError(error) {
  console.warn("Ferber check-in could not be logged before closing.", error);
  isCompletingDone = false;
  elements.doneButton.disabled = false;
}

function onPauseClick() {
  timerState = timerState.isPaused ? resumeTimerState(timerState) : pauseTimerState(timerState);
  saveTimerState().then(scheduleCurrentAlarm).then(renderTimer);
}

function onCheckInClick() {
  const checkedInAt = Date.now();
  checkInHistory = [
    createCheckInHistoryEntry(timerState, getCurrentIntervals(), checkedInAt),
    ...checkInHistory
  ];
  timerState = buildNextTimerState(timerState, Date.now(), getCurrentIntervals());
  Promise.all([saveTimerState(), saveCheckInHistory()]).then(scheduleCurrentAlarm).then(renderTimer);
}

function onSkipClick() {
  timerState = buildNextTimerState({ ...timerState, isDue: true }, Date.now(), getCurrentIntervals());
  saveTimerState().then(scheduleCurrentAlarm).then(renderTimer);
}

function onResetClick() {
  timerState = completeTimerSession(timerState);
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
  elements.doneButton.addEventListener("click", onDoneClick);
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
  elements.doneButton.removeEventListener("click", onDoneClick);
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
  Promise.all([getStoredTimerState(), getStoredCheckInHistory()]).then(([storedTimerState, storedHistory]) => {
    timerState = storedTimerState;
    checkInHistory = storedHistory;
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
