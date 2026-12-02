import { updateTaskReminders, updateTasksReminders } from "../../data/task-reminder-list.js";
import { endOfDay } from "../../core/scheduler/date-utils.js";
import {
  MS_PER_DAY,
  MS_PER_HOUR,
  MS_PER_MINUTE,
  REMINDER_CADENCE_ONCE,
  REMINDER_CADENCE_REPEAT,
  REMINDER_REPEAT_MODE_LAST_REMINDER,
  TASK_DATED_REMINDER_SOURCE,
  TWO_THOUSAND_FIVE_HUNDRED
} from "../constants.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { parseLocalDateInput } from "../utils.js";
import { removeTaskRemindersWithUndo } from "./task-reminder-removal.js";
import {
  getEditableTaskReminders,
  isRecurringReminder,
  mergeDatedReminderEntry,
  mergeReminderEntries,
  normalizeReminderMessage,
  removeReminderEntry,
  resolveReminderTimeMapDate
} from "./task-reminders-helpers.js";

async function reloadTasks() {
  const { loadTasks } = await import("./tasks-actions.js");
  await loadTasks();
}

async function reloadTasksAfterReminderDelete(triggerElement) {
  const { keepReminderEditMenuOpen } = await import("./task-list-menu.js");
  await keepReminderEditMenuOpen(triggerElement, reloadTasks);
}

function resolvePresetReminderTime(offsetDays, now) {
  const days = Number(offsetDays);
  if (!Number.isInteger(days) || days < 0) {return NaN;}
  if (days === 0) {
    const currentMinute = Math.floor(now.getTime() / MS_PER_MINUTE) * MS_PER_MINUTE;
    return Math.min(currentMinute + MS_PER_HOUR, endOfDay(now).getTime());
  }
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  return date.setSeconds(0, 0);
}

function resolveQuickReminderSchedule({ offsetDays, date, repeatDays }, now, existingTime) {
  if (repeatDays !== undefined) {
    const nextTime = new Date(now.getTime() + repeatDays * MS_PER_DAY);
    if (!Number.isInteger(repeatDays) || repeatDays <= 0 || !Number.isFinite(nextTime.getTime())) {
      return { error: "Choose a valid repeat interval" };
    }
    return { repeatDays };
  }
  const remindTime = date ? Date.parse(parseLocalDateInput(date)) : resolvePresetReminderTime(offsetDays, now);
  if (remindTime !== existingTime && !(remindTime > now.getTime())) {
    return { error: "Choose a reminder date and time in the future" };
  }
  return { remindAt: new Date(remindTime).toISOString() };
}

function applyEditedReminderSchedule(task, entry, schedule, now) {
  const recurring = isRecurringReminder(entry);
  if (!schedule.repeatDays) {
    const remindTime = Date.parse(schedule.remindAt);
    if (!recurring && Date.parse(entry.remindAt) === remindTime) {return entry;}
    return {
      ...entry,
      cadence: REMINDER_CADENCE_ONCE,
      days: (remindTime - now.getTime()) / MS_PER_DAY,
      remindAt: schedule.remindAt,
      source: TASK_DATED_REMINDER_SOURCE,
      repeatMode: "",
      lastRemindedAt: ""
    };
  }
  if (recurring && Number(entry.days) === schedule.repeatDays) {return entry;}
  const candidate = new Date(now.getTime() + schedule.repeatDays * MS_PER_DAY);
  const remindAt = resolveReminderTimeMapDate(candidate, {
    task,
    timeMaps: state.tasksTimeMapsCache,
    settings: state.settingsCache
  }).toISOString();
  return {
    ...entry,
    cadence: REMINDER_CADENCE_REPEAT,
    days: schedule.repeatDays,
    remindAt,
    source: "",
    repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER,
    lastRemindedAt: recurring ? entry.lastRemindedAt || "" : ""
  };
}

function buildEditedReminder(entry, nextSchedule, message) {
  const normalized = normalizeReminderMessage(message);
  if (nextSchedule === entry && normalized === normalizeReminderMessage(entry.message)) {return null;}
  const updated = { ...nextSchedule };
  if (normalized) {updated.message = normalized;}
  else {delete updated.message;}
  return updated;
}

