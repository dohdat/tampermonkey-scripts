import { DEFAULT_TASK_DURATION_MIN, EIGHT, EIGHTEEN, FIFTEEN, FIFTY, FIVE, FOURTEEN, FOUR, HOURS_PER_DAY, MINUTES_PER_HOUR, NINE, NINETY, ONE, ONE_HUNDRED, ONE_TWENTY, SEVEN, SIX, SIXTY, SIX_THOUSAND_FIVE_HUNDRED, TWO, THREE, TWELVE, TWENTY, TWENTY_FOUR, TWENTY_NINE, TWENTY_ONE, ZERO } from "../constants.js";
import { themeColors } from "./theme.js";
export * from "../constants.js";
export const dayOptions = [
  { label: "Sun", value: 0 },
  { label: "Mon", value: 1 },
  { label: "Tue", value: 2 },
  { label: "Wed", value: 3 },
  { label: "Thu", value: 4 },
  { label: "Fri", value: 5 },
  { label: "Sat", value: 6 }
];
export const TIME_MAP_MINUTES_IN_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR, TIME_MAP_MINUTE_STEP = FIFTEEN, TIME_MAP_NEW_RANGE_DURATION_MINUTES = ONE_TWENTY, TIMEMAP_DUPLICATE_PICKER_EDGE_PADDING_PX = TWELVE, TIMEMAP_DUPLICATE_DAY_PRESETS = Object.freeze([{ label: "Weekdays", days: [ONE, TWO, THREE, FOUR, FIVE] }, { label: "Weekends", days: [ZERO, SIX] }]);
export const TIME_MAP_RULE_FALLBACK_SUFFIX = " (Fallback)", CALENDAR_CREATE_CLICK_STEP_MINUTES = 30, TIME_PICKER_STEP_MINUTES = FIFTEEN;
export const CALENDAR_MODAL_LINK_LABEL_MAX_LENGTH = 36, TASK_REPEAT_DAY_MODE_DEFAULT = "completion", TASK_REPEAT_SCHEDULE_LABELS = Object.freeze({ create: "Custom...", edit: "Edit schedule..." });
export const TIME_MAP_DEFAULT_START = "07:00", TIME_MAP_DEFAULT_END = "23:00", TIMEMAP_DUPLICATE_BUTTON_LABEL = "Duplicate", TIMEMAP_DUPLICATE_PICKER_LABEL = "Copy schedule", TIMEMAP_DUPLICATE_PICKER_SUBTITLE_PREFIX = "From", TIMEMAP_DUPLICATE_APPLY_LABEL = "Copy to", TIMEMAP_DUPLICATE_CANCEL_LABEL = "Close", CALENDAR_DRAG_EDGE_NAVIGATION_PX = SIXTY, CALENDAR_DRAG_EDGE_DWELL_MS = 500;
export const TASK_TIMEMAP_OVERRIDE_EMPTY_MESSAGE = "No days selected - toggle days above to add them.", TIME_MAP_RANGE_PICKER_LABEL = "Choose an overlapping time range", TIME_MAP_RANGE_COMMAND_LABELS = Object.freeze({ remove: "Remove time range", removeDay: "Remove all time ranges for this day", close: "Close time range editor", fallback: "Use as fallback", add: "Add time range", full: "No two-hour opening on this day" });
export const CALENDAR_EVENT_DETAIL_ACTION_TIMEMAP = "timemap", CALENDAR_EVENT_DETAIL_ACTION_TASK_BATCH = "task-batch", CALENDAR_EVENT_DETAIL_ACTION_CLEAR_DATE = "clear-date", CALENDAR_EVENT_DETAIL_ACTION_EDIT_NOTES = "edit-notes";
export const CALENDAR_EVENT_MODAL_NAVIGATION_EVENT = "skedpal:calendar-event-modal-navigation";
export const TASK_AVAILABILITY_DEFAULT_START = "09:00", TASK_AVAILABILITY_DEFAULT_END = "23:59", TIME_MAP_COMPACT_LABEL_THRESHOLD_PERCENT = FOURTEEN, TIME_MAP_DRAG_THRESHOLD_PX = FOUR, TIME_MAP_EDITOR_EDGE_GAP_PX = EIGHT;
export const TIME_MAP_LABEL_HOURS = [ZERO, THREE, SIX, NINE, TWELVE, FIFTEEN, EIGHTEEN, TWENTY_ONE, TWENTY_FOUR];
export const DATE_PICKER_SUGGESTED_COUNT = THREE;
export const CALENDAR_ALL_DAY_LABEL = "All day", CALENDAR_ALL_DAY_ROW_LABEL = "All-day", CALENDAR_ALL_DAY_VISIBLE_LIMIT = TWO, CALENDAR_ALL_DAY_SPLIT_VISIBLE_LIMIT = ONE, CALENDAR_MONTH_EVENT_VISIBLE_LIMIT = THREE;
export const CALENDAR_INLINE_EVENT_MAX_DURATION_MINUTES = TWENTY_NINE, CALENDAR_TOOLBAR_HEIGHT_PROPERTY = "--calendar-toolbar-height";
export const COMPACT_WORKSPACE_MEDIA_QUERY = "(max-width: 64rem)", CALENDAR_VISIBLE_DAY_COUNT_PROPERTY = "--calendar-visible-day-count";
export const CALENDAR_HOLIDAY_RANGE_MAX_DAYS = 366;
export const CALENDAR_VIDEO_LINK_DESCRIPTION_PREFIX = "Video link:";
export const CALENDAR_TASK_BATCH_DRAG_TOOLTIP_PREFIX = "Task batch: ", CALENDAR_TASK_BATCH_DRAG_TOOLTIP_SUFFIX = ". Drag any linked task to move the batch. Shift-drag to move only this task.";
export const VIDEO_MEETING_HOST_PATTERNS = Object.freeze([/(^|\.)webex\.com$/i, /(^|\.)zoom\.us$/i, /(^|\.)meet\.google\.com$/i, /(^|\.)teams\.microsoft\.com$/i, /(^|\.)teams\.live\.com$/i, /(^|\.)meet\.jit\.si$/i, /(^|\.)jitsi\.org$/i, /(^|\.)whereby\.com$/i, /(^|\.)gotomeeting\.com$/i, /(^|\.)bluejeans\.com$/i, /(^|\.)ringcentral\.com$/i, /(^|\.)8x8\.vc$/i, /(^|\.)chime\.aws$/i]);
export const SETTINGS_TASK_ORGANIZATION_BATCH_SIZE = 20, SETTINGS_TASK_ORGANIZATION_CACHE_LIMIT = 500;
export const SETTINGS_TASK_ORGANIZATION_LOADING_LABEL = "Reviewing...";
export const DURATION_STEPPER_INCREMENT = ONE, DURATION_STEPPER_DECREMENT = -ONE, DURATION_STEPPER_HOLD_DELAY_MS = 350, DURATION_STEPPER_HOLD_INTERVAL_MS = 90;
export const DATE_PICKER_TIME_HOLD_DELAY_MS = 350, DATE_PICKER_TIME_HOLD_INTERVAL_MS = 90;
export const NUMBER_STEPPER_MAX_DECIMAL_PLACES = SIX, STRING_INDEX_NOT_FOUND = DURATION_STEPPER_DECREMENT;
export const SETTINGS_TASK_ORGANIZATION_MAX_COMPLETION_TOKENS = 8192;
export const SETTINGS_TASK_ORGANIZATION_REQUEST_TOKEN_BUDGET = SIX_THOUSAND_FIVE_HUNDRED;
export const SETTINGS_TASK_ORGANIZATION_ESTIMATED_CHARS_PER_TOKEN = THREE;
export const SETTINGS_TASK_ORGANIZATION_SPARSE_LEAF_MAX_TASKS = TWO;
export const RESCHEDULE_BUTTON_LABEL = "Reschedule", RESCHEDULE_BUTTON_LOADING_LABEL = "Rescheduling...", RESCHEDULE_CALENDAR_LOADING_LABEL = "Updating schedule…", RESCHEDULE_SCROLL_KEYS = Object.freeze([" ", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "End", "Home", "PageDown", "PageUp"]);
export const REPORT_TIMEMAP_ASSIGNED_PREVIEW_COUNT = THREE; export const REPORT_ZONE_TASK_PREVIEW_COUNT = THREE;
export const REPORT_REPEAT_TASK_PREVIEW_COUNT = THREE;
export const REPORT_TIMEMAP_TASK_SEARCH_PLACEHOLDER = "Search tasks...";
export const REPORT_TIMEMAP_SEARCH_DEBOUNCE_MS = 180, GLOBAL_SEARCH_DEBOUNCE_MS = 180;
export const REPORT_REPEAT_DRAG_SOURCE_OPACITY = "0.6";
export const REPORT_REPEAT_DROP_TARGET_OUTLINE = "2px solid rgba(163, 230, 53, 0.7)";
export const REPORT_REPEAT_DROP_TARGET_OUTLINE_OFFSET = "2px";
export const REPORT_SECTION_TIMEMAPS = "timemaps";
export const REPORT_SECTION_ZONES = "zones";
export const REPORT_SECTION_REPEATS = "repeats", REPORT_SECTION_STREAKS = "streaks", REPORT_SECTION_REMINDERS = "reminders";
export const REPORT_SECTION_TASK_BATCHES = "task-batches";
export const SETTINGS_SECTION_SECTIONS = "sections", SETTINGS_SECTION_TEMPLATES = "templates";
export const SETTINGS_SECTION_COLORS = "colors", SETTINGS_SECTION_THEME = "theme";
export const SETTINGS_SECTION_TIMEMAPS = "timemaps", SETTINGS_SECTION_ZONES = "zones", SETTINGS_SECTION_TASK_BATCHES = "task-batches", SETTINGS_SECTION_SKILLS = "skills";
export const SETTINGS_SECTION_CALENDAR = "calendar", SETTINGS_SECTION_BACKUP = "backup";
export const SETTINGS_SECTION_RESCHEDULE = "reschedule", SETTINGS_SECTION_GENERAL = "general";
export const REPORT_TIMEMAP_SEARCH_IGNORED_WORDS = Object.freeze([
  "a",
  "an",
  "and",
  "for",
  "of",
  "the",
  "to"
]);
export const REPORT_SECTION_OPTIONS = Object.freeze([{ id: REPORT_SECTION_TIMEMAPS, label: "TimeMaps" }, { id: REPORT_SECTION_ZONES, label: "Zones" }, { id: REPORT_SECTION_REPEATS, label: "Repeats" }, { id: REPORT_SECTION_STREAKS, label: "Streaks" }, { id: REPORT_SECTION_REMINDERS, label: "Reminders" }, { id: REPORT_SECTION_TASK_BATCHES, label: "Task batches" }]);
export const DROPDOWN_PANEL_OFFSET_PX = SIX, DROPDOWN_PANEL_MAX_HEIGHT_PX = 260;
export const DROPDOWN_PANEL_VIEWPORT_PADDING_PX = TWELVE;
export const SETTINGS_SECTION_OPTIONS = Object.freeze([
  { id: SETTINGS_SECTION_GENERAL, label: "General" }, { id: SETTINGS_SECTION_THEME, label: "Appearance" },
  { id: SETTINGS_SECTION_RESCHEDULE, label: "Scheduling" }, { id: SETTINGS_SECTION_CALENDAR, label: "Calendar sync" },
  { id: SETTINGS_SECTION_SECTIONS, label: "Sections" },
  { id: SETTINGS_SECTION_TEMPLATES, label: "Templates" },
  { id: SETTINGS_SECTION_TIMEMAPS, label: "TimeMaps" },
  { id: SETTINGS_SECTION_ZONES, label: "Zones" },
  { id: SETTINGS_SECTION_TASK_BATCHES, label: "Task batches" }, { id: SETTINGS_SECTION_SKILLS, label: "Skills" }, { id: SETTINGS_SECTION_BACKUP, label: "Backup" }
]);
export const FAVORITE_DISCLOSURE_DURATION_MS = 180;
export const GOOGLE_CALENDAR_SETTING_ROW_SELECTOR = "[data-test-skedpal='google-calendar-row']";
export const GOOGLE_CALENDAR_SETTING_COLUMNS = Object.freeze({ default: "Default", sync: "Sync", tasks: "Tasks", timemaps: "TimeMaps" });
export const FAVORITE_PREWARM_DELAY_MS = 80, REPORT_PREWARM_DELAY_MS = FAVORITE_PREWARM_DELAY_MS;
export const DEFAULT_SUBSECTION_SHOW_WHEN_EMPTY_IN_FAVORITES = true;
export const CALENDAR_VIEW_MODE_ANIMATION_MS = 120, CALENDAR_SCROLL_PERFORMANCE_DEBOUNCE_MS = 140;
export const CALENDAR_STARTUP_REQUEST_TIMEOUT_MS = 3000;
export const TASK_FLOATING_PANEL_ANIMATION_MS = 110, TASK_DETAILS_REVEAL_MS = 160, TASK_KEYBOARD_REORDER_ANIMATION_MS = 120, TASK_KEYBOARD_REORDER_REFRESH_DELAY_MS = 180;
export const TASK_VIRTUALIZATION_THRESHOLD = TWELVE, TASK_VIEWPORT_ROW_BUFFER_PX = 240, TASK_VIEWPORT_ROW_BATCH_SIZE = 16, TASK_VIEWPORT_VISITED_ROW_LIMIT = 96, TASK_VIEWPORT_IDLE_MS = 250, TASK_TITLE_HOVER_SCROLL_IDLE_MS = 150, INACTIVE_VIEW_RELEASE_DELAY_MS = 1500;
export const TASK_VIRTUALIZATION_BUFFER_MULTIPLIER = 0.35;
export const SUBSECTION_ACTION_COUNT = SIX;
export const TASK_TITLE_INLINE_FALLBACK_FONT_SIZE_PX = FOURTEEN, TASK_TITLE_INLINE_FALLBACK_LINE_HEIGHT_RATIO = 1.25;
export const TASK_CHILD_SPLIT_INDENT_PX = SIX;
export const TASK_NOTES_TEXT_NODE = 3, TASK_NOTES_TEXT_CACHE_MAX_ENTRIES = 256, TASK_NOTES_TEXT_CACHE_MAX_CHARS = 131_072;
export const TASK_NOTES_EDITOR_TEST_ATTR = "task-notes-editorjs", TASK_NOTES_EDITOR_SELECTOR = `[data-test-skedpal="${TASK_NOTES_EDITOR_TEST_ATTR}"]`, TASK_NOTES_INTERACTION_SELECTOR = `${TASK_NOTES_EDITOR_SELECTOR},[data-test-skedpal="task-notes-details"],[data-test-skedpal="task-notes-section-body"],[data-test-skedpal="task-notes-actions"],.notes-focus-dialog,.codex-editor,.ce-toolbar,.ce-popover,.ce-inline-toolbar,.ce-conversion-toolbar,.ce-settings`, TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR = ".cdx-list__checkbox";
export const TASK_NOTES_CHECKLIST_SELECTION = Object.freeze({ rootSelector: ".cdx-list.cdx-list-checklist", contentSelector: ".cdx-list__item-content", dragExcludedSelector: "button, a, .ce-inline-toolbar, .ce-popover", toolbarSelector: ".ce-toolbar__actions", checkedClass: "cdx-list__checkbox--checked", failedClass: "cdx-list__checkbox--failed", selectionTestId: "task-notes-checklist-selection", checkboxTestId: "task-notes-checklist-checkbox" });
export const TASK_CHECKLIST_TITLE_CONTROL_LABEL = "Show in title", TASK_CHECKLIST_TITLE_FAILED_MARK = "×", TASK_CHECKLIST_COMPLETION_BLOCKED_REASON = "Complete every checklist item to mark this task complete.";
export const TASK_CARD_DEADLINE_REMINDER_DAYS = THREE, TASK_CARD_WARNING_COLOR = themeColors.amber400, TASK_CARD_MISSED_COLOR = themeColors.red400;
export const TIMEMAP_GROUP_REGULAR_LABEL = "Regular TimeMaps", TIMEMAP_GROUP_GOOGLE_CALENDAR_LABEL = "Google Calendar TimeMaps";
export const REPEAT_COMPLETE_REMOVE_LATEST_LABEL = "Remove latest completed occurrence", REPEAT_COMPLETE_CONFIRM_LABEL = "Mark complete";
export const REPEAT_COMPLETE_EDIT_LATEST_LABEL = "Move latest completed occurrence", REPEAT_COMPLETE_UPDATE_LABEL = "Update completion";
export const TASK_COMPLETE_SOUND_NOTE_E5 = 659.25;
export const TASK_COMPLETE_SOUND_NOTE_G5 = 783.99;
export const TASK_COMPLETE_SOUND_NOTE_C6 = 1046.5;
export const TASK_COMPLETE_SOUND_GAIN = 0.035;
export const TASK_COMPLETE_SOUND_MIN_GAIN = 0.0001, TASK_COMPLETE_SOUND_NOTE_MS = 140;
export const TASK_COMPLETE_SOUND_STAGGER_MS = 85, TASK_COMPLETE_SOUND_ATTACK_MS = 18;
export const TASK_COMPLETE_SOUND_RELEASE_MS = 220, TASK_COMPLETE_SOUND_START_DELAY_S = ZERO;
export const TASK_COMPLETE_SOUND_PITCH_BEND_RATIO = 1.02, TASK_COMPLETE_SOUND_IDLE_RESET_MS = 15000;
export const TASK_COMPLETE_FEEDBACK_HOLD_MS = 170;
export const TASKS_UPDATED_REFRESH_DEBOUNCE_MS = 100, TASK_CACHE_UPDATED_EVENT = "skedpal:task-cache-updated";
export const UI_TOOLTIP_EDGE_PADDING_PX = EIGHT, UI_TOOLTIP_OFFSET_PX = EIGHT;
export const UI_TOOLTIP_POINTER_DELAY_MS = 700, UI_TOOLTIP_POINTER_EXIT_GRACE_MS = 180, UI_TOOLTIP_LEGACY_TITLE_ATTR = "data-skedpal-tooltip-title", HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
export const UI_TOOLTIP_MAX_WIDTH_PX = 240, UI_TOOLTIP_ANIMATION_MS = 140;
export const UI_TOOLTIP_DEFAULT_VIEWPORT_WIDTH_PX = 1024;
export const UI_TOOLTIP_DEFAULT_VIEWPORT_HEIGHT_PX = 768;
export const TASK_ACTION_MENU_VIEWPORT_PADDING_PX = EIGHT, TASK_ACTION_MENU_POINTER_OFFSET_PX = FOUR, TASK_ACTION_MENU_TOGGLE_OFFSET_PX = EIGHT, TASK_ACTION_MENU_FALLBACK_WIDTH_PX = 176, TASK_ACTION_MENU_FALLBACK_HEIGHT_PX = 220, TASK_ACTION_MENU_DURATION_PRESET_COUNT = SIX, TASK_DURATION_PRESET_MINUTES = Object.freeze([FIFTEEN, DEFAULT_TASK_DURATION_MIN, DEFAULT_TASK_DURATION_MIN + FIFTEEN, MINUTES_PER_HOUR, NINETY, ONE_TWENTY, FIVE * DEFAULT_TASK_DURATION_MIN, THREE * MINUTES_PER_HOUR, THREE * MINUTES_PER_HOUR + DEFAULT_TASK_DURATION_MIN, FOUR * MINUTES_PER_HOUR, FOUR * MINUTES_PER_HOUR + DEFAULT_TASK_DURATION_MIN, FIVE * MINUTES_PER_HOUR, FIVE * MINUTES_PER_HOUR + DEFAULT_TASK_DURATION_MIN, SIX * MINUTES_PER_HOUR, SIX * MINUTES_PER_HOUR + DEFAULT_TASK_DURATION_MIN, SEVEN * MINUTES_PER_HOUR]);
export const TASK_MIN_BLOCK_LABEL = "Min block", TASK_DURATION_SYNC_LABEL = "Sync with duration", DELETE_ACTION_LABEL = "Delete", BULK_EDIT_CALENDAR_PATTERN_NONE_VALUE = "none";
export const TASK_DATE_QUICK_OPTIONS = Object.freeze([{ label: DELETE_ACTION_LABEL, offsetDays: null }, { label: "Today", offsetDays: ZERO }, { label: "Tomorrow", offsetDays: ONE }, { label: "In 2 days", offsetDays: TWO }, { label: "Next week", offsetDays: SEVEN }, { label: "In 2 weeks", offsetDays: FOURTEEN }]);
export const TASK_START_FROM_QUICK_OPTIONS = Object.freeze([{ label: DELETE_ACTION_LABEL, offsetDays: null }, { label: "Tomorrow", offsetDays: ONE }, { label: "In 3 days", offsetDays: THREE }, { label: "This weekend", weekday: SIX, minimumOffsetDays: ZERO, id: "this-weekend" }, { label: "Next Monday", weekday: ONE, minimumOffsetDays: ONE, id: "next-monday" }, { label: "Next week", offsetDays: SEVEN }]);
export const TASK_FIELD_LABELS = Object.freeze({ startFrom: "Start from", deadline: "Deadline", repeat: "Repeat", streak: "Streak", subtaskSchedule: "Subtask scheduling", allowedTimeMaps: "Allowed TimeMaps", reminders: "Reminders", calendarPattern: "Calendar pattern" });
export const TASK_ACTION_MENU_SHORTCUT_TEST_ATTRS = Object.freeze({ a: "task-menu-add-subtask", d: "task-menu-duplicate", e: "task-menu-edit", g: "task-menu-fix-grammar", m: "task-menu-move", n: "task-menu-min-block", p: "task-menu-priority", r: "task-menu-remind", u: "task-menu-duration", x: "task-menu-delete" });
export const TASK_SELECTION_BULK_SHORTCUT_FOCUS_FIELDS = Object.freeze({ e: "", m: "moveTo", n: "minBlock", p: "priority", u: "duration" });
export const UI_GLOBAL_SEARCH_RESULT_LIMIT = 40, UI_GLOBAL_SEARCH_SUGGESTION_LIMIT = 18, UI_GLOBAL_SEARCH_SAVED_FILTER_LABEL_LIMIT = THREE, UI_GLOBAL_SEARCH_COMPLETED_LAST_MONTH_DAYS = 30, UI_GLOBAL_SEARCH_SAVED_FILTER_WEIGHT_BASE = 950, UI_GLOBAL_SEARCH_SUBSECTION_FILTER_SEPARATOR = "::", UI_GLOBAL_SEARCH_GROUP_ORDER = Object.freeze(["Commands", "Saved Filters", "Navigation", "Tasks", "Sections", "Templates", "TimeMaps", "Settings", "Organization"]);
export const GLOBAL_SEARCH_VIRTUALIZATION_THRESHOLD = ONE_HUNDRED, GLOBAL_SEARCH_VIRTUALIZATION_BUFFER_MULTIPLIER = 0.65, GLOBAL_SEARCH_RESULT_ESTIMATED_HEIGHT_PX = 35, GLOBAL_SEARCH_TASK_RESULT_ESTIMATED_HEIGHT_PX = 30, GLOBAL_SEARCH_DEFAULT_ROW_GAP_PX = 4;
export const OUTSIDE_PLANNING_WINDOW_LABEL = "Outside planning window";
export const UI_GLOBAL_SEARCH_FILTER_DEFS = Object.freeze([{ id: "priority", label: "Priority", options: [{ value: "", label: "Priority" }, { value: "5", label: "P1" }, { value: "4", label: "P2" }, { value: "3", label: "P3" }, { value: "2", label: "P4" }, { value: "1", label: "P5" }] }, { id: "duration", label: "Duration", options: [{ value: "", label: "Duration" }, { value: "lte-15", label: "15m" }, { value: "16-30", label: "30m" }, { value: "31-45", label: "45m" }, { value: "46-60", label: "1h" }, { value: "gt-60", label: "1h+" }] }, { id: "deadline", label: TASK_FIELD_LABELS.deadline, options: [{ value: "", label: TASK_FIELD_LABELS.deadline }, { value: "overdue", label: "Overdue" }, { value: "none", label: "No deadline" }, { value: "today", label: "Today" }, { value: "tomorrow", label: "Tomorrow" }, { value: "this-week", label: "This week" }, { value: "next-week", label: "Next week" }, { value: "this-month", label: "This month" }] }, { id: "status", label: "Status", options: [{ value: "", label: "Status" }, { value: "on-hold", label: "On hold" }, { value: "scheduled", label: "Scheduled" }, { value: "unscheduled", label: "Unscheduled" }] }, { id: "section", label: "Section", dynamic: "sections" }, { id: "subsection", label: "Subsection", dynamic: "subsections" }, { id: "timeMap", label: "TimeMap", dynamic: "timeMaps" }, { id: "completed", label: "Completed", parent: "moreOptions", options: [{ value: "", label: "Completed" }, { value: "any", label: "Any completed" }, { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "last-week", label: "Last week" }, { value: "last-2-weeks", label: "Last 2 weeks" }, { value: "last-month", label: "Last month" }] }, { id: "taskBatch", label: "Task batches", parent: "moreOptions", dynamic: "taskBatches" }, { id: "zone", label: "Zones", parent: "moreOptions", dynamic: "zones" }, { id: "streak", label: TASK_FIELD_LABELS.streak, parent: "moreOptions", options: [{ value: "active", label: "Active streak" }, { value: "enabled", label: "Tracking enabled" }] }, { id: "moreOptions", label: "More options", options: [{ value: "", label: "More options" }, { value: "has-template", label: "Has template" }, { value: "has-attachments", label: "Has attachments" }, { value: "has-reminders", label: "Has reminders" }, { value: "has-notes", label: "Has notes" }, { value: "has-links", label: "Has links" }, { value: "has-calendar-pattern", label: "Has calendar pattern" }, { value: "has-timemap-overrides", label: "TimeMap overrides" }, { value: "has-timemap-title-overrides", label: "TimeMap title overrides" }, { value: "multi-timemap", label: "Multiple TimeMaps" }, { value: "uses-fallback-timemap", label: "Fallback TimeMaps" }, { value: "recurring", label: "Repeats" }, { value: "calendar-event-repeat", label: "Calendar event" }, { value: "one-off", label: "One-off" }, { value: "skip-alerts", label: "Skip missed repeat alerts" }, { value: "starts-in-future", label: "Starts in future" }, { value: "not-starts-in-future", label: "Not future" }, { value: "outside-horizon", label: OUTSIDE_PLANNING_WINDOW_LABEL }, { value: "duration-linked", label: "Linked" }, { value: "duration-unlinked", label: "Unlinked" }, { value: "parent-tasks", label: "Parent tasks" }, { value: "subtasks", label: "Subtasks" }, { value: "parallel", label: "Parallel" }, { value: "sequential", label: "Sequential" }, { value: "sequential-single", label: "Sequential (one at a time)" }] }]);
export const UI_GLOBAL_SEARCH_MORE_OPTION_GROUPS = Object.freeze([{ label: "Task data", values: Object.freeze(["has-template", "has-attachments", "has-reminders", "has-notes", "has-links", "has-calendar-pattern", "has-timemap-overrides", "has-timemap-title-overrides", "multi-timemap", "uses-fallback-timemap"]) }, { label: "Schedule", values: Object.freeze(["starts-in-future", "not-starts-in-future", "outside-horizon", "recurring", "calendar-event-repeat", "one-off", "skip-alerts", "duration-linked", "duration-unlinked"]) }, { label: "Subtasks", values: Object.freeze(["parent-tasks", "subtasks", "parallel", "sequential", "sequential-single"]) }]);
export const UI_GLOBAL_SEARCH_FILTER_OPTION_TOOLTIPS = Object.freeze({ "moreOptions:has-template": "Tasks created from a template.", "moreOptions:has-attachments": "Tasks with image attachments.", "moreOptions:has-reminders": "Tasks with active reminders.", "moreOptions:has-notes": "Tasks with notes.", "moreOptions:has-links": "Tasks with links.", "moreOptions:has-calendar-pattern": "Tasks with a calendar pattern assigned.", "moreOptions:has-timemap-overrides": "Tasks with customized TimeMap rules.", "moreOptions:has-timemap-title-overrides": "Tasks with a title override in a custom TimeMap range.", "moreOptions:multi-timemap": "Tasks assigned to multiple TimeMaps.", "moreOptions:uses-fallback-timemap": "Tasks currently scheduled on fallback TimeMaps.", "moreOptions:recurring": "Tasks with a repeat schedule.", "moreOptions:calendar-event-repeat": "Tasks that repeat relative to a calendar event.", "moreOptions:one-off": "Tasks without a repeat schedule.", "moreOptions:skip-alerts": "Tasks that skip missed repeat alerts.", "moreOptions:starts-in-future": "Tasks with a start date after today.", "moreOptions:not-starts-in-future": "Tasks without a future start date.", "moreOptions:outside-horizon": "Tasks whose first occurrence is outside the planning window.", "moreOptions:duration-linked": "Tasks where duration and min block are the same.", "moreOptions:duration-unlinked": "Tasks where duration and min block are different.", "moreOptions:parent-tasks": "Top-level tasks that are not nested under another task.", "moreOptions:subtasks": "Tasks nested under a parent task.", "moreOptions:parallel": "Tasks whose subtasks can be scheduled in parallel.", "moreOptions:sequential": "Tasks whose subtasks are scheduled in order.", "moreOptions:sequential-single": "Tasks that schedule only one subtask at a time.", "streak:active": "Tasks with a current streak of at least one.", "streak:enabled": "Repeating tasks with streak tracking turned on.", "completed:any": "Show completed tasks.", "completed:today": "Tasks completed today.", "completed:yesterday": "Tasks completed yesterday.", "completed:last-week": "Tasks completed in the last 7 days.", "completed:last-2-weeks": "Tasks completed in the last 14 days.", "completed:last-month": "Tasks completed in the last 30 days.", "taskBatch:*": "Tasks in this task batch.", "zone:*": "Tasks assigned to this zone." });
export const CODEX_CHATBOT_HISTORY_MAX_MESSAGES = EIGHT, CODEX_CHATBOT_CONTEXT_MATCH_MIN_LENGTH = THREE;
export const CODEX_CHATBOT_CONTEXT_TASK_LIMIT = FIFTY, CODEX_CHATBOT_CONTEXT_SUBSECTION_LIMIT = 80;
export const CODEX_CHATBOT_ACTIONS_OPEN_TAG = "<skedpal-actions>", CODEX_CHATBOT_ACTIONS_CLOSE_TAG = "</skedpal-actions>";
export const CODEX_CHATBOT_SEARCH_OPEN_TAG = "<skedpal-searches>", CODEX_CHATBOT_SEARCH_CLOSE_TAG = "</skedpal-searches>";
export const CODEX_CHATBOT_QUERY_OPEN_TAG = "<skedpal-queries>", CODEX_CHATBOT_QUERY_CLOSE_TAG = "</skedpal-queries>", CODEX_CHATBOT_QUERY_RESULT_LIMIT = FIFTY;
export const CODEX_CHATBOT_CONFIRM_APPLY_LABEL = "Confirm";
export const CODEX_CHATBOT_CONFIRM_CANCEL_LABEL = "Cancel";
export const TASK_COMPLETE_SOUND_NOTES = Object.freeze([TASK_COMPLETE_SOUND_NOTE_E5, TASK_COMPLETE_SOUND_NOTE_G5, TASK_COMPLETE_SOUND_NOTE_C6]);
export const REPORT_PRIORITY_RGB_VAR_BY_VALUE = Object.freeze({ 1: "--color-priority-1-rgb", 2: "--color-priority-2-rgb", 3: "--color-priority-3-rgb", 4: "--color-priority-4-rgb", 5: "--color-priority-5-rgb" });
export const UI_PRIORITY_COLOR_VAR_BY_VALUE = Object.freeze({ 1: "var(--color-priority-1)", 2: "var(--color-priority-2)", 3: "var(--color-priority-3)", 4: "var(--color-priority-4)", 5: "var(--color-priority-5)" });
export const UI_PRIORITY_COLOR_HEX_BY_VALUE = Object.freeze({
  1: themeColors.green500,
  2: themeColors.lime400,
  3: themeColors.sky400,
  4: themeColors.amber400,
  5: themeColors.orange500
});
export const TITLE_REMINDER_REGEX = /\bremind(?:er)?(?:\s+me)?\s+(?:in\s+)?(\d+(?:\.\d+)?)\s*(?:day|days|d)\b/i;
export const TITLE_REMINDER_PREFIX_REGEX = /(?:^|\s)(remind(?:er)?(?:\s+me)?)(?:\s+(?:in|on|at|by))?\s+/i;
export const TITLE_BARE_PART_OF_DAY_REGEX = /^(?:morning|afternoon|evening|night|midnight|midday|noon)$/i, TITLE_PART_OF_DAY_PREFIX_REGEX = /\b(?:at|in\s+the)\s*$/i;
export const NOTIFICATION_TYPE_ACTIVE = "active", NOTIFICATION_TYPE_DUE_SOON = "due-soon", NOTIFICATION_TYPE_FALLBACK = "fallback", NOTIFICATION_TYPE_FIRST_UNSCHEDULED = "first-unscheduled", NOTIFICATION_TYPE_MISSED = "missed", NOTIFICATION_TYPE_NEEDS_SCHEDULING = "needs-scheduling", NOTIFICATION_TYPE_OVERDUE = "overdue", NOTIFICATION_TYPE_REMINDER = "reminder", NOTIFICATION_TYPE_STALE_ONE_OFF = "stale-one-off", NOTIFICATION_TYPE_STREAK = "streak", FIRST_UNSCHEDULED_TASK_MESSAGE = "Next repeat has no available time slot", STALE_ONE_OFF_SUMMARY_MARKER = " has been in backlog for more than ", STALE_ONE_OFF_SUMMARY_PREFIX = "Review this one-off task:";
export const STALE_ONE_OFF_SUMMARY_REGEX = /(?: has been in backlog for more than |^Review this one-off task:|^Review one-off:)/;
export const editIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="currentColor"><path d="M14.7 2.3a1 1 0 0 1 1.4 0l1.6 1.6a1 1 0 0 1 0 1.4l-9.2 9.2-3.3.7a.5.5 0 0 1-.6-.6l.7-3.3 9.2-9.2Z"></path><path d="M2.5 17.5h15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"></path></svg>`; export const titleOverridePencilIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="currentColor"><path d="M14.7 2.3a1 1 0 0 1 1.4 0l1.6 1.6a1 1 0 0 1 0 1.4l-9.2 9.2-3.3.7a.5.5 0 0 1-.6-.6l.7-3.3 9.2-9.2Z"></path></svg>`;
export const duplicateIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="6" y="6" width="10" height="10" rx="2"></rect><rect x="2.5" y="2.5" width="10" height="10" rx="2"></rect></svg>`, copyIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="5" width="9" height="11" rx="2"></rect><path d="M5 13H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v1"></path></svg>`;
export const maximizeIconSvg = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3"/></svg>`, minimizeIconSvg = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3m13-5v3a2 2 0 0 0 2 2h3M3 16h3a2 2 0 0 1 2 2v3m13-5h-3a2 2 0 0 0-2 2v3"/></svg>`;
export const reminderIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5.5 8.5a4.5 4.5 0 0 1 9 0v3.2l1.3 2.1a1 1 0 0 1-.85 1.5H5.05a1 1 0 0 1-.85-1.5l1.3-2.1V8.5Z"></path><path d="M8 16.5a2 2 0 0 0 4 0" stroke-linecap="round"></path></svg>`;
export const calendarIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="14" height="13" rx="2"></rect><path d="M6.5 2.5v3M13.5 2.5v3M3 8h14"></path></svg>`; export const CALENDAR_HOLIDAY_HEADER = Object.freeze({ icon: "🌴", label: "Holiday", separator: "·" });
export const splitViewIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.75" y="3" width="14.5" height="14" rx="3.5"></rect><path d="M7.25 3v14"></path><path d="m13.2 7.2-3.1 2.8 3.1 2.8"></path></svg>`;
export const splitViewShowIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.75" y="3" width="14.5" height="14" rx="3.5"></rect><path d="M7.25 3v14"></path><path d="m10.8 7.2 3.1 2.8-3.1 2.8"></path></svg>`;
export const noteIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3.5h7l3 3V15a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 15V5A1.5 1.5 0 0 1 5.5 3.5Z"></path><path d="M12 3.5V7h3"></path><path d="M7 10h6M7 13h4"></path></svg>`;
export const removeIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 6h12"></path><path d="M8 6v9m4-9v9"></path><path d="M7 6V4.5A1.5 1.5 0 0 1 8.5 3h3A1.5 1.5 0 0 1 13 4.5V6"></path><path d="M5 6v9.5A1.5 1.5 0 0 0 6.5 17h7A1.5 1.5 0 0 0 15 15.5V6"></path></svg>`; export const undoIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m7.5 5-4 4.5 4 4.5"></path><path d="M4 9.5h7a4.5 4.5 0 1 1 0 9"></path></svg>`;
export const removeAllIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 5.5h9"></path><path d="M5 3.5h6"></path><path d="M6.5 7.5h10"></path><path d="M9 7.5V6.2A1.2 1.2 0 0 1 10.2 5h2.6A1.2 1.2 0 0 1 14 6.2v1.3"></path><path d="M8 7.5 8.8 16a1.5 1.5 0 0 0 1.5 1.35h3.4A1.5 1.5 0 0 0 15.2 16l.8-8.5"></path><path d="M11 10.5v4"></path><path d="M13.5 10.5v4"></path></svg>`;
export const pinIconSvg = `<svg aria-hidden="true" data-test-skedpal="calendar-event-pin-icon-outline" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 3.5h8v3.2l-2 1.3v3.2l2 1.3V16l-4-2-4 2v-3.5l2-1.3V8l-2-1.3V3.5Z"></path><path d="M10 14v3.5" stroke-linecap="round"></path></svg>`;
export const pinActiveIconSvg = `<svg aria-hidden="true" data-test-skedpal="calendar-event-pin-icon-slanted" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(38 10 10)"><path d="M6.5 2.75h7l.75 3.85-2.2 1.85v2.35l2.45 2.15-4.5 2.25-4.5-2.25 2.45-2.15V8.45L5.75 6.6l.75-3.85Z"></path><path d="M10 15.2v2.65"></path></g></svg>`;
export const favoriteIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="currentColor"><path d="m10 2.5 2.1 4.25 4.65.68-3.37 3.28.79 4.61L10 13.8 5.83 15.3l.79-4.61L3.25 7.43l4.65-.68Z"/></svg>`;
export const zoomInIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 4h2m0 0v2m0-2V2m0 2h2m1 5a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2.5 3.5L17 17"></path></svg>`;
export const zoomOutIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 10h4m2 1a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2.5 3.5L17 17"></path></svg>`;
export const fullPageEnterIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.5H3.5V7"></path><path d="M13 3.5h3.5V7"></path><path d="M7 16.5H3.5V13"></path><path d="M13 16.5h3.5V13"></path></svg>`;
export const fullPageExitIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7H3.5V3.5"></path><path d="M13 7h3.5V3.5"></path><path d="M7 13H3.5v3.5"></path><path d="M13 13h3.5v3.5"></path></svg>`;
export const plusIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10 4v12M4 10h12" stroke-linecap="round"></path></svg>`;
export const minusIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 10h12" stroke-linecap="round"></path></svg>`;
export const ICON_BUTTON_BASE_CLASS = "title-icon-btn", ICON_BUTTON_VARIANT_DEFAULT = "default";
export const DIALOG_CLOSE_BUTTON_CLASS = "dialog-close-btn";
export const LAST_SECTION_DELETE_BLOCKED_MESSAGE = "Keep at least one section.";
export const ICON_BUTTON_VARIANT_CLASS_BY_NAME = Object.freeze({ add: "title-icon-btn--add", edit: "title-icon-btn--edit", delete: "title-icon-btn--delete", dialogClose: DIALOG_CLOSE_BUTTON_CLASS });
export const searchIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="4.75"></circle><path d="m12 12 4 4"></path></svg>`;
export const chatBubbleIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A3.5 3.5 0 0 1 7.5 2h5A3.5 3.5 0 0 1 16 5.5v3A3.5 3.5 0 0 1 12.5 12H10l-4 3v-3.2A3.5 3.5 0 0 1 4 8.5v-3Z"></path><path d="M7 6.4h6M7 9h3.5"></path></svg>`;
export const sendIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10 17 3l-4 14-3-6-7-1Z"></path><path d="m10 11 7-8"></path></svg>`;
export const sortIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4v12"></path><path d="m4 6 2-2 2 2"></path><path d="M14 16V4"></path><path d="m12 14 2 2 2-2"></path></svg>`;
export const priorityFlagIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3v14"></path><path d="M6 4.5h7l-1.5 2.6L13 9.5H6Z"></path></svg>`;
export const priorityFlagFilledIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none"><path d="M4.75 2.75v13.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"></path><path d="M6 4h8.1c.45 0 .72.5.47.88L12.95 7.4l1.62 2.52c.25.39-.02.88-.47.88H6Z" fill="currentColor"></path></svg>`;
export const moreHorizontalIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="currentColor"><circle cx="5" cy="10" r="1.5"></circle><circle cx="10" cy="10" r="1.5"></circle><circle cx="15" cy="10" r="1.5"></circle></svg>`;
export const closeIconSvg = `<svg class="modal-close-icon" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18 17.94 6M18 18 6.06 6"></path></svg>`;
export const ICON_BUTTON_PRESET_BY_NAME = Object.freeze({ add: Object.freeze({ iconSvg: plusIconSvg, variant: "add" }), edit: Object.freeze({ iconSvg: editIconSvg, variant: "edit" }), delete: Object.freeze({ iconSvg: removeIconSvg, variant: "delete" }), dialogClose: Object.freeze({ iconSvg: closeIconSvg, variant: "dialogClose", className: DIALOG_CLOSE_BUTTON_CLASS }), fieldHelp: Object.freeze({ className: "title-icon-btn field-help-btn", iconSvg: `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" data-test-skedpal="field-help-icon-svg"><circle cx="10" cy="10" r="7.25" data-test-skedpal="field-help-icon-circle"></circle><path d="M10 9.25v4m0-7v.25" stroke-linecap="round" data-test-skedpal="field-help-icon-mark"></path></svg>` }) });
export const deferIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="14" height="13" rx="2"></rect><path d="M6.5 2.5v3M13.5 2.5v3M3 8h14"></path><path d="M10 11v3m0 0 1.5-1.5M10 14l-1.5-1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
export const completionHistoryIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 6.5A7 7 0 1 1 3.7 13" stroke-linecap="round"></path><path d="M3.8 3.8v3h3" stroke-linecap="round" stroke-linejoin="round"></path><path d="M10 6.7v3.6l2.5 1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
export const outOfRangeIconSvg = `<svg aria-hidden="true" viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 4v6M6.5 4v6M10 4v6" stroke-linecap="round"></path><path d="M11.25 4.5 13 7 11.25 9.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
export const unscheduledIconSvg = `<svg aria-hidden="true" viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="1.5" y="2.5" width="11" height="10" rx="2"></rect><path d="M1.5 5h11" stroke-linecap="round"></path><path d="M4 1.5v2M10 1.5v2" stroke-linecap="round"></path><path d="M7 7v2.5M7 10.8v0.6" stroke-linecap="round"></path></svg>`;
export const scheduleDisabledIconSvg = `<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2z"></path><line x1="5" y1="5" x2="19" y2="19" stroke-width="2.5"></line></svg>`;
export const holdIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4.5v11"></path><path d="M13 4.5v11"></path></svg>`;
export const releaseHoldIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4.5 15 10l-8 5.5V4.5Z"></path></svg>`;
export const streakIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M11.2 2.8c.4 2.2-.8 3.9-2.1 5.1-1 1-1.8 2.1-1.8 3.6 0 1.9 1.2 3.6 3.3 3.6 2.4 0 4-1.8 4-4.6 0-2.5-1.1-4.5-3.4-7.7Z" stroke-linejoin="round"></path><path d="M8.4 11.8c-.8.7-1.2 1.5-1.2 2.4 0 1.8 1.2 3 2.9 3 1.9 0 3.1-1.3 3.1-3.5 0-1-.3-1.9-1-2.9-.3.9-.8 1.7-1.5 2.2-.5-.5-.8-1.2-.8-2 0-.6.1-.9.3-1.4-.7.3-1.3 1-1.8 2.2Z" stroke-linejoin="round"></path></svg>`;
export const streakBadgeFlameSvg = `<svg aria-hidden="true" data-test-skedpal="streak-badge-flame-svg" viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path data-test-skedpal="streak-badge-flame-body" d="M12.8 1.5c.3 3.4-1 5.7-3 7.9-.6.7-1 1.4-1.2 2.1-.8-.8-1.1-1.9-.9-3.2-2.6 2.1-4 4.7-4 7.3 0 4.4 3.5 7.1 8.3 7.1 4.9 0 8.3-2.9 8.3-7.3 0-2.8-1.3-5.1-3.5-7 .1 1.3-.3 2.4-.9 3.1-.1-3.8-1.2-7.3-3.1-10Z"></path><path class="streak-badge-flame-core" data-test-skedpal="streak-badge-flame-core" d="M12.7 12.1c0 2.6-1.9 3.7-2.4 5.1-.6-.4-.9-.9-1-1.6-.9 1-1.4 2-1.4 3.1 0 2.3 1.8 4 4.1 4s4.2-1.7 4.2-4.2c0-2.3-1.2-4.5-3.5-6.4Z"></path></svg>`;
export const subtaskIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 4v12"></path><path d="M9 8h6l-2.5-2.5M15 8l-2.5 2.5"></path></svg>`;
export const checkboxIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="7" stroke="currentColor" fill="none"></circle></svg>`;
export const checkboxCheckedIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="7" stroke="currentColor" fill="none"></circle><path d="m6.5 10 2.2 2.2 4.8-4.9" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
export const checkboxBlockedIconSvg = `<svg data-test-skedpal="checkbox-blocked-icon" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="7"></circle><path d="M5 15L15 5" stroke-linecap="round"></path></svg>`;
export const clockIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="6.5"></circle><path d="M10 6.7v3.7l2.5 1.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
export const locationIconSvg = '<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M15.5 8c0 4-5.5 8.5-5.5 8.5S4.5 12 4.5 8a5.5 5.5 0 0 1 11 0Z"/><circle cx="10" cy="8" r="1.75"/></svg>'; export const personIconSvg = '<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="6.5" r="2.75"/><path d="M4.5 16v-1a5.5 5.5 0 0 1 11 0v1" stroke-linecap="round"/></svg>';
export const bulletIconSvg = `<svg aria-hidden="true" viewBox="0 0 8 8" width="8" height="8" fill="currentColor"><circle cx="4" cy="4" r="3"></circle></svg>`;
export const timeMapIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5 8 3.5l4 2 4-2v11l-4 2-4-2-4 2v-11Z"></path><path d="M8 3.5v11M12 5.5v11"></path></svg>`;
export const zoneIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="6.5"></circle><circle cx="10" cy="10" r="2"></circle><path d="M10 3.5v2M10 14.5v2M3.5 10h2M14.5 10h2"></path></svg>`;
export const taskBatchIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m10 3.5 6 3-6 3-6-3 6-3Z"></path><path d="m4 10 6 3 6-3"></path><path d="m4 13.5 6 3 6-3"></path></svg>`;
export const caretDownIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m5 7 5 5 5-5" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
export const caretLeftIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m12 5-5 5 5 5" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
export const caretRightIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m8 5 5 5-5 5" stroke-linecap="round" stroke-linejoin="round"></path></svg>`, linkIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8.2 12.2 7 13.4a3 3 0 0 1-4.2-4.2l2.4-2.4a3 3 0 0 1 4.2 0"></path><path d="M11.8 7.8 13 6.6a3 3 0 0 1 4.2 4.2l-2.4 2.4a3 3 0 0 1-4.2 0"></path><path d="m7.8 12.2 4.4-4.4"></path></svg>`;
export const downloadIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5v8"></path><path d="m6.75 8.5 3.25 3.25 3.25-3.25"></path><path d="M4.5 15.5h11"></path></svg>`;
export const eyeIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="10" cy="10" r="2.5"></circle></svg>`;
export const eyeOffIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="10" cy="10" r="2.5"></circle><path d="M4 4l12 12" stroke-linecap="round"></path></svg>`;
export const paperclipIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 10.5 12.8 5.2a3 3 0 1 1 4.2 4.2l-7.4 7.4a5 5 0 0 1-7.1-7.1l7.8-7.8a2.5 2.5 0 0 1 3.5 3.5l-7 7"></path></svg>`;
export const homeIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 9.5 10 3l7 6.5" stroke-linecap="round" stroke-linejoin="round"></path><path d="M5.5 9.5V16a1 1 0 0 0 1 1H13a1 1 0 0 0 1-1V9.5" stroke-linecap="round"></path></svg>`;
export const sparklesIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m10 2.5 1.2 3.3L14.5 7l-3.3 1.2L10 11.5 8.8 8.2 5.5 7l3.3-1.2L10 2.5Z"></path><path d="m15.2 11.8.7 2 .1.1 2 .7-2 .7-.1.1-.7 2-.7-2-.1-.1-2-.7 2-.7.1-.1.7-2Z"></path><path d="m4.8 11.2.8 2.2.1.1 2.2.8-2.2.8-.1.1-.8 2.2-.8-2.2-.1-.1-2.2-.8 2.2-.8.1-.1.8-2.2Z"></path></svg>`;
export const openInNewTabIconSvg = `<svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 3h3.5v3.5"></path><path d="M13 3 7.75 8.25"></path><path d="M7 4H4.75A1.75 1.75 0 0 0 3 5.75v5.5C3 12.216 3.784 13 4.75 13h5.5A1.75 1.75 0 0 0 12 11.25V9"></path></svg>`;
export const dragHandleIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="currentColor"><circle cx="10" cy="10" r="4.25"></circle></svg>`;
export const videoMeetingIconSvg = `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none"><rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="var(--color-blue-400)"></rect><path d="M5.3 8.2c0-1.05.85-1.9 1.9-1.9h7.05c1.2 0 2.2 1 2.2 2.2v1.45l2.75-2.3c.64-.53 1.6-.08 1.6.76v7.18c0 .84-.96 1.29-1.6.76l-2.75-2.3v1.45c0 1.2-1 2.2-2.2 2.2H7.2c-1.05 0-1.9-.85-1.9-1.9V8.2Z" fill="currentColor"></path></svg>`;
export const grammarSuccessIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 10.3 3.2 3.2L15.5 5.7"></path></svg>`;
export const CALENDAR_EVENT_DETAIL_ICONS = Object.freeze({ Location: locationIconSvg, Organizer: personIconSvg, Guests: personIconSvg, Availability: clockIconSvg, Calendar: calendarIconSvg, Priority: priorityFlagFilledIconSvg, TimeMap: timeMapIconSvg, [TASK_FIELD_LABELS.deadline]: priorityFlagIconSvg, [TASK_FIELD_LABELS.startFrom]: calendarIconSvg, Duration: clockIconSvg, [TASK_MIN_BLOCK_LABEL]: clockIconSvg, "Task batch": taskBatchIconSvg }); export const SETTINGS_SECTION_ICON_BY_ID = Object.freeze({ [SETTINGS_SECTION_GENERAL]: homeIconSvg, [SETTINGS_SECTION_THEME]: sparklesIconSvg, [SETTINGS_SECTION_RESCHEDULE]: clockIconSvg, [SETTINGS_SECTION_CALENDAR]: calendarIconSvg, [SETTINGS_SECTION_SECTIONS]: sortIconSvg, [SETTINGS_SECTION_TEMPLATES]: copyIconSvg, [SETTINGS_SECTION_TIMEMAPS]: timeMapIconSvg, [SETTINGS_SECTION_ZONES]: zoneIconSvg, [SETTINGS_SECTION_TASK_BATCHES]: taskBatchIconSvg, [SETTINGS_SECTION_SKILLS]: chatBubbleIconSvg, [SETTINGS_SECTION_BACKUP]: downloadIconSvg });
export const REPORT_SECTION_ICON_BY_ID = Object.freeze({ [REPORT_SECTION_TIMEMAPS]: timeMapIconSvg, [REPORT_SECTION_ZONES]: zoneIconSvg, [REPORT_SECTION_REPEATS]: completionHistoryIconSvg, [REPORT_SECTION_STREAKS]: streakIconSvg, [REPORT_SECTION_REMINDERS]: reminderIconSvg, [REPORT_SECTION_TASK_BATCHES]: taskBatchIconSvg });
export const GRAMMAR_FIX_SUCCESS_FEEDBACK_MS = 1200; export const CALENDAR_EVENT_NOTES_COPY_FEEDBACK_MS = GRAMMAR_FIX_SUCCESS_FEEDBACK_MS, CALENDAR_EVENT_NOTES_COPY_ERROR_MS = 2500;
export const TASK_IMAGE_ATTACHING_LABEL = "Attaching image...";
export const TASK_IMAGE_ATTACH_SUCCESS_LABEL = "Attachment added.";
export const TASK_IMAGE_ATTACH_ERROR_LABEL = "Couldn't attach image.";
export const TASK_FILE_ATTACH_LABEL = "Attach file", TASK_FILE_ATTACHING_LABEL = "Attaching files...";
export const TASK_FILE_ATTACH_ERROR_LABEL = "Couldn't attach files.", TASK_FILE_ATTACH_PARTIAL_LABEL = "Some files couldn't be attached.";
export const TASK_ATTACHMENT_PDF_LABEL = "PDF", TASK_ATTACHMENT_VIDEO_LABEL = "Video";
export const TASK_ATTACHMENT_PDF_PREVIEW_LABEL = "Download to open PDF", TASK_ATTACHMENT_VIDEO_PREVIEW_LABEL = "Download if playback is unavailable";
export const TASK_IMAGE_PREVIEW_LABEL = "Preview attachment";
export const TASK_IMAGE_ATTACH_SINGLE_SELECT_LABEL = "Select one task to paste an attachment.";
export const TASK_LINK_ATTACHING_LABEL = "Attaching link...";
export const TASK_LINK_ATTACHED_LABEL = "Link attached.";
export const TASK_LINK_ATTACH_ERROR_LABEL = "Couldn't attach link.";
export const TASK_LINK_ATTACH_SINGLE_SELECT_LABEL = "Select one task to paste a link.";
export const TASK_IMAGE_VIEWER_GALLERY_CLASS = "task-image-viewer-gallery", TASK_IMAGE_VIEWER_SLIDE_MOTION_MS = 220;
export const TASK_IMAGE_VIEWER_CLOSE_LABEL = "Close attachment viewer", TASK_IMAGE_VIEWER_FULLSCREEN_LABEL = "Toggle fullscreen";
export const TASK_IMAGE_VIEWER_PREVIOUS_LABEL = "Previous attachment", TASK_IMAGE_VIEWER_NEXT_LABEL = "Next attachment";
export const TASK_IMAGE_VIEWER_PLACEHOLDER_LABEL = "No preview available", TASK_IMAGE_VIEWER_MEDIA_LOAD_ERROR_LABEL = "Failed to load attachment preview.";
export const TASK_IMAGE_VIEWER_WHEEL_PIXELS_PER_SCALE = 800;
export const TASK_IMAGE_VIEWER_WHEEL_LINE_PIXELS = 16;
export const TASK_IMAGE_VIEWER_WHEEL_PAGE_PIXELS = 120;
export const TASK_IMAGE_VIEWER_WHEEL_EASING = 0.4;
export const TASK_IMAGE_VIEWER_WHEEL_EPSILON = 0.001;
export const TASK_IMAGE_VIEWER_WHEEL_MAX_SCALE = TWELVE;
export const TASK_IMAGE_DOWNLOAD_LABEL = "Download attachment";
export const TASK_IMAGE_ZOOM_OUT_LABEL = "Zoom out", TASK_IMAGE_ZOOM_IN_LABEL = "Zoom in";
export const TASK_IMAGE_FULL_PAGE_LABEL = "Open full page view";
export const TASK_IMAGE_EXIT_FULL_PAGE_LABEL = "Exit full page view";
export const TASK_IMAGE_DELETE_LABEL = "Delete attachment";
export const TASK_IMAGE_DELETING_LABEL = "Deleting attachment...";
export const TASK_IMAGE_DELETED_LABEL = "Attachment deleted.";
export const TASK_IMAGE_DELETE_ALL_LABEL = "Delete all attachments";
export const TASK_IMAGE_DELETING_ALL_LABEL = "Deleting attachments...";
export const TASK_IMAGE_DELETED_ALL_LABEL = "Attachments deleted.";
export const TASK_ZONE_CLASS = "task-drop-zone", TASK_ZOOM_ENTER_CLASS = "task-zoom-view--enter";
export const TASK_PLACEHOLDER_CLASS = "task-drop-placeholder", TASK_DRAG_HIDDEN_CLASS = "task-drag-hidden";
export const TASK_EMPTY_DROP_ZONE_MIN_HEIGHT_CLASS = "min-h-8", TASK_SORT_GROUP = "tasks-board", TASK_SORTABLE_STYLE_ID = "task-sortable-styles", SECTION_SORTABLE_STYLE_ID = "section-sortable-styles";
export const MODAL_ACTIVE_ATTR = "data-skedpal-modal-active", MODAL_SUSPENDED_ATTR = "data-skedpal-modal-suspended", MODAL_OPEN_ATTR = "data-skedpal-modal-open", MODAL_SCROLL_LOCK_ATTR = "data-skedpal-modal-scroll-lock", MODAL_HANDOFF_ATTR = "data-skedpal-modal-handoff";
export const MODAL_CLOSING_ATTR = "data-skedpal-modal-closing";
export const MODAL_FADE_OUT_ANIMATION = "modalFadeOut";
export const DIMMING_MODAL_SELECTOR = '.task-modal[role="dialog"]:not(.calendar-event-modal-overlay,.task-modal--floating)';
export const MICRO_MODAL_OPEN_CLASS = "skedpal-micromodal-open";
export const TASK_CARD_SELECTOR = "[data-task-id]", TASK_CARD_DETAILS_SELECTOR = '[data-test-skedpal="task-details"]', TASK_HOVER_SUPPRESSED_SELECTOR = "[data-task-hover-suppressed]", OPEN_TASK_REORDER_DIALOG_SELECTOR = 'dialog[open], [aria-modal="true"]:not(dialog):not(.hidden):not([aria-hidden="true"]):not([hidden])';
export const TASK_SELECTING_ACTION_SELECTOR = '[data-test-skedpal="task-details-toggle"], [data-toggle-task-collapse], [data-task-menu-toggle]';
export const TASK_SELECTED_CLASS = "sortable-selected", TASK_SELECTION_MIN_COUNT = TWO;
export const TASK_SUBTASK_DROP_MIDDLE_BAND_RATIO = 0.65, TASK_SUBTASK_DROP_EDGE_BAND_DIVISOR = TWO, TASK_SUBTASK_DROP_BODY_HORIZONTAL_RATIO = 0.25, TASK_SUBTASK_DROP_REORDER_ZONE_MAX_PX = 96;
export const TASK_REORDER_DROP_BEFORE_CLASS = "task-card-shell--reorder-drop-before", TASK_REORDER_DROP_AFTER_CLASS = "task-card-shell--reorder-drop-after", TASK_REORDER_DROP_EMPTY_CLASS = "task-drop-zone--reorder-drop-empty", TASK_REORDER_DROP_BOTTOM_CLASS = "task-add-row--reorder-drop-before", TASK_REORDER_DROP_ADD_ROW_SLOP_PX = 12;
export const TASK_DROP_SETTLE_CLASS = "task-card-shell--drop-settle", TASK_DROP_SETTLE_HIGHLIGHT_MS = FIVE * ONE_HUNDRED + TWENTY;
export const sortableHighlightClasses = ["ring-1", "ring-lime-400/50"];
export const TASK_FUTURE_START_TOGGLE_TEST_ID = "task-future-start-toggle", TASK_FUTURE_START_SECTION_LABEL = "Later", TASK_SEQUENTIAL_FUTURE_BLOCKED_TOOLTIP_PREFIX = "Waiting for earlier sequential task";
function queryByTestId(testId) { return document.querySelector ? document.querySelector(`[data-test-skedpal='${testId}']`) : null; }
export const domRefs = {
  views: [...document.querySelectorAll(".view")],
  navButtons: [...document.querySelectorAll(".nav-btn")],
  appShell: document.querySelector ? document.querySelector("[data-test-skedpal='app-shell']") : null,
  sidebar: document.getElementById("sidebar"), sidebarToggleBtn: document.getElementById("sidebar-toggle"),
  sidebarBackdrop: document.getElementById("sidebar-backdrop"), globalSearchTrigger: document.getElementById("global-search-trigger"),
  globalSearchModal: document.getElementById("global-search-modal"), globalSearchInput: document.getElementById("global-search-input"), globalSearchClear: document.getElementById("global-search-clear"), globalSearchMatchCount: document.getElementById("global-search-match-count"), globalSearchSelectedCount: document.getElementById("global-search-selected-count"), globalSearchSelectAll: document.getElementById("global-search-select-all"), globalSearchBulkEdit: document.getElementById("global-search-bulk-edit"), globalSearchFilterToggle: document.getElementById("global-search-filter-toggle"), globalSearchFilters: document.getElementById("global-search-filters"), globalSearchResults: document.getElementById("global-search-results"),
  taskList: document.getElementById("task-list"),
  taskSelectionBanner: document.getElementById("task-selection-banner"),
  taskSelectionCount: document.getElementById("task-selection-count"), taskSelectionDateBtn: document.getElementById("task-selection-date"), taskSelectionPriorityBtn: document.getElementById("task-selection-priority"), taskSelectionMoveToBtn: document.getElementById("task-selection-move-to"),
  taskSelectionDuplicateBtn: document.getElementById("task-selection-duplicate"), taskSelectionReminderBtn: document.getElementById("task-selection-reminder"), taskSelectionScheduleGroupBtn: document.getElementById("task-selection-schedule-group"),
  taskSelectionEditBtn: document.getElementById("task-selection-more"),
  taskSelectionCompleteBtn: document.getElementById("task-selection-complete"),
  taskSelectionDeleteBtn: document.getElementById("task-selection-delete"),
  taskSelectionClearBtn: document.getElementById("task-selection-clear"),
  todayList: document.getElementById("today-list"),
  navBreadcrumb: document.getElementById("nav-breadcrumb"),
  sidebarFavorites: document.getElementById("sidebar-favorites"),
  settingsToggleBtn: document.getElementById("settings-toggle-btn"),
  settingsView: document.getElementById("settings"),
  codexChatEnabledCheckbox: document.getElementById("codex-chat-enabled"),
  fixGrammarEnabledCheckbox: document.getElementById("fix-grammar-enabled"), fixGrammarPromptInput: document.getElementById("fix-grammar-prompt"), fixGrammarPromptEditButton: document.getElementById("fix-grammar-prompt-edit"), fixGrammarPromptDialog: document.getElementById("fix-grammar-prompt-dialog"),
  timeMapList: document.getElementById("timemap-list"),
  timeMapDayRows: document.getElementById("timemap-day-rows"),
  timeMapDayChips: document.getElementById("timemap-day-chips"),
  timeMapSectionToggleBtn: document.getElementById("timemap-section-toggle"),
  timeMapSectionContent: document.getElementById("timemap-section-content"),
  timeMapModal: document.getElementById("timemap-modal"),
  timeMapModalCloseButtons: [...document.querySelectorAll("[data-timemap-modal-close]")],
  timeMapFormWrap: document.getElementById("timemap-form-wrap"),
  timeMapToggle: document.getElementById("timemap-toggle"),
  timeMapCancel: document.getElementById("timemap-cancel"),
  taskFormWrap: document.getElementById("task-form-wrap"), taskForm: document.getElementById("task-form"),
  taskToggle: document.getElementById("task-toggle"),
  taskModalCloseButtons: [...document.querySelectorAll("[data-task-modal-close]")],
  taskModalEyebrow: queryByTestId("task-modal-eyebrow"),
  taskModalTitle: queryByTestId("task-modal-title"),
  taskModalSubtitle: queryByTestId("task-modal-subtitle"),
  taskCreatedHelper: document.getElementById("task-created-helper"),
  taskModalSubmit: queryByTestId("task-modal-submit"),
  taskTimeMapOptions: document.getElementById("task-timemap-options"),
  taskAvailabilityEnabled: document.getElementById("task-availability-enabled"), taskAvailabilityRulesWrap: document.getElementById("task-availability-rules-wrap"),
  taskAvailabilityRuleRows: document.getElementById("task-availability-rule-rows"), taskAvailabilityAddBtn: document.getElementById("task-availability-add"),
  taskTitleInput: document.getElementById("task-title"),
  taskTitleGrammarBtn: queryByTestId("task-title-grammar-btn"),
  taskTitleHelper: queryByTestId("task-title-helper"),
  taskTitleConversionPreview: queryByTestId("task-title-conversion-preview"),
  taskFormAttachments: queryByTestId("task-form-attachments"),
  taskFormAttachmentThumbnails: queryByTestId("task-form-attachment-thumbnails"),
  taskFormAttachmentInput: document.getElementById("task-form-attachment-input"),
  taskFormAttachImageBtn: queryByTestId("task-form-attach-image"),
  taskFormAttachImageIcon: queryByTestId("task-form-attach-image-icon"),
  taskFormAttachmentsCount: queryByTestId("task-form-attachments-count"),
  taskFormAttachmentsStatus: queryByTestId("task-form-attachments-status"),
  taskDurationInput: document.getElementById("task-duration"),
  taskDurationIncreaseBtn: queryByTestId("task-duration-increase"),
  taskDurationDecreaseBtn: queryByTestId("task-duration-decrease"),
  taskDeadlineInput: document.getElementById("task-deadline"),
  taskDeadlineClearBtn: queryByTestId("task-deadline-clear"),
  taskStartFromInput: document.getElementById("task-start-from"),
  taskStartFromClearBtn: queryByTestId("task-start-from-clear"),
  taskLinkInput: document.getElementById("task-link"), taskOpenAllLinksInput: document.getElementById("task-link-open-all"),
  taskNotesEditor: document.getElementById("task-notes-editor"),
  taskNotesInput: document.getElementById("task-notes"),
  taskPriorityInput: document.getElementById("task-priority"),
  taskBulkEditBanner: document.getElementById("task-bulk-edit-banner"),
  taskBulkEditCount: document.getElementById("task-bulk-edit-count"),
  taskBulkEditApplyBtn: document.getElementById("task-bulk-edit-apply"),
  taskBulkEditCancelBtn: document.getElementById("task-bulk-edit-cancel"), taskBulkEditCloseBtn: document.getElementById("task-bulk-edit-close"),
  taskBulkEditDuplicateBtn: document.getElementById("task-bulk-edit-duplicate"), taskBulkEditGrammarBtn: document.getElementById("task-bulk-edit-fix-grammar"),
  taskBulkEditHoldBtn: document.getElementById("task-bulk-edit-hold"),
  taskBulkEditReminderBtn: document.getElementById("task-bulk-edit-reminder"),
  taskBulkEditScheduleGroupBtn: document.getElementById("task-bulk-edit-schedule-group"),
  taskBulkEditCompleteBtn: document.getElementById("task-bulk-edit-complete"),
  taskBulkEditDeleteBtn: document.getElementById("task-bulk-edit-delete"),
  taskBulkEditPriorityInput: document.getElementById("task-bulk-edit-priority"),
  taskBulkEditDeadlineInput: document.getElementById("task-bulk-edit-deadline"),
  taskBulkEditDeadlineClearBtn: document.querySelector ? document.querySelector("[data-test-skedpal='task-bulk-edit-deadline-clear']") : null,
  taskBulkEditStartFromInput: document.getElementById("task-bulk-edit-start-from"),
  taskBulkEditStartFromClearBtn: document.querySelector ? document.querySelector("[data-test-skedpal='task-bulk-edit-start-from-clear']") : null,
  taskBulkEditDurationInput: document.getElementById("task-bulk-edit-duration"), taskBulkEditDurationSyncBtn: document.getElementById("task-bulk-edit-duration-sync"),
  taskBulkEditDurationIncreaseBtn: document.querySelector ? document.querySelector("[data-test-skedpal='task-bulk-edit-duration-increase']") : null,
  taskBulkEditDurationDecreaseBtn: document.querySelector ? document.querySelector("[data-test-skedpal='task-bulk-edit-duration-decrease']") : null,
  taskBulkEditMinBlockInput: document.getElementById("task-bulk-edit-min-block"),
  taskBulkEditMinBlockIncreaseBtn: document.querySelector ? document.querySelector("[data-test-skedpal='task-bulk-edit-min-block-increase']") : null,
  taskBulkEditMinBlockDecreaseBtn: document.querySelector ? document.querySelector("[data-test-skedpal='task-bulk-edit-min-block-decrease']") : null,
  taskBulkEditTimeMapMode: document.getElementById("task-bulk-edit-timemap-mode"), taskBulkEditZoneInput: document.getElementById("task-bulk-edit-zone"),
  taskBulkEditTaskBatchInput: document.getElementById("task-bulk-edit-task-batch"), taskBulkEditCalendarPatternInput: document.getElementById("task-bulk-edit-calendar-pattern"),
  taskBulkEditMoveToTrigger: document.getElementById("task-bulk-edit-move-to-trigger"),
  taskBulkEditMoveToSummary: document.getElementById("task-bulk-edit-move-to-summary"),
  taskBulkEditMoveToPanel: document.getElementById("task-bulk-edit-move-to-panel"),
  taskBulkEditMoveToSearchInput: document.getElementById("task-bulk-edit-move-to-search"),
  taskBulkEditMoveToInput: document.getElementById("task-bulk-edit-move-to"),
  taskBulkEditMoveToOptions: document.getElementById("task-bulk-edit-move-to-options"),
  taskBulkEditMoveToEmptyState: document.getElementById("task-bulk-edit-move-to-empty"),
  taskBulkEditTimeMapOptions: document.getElementById("task-bulk-edit-timemap-options"),
  taskLinkClearBtn: document.querySelector
    ? document.querySelector("[data-test-skedpal='task-link-clear']")
    : null,
  taskMinBlockInput: document.getElementById("task-min-block"),
  taskDurationSyncBtn: document.getElementById("task-duration-sync"),
  taskMinBlockIncreaseBtn: document.querySelector
    ? document.querySelector("[data-test-skedpal='task-min-block-increase']")
    : null,
  taskMinBlockDecreaseBtn: document.querySelector
    ? document.querySelector("[data-test-skedpal='task-min-block-decrease']")
    : null,
  taskParentIdInput: document.getElementById("task-parent-id"), taskScheduleGroupIdInput: document.getElementById("task-schedule-group-id"), taskScheduleGroupNameInput: document.getElementById("task-schedule-group-name"),
  taskScheduleGroupTrigger: document.getElementById("task-schedule-group-trigger"), taskScheduleGroupSummary: document.getElementById("task-schedule-group-summary"), taskScheduleGroupSearchInput: document.getElementById("task-schedule-group-search"), taskScheduleGroupSearchClearBtn: document.getElementById("task-schedule-group-search-clear"),
  taskScheduleGroupPanel: document.getElementById("task-schedule-group-panel"), taskScheduleGroupOptions: document.getElementById("task-schedule-group-options"), taskScheduleGroupEmptyState: document.getElementById("task-schedule-group-empty"), taskScheduleGroupClearBtn: document.getElementById("task-schedule-group-clear"), taskScheduleGroupWrap: document.getElementById("task-schedule-group-wrap"),
  taskSectionSelect: document.getElementById("task-section"),
  taskSubsectionSelect: document.getElementById("task-subsection"),
  taskZoneSelect: document.getElementById("task-zone"), taskTemplateSelect: document.getElementById("task-template-select"), taskGuestsInput: document.getElementById("task-guests"), taskGuestsEntry: document.getElementById("task-guests-entry"), taskGuestsMenu: document.getElementById("task-guests-menu"), taskGuestsChips: document.getElementById("task-guests-chip-list"),
  taskSectionField: document.querySelector
    ? document.querySelector("[data-test-skedpal='task-section-field']")
    : null,
  taskSubsectionField: document.querySelector
    ? document.querySelector("[data-test-skedpal='task-subsection-field']")
    : null,
  taskSubtaskScheduleWrap: document.getElementById("task-subtask-schedule-wrap"),
  taskSubtaskScheduleSelect: document.getElementById("task-subtask-schedule"),
  taskRepeatSelect: document.getElementById("task-repeat"),
  taskStreakEnabledWrap: document.getElementById("task-streak-enabled-wrap"),
  taskStreakEnabledInput: document.getElementById("task-streak-enabled"), taskSuppressMissedRepeatNotificationsField: document.querySelector ? document.querySelector("[data-test-skedpal='task-suppress-missed-repeat-notifications-field']") : null, taskSuppressMissedRepeatNotificationsInput: document.getElementById("task-suppress-missed-repeat-notifications"),
  taskAiButton: document.getElementById("task-ai-generate"),
  taskAiStatus: document.getElementById("task-ai-status"),
  taskAiOutput: document.getElementById("task-ai-output"),
  taskRepeatCustom: document.getElementById("task-repeat-custom"), taskRepeatSubtasksInOrder: document.getElementById("task-repeat-subtasks-in-order"), taskRepeatOrderedField: document.querySelector ? document.querySelector("[data-test-skedpal='task-repeat-ordered-field']") : null,
  taskRepeatUnit: document.getElementById("task-repeat-unit"),
  taskRepeatInterval: document.getElementById("task-repeat-interval"),
  taskRepeatDayMode: document.getElementById("task-repeat-day-mode"),
  taskRepeatWeekdays: document.getElementById("task-repeat-weekdays"),
  taskRepeatWeeklyModeAny: document.getElementById("task-repeat-weekly-mode-any"),
  taskRepeatWeeklyModeAll: document.getElementById("task-repeat-weekly-mode-all"),
  taskRepeatWeeklyAnyCount: document.getElementById("task-repeat-weekly-any-count"),
  taskRepeatWeeklyAllCount: document.getElementById("task-repeat-weekly-all-count"),
  taskRepeatWeeklyMinimumGapWrap: document.getElementById("task-repeat-weekly-minimum-gap-wrap"),
  taskRepeatWeeklyMinimumGap: document.getElementById("task-repeat-weekly-minimum-gap"),
  taskRepeatMonthlyMode: document.getElementById("task-repeat-monthly-mode"),
  taskRepeatMonthlyDay: document.getElementById("task-repeat-monthly-day"),
  taskRepeatMonthlyNth: document.getElementById("task-repeat-monthly-nth"),
  taskRepeatMonthlyWeekday: document.getElementById("task-repeat-monthly-weekday"),
  taskRepeatMonthlyRangeStart: document.getElementById("task-repeat-monthly-range-start"),
  taskRepeatMonthlyRangeEnd: document.getElementById("task-repeat-monthly-range-end"),
  taskRepeatDaySection: document.getElementById("task-repeat-day-section"),
  taskRepeatWeeklySection: document.getElementById("task-repeat-weekly-section"),
  taskRepeatMonthlySection: document.getElementById("task-repeat-monthly-section"),
  taskRepeatYearlySection: document.getElementById("task-repeat-yearly-section"),
  taskRepeatYearlyRangeStart: document.getElementById("task-repeat-yearly-range-start"),
  taskRepeatYearlyRangeEnd: document.getElementById("task-repeat-yearly-range-end"),
  taskRepeatYearlyRangeWrap: document.getElementById("task-repeat-yearly-range-wrap"),
  taskRepeatMonthlyDayWrap: document.getElementById("task-repeat-monthly-day-wrap"),
  taskRepeatMonthlyNthWrap: document.getElementById("task-repeat-monthly-nth-wrap"),
  taskRepeatMonthlyRangeWrap: document.getElementById("task-repeat-monthly-range-wrap"),
  taskRepeatEndNever: document.getElementById("task-repeat-end-never"),
  taskRepeatEndOn: document.getElementById("task-repeat-end-on"),
  taskRepeatEndAfter: document.getElementById("task-repeat-end-after"),
  taskRepeatEndDate: document.getElementById("task-repeat-end-date"),
  taskRepeatEndCount: document.getElementById("task-repeat-end-count"),
  taskReminderModal: document.getElementById("task-reminder-modal"),
  taskReminderTitle: document.getElementById("task-reminder-title"),
  taskReminderSubtitle: document.getElementById("task-reminder-subtitle"),
  taskReminderDays: document.getElementById("task-reminder-days"),
  taskReminderCustomInput: document.getElementById("task-reminder-custom"),
  taskReminderCustomAdd: document.getElementById("task-reminder-custom-add"),
  taskReminderRepeatInput: document.getElementById("task-reminder-repeat-custom"),
  taskReminderRepeatMode: document.getElementById("task-reminder-repeat-mode"),
  taskReminderRepeatAdd: document.getElementById("task-reminder-repeat-add"),
  taskReminderExistingWrap: document.getElementById("task-reminder-existing"),
  taskReminderExistingList: document.getElementById("task-reminder-existing-list"),
  taskReminderExistingEmpty: document.getElementById("task-reminder-existing-empty"),
  taskReminderSaveBtn: document.getElementById("task-reminder-save"),
  taskReminderCloseButtons: [...document.querySelectorAll("[data-reminder-modal-close]")],
  repeatModal: document.getElementById("repeat-modal"),
  repeatModalCloseBtns: [...document.querySelectorAll("[data-repeat-modal-close]")],
  repeatModalSaveBtn: document.getElementById("task-repeat-save"),
  repeatCompleteModal: document.getElementById("repeat-complete-modal"),
  repeatCompleteList: document.getElementById("repeat-complete-list"),
  repeatCompleteEmpty: document.getElementById("repeat-complete-empty"),
  repeatCompleteConfirmBtn: document.getElementById("repeat-complete-confirm"), repeatCompleteDatePickerInput: document.getElementById("repeat-complete-date-picker"),
  repeatCompleteCloseBtns: [...document.querySelectorAll("[data-repeat-complete-close]")],
  taskOrganizationModal: document.getElementById("task-organization-modal"),
  taskOrganizationModalTitle: document.getElementById("task-organization-modal-title"),
  taskOrganizationModalSubtitle: document.getElementById("task-organization-modal-subtitle"),
  taskOrganizationModalStatus: document.getElementById("task-organization-modal-status"),
  taskOrganizationModalOutput: document.getElementById("task-organization-modal-output"),
  taskOrganizationModalCloseBtns: [
    ...document.querySelectorAll("[data-task-organization-modal-close]")
  ],
  subsectionFormWrap: document.getElementById("subsection-form-wrap"),
  subsectionForm: document.getElementById("subsection-form"),
  subsectionSectionIdInput: document.getElementById("subsection-section-id"),
  subsectionParentIdInput: document.getElementById("subsection-parent-id"),
  subsectionNameInput: document.getElementById("subsection-name"),
  subsectionTaskTitleInput: document.getElementById("subsection-task-title"),
  subsectionTaskLinkInput: document.getElementById("subsection-task-link"),
  subsectionTaskTemplateSelect: document.getElementById("subsection-task-template"),
  subsectionTaskZoneSelect: document.getElementById("subsection-task-zone"),
  subsectionTaskDurationInput: document.getElementById("subsection-task-duration"), subsectionTaskDurationSyncBtn: document.getElementById("subsection-task-duration-sync"),
  subsectionTaskDurationIncreaseBtn: document.querySelector
    ? document.querySelector("[data-test-skedpal='subsection-task-duration-increase']")
    : null,
  subsectionTaskDurationDecreaseBtn: document.querySelector
    ? document.querySelector("[data-test-skedpal='subsection-task-duration-decrease']")
    : null,
  subsectionTaskMinBlockInput: document.getElementById("subsection-task-min-block"),
  subsectionTaskMinBlockIncreaseBtn: document.querySelector
    ? document.querySelector("[data-test-skedpal='subsection-task-min-block-increase']")
    : null,
  subsectionTaskMinBlockDecreaseBtn: document.querySelector
    ? document.querySelector("[data-test-skedpal='subsection-task-min-block-decrease']")
    : null,
  subsectionTaskPriorityInput: document.getElementById("subsection-task-priority"),
  subsectionTaskDeadlineModeInput: document.getElementById("subsection-task-deadline-mode"), subsectionTaskDeadlineInput: document.getElementById("subsection-task-deadline"), subsectionTaskDeadlineWrap: document.querySelector ? document.querySelector('[data-test-skedpal="subsection-task-deadline-wrap"]') : null,
  subsectionTaskDeadlineDaysInput: document.getElementById("subsection-task-deadline-days"), subsectionTaskDeadlineDaysWrap: document.querySelector ? document.querySelector('[data-test-skedpal="subsection-task-deadline-days-wrap"]') : null, subsectionTaskDeadlineClearBtn: document.querySelector ? document.querySelector('[data-test-skedpal="subsection-task-deadline-clear"]') : null, subsectionTaskDeadlineDaysClearBtn: document.querySelector ? document.querySelector('[data-test-skedpal="subsection-task-deadline-days-clear"]') : null,
  subsectionTaskStartFromInput: document.getElementById("subsection-task-start-from"),
  subsectionTaskStartFromClearBtn: document.querySelector
    ? document.querySelector('[data-test-skedpal="subsection-task-start-from-clear"]')
    : null,
  subsectionTaskReminderDaysInput: document.getElementById("subsection-task-reminder-days"),
  subsectionTaskRepeatSelect: document.getElementById("subsection-task-repeat"),
  subsectionTaskScheduleGroupIdInput: document.getElementById("subsection-task-schedule-group-id"), subsectionTaskScheduleGroupNameInput: document.getElementById("subsection-task-schedule-group-name"), subsectionTaskScheduleGroupTrigger: document.getElementById("subsection-task-schedule-group-trigger"), subsectionTaskScheduleGroupSummary: document.getElementById("subsection-task-schedule-group-summary"), subsectionTaskScheduleGroupSearchInput: document.getElementById("subsection-task-schedule-group-search"), subsectionTaskScheduleGroupSearchClearBtn: document.getElementById("subsection-task-schedule-group-search-clear"), subsectionTaskScheduleGroupPanel: document.getElementById("subsection-task-schedule-group-panel"), subsectionTaskScheduleGroupOptions: document.getElementById("subsection-task-schedule-group-options"), subsectionTaskScheduleGroupEmptyState: document.getElementById("subsection-task-schedule-group-empty"), subsectionTaskScheduleGroupClearBtn: document.getElementById("subsection-task-schedule-group-clear"), subsectionTaskScheduleGroupWrap: document.getElementById("subsection-task-schedule-group-wrap"), subsectionTaskGuestsInput: document.getElementById("subsection-task-guests"), subsectionTaskGuestsEntry: document.getElementById("subsection-task-guests-entry"), subsectionTaskGuestsMenu: document.getElementById("subsection-task-guests-menu"), subsectionTaskGuestsChips: document.getElementById("subsection-task-guests-chip-list"),
  subsectionTaskSubtaskScheduleWrap: document.getElementById("subsection-task-subtask-schedule-wrap"),
  subsectionTaskSubtaskScheduleSelect: document.getElementById("subsection-task-subtask-schedule"),
  subsectionTaskSchedulingDisabledInput: document.getElementById("subsection-task-scheduling-disabled"), subsectionShowEmptyFavoriteInput: document.getElementById("subsection-show-empty-favorite"),
  subsectionTimeMapOptions: document.getElementById("subsection-timemap-options"),
  subsectionModalCloseBtns: [...document.querySelectorAll("[data-subsection-modal-close]")],
  sectionList: document.getElementById("section-list"),
  sectionInput: document.getElementById("section-new-name"),
  sectionAddBtn: document.getElementById("section-add"),
  sectionModal: document.getElementById("section-modal"), sectionForm: document.getElementById("section-form"),
  sectionFormToggle: document.getElementById("section-form-toggle"),
  timeMapColorInput: document.getElementById("timemap-color"),
  timeMapColorSwatch: document.getElementById("timemap-color-swatch"),
  timeMapColorAutoAssignBtn: document.getElementById("timemap-color-auto-assign"),
  scheduleStatus: document.getElementById("schedule-status"),
  rescheduleButtons: [...document.querySelectorAll("[data-reschedule-btn]")],
  scheduleSummary: document.getElementById("scheduled-summary"),
  reportList: document.getElementById("report-list"),
  reportDelayInput: document.getElementById("report-delay-date"),
  reportBadge: document.querySelector ? document.querySelector("[data-test-skedpal='nav-report-badge']") : null,
  taskReminderBadge: document.querySelector
    ? document.querySelector("[data-test-skedpal='nav-tasks-reminder-badge']")
    : null,
  horizonInput: document.getElementById("horizon"),
  scheduleGroupWindowDaysInput: document.getElementById("schedule-group-window-days"),
  staleOneOffTaskDaysInput: document.getElementById("stale-one-off-task-days"),
  autoSortNewTasksCheckbox: document.getElementById("auto-sort-new-tasks"),
  sidebarAlwaysOpenCheckbox: document.getElementById("sidebar-always-open"),
  taskCompletionSoundEnabledCheckbox: document.getElementById("task-completion-sound-enabled"),
  animationsEnabledCheckbox: document.getElementById("animations-enabled"),
  autoRescheduleEnabledCheckbox: document.getElementById("auto-reschedule-enabled"),
  autoRescheduleHoursInput: document.getElementById("auto-reschedule-hours"),
  autoRescheduleLastRunValue: document.getElementById("auto-reschedule-last-run"),
  notificationToggleButton: document.getElementById("notification-toggle"),
  notificationToggleBadge: document.getElementById("notification-toggle-badge"),
  notificationCenterPanel: document.getElementById("notification-center-panel"),
  notificationCenterContent: document.getElementById("notification-center-content"),
  notificationCenterNotificationsTab: document.getElementById("notification-center-tab-notifications"),
  notificationCenterActivitiesTab: document.getElementById("notification-center-tab-activities"),
  notificationBanner: document.getElementById("notification-banner"),
  notificationMessage: document.getElementById("notification-message"),
  notificationZoomButton: document.getElementById("notification-zoom"),
  notificationUndoButton: document.getElementById("notification-undo"),
  notificationCloseButton: document.getElementById("notification-close"),
  floatingActions: queryByTestId("floating-actions"),
  floatingRescheduleBtn: queryByTestId("reschedule-btn"),
  taskFloatingPanels: queryByTestId("task-floating-panels"),
  appHeaderMain: queryByTestId("app-header-main"),
  appHeaderSidebarToggleSlot: queryByTestId("app-header-sidebar-toggle-slot"),
  tasksCalendarSplitWrap: document.getElementById("tasks-calendar-split"),
  tasksView: document.getElementById("tasks"),
  tasksCalendarToggleBtn: queryByTestId("view-calendar-btn"),
  appHeader: queryByTestId("app-header"),
  appMainContent: queryByTestId("app-main-content"),
  calendarViewDayOnly: queryByTestId("calendar-view-day-only"),
  calendarSidebarToggleSlot: document.querySelector
    ? document.querySelector("[data-test-skedpal='calendar-sidebar-toggle-slot']")
    : null,
  calendarSplitToggleSlot: document.querySelector
    ? document.querySelector("[data-test-skedpal='calendar-split-toggle-slot']")
    : null,
  calendarRescheduleSlot: document.querySelector
    ? document.querySelector("[data-test-skedpal='calendar-reschedule-slot']")
    : null,
  googleCalendarConnectBtn: document.getElementById("google-calendar-connect"),
  googleCalendarRefreshBtn: document.getElementById("google-calendar-refresh"),
  googleCalendarDisconnectBtn: document.getElementById("google-calendar-disconnect"),
  googleCalendarSectionToggleBtn: document.getElementById("google-calendar-section-toggle"),
  googleCalendarSectionContent: document.getElementById("google-calendar-section-content"),
  googleCalendarStatus: document.getElementById("google-calendar-status"),
  googleCalendarList: document.getElementById("google-calendar-list"),
  backupNowBtn: document.getElementById("backup-now"),
  backupExportBtn: document.getElementById("backup-export"),
  backupImportBtn: document.getElementById("backup-import"),
  backupImportInput: document.getElementById("backup-import-input"),
  backupRestoreBtn: document.getElementById("backup-restore"),
  backupTrimBtn: document.getElementById("backup-trim"),
  backupStatus: document.getElementById("backup-status"),
  taskTemplateNewBtn: document.getElementById("task-template-new"),
  taskTemplateToggleBtn: document.getElementById("task-template-toggle"),
  taskTemplateList: document.getElementById("task-template-list"),
  taskTemplateListWrap: document.getElementById("task-template-list-wrap"),
  taskBackgroundModeSelect: document.getElementById("task-background-mode"), notepadAutoOpenPatternsInput: document.getElementById("notepad-auto-open-patterns"), notepadAutoOpenPageUrlInput: document.getElementById("notepad-auto-open-page-url"),
  calendarView: document.getElementById("calendar"),
  calendarGrid: document.getElementById("calendar-grid"), calendarRescheduleLoading: queryByTestId("calendar-reschedule-loading"), calendarRescheduleVeil: queryByTestId("calendar-reschedule-veil"),
  calendarTitle: document.getElementById("calendar-title"),
  calendarToolbar: queryByTestId("calendar-toolbar"), calendarToolbarTitleWrap: queryByTestId("calendar-toolbar-title-wrap"), calendarSplitHolidayToggle: null,
  calendarPrevBtn: document.getElementById("calendar-prev"),
  calendarNextBtn: document.getElementById("calendar-next"),
  calendarTodayBtn: document.getElementById("calendar-today"),
  calendarRangePicker: document.getElementById("calendar-range-picker"), calendarRangeMenu: document.getElementById("calendar-range-menu"),
  calendarEventModal: document.getElementById("calendar-event-modal"),
  calendarEventModalTitle: document.getElementById("calendar-event-modal-title"),
  calendarEventModalTime: document.getElementById("calendar-event-modal-time"),
  calendarEventModalDetails: document.getElementById("calendar-event-modal-details"),
  calendarEventModalComplete: document.getElementById("calendar-event-modal-complete-checkbox"),
  calendarEventModalDeferInput: document.getElementById("calendar-event-modal-defer-date"),
  calendarEventModalToolbar: document.getElementById("calendar-event-modal-toolbar"),
  calendarEventModalActionButtons: [...document.querySelectorAll("[data-calendar-event-action]")],
  calendarEventModalCloseButtons: [...document.querySelectorAll("[data-calendar-event-close]")],
  calendarCreateModal: document.getElementById("calendar-create-modal"),
  calendarCreateForm: document.getElementById("calendar-create-form"),
  calendarCreateTitle: document.getElementById("calendar-create-title"),
  calendarCreateDate: document.getElementById("calendar-create-date"),
  calendarCreateTime: document.getElementById("calendar-create-time"),
  calendarCreateDuration: document.getElementById("calendar-create-duration"),
  calendarCreateDurationIncreaseBtn: document.querySelector
    ? document.querySelector("[data-test-skedpal='calendar-create-duration-increase']")
    : null,
  calendarCreateDurationDecreaseBtn: document.querySelector
    ? document.querySelector("[data-test-skedpal='calendar-create-duration-decrease']")
    : null,
  calendarCreateHeading: document.getElementById("calendar-create-title-heading"), calendarCreateSubmit: document.getElementById("calendar-create-submit"), calendarCreateCalendarSelect: document.getElementById("calendar-create-calendar"), calendarCreateAvailabilitySelect: document.getElementById("calendar-create-availability"), calendarCreateGuestsField: document.getElementById("calendar-create-guests-field"), calendarCreateGuests: document.getElementById("calendar-create-guests"), calendarCreateGuestsEntry: document.getElementById("calendar-create-guests-entry"), calendarCreateGuestsMenu: document.getElementById("calendar-create-guests-menu"), calendarCreateGuestsChips: document.getElementById("calendar-create-guests-chip-list"), calendarCreateVideoLink: document.getElementById("calendar-create-video-link"), calendarCreateDescription: document.getElementById("calendar-create-description"),
  calendarCreateCloseButtons: [...document.querySelectorAll("[data-calendar-create-close]")]
};
