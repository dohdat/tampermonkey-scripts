import {
  FIFTEEN,
  FIVE,
  FOURTEEN,
  MINUTES_PER_HOUR,
  MS_PER_DAY,
  ONE,
  TEN,
  TWO,
  TWENTY_FOUR,
  ZERO
} from "../constants.js";

export const TASK_PRIORITY_COLOR_HEX = Object.freeze({
  1: "#22c55f",
  2: "#a3e635",
  3: "#38bdf9",
  4: "#fbbf25",
  5: "#e41e40"
});

export const TASK_BACKGROUND_NONE_COLOR_HEX = "#94a3b8";

export const GOOGLE_CALENDAR_EVENT_COLORS = Object.freeze([
  { id: "1", hex: "#a4bdfc" },
  { id: "2", hex: "#7ae7bf" },
  { id: "3", hex: "#dbadff" },
  { id: "4", hex: "#ff887c" },
  { id: "5", hex: "#fbd75b" },
  { id: "6", hex: "#ffb878" },
  { id: "7", hex: "#46d6db" },
  { id: "8", hex: "#e1e1e1" },
  { id: "9", hex: "#5484ed" },
  { id: "10", hex: "#51b749" },
  { id: "11", hex: "#dc2127" }
]);

export const GOOGLE_CALENDAR_SYNC_LOOKBACK_DAYS = 3;
export const GOOGLE_CALENDAR_TASK_IMPORT_LOOKBACK_DAYS = 7;
export const CALENDAR_DEFAULT_VIEW_MODE = "three";
export const CALENDAR_SPLIT_VIEW_MODE = "day";
export const BACKUP_AUTO_INTERVAL_DAYS = FOURTEEN;
export const BACKUP_AUTO_INTERVAL_MS = BACKUP_AUTO_INTERVAL_DAYS * MS_PER_DAY;
export const AUTO_RESCHEDULE_DEFAULT = false;
export const THEME_BOOTSTRAP_STORAGE_KEY = "skedpal-theme-id-v1";
export const AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT = ZERO;
export const AUTO_RESCHEDULE_INTERVAL_HOURS_LEGACY = TWO;
export const AUTO_RESCHEDULE_INTERVAL_HOURS_MAX = TWENTY_FOUR;
export const AUTO_RESCHEDULE_INTERVAL_MINUTES_MAX =
  AUTO_RESCHEDULE_INTERVAL_HOURS_MAX * MINUTES_PER_HOUR;
export const AUTO_RESCHEDULE_ALARM_NAME = "skedpal-auto-reschedule";
export const AUTO_RESCHEDULE_LAST_RUN_DEFAULT = null;
export const GOOGLE_CALENDAR_EVENT_REMINDER_ALARM_NAME =
  "skedpal-google-calendar-event-reminder";
export const GOOGLE_CALENDAR_EVENT_REMINDER_CACHE_KEY =
  "google-calendar-event-reminder";
export const GOOGLE_CALENDAR_EVENT_REMINDER_DEFAULT_MINUTES = 1;
export const GOOGLE_CALENDAR_EVENT_REMINDER_MIN_MINUTES = ZERO;
export const GOOGLE_CALENDAR_EVENT_REMINDER_MAX_MINUTES = TWENTY_FOUR * MINUTES_PER_HOUR;
export const GOOGLE_CALENDAR_EVENT_REMINDER_OPTION_MINUTES = Object.freeze([
  ZERO,
  ONE,
  FIVE,
  TEN,
  FIFTEEN,
  TWO * FIFTEEN,
  MINUTES_PER_HOUR,
  TWO * MINUTES_PER_HOUR,
  TWENTY_FOUR * MINUTES_PER_HOUR
]);
export const GOOGLE_CALENDAR_EVENT_REMINDER_LOOKAHEAD_DAYS = TWO;
export const GOOGLE_CALENDAR_EVENT_REMINDER_NOTIFICATION_ID_KEY_MAX = 180;
export const TASK_DEADLINE_REMINDER_ALARM_NAME = "skedpal-task-deadline-reminder";
export const TASK_DEADLINE_REMINDER_NOTIFICATION_ID_KEY_MAX = 180;
export const SUBSECTION_DEADLINE_MODE_DATE = "date";
export const SUBSECTION_DEADLINE_MODE_DAYS = "days";
export const CALENDAR_OPTIMISTIC_CREATE_ID_PREFIX = "optimistic-create:";
