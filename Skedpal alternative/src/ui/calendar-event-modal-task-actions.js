import { TASK_STATUS_COMPLETED, TASK_STATUS_UNSCHEDULED } from "./constants.js";
import { saveTask } from "../data/db.js";
import { persistGoogleCalendarTaskCompletionSettings } from "./google-calendar-task-completion-settings.js";
import { parseLocalDateInput } from "./utils.js";
import { buildPinnedTaskForDate } from "./calendar-event-pin.js";
import {
  canRequestBackgroundReschedule,
  requestBackgroundReschedule
} from "./background-reschedule.js";
import { playTaskCompletionSound } from "./task-completion-sound.js";

export function emitTasksUpdated() {
  window.dispatchEvent(new Event("skedpal:tasks-updated"));
}

function parseDeferStartInput(value) {
  const localDate = parseLocalDateInput(value);
  if (localDate) {return localDate;}
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {return null;}
  return date.toISOString();
}

export async function toggleTaskCompletionFallback(task) {
  if (!task) {return;}
  const completed = !task.completed;
  if (completed) {
    void playTaskCompletionSound();
  }
  const updatedTask = {
    ...task,
    completed,
    completedAt: completed ? new Date().toISOString() : null,
    scheduleStatus: completed ? TASK_STATUS_COMPLETED : TASK_STATUS_UNSCHEDULED
  };
  await saveTask(updatedTask);
  await persistGoogleCalendarTaskCompletionSettings([updatedTask]);
  emitTasksUpdated();
}

export async function deferTaskToDate(task, dateValue) {
  if (!task) {return null;}
  const parsed = parseDeferStartInput(dateValue);
  const updated = {
    ...task,
    startFrom: parsed,
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: []
  };
  await saveTask(updated);
  emitTasksUpdated();
  return updated;
}

function parseSelectedDate(dateValue) {
  const parsed = parseDeferStartInput(dateValue);
  if (!parsed) {return null;}
  const selectedDate = new Date(parsed);
  return Number.isNaN(selectedDate.getTime()) ? null : selectedDate;
}

function getLocalDayStart(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {return null;}
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function shouldUsePinPathForDeferredDate(eventMeta, selectedDate) {
  const scheduledDay = getLocalDayStart(eventMeta?.start);
  if (!scheduledDay || !(selectedDate instanceof Date)) {return false;}
  return selectedDate.getTime() < scheduledDay.getTime();
}

export async function pinTaskOccurrenceToDate({
  task,
  eventMeta,
  dateValue,
  timeMaps,
  tasks,
  externalEvents,
  now = new Date()
}) {
  const selectedDate = parseSelectedDate(dateValue);
  if (!task || !eventMeta || !selectedDate) {
    return { ok: false, updated: null };
  }
  const updated = buildPinnedTaskForDate({
    task,
    eventMeta,
    selectedDate,
    timeMaps,
    tasks,
    externalEvents,
    now
  });
  if (!updated) {
    return { ok: false, updated: null };
  }
  await saveTask(updated);
  if (canRequestBackgroundReschedule()) {
    await requestBackgroundReschedule();
  }
  emitTasksUpdated();
  return { ok: true, updated };
}

export async function deferScheduledTaskToDate({
  task,
  eventMeta,
  dateValue,
  timeMaps,
  tasks,
  externalEvents,
  now = new Date()
}) {
  if (!task) {
    return { ok: false, updated: null, tasks: null, mode: "defer" };
  }
  const selectedDate = parseSelectedDate(dateValue);
  if (shouldUsePinPathForDeferredDate(eventMeta, selectedDate)) {
    const result = await pinTaskOccurrenceToDate({
      task,
      eventMeta,
      dateValue,
      timeMaps,
      tasks,
      externalEvents,
      now
    });
    return { ...result, mode: "pin" };
  }
  const updated = await deferTaskToDate(task, dateValue);
  return {
    ok: Boolean(updated),
    updated,
    tasks: null,
    mode: "defer"
  };
}
