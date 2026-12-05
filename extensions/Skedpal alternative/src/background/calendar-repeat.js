import { CALENDAR_REPEAT_LOOKAROUND_DAYS } from "../core/constants.js";
import {
  getCalendarRepeatCache, getCalendarRepeatCountStart, getCalendarRepeatSelection, getCalendarSeriesKey, matchCalendarRepeatEvents,
  usesPreviousTimeMapDay
} from "../core/scheduler/calendar-repeat.js";
import { findRegularCalendarPrepDay, resolvePreviousCalendarPrepDay } from "../core/scheduler/calendar-prep-window.js";
import { addDays, startOfDay } from "../core/scheduler/date-utils.js";
import { isTaskInactive } from "../core/task-state.js";
import { fetchCalendarEvents } from "./google-calendar.js";
import { fetchCalendarSeriesInstances, getCalendarRepeatInstanceId } from "./google-calendar-event-fetch.js";

function groupCalendarRepeatTasks(tasks, now) {
  const groups = new Map();
  const defaultTimeMin = startOfDay(addDays(now, -CALENDAR_REPEAT_LOOKAROUND_DAYS));
  for (const task of tasks) {
    const selection = getCalendarRepeatSelection(task.repeat);
    if (!selection || isTaskInactive(task)) {continue;}
    const key = getCalendarSeriesKey(selection.calendarId, selection.seriesId);
    const group = groups.get(key) || { ...selection, tasks: [], timeMin: defaultTimeMin };
    if (task.repeat.end?.type === "after") {
      const countStart = getCalendarRepeatCountStart(task, now);
      if (countStart < group.timeMin) {group.timeMin = countStart;}
    }
    group.tasks.push({ task, selection });
    group.daysBefore = Math.max(group.daysBefore, selection.daysBefore);
    groups.set(key, group);
  }
  return groups;
}

function buildMatchedInstances(events, selection) {
  return matchCalendarRepeatEvents(events, selection).map((event) => ({
    id: getCalendarRepeatInstanceId(event),
    start: new Date(event.start).toISOString()
  }));
}

function attachPrepStarts(task, selection, instances, timeMapContext) {
  if (!timeMapContext || !usesPreviousTimeMapDay(selection)) {return instances;}
  return instances.map((instance) => {
    const start = new Date(instance.start);
    if (Number.isNaN(start.getTime())) {return instance;}
    const prepStart = resolvePreviousCalendarPrepDay(task, start, timeMapContext).toISOString();
    return { ...instance, prepStart };
  });
}

async function refreshRepeatGroup(group, timeMin, timeMax, fetchInstances, fetchEvents, timeMapContext) {
  const { calendarId, seriesId, tasks } = group;
  if (seriesId) {
    const instances = await fetchInstances({ calendarId, seriesId, timeMin, timeMax });
    for (const { task, selection } of tasks) {
      task.calendarRepeatOccurrences = {
        calendarId, seriesId, instances: attachPrepStarts(task, selection, instances, timeMapContext)
      };
    }
    return;
  }
  const events = await fetchEvents({
    timeMin, timeMax, calendarIds: [calendarId],
    fields: "items(id,summary,start,end,status,recurringEventId,originalStartTime,extendedProperties),nextPageToken"
  });
  for (const { task, selection } of tasks) {
    task.calendarRepeatOccurrences = {
      calendarId, matchTitle: selection.matchTitle,
      instances: attachPrepStarts(task, selection, buildMatchedInstances(events, selection), timeMapContext)
    };
  }
}

function markCalendarRepeatRefreshFailed({ tasks }, timeMapContext) {
  for (const { task, selection } of tasks) {
    const existing = getCalendarRepeatCache(task, selection);
    const { calendarId, seriesId, matchTitle } = selection;
    task.calendarRepeatOccurrences = {
      calendarId, seriesId, matchTitle,
      instances: attachPrepStarts(task, selection, existing?.instances || [], timeMapContext),
      refreshFailed: true
    };
  }
}

function getGroupTimeMax(group, horizonEnd, timeMapContext) {
  const defaultEnd = addDays(addDays(horizonEnd, group.daysBefore), 1);
  if (!timeMapContext) {return defaultEnd;}
  const firstDayAfterHorizon = startOfDay(addDays(horizonEnd, 1));
  return group.tasks.reduce((end, { task, selection }) => {
    if (!usesPreviousTimeMapDay(selection)) {return end;}
    const nextWorkDay = findRegularCalendarPrepDay(task, firstDayAfterHorizon, 1, timeMapContext);
    if (!nextWorkDay) {return end;}
    const afterNextWorkDay = addDays(nextWorkDay, 1);
    return afterNextWorkDay > end ? afterNextWorkDay : end;
  }, defaultEnd);
}

export async function refreshCalendarRepeatOccurrences(tasks, now, horizonEnd, {
  fetchInstances = fetchCalendarSeriesInstances, fetchEvents = fetchCalendarEvents, timeMapContext
} = {}) {
  const groups = groupCalendarRepeatTasks(tasks, now);
  // Share requests for the same source and keep the last known occurrences on a temporary API failure.
  for (const group of groups.values()) {
    try {
      const timeMax = getGroupTimeMax(group, horizonEnd, timeMapContext).toISOString();
      await refreshRepeatGroup(group, group.timeMin.toISOString(), timeMax, fetchInstances, fetchEvents, timeMapContext);
    } catch (error) {
      markCalendarRepeatRefreshFailed(group, timeMapContext);
      console.warn("Failed to refresh linked Google Calendar events.", error);
    }
  }
}
