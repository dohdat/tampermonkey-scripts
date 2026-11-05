import { getIntervalMs, getRemainingMs } from "./timer.js";

export function createCheckInHistoryEntry(timerState, intervalOverrides, checkedInAt = Date.now(), waitedMs) {
  return {
    checkedInAt,
    dateKey: getLocalDateKey(checkedInAt),
    night: timerState.selectedNight,
    checkNumber: timerState.checkIndex + 1,
    waitedMs: waitedMs ?? getIntervalMs(timerState.selectedNight, timerState.checkIndex, intervalOverrides)
  };
}

export function getElapsedWaitMs(timerState, intervalOverrides, now = Date.now()) {
  const intervalMs = getIntervalMs(timerState.selectedNight, timerState.checkIndex, intervalOverrides);
  return Math.max(0, intervalMs - getRemainingMs(timerState, now));
}

export function getDailyHistorySummaries(history) {
  const summariesByDate = new Map();

  history.forEach((entry) => {
    const currentSummary = summariesByDate.get(entry.dateKey) || {
      dateKey: entry.dateKey,
      checkInCount: 0,
      totalWaitedMs: 0
    };
    currentSummary.checkInCount += 1;
    currentSummary.totalWaitedMs += entry.waitedMs;
    summariesByDate.set(entry.dateKey, currentSummary);
  });

  return [...summariesByDate.values()].sort((left, right) => right.dateKey.localeCompare(left.dateKey));
}

export function getRecentDailyHistorySummaries(history, dayCount = 7, now = Date.now()) {
  const summariesByDate = new Map(
    getDailyHistorySummaries(history).map((summary) => [summary.dateKey, summary])
  );

  return Array.from({ length: dayCount }, (_, index) => {
    const dateKey = getDateKeyAtOffset(now, dayCount - index - 1);
    return summariesByDate.get(dateKey) || {
      dateKey,
      checkInCount: 0,
      totalWaitedMs: 0
    };
  });
}

export function formatWaitDuration(milliseconds) {
  const totalMinutes = Math.round(milliseconds / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes} min`;
  }

  return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
}

export function getLocalDateKey(timestamp) {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getDateKeyAtOffset(timestamp, dayOffset) {
  const date = new Date(timestamp);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - dayOffset);
  return getLocalDateKey(date.getTime());
}
