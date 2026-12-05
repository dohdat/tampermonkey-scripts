import {
  TASK_FIELD_LABELS,
  TASK_MIN_BLOCK_LABEL,
  calendarIconSvg,
  clockIconSvg,
  priorityFlagIconSvg,
  taskBatchIconSvg,
  timeMapIconSvg,
  zoneIconSvg
} from "../constants.js";

export const MORE_FIELD_KEYS = new Set(["timeMap", "zone", "taskBatch", "calendarPattern", "reminder"]);

export const FIELD_DEFS = Object.freeze([
  {
    key: "priority",
    label: "Priority",
    iconSvg: priorityFlagIconSvg,
    fieldTestId: "task-bulk-edit-priority-field",
    inputKey: "priorityInput",
    triggerTestId: "task-bulk-edit-priority-trigger",
    panelTestId: "task-bulk-edit-priority-panel",
    selectListTestId: "task-bulk-edit-priority-options"
  },
  {
    key: "duration",
    label: "Duration",
    iconSvg: clockIconSvg,
    fieldTestId: "task-bulk-edit-duration-field",
    inputKey: "durationInput",
    triggerTestId: "task-bulk-edit-duration-trigger",
    panelTestId: "task-bulk-edit-duration-panel",
    stepValueTestId: "task-bulk-edit-duration-step-value"
  },
  {
    key: "minBlock",
    label: TASK_MIN_BLOCK_LABEL,
    iconSvg: clockIconSvg,
    fieldTestId: "task-bulk-edit-min-block-field",
    inputKey: "minBlockInput",
    triggerTestId: "task-bulk-edit-min-block-trigger",
    panelTestId: "task-bulk-edit-min-block-panel",
    stepValueTestId: "task-bulk-edit-min-block-step-value"
  },
  {
    key: "startFrom",
    label: TASK_FIELD_LABELS.startFrom,
    iconSvg: calendarIconSvg,
    fieldTestId: "task-bulk-edit-start-from-field",
    inputKey: "startFromInput",
    triggerTestId: "task-bulk-edit-start-from-trigger",
    panelTestId: "task-bulk-edit-start-from-panel"
  },
  {
    key: "deadline",
    label: TASK_FIELD_LABELS.deadline,
    iconSvg: calendarIconSvg,
    fieldTestId: "task-bulk-edit-deadline-field",
    inputKey: "deadlineInput",
    triggerTestId: "task-bulk-edit-deadline-trigger",
    panelTestId: "task-bulk-edit-deadline-panel"
  },
  {
    key: "timeMap",
    label: TASK_FIELD_LABELS.allowedTimeMaps,
    iconSvg: timeMapIconSvg,
    fieldTestId: "task-bulk-edit-timemap-mode-field",
    inputKey: "timeMapMode",
    triggerTestId: "task-bulk-edit-timemap-trigger",
    panelTestId: "task-bulk-edit-timemap-panel",
    selectListTestId: "task-bulk-edit-timemap-mode-options",
    appendKey: "timeMapOptions"
  },
  {
    key: "zone",
    label: "Zone",
    iconSvg: zoneIconSvg,
    fieldTestId: "task-bulk-edit-zone-field",
    inputKey: "zoneInput",
    triggerTestId: "task-bulk-edit-zone-trigger",
    panelTestId: "task-bulk-edit-zone-panel",
    selectListTestId: "task-bulk-edit-zone-options"
  },
  {
    key: "taskBatch",
    label: "Task batch",
    iconSvg: taskBatchIconSvg,
    fieldTestId: "task-bulk-edit-task-batch-field",
    inputKey: "taskBatchInput",
    triggerTestId: "task-bulk-edit-task-batch-trigger",
    panelTestId: "task-bulk-edit-task-batch-panel",
    selectListTestId: "task-bulk-edit-task-batch-options"
  },
  {
    key: "calendarPattern",
    label: TASK_FIELD_LABELS.calendarPattern,
    iconSvg: calendarIconSvg,
    fieldTestId: "task-bulk-edit-calendar-pattern-field",
    inputKey: "calendarPatternInput",
    triggerTestId: "task-bulk-edit-calendar-pattern-trigger",
    panelTestId: "task-bulk-edit-calendar-pattern-panel",
    searchPrompt: "Search patterns",
    selectListTestId: "task-bulk-edit-calendar-pattern-options"
  },
  {
    key: "reminder",
    label: TASK_FIELD_LABELS.reminders,
    triggerTestId: "task-bulk-edit-reminder",
    panelTestId: "task-bulk-edit-reminder-panel"
  }
]);
