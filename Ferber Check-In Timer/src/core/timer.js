import { CHECK_LABELS, DEFAULT_TIMER_STATE, MINUTE_IN_MS, NIGHT_SCHEDULES } from "./constants.js";

export function getNightSchedule(night) {
  return NIGHT_SCHEDULES.find((schedule) => schedule.night === night) || NIGHT_SCHEDULES[0];
}

export function getIntervalMinutes(night, checkIndex, intervalOverrides = []) {
  const defaultIntervals = getNightSchedule(night).intervals;
  const intervals = intervalOverrides.length === defaultIntervals.length ? intervalOverrides : defaultIntervals;
  return intervals[Math.min(checkIndex, intervals.length - 1)];
}

export function getCheckLabel(checkIndex) {
  return CHECK_LABELS[Math.min(checkIndex, CHECK_LABELS.length - 1)];
}

export function getIntervalMs(night, checkIndex, intervalOverrides) {
  return getIntervalMinutes(night, checkIndex, intervalOverrides) * MINUTE_IN_MS;
}

export function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function getRemainingMs(timerState, now = Date.now()) {
  if (!timerState.isRunning || timerState.isDue) {
    return 0;
  }

  if (timerState.isPaused) {
    return Math.max(0, timerState.remainingMs || 0);
  }

  return Math.max(0, (timerState.endsAt || now) - now);
}

export function buildNextTimerState(timerState, now = Date.now(), intervalOverrides) {
  const nextCheckIndex = timerState.isDue ? timerState.checkIndex + 1 : timerState.checkIndex;
  const nextIntervalMs = getIntervalMs(timerState.selectedNight, nextCheckIndex, intervalOverrides);
  return {
    ...timerState,
    checkIndex: nextCheckIndex,
    endsAt: now + nextIntervalMs,
    remainingMs: nextIntervalMs,
    isRunning: true,
    isPaused: false,
    isDue: false
  };
}

export function completeTimerSession(timerState) {
  return {
    ...DEFAULT_TIMER_STATE,
    selectedNight: timerState.selectedNight,
    customIntervalsByNight: timerState.customIntervalsByNight || {}
  };
}

export function pauseTimerState(timerState, now = Date.now()) {
  return {
    ...timerState,
    endsAt: null,
    remainingMs: getRemainingMs(timerState, now),
    isPaused: true
  };
}

export function resumeTimerState(timerState, now = Date.now()) {
  const remainingMs = Math.max(0, timerState.remainingMs || 0);
  return {
    ...timerState,
    endsAt: now + remainingMs,
    isPaused: false
  };
}

export function adjustActiveTimerInterval(timerState, previousIntervals, updatedIntervals, now = Date.now()) {
  if (!timerState.isRunning || timerState.isDue) {
    return timerState;
  }

  const oldIntervalMs = getIntervalMs(timerState.selectedNight, timerState.checkIndex, previousIntervals);
  const newIntervalMs = getIntervalMs(timerState.selectedNight, timerState.checkIndex, updatedIntervals);
  const elapsedMs = Math.max(0, oldIntervalMs - getRemainingMs(timerState, now));
  const newRemainingMs = Math.max(0, newIntervalMs - elapsedMs);

  if (newRemainingMs === 0) {
    return { ...timerState, endsAt: null, remainingMs: 0, isPaused: false, isDue: true };
  }

  return timerState.isPaused
    ? { ...timerState, remainingMs: newRemainingMs }
    : { ...timerState, endsAt: now + newRemainingMs, remainingMs: newRemainingMs };
}
