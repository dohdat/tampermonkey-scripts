import { getAllTasks, getAllTimeMaps, getSettings, saveSettings, saveTasks, deleteTask, DEFAULT_SCHEDULING_HORIZON_DAYS } from "../data/db.js";
import { scheduleTasks } from "../core/scheduler.js?v=0.1.51";
import { getDueOccurrenceCount, getExpectedOccurrenceCount } from "./schedule-helpers.js";
import { shouldClearMissedCount, shouldIncrementMissedCount } from "./schedule-metrics.js";
import {
  CALENDAR_SYNC_START_REQUEST_TYPE,
  COMPLETED_TASK_RETENTION_DAYS,
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND,
  TASK_REPEAT_NONE,
  TIME_MAP_RULE_MODE_FALLBACK
} from "../constants.js";
import { resolveScheduleStatus } from "./schedule-status.js";
import {
  fetchCalendarEvents,
  deleteCalendarEvent,
  updateCalendarEvent,
  createCalendarEvent,
  addCalendarEventGuests,
  setCalendarEventGuests,
  fetchCalendarList,
  ensureSkedpalSetupCalendars,
  fetchTimedBusy,
  clearCachedAuthTokens,
  connectGoogleCalendarAuth,
  getAuthStatus
} from "./google-calendar.js?v=0.1.4";
import { fetchCalendarEvent } from "./google-calendar-event-fetch.js";
import { refreshCalendarRepeatOccurrences } from "./calendar-repeat.js";
import {
  initCalendarSyncAlarms,
  resumeCalendarSyncJob,
  queueCalendarSyncJobStart
} from "./calendar-sync.js";
import {
  createGoogleCalendarEventReminderAlarmHandler,
  handleCalendarEventReminderSettingsUpdatedMessage,
  syncGoogleCalendarEventReminderFromSettings
} from "./calendar-event-reminders.js";
import { createTaskReminderAlarmHandler, handleTaskReminderUpdatedMessage, syncTaskReminderAlarm } from "./task-deadline-reminders.js";
import { ensureContextMenu, handleContextMenuClick } from "./context-menu.js";
import { registerNotepadAutoOpenTabUpdated } from "./notepad-auto-open.js";
import { BACKUP_AUTO_SYNC_MESSAGE } from "../core/constants.js";
import { handleAutomaticBackupSettingsUpdated, syncAutomaticBackup } from "./automatic-backup.js";
import { buildSequentialSingleDeferredIds } from "./deferred-utils.js";
import {
  createAlarmHandler,
  getCalendarSyncIdSet,
  getCalendarTaskIdSet,
  initializeAutoReschedule,
  initializeBackgroundState,
  syncAutoRescheduleAlarmFromSettings
} from "./background-lifecycle.js";
import { createSerializedAsyncRunner } from "./serialized-runner.js";
import {
  buildSchedulePersistenceSignatureMap,
  getScheduleChangedTasks
} from "./schedule-persistence.js";
import {
  getPrunableTaskIds,
  pruneSettingsCollapsedTasks,
  shouldRunDailyPrune
} from "./prune.js";
import { pruneGoogleCalendarTaskStateSettings } from "../core/google-calendar-task-completions.js";
import { ensureRepeatAnchors } from "./repeat-anchor.js";
import { CODEX_CHAT_REQUEST_TYPE, handleCodexChatMessage } from "./codex-chat.js";

function getMissedOccurrences(expectedOccurrences, scheduledOccurrences, isDeferred) {
  if (isDeferred) {return 0;}
  return Math.max(0, expectedOccurrences - scheduledOccurrences);
}

function applyDeferredMissReset(task, isDeferred) {
  if (!isDeferred) {return;}
  task.missedCount = 0;
  task.missedLastRun = 0;
  task.lastMissedAt = null;
}

