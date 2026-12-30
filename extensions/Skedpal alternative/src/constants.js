export const DEFAULT_TASK_DURATION_MIN = 30;
export const DEFAULT_TASK_MIN_BLOCK_MIN = 15;
export const TASK_DURATION_STEP_MIN = 15;
export const DEFAULT_TASK_PRIORITY = 3;
export const DEFAULT_TASK_STREAK_ENABLED = false;
export const INDEX_NOT_FOUND = -1;
export const AUTO_SORT_NEW_TASKS_DEFAULT = false;
export const TASK_COMPLETION_SOUND_ENABLED_DEFAULT = true;
export const SIDEBAR_ALWAYS_OPEN_DEFAULT = false;

export const ZERO = 0;
export const ONE = 1;
export const TWO = 2;
export const THREE = 3;
export const FOUR = 4;
export const FIVE = 5;
export const SIX = 6;
export const SEVEN = 7;
export const EIGHT = 8;
export const NINE = 9;
export const EIGHTY = 80;
export const TEN = 10;
export const ELEVEN = 11;
export const TWELVE = 12;
export const THIRTEEN = 13;
export const FOURTEEN = 14;
export const FIFTEEN = 15;
export const SIXTEEN = 16;
export const EIGHTEEN = 18;
export const TWENTY = 20;
export const TWENTY_ONE = 21;
export const TWENTY_THREE = 23;
export const TWENTY_FOUR = 24;
export const TWENTY_NINE = 29;
export const THIRTY_ONE = 31;
export const THIRTY_SIX = 36;
export const FORTY = 40;
export const FORTY_FIVE = 45;
export const FORTY_SIX = 46;
export const FIFTY = 50;
export const FIFTY_NINE = 59;
export const SIXTY = 60;
export const SIXTY_FOUR = 64;
export const NINETY = 90;
export const ONE_HUNDRED = 100;
export const ONE_TWENTY = 120;
export const TWO_FIFTY = 250;
export const TWO_FIFTY_FIVE = 255;
export const TWO_THOUSAND_FIVE_HUNDRED = 2500;
export const TWO_SIXTY = 260;
export const THREE_SIXTY = 360;
export const THREE_THOUSAND_FIVE_HUNDRED = 3500;
export const FOUR_TWENTY = 420;
export const THREE_SIXTY_FIVE = 365;
export const SIX_THOUSAND_FIVE_HUNDRED = 6500;
export const END_OF_DAY_MS = 999;
export const PERCENT_LABEL_CAP = 999;
export const MAX_INT_32 = 2147483647;

export const MS_PER_SECOND = 1000;
export const SECONDS_PER_MINUTE = SIXTY;
export const MINUTES_PER_HOUR = SIXTY;
export const HOURS_PER_DAY = TWENTY_FOUR;
export const DAYS_PER_WEEK = SEVEN;
export const DAYS_PER_YEAR = THREE_SIXTY_FIVE;
export const MS_PER_MINUTE = SECONDS_PER_MINUTE * MS_PER_SECOND;
export const MS_PER_HOUR = MINUTES_PER_HOUR * MS_PER_MINUTE;
export const MS_PER_DAY = HOURS_PER_DAY * MS_PER_HOUR;

export const END_OF_DAY_HOUR = TWENTY_THREE;
export const END_OF_DAY_MINUTE = FIFTY_NINE;
export const END_OF_DAY_SECOND = FIFTY_NINE;

export const OPACITY_TWENTY_TWO = 0.22;
export const OPACITY_THIRTY_FIVE = 0.35;
export const OPACITY_FORTY_FIVE = 0.45;
export const OPACITY_SIXTY = 0.6;
export const OPACITY_EIGHTY = 0.8;

export const HTTP_STATUS_UNAUTHORIZED = 401;
export const HTTP_STATUS_CONFLICT = 409;
export const HTTP_STATUS_BAD_REQUEST = 400;
export const HTTP_STATUS_TOO_MANY_REQUESTS = 429;
export const HTTP_STATUS_NOT_FOUND = 404;
export const HTTP_STATUS_FORBIDDEN = 403;
export const HTTP_STATUS_GONE = 410;

