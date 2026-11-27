import {
  DEFAULT_TASK_MIN_BLOCK_MIN,
  MS_PER_MINUTE,
  TASK_STATUS_UNSCHEDULED,
  TWO
} from "../constants.js";

function getLocalDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {return "";}
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(TWO, "0");
  const day = String(date.getDate()).padStart(TWO, "0");
  return `${year}-${month}-${day}`;
}

function isRepeatingTask(task) {
  return Boolean(task?.repeat?.type && task.repeat.type !== "none");
}

function getTaskDurationMin(task) {
  const durationMin = Number(task?.durationMin);
  return Math.max(
    DEFAULT_TASK_MIN_BLOCK_MIN,
    Number.isFinite(durationMin) && durationMin > 0 ? durationMin : 0
  );
}

function getPartialOccurrenceMatch(task, occurrenceId = "", occurrenceIso = "") {
  const occurrenceKey = getLocalDateKey(occurrenceIso);
  const matches = Array.isArray(task?.partialOccurrences) ? task.partialOccurrences : [];
  return matches.find((entry) => {
    if (!entry || typeof entry !== "object") {return false;}
    if (occurrenceId && entry.occurrenceId) {return entry.occurrenceId === occurrenceId;}
    return Boolean(occurrenceKey && getLocalDateKey(entry.occurrenceDate) === occurrenceKey);
  }) || null;
}

function getPartialRemainingDurationMin(entry) {
  const remainingDurationMin = Number(entry?.remainingDurationMin);
  return Number.isFinite(remainingDurationMin) && remainingDurationMin > 0
    ? remainingDurationMin
    : 0;
}

export function hasPendingPartialCompletion(task) {
  if (!isRepeatingTask(task)) {
    return getPartialRemainingDurationMin({ remainingDurationMin: task?.remainingDurationMin }) > 0;
  }
  return (task?.partialOccurrences || []).some((entry) =>
    getPartialRemainingDurationMin(entry) > 0
  );
}

export function resolveRemainingDurationMin(task, occurrenceId = "", occurrenceIso = "") {
  const baseDurationMin = getTaskDurationMin(task);
  if (!isRepeatingTask(task)) {
    return getPartialRemainingDurationMin({ remainingDurationMin: task?.remainingDurationMin }) || baseDurationMin;
  }
  return getPartialRemainingDurationMin(
    getPartialOccurrenceMatch(task, occurrenceId, occurrenceIso)
  ) || baseDurationMin;
}

export function getScheduledDurationMin(eventMeta = {}) {
  const start = new Date(eventMeta?.start);
  const end = new Date(eventMeta?.end);
  const durationMs = end.getTime() - start.getTime();
  if (!Number.isFinite(durationMs) || durationMs <= 0) {return 0;}
  return durationMs / MS_PER_MINUTE;
}

export function applyRemainingDurationToCandidate(task, candidate, occurrenceId, occurrenceIso) {
  const remainingDurationMin = resolveRemainingDurationMin(task, occurrenceId, occurrenceIso);
  return {
    ...candidate,
    durationMin: remainingDurationMin,
    durationMs: remainingDurationMin * MS_PER_MINUTE,
    minBlockMs: Math.min(candidate.minBlockMs, remainingDurationMin * MS_PER_MINUTE)
  };
}

function removePartialOccurrence(task, occurrenceId, occurrenceIso) {
  const occurrenceKey = getLocalDateKey(occurrenceIso);
  const partialOccurrences = (task.partialOccurrences || []).filter((entry) => {
    if (!entry || typeof entry !== "object") {return false;}
    if (occurrenceId && entry.occurrenceId) {return entry.occurrenceId !== occurrenceId;}
    return getLocalDateKey(entry.occurrenceDate) !== occurrenceKey;
  });
  const withoutPartialOccurrences = { ...task };
  delete withoutPartialOccurrences.partialOccurrences;
  return partialOccurrences.length ? { ...withoutPartialOccurrences, partialOccurrences } : withoutPartialOccurrences;
}

function clearScheduledPlacements(task) {
  return {
    ...task,
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledInstances: [],
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null
  };
}

export function buildPartialCompletionUpdate(task, {
  occurrenceId = "",
  occurrenceIso = "",
  completedDurationMin = 0
} = {}) {
  const completed = Number(completedDurationMin);
  const remaining = resolveRemainingDurationMin(task, occurrenceId, occurrenceIso);
  if (!(completed > 0 && remaining > completed)) {return null;}
  const remainingDurationMin = remaining - completed;
  if (!isRepeatingTask(task)) {
    return clearScheduledPlacements({ ...task, remainingDurationMin });
  }
  const nextTask = removePartialOccurrence(task, occurrenceId, occurrenceIso);
  return clearScheduledPlacements({
    ...nextTask,
    partialOccurrences: [
      ...(nextTask.partialOccurrences || []),
      { occurrenceId, occurrenceDate: occurrenceIso, remainingDurationMin }
    ]
  });
}

export function clearPartialCompletion(task, occurrenceId = "", occurrenceIso = "") {
  if (!isRepeatingTask(task)) {
    const withoutRemainingDuration = { ...task };
    delete withoutRemainingDuration.remainingDurationMin;
    return withoutRemainingDuration;
  }
  return removePartialOccurrence(task, occurrenceId, occurrenceIso);
}
