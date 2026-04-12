import { TASK_REPEAT_NONE, TASK_STATUS_UNSCHEDULED } from "../constants.js";
import { formatDate } from "../utils.js";
import { removeCompletedOccurrenceEntries } from "./repeat-complete-history.js";
import { playTaskCompletionSound } from "../task-completion-sound.js";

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

function formatOccurrenceDateLabel(occurrenceIso) {
  return formatDate(occurrenceIso) || new Date(occurrenceIso).toLocaleDateString();
}

async function rescheduleRepeatingTask(task, requestBackgroundReschedule) {
  if (isRepeatingTask(task)) {
    await requestBackgroundReschedule();
    return true;
  }
  return false;
}

export async function handleRepeatOccurrenceCompleteAction({
  taskId,
  occurrenceIso,
  tasksCache,
  saveTask,
  requestBackgroundReschedule,
  loadTasks,
  closeRepeatCompleteModal,
  showUndoBanner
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
  await saveTask(buildRepeatOccurrenceSavePayload(task, Array.from(completedOccurrences)));
  await loadTasks();
  closeRepeatCompleteModal();
  const rescheduled = await rescheduleRepeatingTask(task, requestBackgroundReschedule);
  if (rescheduled) {
    await loadTasks();
  }
  const dateLabel = formatOccurrenceDateLabel(occurrenceIso);
  showUndoBanner(`Completed "${task.title}" on ${dateLabel}.`, async () => {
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
  showUndoBanner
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
  const rescheduled = await rescheduleRepeatingTask(task, requestBackgroundReschedule);
  if (rescheduled) {
    await loadTasks();
  }
  const dateLabel = formatOccurrenceDateLabel(occurrenceIso);
  showUndoBanner(`Removed latest completion for "${task.title}" on ${dateLabel}.`, async () => {
    await saveTask(previous);
    await loadTasks();
  });
}
