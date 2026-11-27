export const ALARM_NAME = "ferber-next-check";
export const BADGE_REFRESH_ALARM_NAME = "ferber-badge-refresh";
export const BADGE_REFRESH_INTERVAL_MINUTES = 0.5;
export const BADGE_REFRESH_INTERVAL_MS = 1000;
export const BADGE_COLORS = {
  active: "#7C3AED",
  due: "#C2410C",
  paused: "#64748B"
};
export const DEFAULT_NIGHT = 1;
export const DEFAULT_TIMER_STATE = {
  selectedNight: DEFAULT_NIGHT,
  checkIndex: 0,
  endsAt: null,
  remainingMs: null,
  isRunning: false,
  isPaused: false,
  isDue: false,
  customIntervalsByNight: {}
};
export const NIGHT_SCHEDULES = [
  { night: 1, intervals: [3, 5, 10] },
  { night: 2, intervals: [5, 10, 12] },
  { night: 3, intervals: [10, 12, 15] },
  { night: 4, intervals: [12, 15, 17] },
  { night: 5, intervals: [15, 17, 20] },
  { night: 6, intervals: [17, 20, 25] },
  { night: 7, intervals: [20, 25, 30] }
];
export const CHECK_LABELS = ["First check", "Second check", "Third check", "Next check"];
export const STORAGE_KEY = "ferberTimerState";
export const HISTORY_STORAGE_KEY = "ferberCheckInHistory";
export const MINUTE_IN_MS = 60 * 1000;
export const CLOCK_UPDATE_INTERVAL_MS = 250;
export const MIN_INTERVAL_MINUTES = 1;
export const MAX_INTERVAL_MINUTES = 120;
export const NOTIFICATION_ID = "ferber-check-in-ready";
export const CLOSE_TIMER_WINDOW_MESSAGE = "ferber-close-timer-window";
export const NOTIFICATION_OPTIONS = {
  type: "basic",
  iconUrl: "icons/ferber-baby.png",
  title: "Check-in time",
  message: "Your next check-in interval is complete."
};
