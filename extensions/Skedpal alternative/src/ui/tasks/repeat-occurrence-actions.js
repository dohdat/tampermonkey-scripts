import {
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND,
  TASK_STATUS_UNSCHEDULED
} from "../constants.js";
import { ONE } from "../../constants.js";
import {
  parseCompletedOccurrenceDate,
  removeCompletedOccurrenceEntries
} from "./repeat-complete-history.js";
import { getTimeMapOccurrenceNotes, resetRepeatChecklistForNextOccurrence } from "./task-repeat-checklist.js";
import { playTaskCompletionSound } from "../task-completion-sound.js";
import { getLocalDateKey } from "../utils.js";
import { buildRepeatCompletionActivityMessage } from "./task-activity-message.js";
import { createTaskCompletionUndo } from "./task-completion-undo.js";
import { buildPartialCompletionUpdate, clearPartialCompletion } from "../../core/partial-completion.js";

function isCompletionBasedDailyRepeat(task) {
  return task?.repeat?.unit === "day" && task.repeat.dayMode === "completion";
}

function buildRepeatOccurrenceSavePayload(task, completedOccurrences, occurrenceId = "", occurrenceIso = "") {
  const withoutPartialCompletion = clearPartialCompletion(task, occurrenceId, occurrenceIso);
  return {
    ...withoutPartialCompletion,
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

function getCompletedOccurrenceId(value) {
  return value && typeof value === "object" && !(value instanceof Date)
    ? value.occurrenceId || ""
    : "";
}

function hasCompletedOccurrence(completedOccurrences, occurrenceIso, occurrenceId = "") {
  if (occurrenceId) {
    return completedOccurrences.some((value) => {
      const completedId = getCompletedOccurrenceId(value);
      if (completedId) {return completedId === occurrenceId;}
      return getCompletedOccurrenceKey(value) === getCompletedOccurrenceKey(occurrenceIso);
    });
  }
  const occurrenceKey = getCompletedOccurrenceKey(occurrenceIso);
  if (!occurrenceKey) {return false;}
  return completedOccurrences.some((value) => getCompletedOccurrenceKey(value) === occurrenceKey);
}

function getCompletionTimestamp(now) {
  const date = now instanceof Date ? new Date(now) : new Date(now || Date.now());
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function parseCompletionOccurrenceDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toEndOfLocalDayIso(date) {
  date.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  return date.toISOString();
}

function resolveCompletionBasedStoredOccurrenceIso(task, occurrenceIso, mode) {
  if (mode !== "previous-interval") {return occurrenceIso;}
  const occurrenceDate = parseCompletionOccurrenceDate(occurrenceIso);
  if (!occurrenceDate) {return occurrenceIso;}
  const interval = Math.max(1, Number(task?.repeat?.interval) || 1);
  occurrenceDate.setDate(occurrenceDate.getDate() - interval);
  return toEndOfLocalDayIso(occurrenceDate);
}

function resolveStoredCompletionOccurrenceIso(task, occurrenceIso, mode) {
  return isCompletionBasedDailyRepeat(task)
    ? resolveCompletionBasedStoredOccurrenceIso(task, occurrenceIso, mode)
    : occurrenceIso;
}

function buildCompletedOccurrenceMarker(occurrenceIso, now, occurrenceId = "") {
  const marker = {
    occurrenceDate: occurrenceIso,
    completedAt: getCompletionTimestamp(now).toISOString()
  };
  if (occurrenceId) {
    marker.occurrenceId = occurrenceId;
  }
  return marker;
}

function getCompletedOccurrenceCompletedAt(value) {
  return value && typeof value === "object" && !(value instanceof Date)
    ? value.completedAt || ""
    : "";
}

function findCompletedOccurrence(completedOccurrences, occurrenceIso) {
  const occurrenceKey = getCompletedOccurrenceKey(occurrenceIso);
  if (!occurrenceKey) {return null;}
  return completedOccurrences.find((value) => getCompletedOccurrenceKey(value) === occurrenceKey) || null;
}

function buildMovedCompletedOccurrenceMarker(source, occurrenceIso) {
  const completedAt = getCompletedOccurrenceCompletedAt(source);
  return completedAt
    ? { occurrenceDate: occurrenceIso, completedAt }
    : occurrenceIso;
}

export async function handleRepeatOccurrenceCompleteAction({
  taskId,
  occurrenceIso,
  tasksCache,
  saveTask,
  loadTasks,
  closeRepeatCompleteModal,
  showUndoBanner,
  completionDateMode,
  occurrenceId,
  completedDurationMin,
  scheduledOccurrence,
  now,
  readTasks,
}) {
  if (!taskId || !occurrenceIso) {return;}
  const task = tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return;}
  const storedOccurrenceIso = resolveStoredCompletionOccurrenceIso(
    task,
    occurrenceIso,
    completionDateMode
  );
  const undoOptions = {
    readTasks,
    persistTasks: (tasks) => Promise.all(tasks.map((entry) => saveTask(entry))),
    refreshTasks: loadTasks
  };
  const partialUpdate = buildPartialCompletionUpdate(task, {
    occurrenceId,
    occurrenceIso: storedOccurrenceIso,
    completedDurationMin
  });
  if (partialUpdate) {
    await saveTask(partialUpdate);
    await loadTasks();
    closeRepeatCompleteModal();
    const remaining = Math.round(
      Number(
        partialUpdate.partialOccurrences?.[
          (partialUpdate.partialOccurrences?.length || 0) - ONE
        ]?.remainingDurationMin
      ) || 0
    );
    const { undo, activityUndoAction } = createTaskCompletionUndo([task], [partialUpdate], undoOptions);
    showUndoBanner(`${Math.round(completedDurationMin)}m completed; ${remaining}m remaining`, undo, { activityUndoAction });
    return;
  }
  const completedOccurrences = Array.isArray(task.completedOccurrences)
    ? task.completedOccurrences
    : [];
  if (hasCompletedOccurrence(completedOccurrences, storedOccurrenceIso, occurrenceId)) {
    closeRepeatCompleteModal();
    return;
  }
  void playTaskCompletionSound();
  const checklistReset = getTimeMapOccurrenceNotes(task, scheduledOccurrence) ? task :
    resetRepeatChecklistForNextOccurrence(task, { start: occurrenceIso, occurrenceId }, storedOccurrenceIso);
  const nextTask = buildRepeatOccurrenceSavePayload(checklistReset, [
    ...completedOccurrences,
    buildCompletedOccurrenceMarker(storedOccurrenceIso, now, occurrenceId)
  ], occurrenceId, storedOccurrenceIso);
  await saveTask(nextTask);
  await loadTasks();
  closeRepeatCompleteModal();
  const { undo, activityUndoAction } = createTaskCompletionUndo([task], [nextTask], undoOptions);
  showUndoBanner(formatCompletionCountLabel(1, "added"), undo, {
    activityMessage: buildRepeatCompletionActivityMessage(task, "Added"),
    activityUndoAction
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
  }, {
    activityMessage: buildRepeatCompletionActivityMessage(task, "Removed")
  });
}

export async function handleRepeatOccurrenceMoveAction({
  taskId,
  fromOccurrenceIso,
  toOccurrenceIso,
  tasksCache,
  saveTask,
  loadTasks,
  showUndoBanner,
}) {
  if (!taskId || !fromOccurrenceIso || !toOccurrenceIso) {return;}
  const task = tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return;}
  const previous = JSON.parse(JSON.stringify(task));
  const currentCompletedOccurrences = Array.isArray(task.completedOccurrences)
    ? task.completedOccurrences
    : [];
  const source = findCompletedOccurrence(currentCompletedOccurrences, fromOccurrenceIso);
  if (!source) {return;}
  const nextCompletedOccurrences = removeCompletedOccurrenceEntries(
    currentCompletedOccurrences,
    fromOccurrenceIso
  );
  if (!hasCompletedOccurrence(nextCompletedOccurrences, toOccurrenceIso)) {
    nextCompletedOccurrences.push(buildMovedCompletedOccurrenceMarker(source, toOccurrenceIso));
  }
  await saveTask(buildRepeatOccurrenceSavePayload(task, nextCompletedOccurrences));
  await loadTasks();
  showUndoBanner(formatCompletionCountLabel(1, "updated"), async () => {
    await saveTask(previous);
    await loadTasks();
  }, {
    activityMessage: buildRepeatCompletionActivityMessage(task, "Updated")
  });
}
