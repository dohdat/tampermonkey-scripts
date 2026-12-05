import {
  filterCalendarRepeatInstances, getCalendarRepeatCache, getCalendarRepeatOccurrenceKey, getCalendarRepeatSelection
} from "../../core/scheduler/calendar-repeat.js";
import { buildCompletedOccurrenceStore, isOccurrenceCompleted } from "../../core/scheduler/completion-utils.js";
import { buildOccurrenceId } from "../../core/scheduler/occurrences.js";
import { isTaskInactive } from "../../core/task-state.js";
import { formatEventStartTime } from "../calendar-event-formatting.js";

function findNextMatch(instances, now) {
  return instances
    .map(({ id, start }) => ({ id, start: new Date(start) }))
    .filter(({ id, start }) => id && start >= now)
    .sort((left, right) => left.start - right.start)[0];
}

function findScheduledPrepStart(task, occurrenceId, now) {
  return (task.scheduledInstances || [])
    .filter((instance) => instance.occurrenceId === occurrenceId && new Date(instance.end) > now)
    .map(({ start }) => new Date(start))
    .filter((start) => Number.isFinite(start.getTime()))
    .sort((left, right) => left - right)[0];
}

function formatShortDate(date) {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function buildNoMatchStatus(cache) {
  if (!cache) {
    return { label: "Calendar not checked", tooltip: "Run Reschedule Now to check for matching events.", variant: "pending" };
  }
  if (cache.refreshFailed) {
    return { label: "Calendar check failed", tooltip: "SkedPal couldn’t check Google Calendar for matching events.", variant: "attention" };
  }
  return { label: "No match in range", tooltip: "No matching calendar event in the dates checked on the last reschedule.", variant: "no-match" };
}

function buildMatchStatus(task, cache, match, now) {
  const date = match.start;
  const occurrenceId = buildOccurrenceId(task.id, date, 0, 0, getCalendarRepeatOccurrenceKey(match.id));
  const completed = isOccurrenceCompleted(buildCompletedOccurrenceStore(task.completedOccurrences), date, task.repeat, occurrenceId);
  const scheduledStart = completed ? null : findScheduledPrepStart(task, occurrenceId, now);
  const prefix = cache.refreshFailed ? "Last match" : "Match";
  const eventLabel = `${prefix} ${formatShortDate(match.start)}`;
  const unplacedLabel = completed ? "Prep done" : "Not scheduled";
  const prepTime = scheduledStart ? formatEventStartTime(scheduledStart) : "";
  const eventTime = `${eventLabel}, ${formatEventStartTime(match.start)}`;
  const details = scheduledStart ? `${eventTime} · Prep ${formatShortDate(scheduledStart)}, ${prepTime}` : eventTime;
  const tooltip = cache.refreshFailed ? `${details}. Google Calendar refresh failed.` : details;
  return {
    label: prepTime || `${eventLabel} · ${unplacedLabel}`,
    tooltip,
    variant: scheduledStart || completed ? "matched" : "attention",
    scheduledStart
  };
}

export function getTaskCalendarRepeatStatus(task, now = new Date()) {
  const selection = getCalendarRepeatSelection(task.repeat);
  if (!selection || isTaskInactive(task)) {return null;}
  const cache = getCalendarRepeatCache(task, selection);
  const match = cache && findNextMatch(filterCalendarRepeatInstances(task, cache.instances, now), now);
  if (match) {return buildMatchStatus(task, cache, match, now);}
  if (cache && !cache.refreshFailed && findNextMatch(cache.instances, now)) {
    return { label: "Outside repeat limit", tooltip: "The next matching event is beyond the repeat’s end setting.", variant: "no-match" };
  }
  return buildNoMatchStatus(cache);
}
