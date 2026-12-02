import { updateTaskReminders, updateTasksReminders } from "../../data/task-reminder-list.js";
import { endOfDay } from "../../core/scheduler/date-utils.js";
import { MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE, REMINDER_CADENCE_REPEAT, TWO_THOUSAND_FIVE_HUNDRED } from "../constants.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { parseLocalDateInput } from "../utils.js";
import { mergeDatedReminderEntry, mergeReminderEntries } from "./task-reminders-helpers.js";

async function reloadTasks() {
  const { loadTasks } = await import("./tasks-actions.js");
  await loadTasks();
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

function resolveQuickReminderSchedule({ offsetDays, date, repeatDays }, now) {
  if (repeatDays !== undefined) {
    const nextTime = new Date(now.getTime() + repeatDays * MS_PER_DAY);
    if (!Number.isInteger(repeatDays) || repeatDays <= 0 || !Number.isFinite(nextTime.getTime())) {
      return { error: "Choose a valid repeat interval" };
    }
    return { repeatDays };
  }
  const remindTime = date ? Date.parse(parseLocalDateInput(date)) : resolvePresetReminderTime(offsetDays, now);
  if (!(remindTime > now.getTime())) {
    return { error: "Choose a reminder date and time in the future" };
  }
  return { remindAt: new Date(remindTime).toISOString() };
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
