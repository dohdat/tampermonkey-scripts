import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  DEFAULT_TASK_STREAK_ENABLED,
  TASK_DURATION_STEP_MIN,
  TASK_TITLE_MAX_LENGTH,
  dayOptions
} from "../constants.js";
import { isStartAfterDeadline, isExternalCalendarTimeMapId, normalizeSubtaskScheduleMode } from "../utils.js";
import { state } from "../state/page-state.js";
import { normalizeTimeMapOverrides } from "../../core/scheduler/availability-utils.js";
import { getMinBlockDurationError } from "./task-duration-rules.js";
import { isTaskOpenAllLinksEnabled } from "./task-links.js";
import { buildGuestEmailResult, normalizeGuestEmails } from "../calendar-create-guests.js";

function hasNonExternalTimeMapSelection(timeMapIds) {
  const ids = Array.isArray(timeMapIds) ? timeMapIds : [];
  if (!ids.length) {return false;}
  const hasKnownTimeMaps =
    Array.isArray(state.tasksTimeMapsCache) && state.tasksTimeMapsCache.length > 0;
  if (!hasKnownTimeMaps) {
    return true;
  }
  return ids.some((id) => !isExternalCalendarTimeMapId(id));
}

export function hasValidTimeMapSelection(timeMapIds) {
  return hasNonExternalTimeMapSelection(timeMapIds);
}

function buildCommonFormValues(source = {}) {
  const safeSource = source || {};
  const {
    title = "",
    link = "",
    openAllLinks,
    notes = "",
    durationMin = DEFAULT_TASK_DURATION_MIN,
    minBlockMin = DEFAULT_TASK_MIN_BLOCK_MIN,
    priority = DEFAULT_TASK_PRIORITY,
    deadline = "",
    startFrom = "",
    guestEmails = [],
    availabilityRules = [],
    timeMapOverrides = {},
    zoneId = "",
    scheduleGroupId = "",
    scheduleGroupName = "",
    scheduleGroupMode = "",
    repeat = { ...DEFAULT_TASK_REPEAT },
    streakEnabled = DEFAULT_TASK_STREAK_ENABLED,
    suppressMissedRepeatNotifications = false
  } = safeSource;
  return {
    title,
    link,
    openAllLinks: isTaskOpenAllLinksEnabled(openAllLinks),
    notes,
    durationMin,
    minBlockMin,
    priority,
    deadline,
    startFrom,
    guestEmails: normalizeGuestEmails(guestEmails),
    availabilityRules: Array.isArray(availabilityRules)
      ? availabilityRules.map((rule) => ({ ...rule }))
      : [],
    timeMapOverrides: normalizeTimeMapOverrides(timeMapOverrides),
    zoneId: String(zoneId || ""),
    scheduleGroupId,
    scheduleGroupName,
    scheduleGroupMode,
    repeat,
    streakEnabled: Boolean(streakEnabled),
    suppressMissedRepeatNotifications: Boolean(suppressMissedRepeatNotifications)
  };
}

function getTaskZoneId(task) {return task.zoneId || "";}

export function buildTemplateFormValues(template) {
  return {
    id: "",
    parentId: "",
    syncMinBlockToDuration: template?.syncMinBlockToDuration,
    ...buildCommonFormValues(template)
  };
}

export function buildSubtaskFormValues(task) {
  return {
    id: "",
    parentId: task.id,
    title: "",
    link: "",
    notes: "",
    durationMin: task.durationMin || DEFAULT_TASK_DURATION_MIN,
    minBlockMin: task.minBlockMin || task.durationMin || DEFAULT_TASK_MIN_BLOCK_MIN,
    priority: task.priority || DEFAULT_TASK_PRIORITY,
    deadline: task.deadline || "",
    startFrom: task.startFrom || "",
    availabilityRules: Array.isArray(task.availabilityRules)
      ? task.availabilityRules.map((rule) => ({ ...rule }))
      : [],
    timeMapOverrides: normalizeTimeMapOverrides(task.timeMapOverrides),
    zoneId: getTaskZoneId(task),
    repeat: task.repeat || { ...DEFAULT_TASK_REPEAT },
    streakEnabled: Boolean(task?.streakEnabled ?? DEFAULT_TASK_STREAK_ENABLED),
    suppressMissedRepeatNotifications: Boolean(task?.suppressMissedRepeatNotifications)
  };
}

export function resolveInheritedSubtaskScheduleMode(task) {
  return normalizeSubtaskScheduleMode(task?.subtaskScheduleMode);
}

export function resolveSavedSubtaskScheduleMode({
  selectedMode,
  existingMode,
  isSelectorVisible
}) {
  const normalizedSelected = normalizeSubtaskScheduleMode(selectedMode);
  if (isSelectorVisible) {return normalizedSelected;}
  if (existingMode) {
    return normalizeSubtaskScheduleMode(existingMode);
  }
  return normalizedSelected;
}

export function shouldShowSubtaskSchedule(task, isParentTask) {
  if (isParentTask) {return true;}
  return Boolean(task);
}

function isValidAvailabilityTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function validateAvailabilityRule(rule) {
  const days = Array.isArray(rule?.days) ? rule.days : [];
  const validDayValues = new Set(dayOptions.map((day) => day.value));
  if (!days.some((day) => validDayValues.has(Number(day)))) {
    return "Select at least one availability day.";
  }
  if (!isValidAvailabilityTime(rule?.startTime) || !isValidAvailabilityTime(rule?.endTime)) {
    return "Enter valid availability times.";
  }
  if (rule.startTime >= rule.endTime) {
    return "Availability start time must be before end time.";
  }
  return "";
}

export function validateAvailabilityRules(rules) {
  if (!Array.isArray(rules) || rules.length === 0) {return "";}
  for (const rule of rules) {
    const error = validateAvailabilityRule(rule);
    if (error) {return error;}
  }
  return "";
}

function validateTaskSchedulingFields(values) {
  if (!hasValidTimeMapSelection(values.timeMapIds)) {
    return "Select at least one TimeMap.";
  }
  if (isStartAfterDeadline(values.startFrom, values.deadline)) {
    return "Start from cannot be after deadline.";
  }
  return validateAvailabilityRules(values.availabilityRules);
}

function validateTaskGuests(values) {
  return buildGuestEmailResult(values.guestEmails || []).error;
}

export function validateTaskForm(values) {
  const minBlockError = getMinBlockDurationError(values);
  if (!values.title || !values.durationMin) {
    return "Title and duration are required.";
  }
  if (values.title.length > TASK_TITLE_MAX_LENGTH) {
    return `Title must be ${TASK_TITLE_MAX_LENGTH} characters or less.`;
  }
  if (!values.subsection) {
    return "Select a subsection.";
  }
  if (values.durationMin < TASK_DURATION_STEP_MIN || values.durationMin % TASK_DURATION_STEP_MIN !== 0) {
    return `Duration must be at least ${TASK_DURATION_STEP_MIN} minutes and in ${TASK_DURATION_STEP_MIN} minute steps.`;
  }
  if (minBlockError) {return minBlockError;}
  const guestError = validateTaskGuests(values);
  if (guestError) {return guestError;}
  return validateTaskSchedulingFields(values);
}