export const HALF = 0.5;
export const SORT_BEFORE = INDEX_NOT_FOUND;
export const SORT_AFTER = 1;
export const REMINDER_CADENCE_ONCE = "once";
export const REMINDER_CADENCE_REPEAT = "repeat";
export const REMINDER_REPEAT_MODE_LAST_REMINDER = "last-reminded";
export const TASK_DEADLINE_NOTIFICATION_SOURCE = "deadline-notification";
export const TASK_DATED_REMINDER_SOURCE = "dated-reminder";
export const TASK_DEADLINE_NOTIFICATION_DEFAULT_VALUE = ONE;
export const TASK_DEADLINE_NOTIFICATION_DEFAULT_UNIT = "days";
export const TASK_DEADLINE_NOTIFICATION_UNIT_OPTIONS = Object.freeze([
  { value: "minutes", label: "minutes", minutes: ONE },
  { value: "hours", label: "hours", minutes: MINUTES_PER_HOUR },
  { value: "days", label: "days", minutes: HOURS_PER_DAY * MINUTES_PER_HOUR },
  {
    value: "weeks",
    label: "weeks",
    minutes: DAYS_PER_WEEK * HOURS_PER_DAY * MINUTES_PER_HOUR
  }
]);
export const REMINDER_DAY_OPTIONS = [1, TWO, THREE, FIVE, SEVEN, FOURTEEN];
export const REMINDER_PANEL_PADDING_PX = TWELVE;
export const REMINDER_PANEL_FALLBACK_WIDTH_PX = THREE_SIXTY;
export const REMINDER_PANEL_FALLBACK_HEIGHT_PX = FOUR_TWENTY;
export const REMINDER_PANEL_ANCHOR_OFFSET_PX = TWENTY_FOUR;
export const REMINDER_PANEL_FOCUS_DELAY_MS = FIFTY;
export const TASK_CHILD_INDENT_PX = TEN;
export const TASK_TITLE_MAX_LENGTH = TWO_FIFTY;
export const TASK_TITLE_LONG_THRESHOLD = EIGHTY;
export const MOUSE_BUTTON_BACK = THREE;
export const MOUSE_BUTTON_FORWARD = FOUR;
export const TASK_NAVIGATION_HISTORY_LIMIT = FIFTY;
export const TASK_REPEAT_NONE = "none";
export const DEFAULT_TASK_REPEAT = Object.freeze({ type: TASK_REPEAT_NONE });
export const TASK_STATUS_SCHEDULED = "scheduled";
export const TASK_STATUS_UNSCHEDULED = "unscheduled";
export const TASK_STATUS_IGNORED = "ignored";
export const TASK_STATUS_COMPLETED = "completed";
export const SUBSECTION_HOLD_UNTIL_RELEASE = "until-release";
export const BULK_EDIT_HOLD_DATE_INPUT_TEST_ID = "bulk-task-hold-date-input";
export const TASK_BULK_DUPLICATE_DIALOG_ID = "task-bulk-duplicate-dialog";
export const DATE_PICKER_UNTIL_RELEASE_LABEL = "Until release";
export const DATE_PICKER_ONE_TIME_HEIGHT_PROPERTY = "--date-picker-one-time-height";
export const TIMEMAP_CREATE_TITLE = "Add TimeMap", TIMEMAP_EDIT_TITLE = "Edit TimeMap";
export const CALENDAR_SYNC_START_REQUEST_TYPE = "calendar-sync-start";
export const SUBTASK_SCHEDULE_PARALLEL = "parallel";
export const SUBTASK_SCHEDULE_SEQUENTIAL = "sequential";
export const SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE = "sequential-single";
export const TASK_DETAIL_SUBTASK_SCHEDULE_OPTIONS = Object.freeze([{ value: SUBTASK_SCHEDULE_PARALLEL, label: "Parallel" }, { value: SUBTASK_SCHEDULE_SEQUENTIAL, label: "Sequential" }, { value: SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE, label: "Sequential (one at a time)" }]);
export const TASK_SCHEDULE_GROUP_MODE_SAME_DAY = "same-day";
export const SUBTASK_ORDER_OFFSET = 0.01;
export const SCHEDULE_RELEVANT_TASK_FIELDS = Object.freeze([
  "durationMin",
  "minBlockMin",
  "priority",
  "deadline",
  "startFrom",
  "timeMapIds",
  "availabilityRules",
  "timeMapOverrides",
  "section",
  "subsection",
  "order",
  "subtaskParentId",
  "subtaskScheduleMode",
  "repeat",
  "repeatAnchor",
  "schedulingHoldUntil",
  "streakEnabled",
  "completed",
  "completedAt",
  "completedOccurrences"
]);
export const EXTERNAL_CALENDAR_TIMEMAP_PREFIX = "external-calendar:";
export const GOOGLE_CALENDAR_TASK_ID_PREFIX = "google-calendar-task:";
export const COMPLETED_TASK_RETENTION_DAYS = 30;
export const IMPORTED_CALENDAR_TASK_COMPLETION_RETENTION_DAYS = 90;
export const IMPORTED_CALENDAR_TASK_DELETION_RETENTION_DAYS = 90;
export const DEFAULT_SCHEDULING_HORIZON_DAYS = FOURTEEN;
export const DEFAULT_SCHEDULE_GROUP_WINDOW_DAYS = DAYS_PER_WEEK;
export const SCHEDULE_GROUP_WINDOW_DAYS_MIN = ONE;
export const SCHEDULE_GROUP_WINDOW_DAYS_MAX = SIXTY;
export const SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS = Object.freeze({
  enabled: "scheduleIssueNotificationsEnabled",
  signature: "needsSchedulingNoticeSignature",
  count: "needsSchedulingNoticeCount",
  runAt: "needsSchedulingNoticeRunAt"
});
export const STALE_ONE_OFF_TASK_DAYS_DEFAULT = FOURTEEN;
export const STALE_ONE_OFF_TASK_DAYS_MIN = ONE;
export const STALE_ONE_OFF_TASK_DAYS_MAX = DAYS_PER_YEAR;
export const STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY = "staleOneOffNotificationSnoozes";
export const FLEXIBLE_REPEAT_WINDOW_DAYS = THREE;
export const WEEKLY_REPEAT_MINIMUM_GAP_DEFAULT_HOURS = TWO;
export const JSON_INDENT = TWO;
export const CALENDAR_EVENT_MODAL_MARGIN_PX = TWELVE;
export const CALENDAR_LIST_CACHE_KEY = "google-calendar-list";
export const CALENDAR_EVENTS_CACHE_PREFIX = "google-calendar-events:v2:";
export const CALENDAR_EXTERNAL_BUFFER_HOURS = TWO;
export const CALENDAR_EXTERNAL_CACHE_TTL_MS = SIXTY * MS_PER_MINUTE;
export const CALENDAR_EXTERNAL_PREFETCH_DELAY_MS = TWO_FIFTY;
export const GOOGLE_CALENDAR_TRANSPARENCY_BUSY = "opaque";
export const GOOGLE_CALENDAR_TRANSPARENCY_FREE = "transparent";
export const SPLIT_VIEW_FOCUS_OFFSET_PX = 72;
export const SPLIT_VIEW_FOCUS_PADDING_PX = SIXTEEN;
export const NEXT_MONTH_OFFSET = ONE;
export const ENTER_KEY = "Enter";
export const SPACE_KEY = " ";
export const ESC_KEY = "Escape";
export const HORIZON_PERSIST_DEBOUNCE_MS = TWO_FIFTY;
export const TEMPLATE_SORTABLE_STYLE_ID = "task-template-sortable-styles";
export const ADD_TASK_ROW_TEST_ID = "task-add-row";
export const ADD_TASK_BUTTON_TEST_ID = "task-add-button";
export const ADD_TASK_INPUT_TEST_ID = "task-add-input";
export const ADD_TASK_GRAMMAR_WRAP_TEST_ID = "task-add-grammar-wrap";
export const ADD_TASK_GRAMMAR_BUTTON_TEST_ID = "task-add-grammar-btn";
export const ADD_TASK_GRAMMAR_DEFAULT_LABEL = "Fix grammar";
export const DEFAULT_FIX_GRAMMAR_PROMPT = "Correct grammar, spelling, and punctuation while preserving the original meaning.";
export const TASK_TITLE_GRAMMAR_UNDO_BANNER_MESSAGE = "Grammar fixed.";
export const TASK_NOTES_GRAMMAR = Object.freeze({
  buttonTestId: "task-notes-grammar",
  textSelector: ":is(.ce-paragraph,.ce-header,.cdx-list__item-content,.task-notes-text-block)[contenteditable='true']",
  protectedSelector: "a, code, [contenteditable='false']",
  label: ADD_TASK_GRAMMAR_DEFAULT_LABEL,
  busyLabel: "Fixing grammar…",
  successLabel: "Grammar fixed",
  suggestedTitleLabel: "Suggested title",
  undoLabel: "Undo grammar fix",
  unchangedLabel: "No grammar changes",
  errorLabel: "Could not fix grammar"
});
export const APP_VERSION_LABEL_PREFIX = "v";
export const TIME_MAP_MODE_KEEP = "keep";
export const TIME_MAP_MODE_REPLACE = "replace";
export const TIME_MAP_RULE_MODE_REGULAR = "regular";
export const TIME_MAP_RULE_MODE_FALLBACK = "fallback";
export const DEFAULT_WORK_TIMEMAP = Object.freeze({
  id: "timemap-work-default",
  name: "Work",
  color: "#22c55e",
  skipHolidays: false,
  holidayFallbackTimeMapIds: Object.freeze([]),
  rules: Object.freeze([
    Object.freeze({ day: ONE, startTime: "08:00", endTime: "17:00", mode: TIME_MAP_RULE_MODE_REGULAR }),
    Object.freeze({ day: TWO, startTime: "08:00", endTime: "17:00", mode: TIME_MAP_RULE_MODE_REGULAR }),
    Object.freeze({ day: THREE, startTime: "08:00", endTime: "17:00", mode: TIME_MAP_RULE_MODE_REGULAR }),
    Object.freeze({ day: FOUR, startTime: "08:00", endTime: "17:00", mode: TIME_MAP_RULE_MODE_REGULAR }),
    Object.freeze({ day: FIVE, startTime: "08:00", endTime: "17:00", mode: TIME_MAP_RULE_MODE_REGULAR })
  ])
});
export const PRIORITY_MIN = ONE;
export const PRIORITY_MAX = FIVE;
export const UPCOMING_OCCURRENCE_LOOKAHEAD_DAYS = THREE_SIXTY_FIVE;
export const REPORT_MISSED_FILL_COLOR = "rgba(var(--color-orange-500-rgb), 0.18)";
export const BACKUP_FILENAME_PAD_LENGTH = TWO;
export const REPEAT_COMPLETE_OUT_OF_RANGE_ID = "repeat-complete-out-of-range";
export const REPEAT_COMPLETE_COMPLETED_ID = "repeat-complete-completed";
export const REPEAT_COMPLETE_PREVIEW_LIMIT = THREE;
export const REPEAT_COMPLETE_COMPLETED_LIMIT = THREE;

