import { getAllTasks, saveTasks } from "../../data/db.js";
import { TASK_COMPLETION_UNDO_ACTION } from "../../core/constants.js";
import { persistGoogleCalendarTaskCompletionSettings } from "../google-calendar-task-completion-settings.js";
import { registerNotificationActivityUndoAction } from "../notification-activity.js";

function equalValues(left, right) {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}

function getChangedFields(before, after) {
  const fields = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Array.from(fields)
    .filter((field) => !equalValues(before[field], after[field]))
    .map((field) => ({ field, before: before[field], after: after[field] }));
}

function setField(task, field, value) {
  if (value === undefined) {
    delete task[field];
    return;
  }
  task[field] = value;
}

function didCompletionChange(task, changes) {
  return changes.some(({ field, after }) =>
    (field === "completedAt" || field === "remainingDurationMin" || field === "partialOccurrences") &&
    !equalValues(task[field], after)
  );
}

function undoMatchingChanges(task, changes) {
  const restored = { ...task };
  for (const { field, before, after } of changes) {
    if (equalValues(task[field], after)) {setField(restored, field, before);}
  }
  return restored;
}

function undoCompletedOccurrence(task, changes, occurrenceChange) {
  const entries = task.completedOccurrences || [];
  const marker = occurrenceChange.after[occurrenceChange.after.length - 1];
  const markerIndex = entries.findIndex((entry) => equalValues(entry, marker));
  if (markerIndex < 0) {return task;}
  if (equalValues(entries, occurrenceChange.after) && !didCompletionChange(task, changes)) {
    return undoMatchingChanges(task, changes);
  }

  // A later occurrence may have changed the checklist or partial progress.
  return { ...task, completedOccurrences: entries.filter((_entry, index) => index !== markerIndex) };
}

function undoTaskCompletion(task, changes) {
  const occurrenceChange = changes.find(({ field }) => field === "completedOccurrences");
  if (occurrenceChange) {return undoCompletedOccurrence(task, changes, occurrenceChange);}
  if (didCompletionChange(task, changes)) {return task;}
  return undoMatchingChanges(task, changes);
}

function emitTasksUpdated() {
  window.dispatchEvent(new Event("skedpal:tasks-updated"));
}

async function restoreTaskCompletion(action, options = {}) {
  const {
    readTasks = getAllTasks,
    persistTasks = saveTasks,
    syncCalendar = persistGoogleCalendarTaskCompletionSettings,
    refreshTasks = emitTasksUpdated
  } = options;
  const changesById = new Map(action.tasks.map(({ id, changes }) => [id, changes]));
  const affected = (await readTasks()).filter(({ id }) => changesById.has(id));
  const restored = affected.map((task) => undoTaskCompletion(task, changesById.get(task.id)));
  await persistTasks(restored.filter((task, index) => !equalValues(task, affected[index])));
  if (action.syncCalendar) {await syncCalendar(restored);}
  await refreshTasks();
}

export function createTaskCompletionUndo(before, after, options = {}) {
  const activityUndoAction = {
    type: TASK_COMPLETION_UNDO_ACTION,
    syncCalendar: options.syncCalendarState === true,
    tasks: before.map((task, index) => ({
      id: task.id,
      changes: getChangedFields(task, after[index])
    }))
  };
  return {
    activityUndoAction,
    undo: () => restoreTaskCompletion(activityUndoAction, options)
  };
}

registerNotificationActivityUndoAction(TASK_COMPLETION_UNDO_ACTION, (action) => restoreTaskCompletion(action));