export async function editQuickTaskReminder(taskId, reminderId, selection, {
  now = new Date(),
  updateTaskRemindersFn = updateTaskReminders,
  reloadTasksFn = reloadTasks,
  showNotificationBannerFn = showNotificationBanner
} = {}) {
  if (!taskId || !reminderId) {return false;}
  let error = "";
  const changed = await updateTaskRemindersFn(taskId, (task) => {
    const entry = getEditableTaskReminders(task).find((reminder) => reminder.id === reminderId);
    if (!entry) {
      error = "This reminder is no longer active";
      return null;
    }
    const existingTime = isRecurringReminder(entry) ? undefined : Date.parse(entry.remindAt);
    const schedule = resolveQuickReminderSchedule(selection, now, existingTime);
    if (schedule.error) {
      error = schedule.error;
      return null;
    }
    const updated = buildEditedReminder(entry, applyEditedReminderSchedule(task, entry, schedule, now), selection.message);
    return updated ? task.reminders.map((reminder) => reminder === entry ? updated : reminder) : null;
  });
  const feedback = { autoHideMs: TWO_THOUSAND_FIVE_HUNDRED, trackActivity: false };
  if (error) {showNotificationBannerFn(error, feedback);}
  if (changed) {
    await reloadTasksFn();
    showNotificationBannerFn("Reminder updated", feedback);
  }
  return changed;
}

export async function deleteQuickTaskReminder(taskId, reminderId, {
  triggerElement,
  updateTaskRemindersFn,
  reloadTasksFn = () => reloadTasksAfterReminderDelete(triggerElement),
  showUndoBannerFn
} = {}) {
  if (!taskId || !reminderId) {return false;}
  return removeTaskRemindersWithUndo(taskId, (task) => {
    if (!getEditableTaskReminders(task).some((reminder) => reminder.id === reminderId)) {return null;}
    return removeReminderEntry(task.reminders, reminderId).reminders;
  }, {
    updateTaskRemindersFn,
    reloadTasksFn,
    showUndoBannerFn,
    message: "Reminder deleted",
    activityLabel: "Deleted a reminder for"
  });
}

function mergeQuickReminder(task, schedule, now, message) {
  if (!schedule.repeatDays) {return mergeDatedReminderEntry(task.reminders, schedule.remindAt, now, message);}
  return mergeReminderEntries(task.reminders, [schedule.repeatDays], now, {
    cadence: REMINDER_CADENCE_REPEAT,
    message,
    task,
    timeMaps: state.tasksTimeMapsCache,
    settings: state.settingsCache
  });
}

async function saveQuickReminder(updateReminders, selection, {
  now = new Date(),
  reloadTasksFn = reloadTasks,
  showNotificationBannerFn = showNotificationBanner,
  bulk = false
} = {}) {
  const feedback = { autoHideMs: TWO_THOUSAND_FIVE_HUNDRED, trackActivity: false };
  const schedule = resolveQuickReminderSchedule(selection, now);
  if (schedule.error) {
    showNotificationBannerFn(schedule.error, feedback);
    return false;
  }

  const changed = await updateReminders((task) => {
    const result = mergeQuickReminder(task, schedule, now, selection.message);
    return result.added ? result.reminders : null;
  });
  if (changed) {
    await reloadTasksFn();
    const label = schedule.repeatDays ? "Repeating reminder added" : "One-time reminder added";
    showNotificationBannerFn(bulk ? `${label} to ${changed} task${changed === 1 ? "" : "s"}` : label, feedback);
  } else if (bulk) {
    showNotificationBannerFn("No reminders added.", feedback);
  }
  return Boolean(changed);
}

export async function addQuickTaskReminder(taskId, selection, options = {}) {
  if (!taskId) {return false;}
  const update = options.updateTaskRemindersFn || updateTaskReminders;
  return saveQuickReminder((build) => update(taskId, build), selection, options);
}

export async function addQuickTaskReminders(taskIds, selection, options = {}) {
  if (!taskIds.length) {return false;}
  const update = options.updateTasksRemindersFn || updateTasksReminders;
  return saveQuickReminder((build) => update(taskIds, build), selection, { ...options, bulk: true });
}
