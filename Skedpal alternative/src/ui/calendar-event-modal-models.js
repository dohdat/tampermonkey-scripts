import {
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND,
  TASK_REPEAT_NONE,
} from "./constants.js";
import { formatCalendarEventWindow } from "./calendar-event-formatting.js";
import { parseExternalEventTitle } from "./calendar-external-title.js";
import { getLocalDateKey } from "./utils.js";
import { getTaskChecklistTitleText } from "./tasks/task-checklist-title.js";

export function resolveTaskDeferValue(task, now = new Date()) {
  const startKey = getLocalDateKey(task?.startFrom);
  if (!startKey) {return "";}
  const todayKey = getLocalDateKey(now);
  if (!todayKey || startKey < todayKey) {return "";}
  return startKey;
}

export function buildTaskCalendarEventModalModel(task, eventMeta, now = new Date()) {
  const deferValue = resolveTaskDeferValue(task, now);
  return {
    title: getTaskChecklistTitleText(task),
    timeText:
      eventMeta?.start && eventMeta?.end
        ? formatCalendarEventWindow(eventMeta.start, eventMeta.end)
        : "",
    completeChecked: Boolean(task?.completed),
    deferValue,
    deferPickerContextValue: getLocalDateKey(eventMeta?.start) || deferValue
  };
}

export function buildExternalCalendarEventModalModel(event) {
  const { displayTitle } = parseExternalEventTitle(event?.title || "");
  return {
    title: displayTitle || "Calendar event",
    timeText:
      event?.start && event?.end
        ? formatCalendarEventWindow(event.start, event.end)
        : ""
  };
}

export function resolveCalendarEventZoomTargetTask(task, tasks = []) {
  if (!task) {return null;}
  const parentId = task.subtaskParentId || "";
  if (!parentId) {return task;}
  return tasks.find((entry) => entry.id === parentId) || task;
}

export function resolveCalendarEventRootParentTask(task, tasks = []) {
  if (!task?.subtaskParentId) {return null;}
  const byId = new Map((tasks || []).map((entry) => [entry.id, entry]));
  let current = task;
  let rootParent = null;
  const seen = new Set();
  while (current?.subtaskParentId && !seen.has(current.id)) {
    seen.add(current.id);
    const parent = byId.get(current.subtaskParentId);
    if (!parent) {break;}
    rootParent = parent;
    current = parent;
  }
  return rootParent;
}

function toEndOfLocalDayIso(value) {
  const occurrenceDate = new Date(value);
  if (Number.isNaN(occurrenceDate.getTime())) {return "";}
  occurrenceDate.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  return occurrenceDate.toISOString();
}

export function buildRepeatOccurrenceCompletionIso(task, eventMeta) {
  if (!task?.repeat?.type || task.repeat.type === TASK_REPEAT_NONE || !eventMeta?.start) {
    return "";
  }
  return toEndOfLocalDayIso(eventMeta.start);
}

export function resolveExternalCalendarEventLink(event, anchorEl) {
  const directLink = event?.link || anchorEl?.dataset?.eventLink || "";
  if (directLink) {return directLink;}
  const eventId =
    event?.id ||
    anchorEl?.dataset?.eventExternalId ||
    anchorEl?.dataset?.eventId ||
    "";
  if (!eventId) {return "";}
  return `https://calendar.google.com/calendar/u/0/r/eventedit/${encodeURIComponent(eventId)}`;
}