function getScheduledOccurrenceCount(taskPlacements) {
  if (!taskPlacements.length) {return 0;}
  const occurrenceIds = taskPlacements.map((p) => p.occurrenceId).filter(Boolean);
  if (occurrenceIds.length) {
    return new Set(occurrenceIds).size;
  }
  return 1;
}

function computeTaskScheduleMetrics({
  tasks,
  task,
  taskPlacements,
  parentIds,
  deferredIds,
  now,
  horizonDays
}) {
  const expectedOccurrences = getExpectedOccurrenceCount(task, now, horizonDays, tasks);
  const dueOccurrences = getDueOccurrenceCount(task, now, horizonDays, tasks);
  const scheduledOccurrences = getScheduledOccurrenceCount(taskPlacements);
  const isDeferred = deferredIds.has(task.id);
  const isRepeating = task?.repeat && task.repeat.type !== TASK_REPEAT_NONE;
  const missedOccurrences = getMissedOccurrences(
    isRepeating ? dueOccurrences : expectedOccurrences,
    isRepeating ? 0 : scheduledOccurrences,
    isDeferred
  );
  const shouldIncrement = shouldIncrementMissedCount({
    task,
    status: task.scheduleStatus,
    parentIds,
    missedOccurrences,
    expectedCount: expectedOccurrences,
    dueCount: dueOccurrences,
    deferredIds,
    now
  });
  return {
    expectedOccurrences,
    dueOccurrences,
    scheduledOccurrences,
    missedOccurrences,
    shouldIncrement,
    isDeferred
  };
}

