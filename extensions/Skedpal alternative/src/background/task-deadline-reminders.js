import { getAllTasks, saveTasks } from "../data/db.js";
import {
  MS_PER_SECOND,
  TASK_DEADLINE_NOTIFICATION_SOURCE
} from "../constants.js";
import {
  TASK_DEADLINE_REMINDER_ALARM_NAME,
  TASK_DEADLINE_REMINDER_NOTIFICATION_ID_KEY_MAX
} from "../core/constants.js";

function toTime(value) {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? time : Number.NaN;
}

function getReminderKey(entry) {
  return entry?.id || `${entry?.remindAt || ""}:${entry?.deadline || ""}`;
}

function isDeadlineReminder(entry) {
  return entry?.source === TASK_DEADLINE_NOTIFICATION_SOURCE;
}

function shouldConsiderReminder(entry) {
  if (!isDeadlineReminder(entry)) {return false;}
  if (entry.dismissedAt || entry.lastRemindedAt) {return false;}
  return Number.isFinite(toTime(entry.remindAt));
}

function buildDeadlineReminderRecord(task, entry) {
  const remindTime = toTime(entry?.remindAt);
  if (!task || task.completed || !Number.isFinite(remindTime)) {return null;}
  return {
    taskId: task.id || "",
    taskTitle: task.title || "Untitled task",
    reminderKey: getReminderKey(entry),
    remindAt: entry.remindAt,
    remindTime,
    deadline: entry.deadline || task.deadline || ""
  };
}

export function getTaskDeadlineReminderRecords(tasks = []) {
  return (tasks || [])
    .flatMap((task) => {
      if (task?.completed) {return [];}
      const reminders = Array.isArray(task?.reminders) ? task.reminders : [];
      return reminders
        .filter(shouldConsiderReminder)
        .map((entry) => buildDeadlineReminderRecord(task, entry))
        .filter(Boolean);
    })
    .sort((a, b) => a.remindTime - b.remindTime);
}

export function getNextTaskDeadlineReminder(tasks = []) {
  return getTaskDeadlineReminderRecords(tasks)[0] || null;
}

export function getDueTaskDeadlineReminders(tasks = [], nowMs = Date.now()) {
  return getTaskDeadlineReminderRecords(tasks)
    .filter((entry) => entry.remindTime <= nowMs);
}

function getAlarmCreateFn(options = {}) {
  return options.createAlarmFn || ((name, info) => chrome.alarms.create(name, info));
}

function getAlarmClearFn(options = {}) {
  return options.clearAlarmFn || ((name) => chrome.alarms.clear(name));
}

export async function syncTaskDeadlineReminderAlarm(options = {}) {
  const tasks = Array.isArray(options.tasks)
    ? options.tasks
    : await (options.getAllTasksFn || getAllTasks)();
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const nextReminder = getNextTaskDeadlineReminder(tasks);
  if (!nextReminder) {
    if (globalThis.chrome?.alarms?.clear || options.clearAlarmFn) {
      getAlarmClearFn(options)(TASK_DEADLINE_REMINDER_ALARM_NAME);
    }
    return { scheduled: false, reason: "no-reminders" };
  }
  if (!globalThis.chrome?.alarms?.create && !options.createAlarmFn) {
    return { scheduled: false, reason: "alarms-unavailable", reminder: nextReminder };
  }
  getAlarmCreateFn(options)(TASK_DEADLINE_REMINDER_ALARM_NAME, {
    when: Math.max(nextReminder.remindTime, nowMs + MS_PER_SECOND)
  });
  return { scheduled: true, reminder: nextReminder };
}

function formatDeadline(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return "the deadline";}
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

function buildNotificationId(reminder) {
  const key = `task-deadline:${reminder.taskId}:${reminder.reminderKey}`;
  return key
    .replace(/[^a-z0-9:_-]+/giu, "-")
    .slice(0, TASK_DEADLINE_REMINDER_NOTIFICATION_ID_KEY_MAX);
}

export function showTaskDeadlineNotification(reminder) {
  if (!reminder || !globalThis.chrome?.notifications?.create) {return false;}
  chrome.notifications.create(buildNotificationId(reminder), {
    type: "basic",
    iconUrl: chrome.runtime?.getURL?.("icons/icon128.png") || "icons/icon128.png",
    title: "Task due soon",
    message: `Complete "${reminder.taskTitle || "Untitled task"}" by ${formatDeadline(reminder.deadline)}.`
  });
  return true;
}

function markTaskReminderEntriesNotified(tasks, dueReminders, nowIso) {
  const dueByTask = dueReminders.reduce((map, reminder) => {
    if (!reminder.taskId) {return map;}
    if (!map.has(reminder.taskId)) {map.set(reminder.taskId, new Set());}
    map.get(reminder.taskId).add(reminder.reminderKey);
    return map;
  }, new Map());
  return (tasks || []).map((task) => {
    const dueKeys = dueByTask.get(task?.id || "");
    if (!dueKeys?.size || !Array.isArray(task?.reminders)) {return task;}
    let changed = false;
    const reminders = task.reminders.map((entry) => {
      if (!dueKeys.has(getReminderKey(entry)) || entry.lastRemindedAt || entry.dismissedAt) {
        return entry;
      }
      changed = true;
      return { ...entry, lastRemindedAt: nowIso };
    });
    return changed ? { ...task, reminders } : task;
  });
}

async function notifyDueTaskDeadlineReminders(options = {}) {
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const getTasks = options.getAllTasksFn || getAllTasks;
  const saveTasksFn = options.saveTasksFn || saveTasks;
  const showNotification = options.showNotification || showTaskDeadlineNotification;
  const tasks = await getTasks();
  const dueReminders = getDueTaskDeadlineReminders(tasks, nowMs);
  dueReminders.forEach((reminder) => showNotification(reminder));
  if (dueReminders.length) {
    const updatedTasks = markTaskReminderEntriesNotified(tasks, dueReminders, nowIso);
    const changedTasks = updatedTasks.filter((task, index) => task !== tasks[index]);
    if (changedTasks.length) {
      await saveTasksFn(changedTasks);
    }
    await syncTaskDeadlineReminderAlarm({ ...options, tasks: updatedTasks, nowMs });
    return { notified: dueReminders.length };
  }
  await syncTaskDeadlineReminderAlarm({ ...options, tasks, nowMs });
  return { notified: 0 };
}

export function createTaskDeadlineReminderAlarmHandler(options = {}) {
  return (alarm) => {
    if (alarm?.name !== TASK_DEADLINE_REMINDER_ALARM_NAME) {return;}
    notifyDueTaskDeadlineReminders(options).catch((error) => {
      console.warn("Failed to show task deadline reminder.", error);
    });
  };
}

export function handleTaskDeadlineReminderUpdatedMessage(_message, sendResponse, options = {}) {
  syncTaskDeadlineReminderAlarm(options)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}
