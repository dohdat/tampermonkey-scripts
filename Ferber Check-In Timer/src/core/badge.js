import { formatDuration, getRemainingMs } from "./timer.js";
import { BADGE_COLORS, BADGE_REFRESH_INTERVAL_MS } from "./constants.js";

export function getTimerBadge(timerState, now = Date.now()) {
  if (!timerState.isRunning) {
    return { text: "", color: BADGE_COLORS.active, title: "Ferber Check-In Timer" };
  }

  const remainingMs = getRemainingMs(timerState, now);
  if (timerState.isDue || (!timerState.isPaused && remainingMs === 0)) {
    return { text: "GO!", color: BADGE_COLORS.due, title: "Check-in time" };
  }

  const duration = formatDuration(remainingMs);
  return {
    text: formatBadgeDuration(remainingMs),
    color: timerState.isPaused ? BADGE_COLORS.paused : BADGE_COLORS.active,
    title: `${timerState.isPaused ? "Paused" : "Next check-in"}: ${duration}`
  };
}

export function getBadgeRefreshDelayMs(timerState, now = Date.now()) {
  if (!timerState.isRunning || timerState.isPaused || timerState.isDue || !timerState.endsAt) {
    return null;
  }

  const remainingMilliseconds = timerState.endsAt - now;
  if (remainingMilliseconds <= 0) {
    return null;
  }

  return (remainingMilliseconds % BADGE_REFRESH_INTERVAL_MS) || BADGE_REFRESH_INTERVAL_MS;
}

function formatBadgeDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes < 10) {
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  if (minutes < 100) {
    return `${minutes}m`;
  }

  return `${Math.ceil(minutes / 60)}h`;
}