export const GROQ_BASE_URL = "https://api.groq.com/openai/v1/chat/completions";
export const GROQ_MODEL = "openai/gpt-oss-120b";
export const GROQ_TASK_LIST_TEMPERATURE = 0.4;
export const GROQ_TASK_LIST_MAX_COMPLETION_TOKENS = 700;
export const GROQ_TASK_TITLE_GRAMMAR_TEMPERATURE = 0.2;
export const GROQ_TASK_TITLE_GRAMMAR_MAX_COMPLETION_TOKENS = TWO_FIFTY;
export const GROQ_TASK_TITLE_GRAMMAR_REQUEST_ATTEMPTS = TWO;
export const GROQ_GRAMMAR_JSON_MAX_COMPLETION_TOKENS = 4096;
export const TASK_TITLE_GRAMMAR_BATCH_SIZE = 16;
export const GROQ_RATE_LIMIT_FALLBACK_MODELS = Object.freeze([
  "openai/gpt-oss-20b",
  "qwen/qwen3-32b"
]);
export const CODEX_CHAT_HOST_NAME = "com.skedpal_scheduler.codex_chat";
export const CODEX_CHAT_REQUEST_TYPE = "codex-chat";
export const CODEX_CHAT_STOPPED_ERROR = "Codex chat stopped.";
export const CODEX_CHAT_TIMEOUT_MS = ONE_TWENTY * MS_PER_SECOND;
export const CALENDAR_EVENT_MODAL_TASK_EYEBROW = "Scheduled task";
export const CALENDAR_EVENT_MODAL_EXTERNAL_EYEBROW = "Google Calendar";
export const GOOGLE_CALENDAR_SKEDPAL_SOURCE = "personal-skedpal";
export const GOOGLE_CALENDAR_SKEDPAL_SOURCE_KEY = "skedpalSource";
export const GOOGLE_CALENDAR_SKEDPAL_TASK_ID_KEY = "skedpalTaskId";
export const GOOGLE_CALENDAR_SKEDPAL_INSTANCE_ID_KEY = "skedpalInstanceId";
export const GOOGLE_CALENDAR_SKEDPAL_OCCURRENCE_ID_KEY = "skedpalOccurrenceId";
export const GOOGLE_CALENDAR_SKEDPAL_SYNC_NAME = "Skedpal Sync";
export const GOOGLE_CALENDAR_SKEDPAL_TASKS_NAME = "Skedpal Tasks";
export const GOOGLE_CALENDAR_SYNC_JOB_CACHE_KEY = "google-calendar-sync-job";
export const GOOGLE_CALENDAR_SYNC_START_ALARM_NAME = "skedpal-calendar-sync-start";
export const GOOGLE_CALENDAR_SYNC_MIN_DAYS = ONE;
export const RESCHEDULE_SYNC_MIN_DELAY_MS = 300;
export const RESCHEDULE_SYNC_MAX_DELAY_MS = 500;
export const CREATE_TASK_MENU_ID = "skedpal-create-task";
export const CREATE_TASK_QUICK_MENU_ID = "skedpal-quick-create-task";
export const OPEN_NOTEPAD_MENU_ID = "skedpal-open-notepad";
export const CREATE_TASK_MENU_TITLE = "Create task…";
export const CREATE_TASK_QUICK_MENU_TITLE = "⚡ Quick create";
export const OPEN_NOTEPAD_MENU_TITLE = "Open Notepad";
export const CREATE_TASK_OVERLAY_SCRIPT = "src/content/create-task-overlay.js";
export const ONLINE_NOTEPAD_URL = "https://onlinenotepad.org/notepad";
export const SPLIT_VIEW_ID_NONE = -1;
export const GOOGLE_API_BASE = "https://www.googleapis.com/calendar/v3";
export const DB_NAME = "personal-skedpal";
export const DB_VERSION = 7;
export const DEFAULT_CALENDAR_IDS = [
  "951d3b2328ace2ababeb5e28228a9bcefa20851a5de9e810dfd8e4ad49277d3c@group.calendar.google.com",
  "dohdat@gmail.com"
];
export const CALENDAR_COLOR_OVERRIDES = {
  "951d3b2328ace2ababeb5e28228a9bcefa20851a5de9e810dfd8e4ad49277d3c@group.calendar.google.com": "#a479b1",
  "dohdat@gmail.com": "#63ca00"
};
