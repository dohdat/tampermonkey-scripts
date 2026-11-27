import {
  SCHEDULE_RELEVANT_TASK_FIELDS,
  SUBTASK_SCHEDULE_PARALLEL,
  TASK_STATUS_UNSCHEDULED
} from "../constants.js";
import { normalizeTimeMapOverrides } from "../../core/scheduler/availability-utils.js";

const OPTIONAL_EMPTY_VALUES = new Set(["", null, undefined]);

function normalizeOptionalValue(value) {
  return OPTIONAL_EMPTY_VALUES.has(value) ? null : value;
}

function normalizeNumericValue(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function normalizeArrayValue(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeTimeMapAvailability(value) {
  return normalizeTimeMapOverrides(value, { availabilityOnly: true });
}

function normalizeRepeatValue(value) {
  if (!value || value.type === "none") {
    return { type: "none" };
  }
  return value;
}

function normalizeScheduleModeValue(value) {
  return value || SUBTASK_SCHEDULE_PARALLEL;
}

const FIELD_NORMALIZERS = {
  availabilityRules: normalizeArrayValue,
  completed: Boolean,
  completedOccurrences: normalizeArrayValue,
  durationMin: normalizeNumericValue,
  minBlockMin: normalizeNumericValue,
  order: normalizeNumericValue,
  priority: normalizeNumericValue,
  repeat: normalizeRepeatValue,
  streakEnabled: Boolean,
  subtaskScheduleMode: normalizeScheduleModeValue,
  timeMapIds: normalizeArrayValue,
  timeMapOverrides: normalizeTimeMapAvailability
};

function normalizeComparableFieldValue(field, value) {
  const normalizer = FIELD_NORMALIZERS[field] || normalizeOptionalValue;
  return normalizer(value);
}

function sortObjectKeys(value) {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeys);
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  return Object.keys(value)
    .sort()
    .reduce((normalized, key) => {
      if (value[key] !== undefined) {
        normalized[key] = sortObjectKeys(value[key]);
      }
      return normalized;
    }, {});
}

function areComparableValuesEqual(previous, next) {
  return JSON.stringify(sortObjectKeys(previous)) === JSON.stringify(sortObjectKeys(next));
}

export function hasScheduleRelevantChanges(previousTask = {}, nextTask = {}) {
  return SCHEDULE_RELEVANT_TASK_FIELDS.some((field) => {
    const previousValue = normalizeComparableFieldValue(field, previousTask[field]);
    const nextValue = normalizeComparableFieldValue(field, nextTask[field]);
    return !areComparableValuesEqual(previousValue, nextValue);
  });
}

export function clearTaskSchedule(task) {
  return {
    ...task,
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: []
  };
}

export function preserveOrClearTaskSchedule(previousTask, nextTask) {
  return hasScheduleRelevantChanges(previousTask, nextTask)
    ? clearTaskSchedule(nextTask)
    : nextTask;
}
