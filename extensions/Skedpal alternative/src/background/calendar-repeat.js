import { CALENDAR_REPEAT_LOOKAROUND_DAYS } from "../core/constants.js";
import {
  getCalendarRepeatCache, getCalendarRepeatSelection, getCalendarSeriesKey, matchCalendarRepeatEvents
} from "../core/scheduler/calendar-repeat.js";
import { addDays, startOfDay } from "../core/scheduler/date-utils.js";
import { isTaskInactive } from "../core/task-state.js";
import { fetchCalendarEvents } from "./google-calendar.js";
import { fetchCalendarSeriesInstances, getCalendarRepeatInstanceId } from "./google-calendar-event-fetch.js";

function groupCalendarRepeatTasks(tasks) {
  const groups = new Map();
  for (const task of tasks) {
    const selection = getCalendarRepeatSelection(task.repeat);
    if (!selection || isTaskInactive(task)) {continue;}
    const key = getCalendarSeriesKey(selection.calendarId, selection.seriesId);
    const group = groups.get(key) || { ...selection, tasks: [] };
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

async function refreshRepeatGroup(group, timeMin, timeMax, fetchInstances, fetchEvents) {
  const { calendarId, seriesId, tasks } = group;
  if (seriesId) {
    const instances = await fetchInstances({ calendarId, seriesId, timeMin, timeMax });
    for (const { task } of tasks) {task.calendarRepeatOccurrences = { calendarId, seriesId, instances };}
    return;
  }
  const events = await fetchEvents({
    timeMin, timeMax, calendarIds: [calendarId],
    fields: "items(id,summary,start,end,status,recurringEventId,originalStartTime,extendedProperties),nextPageToken"
  });
  for (const { task, selection } of tasks) {
    task.calendarRepeatOccurrences = { calendarId, matchTitle: selection.matchTitle, instances: buildMatchedInstances(events, selection) };
  }
}

function markCalendarRepeatRefreshFailed({ tasks }) {
  for (const { task, selection } of tasks) {
    const existing = getCalendarRepeatCache(task, selection);
    const { calendarId, seriesId, matchTitle } = selection;
    task.calendarRepeatOccurrences = {
      calendarId, seriesId, matchTitle, instances: existing?.instances || [], refreshFailed: true
    };
  }
}

export async function refreshCalendarRepeatOccurrences(
  tasks, now, horizonEnd, fetchInstances = fetchCalendarSeriesInstances, fetchEvents = fetchCalendarEvents
) {
  const groups = groupCalendarRepeatTasks(tasks);
  const timeMin = startOfDay(addDays(now, -CALENDAR_REPEAT_LOOKAROUND_DAYS)).toISOString();
  // Share requests for the same source and keep the last known occurrences on a temporary API failure.
  for (const group of groups.values()) {
    try {
      const timeMax = addDays(addDays(horizonEnd, group.daysBefore), 1).toISOString();
      await refreshRepeatGroup(group, timeMin, timeMax, fetchInstances, fetchEvents);
    } catch (error) {
      markCalendarRepeatRefreshFailed(group);
      console.warn("Failed to refresh linked Google Calendar events.", error);
    }
  }
}
