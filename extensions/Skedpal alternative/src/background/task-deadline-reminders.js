import { getAllTasks } from "../data/db.js";
import { updateTasksReminders } from "../data/task-reminder-list.js";
import { MS_PER_SECOND, TASK_DEADLINE_NOTIFICATION_SOURCE } from "../constants.js";
import {
  TASK_DEADLINE_REMINDER_ALARM_NAME,
  TASK_DEADLINE_REMINDER_NOTIFICATION_ID_KEY_MAX,
  TASK_REMINDERS_DUE_MESSAGE
} from "../core/constants.js";

let pendingAlarmWork = Promise.resolve();

function queueAlarmWork(run) {
  const result = pendingAlarmWork.then(run);
  pendingAlarmWork = result.catch(() => {});
  return result;
}

function getReminderKey(entry) {
  return entry.id || `${entry.remindAt || ""}:${entry.deadline || ""}`;
}

function isDeadlineReminder(entry) {
  return entry.source === TASK_DEADLINE_NOTIFICATION_SOURCE;
}

function getPendingReminderTime(entry) {
  if (!entry || entry.dismissedAt) {return NaN;}
  const alreadyNotified = isDeadlineReminder(entry)
    ? entry.lastRemindedAt
    : entry.lastNotifiedFor === entry.remindAt;
  return alreadyNotified ? NaN : Date.parse(entry.remindAt);
}

function buildReminderRecord(task, entry, remindTime) {
  return {
    taskId: task.id || "",
    taskTitle: task.title || "Untitled task",
    reminderKey: getReminderKey(entry),
    remindAt: entry.remindAt,
    remindTime,
    deadline: entry.deadline || task.deadline || "",
    isDeadline: isDeadlineReminder(entry),
    message: typeof entry.message === "string" ? entry.message.trim() : ""
  };
}

function getTaskReminderRecords(tasks) {
  return tasks.flatMap((task) => {
    if (!task || task.completed || !Array.isArray(task.reminders)) {return [];}
    return task.reminders.flatMap((entry) => {
      const time = getPendingReminderTime(entry);
      return Number.isFinite(time) ? [buildReminderRecord(task, entry, time)] : [];
    });
  }).sort((a, b) => a.remindTime - b.remindTime);
}

export function getNextTaskReminder(tasks = []) {
  return getTaskReminderRecords(tasks)[0] || null;
}

export function getDueTaskReminders(tasks = [], nowMs = Date.now()) {
  return getTaskReminderRecords(tasks).filter((entry) => entry.remindTime <= nowMs);
}

function getOptionsTime(options) {
  return options.nowMs ?? Date.now();
}

async function scheduleTaskReminderAlarm(options) {
  const tasks = options.tasks ?? await (options.getAllTasksFn || getAllTasks)();
  const nextReminder = getNextTaskReminder(tasks);
  const alarms = globalThis.chrome?.alarms;
  const name = TASK_DEADLINE_REMINDER_ALARM_NAME;
  if (!nextReminder) {
    const clearAlarm = options.clearAlarmFn || alarms?.clear?.bind(alarms);
    await clearAlarm?.(name);
    return { scheduled: false, reason: "no-reminders" };
  }
  const createAlarm = options.createAlarmFn || alarms?.create?.bind(alarms);
  if (!createAlarm) {
    return { scheduled: false, reason: "alarms-unavailable", reminder: nextReminder };
  }
  const now = getOptionsTime(options);
  const when = Math.max(nextReminder.remindTime, now + MS_PER_SECOND);
  const current = await alarms?.get?.(name);
  if (current?.scheduledTime !== when && !(nextReminder.remindTime <= now && current?.scheduledTime <= when)) {
    await createAlarm(name, { when });
  }
  return { scheduled: true, reminder: nextReminder };
}

export function syncTaskReminderAlarm(options = {}) {
  return queueAlarmWork(() => scheduleTaskReminderAlarm(options));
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
  const type = reminder.isDeadline ? "task-deadline" : "task-reminder";
  return `${type}:${reminder.taskId}:${reminder.reminderKey}`
    .replace(/[^a-z0-9:_-]+/giu, "-")
    .slice(0, TASK_DEADLINE_REMINDER_NOTIFICATION_ID_KEY_MAX);
}

export async function showTaskReminderNotification(reminder) {
  if (!reminder || !globalThis.chrome?.notifications?.create) {return false;}
  const taskTitle = reminder.taskTitle || "Untitled task";
  const content = reminder.isDeadline
    ? { title: "Task due soon", message: `Complete "${taskTitle}" by ${formatDeadline(reminder.deadline)}.` }
    : { title: "Task reminder", message: reminder.message ? `${taskTitle} — ${reminder.message}` : taskTitle };
  await chrome.notifications.create(buildNotificationId(reminder), {
    type: "basic",
    iconUrl: chrome.runtime?.getURL?.("icons/icon128.png") || "icons/icon128.png",
    ...content
  });
  return true;
}

function signalTaskRemindersDue() {
  const runtime = globalThis.chrome?.runtime;
  runtime?.sendMessage?.({ type: TASK_REMINDERS_DUE_MESSAGE }, () => {
    void runtime.lastError;
  });
}

function markDueTaskReminders(task, now, delivered) {
  if (task.completed || !Array.isArray(task.reminders)) {return null;}
  const reminders = task.reminders.map((entry) => {
    const remindTime = getPendingReminderTime(entry);
    if (!(remindTime <= now)) {return entry;}
    delivered.push(buildReminderRecord(task, entry, remindTime));
    return isDeadlineReminder(entry)
      ? { ...entry, lastRemindedAt: new Date(now).toISOString() }
      : { ...entry, lastNotifiedFor: entry.remindAt };
  });
  return reminders.some((entry, index) => entry !== task.reminders[index]) ? reminders : null;
}

async function notifyDueTaskReminders(options) {
  const now = getOptionsTime(options);
  const tasks = await (options.getAllTasksFn || getAllTasks)();
  const dueReminders = getDueTaskReminders(tasks, now);
  if (!dueReminders.length) {
    await scheduleTaskReminderAlarm({ ...options, tasks });
    return;
  }
  const delivered = [];
  const updateReminders = options.updateTasksRemindersFn || updateTasksReminders;
  await updateReminders(dueReminders.map((entry) => entry.taskId), (task) =>
    markDueTaskReminders(task, now, delivered)
  );
  try {
    if (!delivered.length) {return;}
    signalTaskRemindersDue();
    const showNotification = options.showNotification || showTaskReminderNotification;
    await Promise.all(delivered.map((reminder) => showNotification(reminder)));
  } finally {
    await scheduleTaskReminderAlarm(options);
  }
}

export function createTaskReminderAlarmHandler(options = {}) {
  return (alarm) => {
    if (alarm?.name !== TASK_DEADLINE_REMINDER_ALARM_NAME) {return undefined;}
    return queueAlarmWork(() => notifyDueTaskReminders(options)).catch((error) => {
      console.warn("Failed to show task reminder.", error);
    });
  };
}

export function handleTaskReminderUpdatedMessage(_message, sendResponse, options = {}) {
  syncTaskReminderAlarm(options)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}
