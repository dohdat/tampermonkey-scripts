import {
  REPEAT_OCCURRENCE_RESCHEDULE_DEBOUNCE_MS,
  TASK_REPEAT_NONE,
  TASK_STATUS_UNSCHEDULED
} from "../constants.js";
import { getRepeatStreak } from "../../core/scheduler/repeat-streaks.js";
import { removeCompletedOccurrenceEntries } from "./repeat-complete-history.js";
import { playTaskCompletionSound } from "../task-completion-sound.js";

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
  requestBackgroundReschedule,
  loadTasks,
  closeRepeatCompleteModal,
  showUndoBanner,
  scheduleRepeatOccurrenceReschedule = queueRepeatOccurrenceReschedule
}) {
  if (!taskId || !occurrenceIso) {return;}
  const task = tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return;}
  const previous = JSON.parse(JSON.stringify(task));
  const completedOccurrences = new Set(task.completedOccurrences || []);
  if (completedOccurrences.has(occurrenceIso)) {
    closeRepeatCompleteModal();
    return;
  }
  completedOccurrences.add(occurrenceIso);
  void playTaskCompletionSound();
  const nextTask = buildRepeatOccurrenceSavePayload(task, Array.from(completedOccurrences));
  await saveTask(nextTask);
  await loadTasks();
  closeRepeatCompleteModal();
  scheduleRepeatOccurrenceReschedule(task, requestBackgroundReschedule, loadTasks);
  const streak = getRepeatStreak(nextTask, { now: new Date(occurrenceIso) });
  const streakSuffix = streak.shouldDisplay && streak.current > 0 ? ` Streak: ${streak.current}.` : "";
  showUndoBanner(`${formatCompletionCountLabel(1, "added")}.${streakSuffix}`, async () => {
    await saveTask(previous);
    await loadTasks();
  });
}

export async function handleRepeatOccurrenceRemoveAction({
  taskId,
  occurrenceIso,
  tasksCache,
  saveTask,
  requestBackgroundReschedule,
  loadTasks,
  showUndoBanner,
  scheduleRepeatOccurrenceReschedule = queueRepeatOccurrenceReschedule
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
  scheduleRepeatOccurrenceReschedule(task, requestBackgroundReschedule, loadTasks);
  showUndoBanner(`${formatCompletionCountLabel(1, "removed")}.`, async () => {
    await saveTask(previous);
    await loadTasks();
  });
}
