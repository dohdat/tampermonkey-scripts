import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  TEN,
  SUBTASK_SCHEDULE_PARALLEL,
  TASK_REPEAT_NONE
} from "./constants.js";
import { repeatStore } from "./repeat.js";
import { parseMinutesInputValue } from "./duration-utils.js";
import { isExternalCalendarTimeMapId } from "./utils.js";
import { toDateTimeInputValue } from "./date-picker-utils.js";
import { SUBSECTION_DEADLINE_MODE_DATE } from "../core/constants.js";

export const DEFAULT_SUBSECTION_TEMPLATE = {
  title: "",
  link: "",
  taskTemplateId: "",
  durationMin: DEFAULT_TASK_DURATION_MIN,
  minBlockMin: DEFAULT_TASK_MIN_BLOCK_MIN,
  priority: DEFAULT_TASK_PRIORITY,
  deadlineMode: SUBSECTION_DEADLINE_MODE_DATE,
  deadline: "",
  deadlineDays: "",
  startFrom: "",
  reminderDays: [],
  guestEmails: [],
  scheduleGroupId: "",
  scheduleGroupName: "",
  scheduleGroupMode: "",
  repeat: { ...DEFAULT_TASK_REPEAT },
  timeMapIds: [],
  timeMapOverrides: {},
  zoneId: "",
  calendarPattern: "",
  subtaskScheduleMode: SUBTASK_SCHEDULE_PARALLEL
};

export function resolveSubsectionTemplateTimeMapIds(template, existing, settings = {}) {
  const timeMapIds = Array.isArray(template?.timeMapIds) ? template.timeMapIds : [];
  if (existing || timeMapIds.length) {return timeMapIds;}
  const defaultTimeMapId = settings.defaultTimeMapId || "";
  return defaultTimeMapId ? [defaultTimeMapId] : [];
}

export function hasRequiredTimeMapSelection(timeMapIds) {
  return (Array.isArray(timeMapIds) ? timeMapIds : []).some((id) => !isExternalCalendarTimeMapId(id));
}

export function resolveSubsectionRepeatSelection() {
  const selection = repeatStore.subsectionRepeatSelection;
  if (selection?.type && selection.type !== TASK_REPEAT_NONE) {
    return selection;
  }
  return { ...DEFAULT_TASK_REPEAT };
}

export function formatTemplateDate(value) {
  if (!value || /^\d{4}-\d{2}-\d{2}$/.test(value)) {return value || "";}
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return value;}
  const isMidnight = (date.getHours() === 0 && date.getMinutes() === 0) || (date.getUTCHours() === 0 && date.getUTCMinutes() === 0);
  return isMidnight ? value.slice(0, TEN) : toDateTimeInputValue(date);
}

export function getInputValue(input, fallback = "") {
  if (!input) {return fallback;}
  const value = input.value;
  return value !== undefined && value !== null && value !== "" ? value : fallback;
}

export function getNumberInputValue(input, fallback) {
  const value = Number(getInputValue(input, ""));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function getMinutesInputValue(input, fallback) {
  const value = parseMinutesInputValue(getInputValue(input, ""));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function getReminderDayValues(input) {
  const value = Number(String(getInputValue(input, "")).trim().match(/^(\d+)/)?.[1] || "");
  return Number.isFinite(value) && value > 0 ? [value] : [];
}

export function formatReminderDayValue(reminderDays) {
  if (!Array.isArray(reminderDays) || !reminderDays.length) {return "";}
  const value = Number(reminderDays[0]);
  return Number.isFinite(value) && value > 0 ? `${value} day${value === 1 ? "" : "s"}` : "";
}

export function setInputValue(input, value) {
  if (input) {
    input.value = value;
  }
}