function parseScheduledInstanceDates(instance) {
  if (!instance?.start || !instance?.end) {return null;}
  const start = new Date(instance.start);
  const end = new Date(instance.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {return null;}
  return { start, end };
}

function buildPinnedPlacements(tasks, now, horizonEnd) {
  const placements = [];
  const occurrenceIds = new Set();
  const taskIds = new Set();
  (tasks || []).forEach((task) => {
    if (!task?.id) {return;}
    const instances = Array.isArray(task.scheduledInstances) ? task.scheduledInstances : [];
    instances.forEach((instance) => {
      if (!instance?.pinned) {return;}
      const dates = parseScheduledInstanceDates(instance);
      if (!dates) {return;}
      if (dates.end <= now || dates.start >= horizonEnd) {return;}
      placements.push({
        taskId: task.id,
        occurrenceId: instance.occurrenceId || "",
        timeMapId: instance.timeMapId || "",
        start: dates.start,
        end: dates.end,
        pinned: true
      });
      if (instance.occurrenceId) {
        occurrenceIds.add(instance.occurrenceId);
      } else {
        taskIds.add(task.id);
      }
    });
  });
  return { placements, occurrenceIds, taskIds };
}

async function persistSchedule(tasks, placements, unscheduled, ignored, deferred, now, horizonDays, previousSignatures) {
  const parentIds = new Set(
    tasks
      .filter((task) => task.subtaskParentId && !task.completed)
      .map((task) => task.subtaskParentId)
  );
  const deferredIds = new Set(deferred || []);
  const sequentialDeferred = buildSequentialSingleDeferredIds(tasks, placements);
  sequentialDeferred.forEach((id) => deferredIds.add(id));
  const byTask = placements.reduce((map, placement) => {
    if (!map.has(placement.taskId)) {map.set(placement.taskId, []);}
    map.get(placement.taskId).push(placement);
    return map;
  }, new Map());
  const timestamp = new Date().toISOString();
  for (const task of tasks) {
    const taskPlacements = (byTask.get(task.id) || []).sort(
      (a, b) => a.start.getTime() - b.start.getTime()
    );
    task.scheduledInstances = taskPlacements.map((p) => ({
      start: p.start.toISOString(),
      end: p.end.toISOString(),
      timeMapId: p.timeMapId,
      occurrenceId: p.occurrenceId || null,
      pinned: Boolean(p.pinned)
    }));
    task.scheduledStart = taskPlacements[0]?.start?.toISOString() || null;
    task.scheduledEnd = taskPlacements[taskPlacements.length - 1]?.end?.toISOString() || null;
    task.scheduledTimeMapId = taskPlacements[0]?.timeMapId || null;
    task.scheduleStatus = resolveScheduleStatus(task, parentIds, ignored, taskPlacements);
    const metrics = computeTaskScheduleMetrics({
      tasks,
      task,
      taskPlacements,
      parentIds,
      deferredIds,
      now,
      horizonDays
    });
    applyDeferredMissReset(task, metrics.isDeferred);
    if (shouldClearMissedCount({
      task,
      status: task.scheduleStatus,
      expectedCount: metrics.expectedOccurrences,
      missedOccurrences: metrics.missedOccurrences
    })) {
      task.missedCount = 0; task.lastMissedAt = null;
    } else if (metrics.shouldIncrement) {
      task.missedCount =
        (Number(task.missedCount) || 0) + Math.max(1, metrics.missedOccurrences);
      task.lastMissedAt = timestamp;
    }
    task.expectedCount = metrics.expectedOccurrences;
    task.scheduledCount = metrics.scheduledOccurrences;
    task.missedLastRun = metrics.missedOccurrences;
    task.lastScheduledRun = timestamp;
  }
  const changedTasks = getScheduleChangedTasks(tasks, previousSignatures);
  await saveTasks(changedTasks);
  return changedTasks;
}

async function runCompletedTaskPrune(tasks, settings, now) {
  if (!shouldRunDailyPrune(settings?.lastPrunedAt, now)) {
    return { remaining: tasks, settings, prunedCount: 0 };
  }
  const prunableIds = getPrunableTaskIds(
    tasks,
    COMPLETED_TASK_RETENTION_DAYS,
    now
  );
  let removedIds = new Set();
  if (prunableIds.length) {
    await Promise.all(prunableIds.map((id) => deleteTask(id)));
    removedIds = new Set(prunableIds);
  }
  const nextSettings = pruneGoogleCalendarTaskStateSettings(
    pruneSettingsCollapsedTasks(settings, removedIds),
    now
  );
  const updatedSettings = {
    ...nextSettings,
    lastPrunedAt: now.toISOString()
  };
  if (
    updatedSettings !== settings ||
    updatedSettings.lastPrunedAt !== settings?.lastPrunedAt
  ) {
    await saveSettings(updatedSettings);
  }
  const remaining = prunableIds.length
    ? tasks.filter((task) => !removedIds.has(task.id))
    : tasks;
  return {
    remaining,
    settings: updatedSettings,
    prunedCount: prunableIds.length
  };
}

function runBackgroundPrune() {
  const now = new Date();
  return Promise.all([getAllTasks(), getSettings()])
    .then(([tasks, settings]) => runCompletedTaskPrune(tasks, settings, now))
    .catch((error) => {
      console.warn("Failed to prune completed tasks.", error);
    });
}
function buildFallbackSchedulingStats(scheduledPlacements = []) {
  const fallbackPlacements = scheduledPlacements.filter(
    (placement) => placement?.timeMapMode === TIME_MAP_RULE_MODE_FALLBACK
  );
  const fallbackTaskIds = [...new Set(fallbackPlacements.map((placement) => placement.taskId))]
    .filter(Boolean)
    .sort();
  return {
    fallbackPlacements: fallbackPlacements.length,
    fallbackTaskCount: fallbackTaskIds.length,
    fallbackTaskIds
  };
}
async function loadScheduleBusyBlocks(calendarIds, now, horizonEnd) {
  if (Array.isArray(calendarIds) && !calendarIds.length) {return [];}
  try {
    return await fetchTimedBusy({ timeMin: now.toISOString(), timeMax: horizonEnd.toISOString(), calendarIds });
  } catch (error) {
    console.warn("Failed to load Google Calendar busy blocks.", error);
    return [];
  }
}

async function runReschedule() {
  const now = new Date();
  let [tasks, timeMaps, settings] = await Promise.all([
    getAllTasks(),
    getAllTimeMaps(),
    getSettings()
  ]);

  const pruneResult = await runCompletedTaskPrune(tasks, settings, now);
  tasks = pruneResult.remaining;
  settings = pruneResult.settings;
  const deleted = pruneResult.prunedCount;

  ensureRepeatAnchors(tasks, now);

  if (timeMaps.length === 0 || tasks.length === 0) {
    return {
      scheduled: 0,
      unscheduled: tasks.length,
      ignored: 0,
      deleted,
      message: "Add tasks and TimeMaps before scheduling."
    };
  }

  const calendarTaskIds = getCalendarTaskIdSet(settings);
  const calendarSyncIds = getCalendarSyncIdSet(settings);
  const calendarIds = Array.isArray(settings.googleCalendarIds)
    ? settings.googleCalendarIds.filter(
      (id) => !calendarTaskIds.has(id) && !calendarSyncIds.has(id)
    )
    : null;
  const horizonDays = Number(settings.schedulingHorizonDays) || DEFAULT_SCHEDULING_HORIZON_DAYS;
  const horizonEnd = new Date(now.getTime());
  horizonEnd.setDate(horizonEnd.getDate() + horizonDays);
  horizonEnd.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  const previousSignatures = buildSchedulePersistenceSignatureMap(tasks);
  const [busy] = await Promise.all([
    loadScheduleBusyBlocks(calendarIds, now, horizonEnd),
    refreshCalendarRepeatOccurrences(tasks, now, horizonEnd, {
      timeMapContext: { timeMaps, holidayDates: settings.holidayDates }
    })
  ]);

  const pinnedInfo = buildPinnedPlacements(tasks, now, horizonEnd);
  const { scheduled, unscheduled, ignored, deferred } = scheduleTasks({
    tasks,
    timeMaps,
    busy,
    schedulingHorizonDays: horizonDays,
    now,
    settings,
    pinnedPlacements: pinnedInfo.placements,
    pinnedTaskIds: pinnedInfo.taskIds,
    pinnedOccurrenceIds: pinnedInfo.occurrenceIds
  });

  const updatedTasks = await persistSchedule(
    tasks,
    scheduled,
    unscheduled,
    ignored,
    deferred,
    now,
    horizonDays,
    previousSignatures
  );
  queueCalendarSyncJobStart();

  const scheduledTaskCount = new Set(scheduled.map((p) => p.taskId)).size;
  const fallbackStats = buildFallbackSchedulingStats(scheduled);

  return {
    scheduled: scheduledTaskCount,
    unscheduled: unscheduled.length,
    ignored: ignored.length,
    deleted,
    updatedTasks,
    placements: scheduled.length,
    ...fallbackStats
  };
}
const runRescheduleOnce = createSerializedAsyncRunner(runReschedule);

function handleRescheduleMessage(_message, sendResponse) {
  runRescheduleOnce()
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}

function handleAutoRescheduleSettingsUpdatedMessage(_message, sendResponse) {
  syncAutoRescheduleAlarmFromSettings()
    .then((enabled) => sendResponse({ ok: true, enabled }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}

function handleCalendarSyncStartMessage(_message, sendResponse) {
  const queued = queueCalendarSyncJobStart(0);
  sendResponse({ ok: true, queued });
  return false;
}

function handleCalendarEventsMessage(message, sendResponse) {
  const timeMin = message.timeMin || new Date().toISOString();
  const timeMax = message.timeMax || null;
  if (!timeMax) {
    sendResponse({ ok: false, error: "Missing timeMax for calendar events" });
    return false;
  }
  const calendarIds = Array.isArray(message.calendarIds) ? message.calendarIds : null;
  const syncTokensByCalendar =
    message.syncTokensByCalendar && typeof message.syncTokensByCalendar === "object"
      ? message.syncTokensByCalendar
      : null;
  fetchCalendarEvents({
    timeMin,
    timeMax,
    calendarIds,
    syncTokensByCalendar,
    includeCancelled: true,
    includeSyncTokens: true
  })
    .then((result) => {
      const events = Array.isArray(result?.events) ? result.events : [];
      const payload = events.map((event) => ({
        ...event,
        start: event.start.toISOString(),
        end: event.end.toISOString()
      }));
      sendResponse({
        ok: true,
        events: payload,
        deletedEvents: result?.deletedEvents || [],
        syncTokensByCalendar: result?.syncTokensByCalendar || {},
        isIncremental: Boolean(result?.isIncremental)
      });
      syncGoogleCalendarEventReminderFromSettings().catch((error) => {
        console.warn("Failed to sync Google Calendar event reminder.", error);
      });
    })
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}

function handleCalendarListMessage(_message, sendResponse) {
  fetchCalendarList()
    .then((calendars) => sendResponse({ ok: true, calendars }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}

function handleCalendarAuthStatusMessage(_message, sendResponse) {
  getAuthStatus()
    .then((status) => sendResponse({ ok: true, ...status }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}

function handleCalendarConnectMessage(message, sendResponse) {
  connectGoogleCalendarAuth()
    .then((status) =>
      fetchCalendarList({ interactive: true })
        .then((calendars) =>
          ensureSkedpalSetupCalendars(calendars, message?.ensureSetupCalendars || {})
            .then((setup) => sendResponse({ ok: true, ...status, calendars: setup.calendars, createdCalendars: setup.created }))
        )
    )
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}

function handleCalendarDeleteMessage(message, sendResponse) {
  const calendarId = message.calendarId || "";
  const eventId = message.eventId || "";
  deleteCalendarEvent(calendarId, eventId)
    .then(() => sendResponse({ ok: true }))
    .catch((error) => {
      fetchCalendarEvent(calendarId, eventId)
        .then((event) => {
          if (!event) {
            sendResponse({ ok: true, stale: true });
            return;
          }
          sendResponse({ ok: false, error: error.message });
        })
        .catch(() => sendResponse({ ok: false, error: error.message }));
    });
  return true;
}

function copyOptionalCalendarOption(options, message, key) {
  if (Object.prototype.hasOwnProperty.call(message || {}, key)) {
    options[key] = message[key] || "";
  }
  return options;
}

function buildCalendarUpdateOptions(message) {
  const options = {};
  copyOptionalCalendarOption(options, message, "title");
  copyOptionalCalendarOption(options, message, "description");
  copyOptionalCalendarOption(options, message, "transparency");
  if (Array.isArray(message?.guestEmails)) {
    options.attendees = message.guestEmails;
  }
  return options;
}

function buildCalendarCreateOptions(message) {
  const options = { allDay: message?.allDay === true };
  copyOptionalCalendarOption(options, message, "description");
  copyOptionalCalendarOption(options, message, "transparency");
  copyOptionalCalendarOption(options, message, "colorId");
  if (Array.isArray(message?.guestEmails)) {
    options.attendees = message.guestEmails;
  }
  return options;
}

function handleCalendarUpdateMessage(message, sendResponse) {
  const calendarId = message.calendarId || "";
  const eventId = message.eventId || "";
  const start = message.start || "";
  const end = message.end || "";
  const updateOptions = buildCalendarUpdateOptions(message);
  updateCalendarEvent(calendarId, eventId, start, end, updateOptions)
    .then((event) => {
      if (!event || event === true) {
        sendResponse({ ok: true });
        return;
      }
      sendResponse({
        ok: true,
        event: {
          ...event,
          start: event.start.toISOString(),
          end: event.end.toISOString()
        }
      });
    })
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}

function handleCalendarCreateMessage(message, sendResponse) {
  const calendarId = message.calendarId || "";
  const title = message.title || "";
  const start = message.start || "";
  const end = message.end || "";
  const options = buildCalendarCreateOptions(message);
  createCalendarEvent(calendarId, title, start, end, options)
    .then((event) => {
      if (!event) {
        sendResponse({ ok: false, error: "Calendar event creation failed." });
        return;
      }
      sendResponse({
        ok: true,
        event: {
          ...event,
          start: event.start.toISOString(),
          end: event.end.toISOString()
        }
      });
    })
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}
function handleCalendarGuestsMessage(message, sendResponse) {
  const emails = Array.isArray(message.emails) ? message.emails : [];
  const updateGuests = message.type === "calendar-set-guests" ? setCalendarEventGuests : addCalendarEventGuests;
  updateGuests(message.calendarId || "", message.eventId || "", emails).then((attendees) =>
    sendResponse({ ok: true, attendees })).catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}

function handleCalendarDisconnectMessage(_message, sendResponse) {
  clearCachedAuthTokens()
    .then((cleared) => sendResponse({ ok: true, cleared }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
}

const MESSAGE_HANDLERS = {
  reschedule: handleRescheduleMessage,
  "calendar-auth-status": handleCalendarAuthStatusMessage,
  "calendar-connect": handleCalendarConnectMessage,
  "calendar-events": handleCalendarEventsMessage,
  "calendar-list": handleCalendarListMessage,
  "calendar-delete-event": handleCalendarDeleteMessage,
  "calendar-update-event": handleCalendarUpdateMessage,
  "calendar-create-event": handleCalendarCreateMessage,
  "calendar-add-guests": handleCalendarGuestsMessage, "calendar-set-guests": handleCalendarGuestsMessage,
  "calendar-disconnect": handleCalendarDisconnectMessage,
  "auto-reschedule-settings-updated": handleAutoRescheduleSettingsUpdatedMessage,
  [BACKUP_AUTO_SYNC_MESSAGE]: handleAutomaticBackupSettingsUpdated,
  "calendar-event-reminder-settings-updated": handleCalendarEventReminderSettingsUpdatedMessage,
  "task-deadline-reminders-updated": handleTaskReminderUpdatedMessage,
  [CALENDAR_SYNC_START_REQUEST_TYPE]: handleCalendarSyncStartMessage,
  [CODEX_CHAT_REQUEST_TYPE]: handleCodexChatMessage,
  ping: (_message, sendResponse) => { sendResponse({ ok: true }); return false; }
};

function handleRuntimeMessage(message, sendResponse) {
  const handler = message?.type ? MESSAGE_HANDLERS[message.type] : null;
  return handler ? handler(message, sendResponse) : false;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) =>
  handleRuntimeMessage(message, sendResponse));
function handleRuntimeInitialize() {
  initializeBackgroundState({
    ensureContextMenu,
    runBackgroundPrune,
    resumeCalendarSyncJob,
    runRescheduleOnce,
    syncGoogleCalendarEventReminderFromSettings,
    syncTaskReminderAlarm
  });
  void syncAutomaticBackup({ ensure: true });
}
const handleAlarm = createAlarmHandler(runRescheduleOnce);
const handleCalendarEventReminderAlarm = createGoogleCalendarEventReminderAlarmHandler();
const handleTaskReminderAlarm = createTaskReminderAlarmHandler();

chrome.runtime.onInstalled.addListener(handleRuntimeInitialize);
chrome.runtime.onStartup.addListener(handleRuntimeInitialize);
chrome.alarms?.onAlarm?.addListener(handleAlarm);
chrome.alarms?.onAlarm?.addListener(handleCalendarEventReminderAlarm);
chrome.alarms?.onAlarm?.addListener(handleTaskReminderAlarm);

chrome.contextMenus?.onClicked?.addListener(handleContextMenuClick);
registerNotepadAutoOpenTabUpdated();

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

initializeAutoReschedule(runRescheduleOnce).catch((error) => console.warn("Failed to initialize auto-reschedule.", error));
void syncAutomaticBackup({ ensure: true });
initCalendarSyncAlarms();
