import {
  REPEAT_OCCURRENCE_RESCHEDULE_DEBOUNCE_MS,
  TASK_REPEAT_NONE,
  TASK_STATUS_UNSCHEDULED
} from "../constants.js";
import {
  parseCompletedOccurrenceDate,
  removeCompletedOccurrenceEntries
} from "./repeat-complete-history.js";
import { playTaskCompletionSound } from "../task-completion-sound.js";
import { getLocalDateKey } from "../utils.js";

let repeatOccurrenceRescheduleTimer = null;

function isRepeatingTask(task) {
  return Boolean(task?.repeat?.type && task.repeat.type !== TASK_REPEAT_NONE);
}

function buildRepeatOccurrenceSavePayload(task, completedOccurrences) {
  return {
    ...task,
    completedOccurrences,
    completed: false,
    completedAt: task.completedAt || null,
    scheduleStatus: task.scheduleStatus || TASK_STATUS_UNSCHEDULED
  };
}

function formatCompletionCountLabel(count, action) {
  const completionCount = Math.max(1, Number(count) || 1);
  return `${completionCount} completion${completionCount === 1 ? "" : "s"} ${action}`;
}

function getCompletedOccurrenceKey(value) {
  const date = parseCompletedOccurrenceDate(value);
  if (!date) {return "";}
  return getLocalDateKey(date) || "";
}

function hasCompletedOccurrence(completedOccurrences, occurrenceIso) {
  const occurrenceKey = getCompletedOccurrenceKey(occurrenceIso);
  if (!occurrenceKey) {return false;}
  return completedOccurrences.some((value) => getCompletedOccurrenceKey(value) === occurrenceKey);
}

function buildCompletedOccurrenceMarker(occurrenceIso) {
  return {
    occurrenceDate: occurrenceIso,
    completedAt: new Date().toISOString()
  };
}

function runQueuedRepeatOccurrenceReschedule(requestBackgroundReschedule, loadTasks) {
  Promise.resolve()
    .then(() => requestBackgroundReschedule?.())
    .then(() => loadTasks?.())
    .catch((error) => {
      console.warn("Failed to refresh repeating task schedule.", error);
    });
}

export function resetQueuedRepeatOccurrenceRescheduleForTest() {
  if (repeatOccurrenceRescheduleTimer && typeof globalThis.clearTimeout === "function") {
    globalThis.clearTimeout(repeatOccurrenceRescheduleTimer);
  }
  repeatOccurrenceRescheduleTimer = null;
}

export function queueRepeatOccurrenceReschedule(
  task,
  requestBackgroundReschedule,
  loadTasks,
  options = {}
) {
  if (!isRepeatingTask(task)) {return false;}
  const debounceMs = Number.isFinite(options.debounceMs)
    ? Math.max(0, options.debounceMs)
    : REPEAT_OCCURRENCE_RESCHEDULE_DEBOUNCE_MS;
  if (repeatOccurrenceRescheduleTimer && typeof globalThis.clearTimeout === "function") {
    globalThis.clearTimeout(repeatOccurrenceRescheduleTimer);
  }
  if (typeof globalThis.setTimeout !== "function") {
    runQueuedRepeatOccurrenceReschedule(requestBackgroundReschedule, loadTasks);
    return true;
  }
  repeatOccurrenceRescheduleTimer = globalThis.setTimeout(() => {
    repeatOccurrenceRescheduleTimer = null;
    runQueuedRepeatOccurrenceReschedule(requestBackgroundReschedule, loadTasks);
  }, debounceMs);
  return true;
}

export async function handleRepeatOccurrenceCompleteAction({
  taskId,
  occurrenceIso,
  tasksCache,
  saveTask,
  loadTasks,
  closeRepeatCompleteModal,
  showUndoBanner,
}) {
  if (!taskId || !occurrenceIso) {return;}
  const task = tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return;}
  const previous = JSON.parse(JSON.stringify(task));
  const completedOccurrences = Array.isArray(task.completedOccurrences)
    ? task.completedOccurrences
    : [];
  if (hasCompletedOccurrence(completedOccurrences, occurrenceIso)) {
    closeRepeatCompleteModal();
    return;
  }
  void playTaskCompletionSound();
  const nextTask = buildRepeatOccurrenceSavePayload(task, [
    ...completedOccurrences,
    buildCompletedOccurrenceMarker(occurrenceIso)
  ]);
  await saveTask(nextTask);
  await loadTasks();
  closeRepeatCompleteModal();
  showUndoBanner(formatCompletionCountLabel(1, "added"), async () => {
    await saveTask(previous);
    await loadTasks();
  });
}

export async function handleRepeatOccurrenceRemoveAction({
  taskId,
  occurrenceIso,
  tasksCache,
  saveTask,
  loadTasks,
  showUndoBanner,
}) {
  if (!taskId || !occurrenceIso) {return;}
  const task = tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return;}
  const previous = JSON.parse(JSON.stringify(task));
  const currentCompletedOccurrences = Array.isArray(task.completedOccurrences)
    ? task.completedOccurrences
    : [];
  const nextCompletedOccurrences = removeCompletedOccurrenceEntries(
    currentCompletedOccurrences,
    occurrenceIso
  );
  if (nextCompletedOccurrences.length === currentCompletedOccurrences.length) {
    return;
  }
  await saveTask(buildRepeatOccurrenceSavePayload(task, nextCompletedOccurrences));
  await loadTasks();
  showUndoBanner(formatCompletionCountLabel(1, "removed"), async () => {
    await saveTask(previous);
    await loadTasks();
  });
}
