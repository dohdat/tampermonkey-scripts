import {
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND,
  INDEX_NOT_FOUND,
  TASK_STATUS_SCHEDULED
} from "./constants.js";
import { getLocalDateKey, parseLocalDateInput } from "./utils.js";
import { resolveTimeMapContentOverrides } from "../core/scheduler/availability-utils.js";
import { getCalendarTaskChecklistTitleText } from "./tasks/task-checklist-title.js";
import { getTaskNotesForRepeatOccurrence } from "./tasks/task-repeat-checklist.js";
import { isTaskOpenAllLinksEnabled } from "./tasks/task-links.js";
import { normalizeTaskCalendarPattern } from "../core/task-calendar-pattern.js";

const LOCAL_DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function getCompletedOccurrenceDateValue(value) {
  if (!value || value instanceof Date || typeof value !== "object") {return value;}
  return [value.occurrenceDate, value.date, value.occurrenceIso].find(Boolean) || "";
}

function getCompletedOccurrenceIdValue(value) {
  if (!value || value instanceof Date || typeof value !== "object") {return "";}
  return typeof value.occurrenceId === "string" ? value.occurrenceId.trim() : "";
}

function normalizeCompletedOccurrenceDateValue(value) {
  if (typeof value === "string" && LOCAL_DATE_KEY_PATTERN.test(value)) {
    return parseLocalDateInput(value);
  }
  return value;
}

function addCompletedOccurrence(completed, occurrenceIds, value) {
  const occurrenceId = getCompletedOccurrenceIdValue(value);
  if (occurrenceId) {
    occurrenceIds.add(occurrenceId);
    return;
  }
  const dateValue = getCompletedOccurrenceDateValue(value);
  if (typeof dateValue === "string" && dateValue.trim()) {
    completed.add(dateValue);
  }
  const normalizedDateValue = normalizeCompletedOccurrenceDateValue(dateValue);
  if (!normalizedDateValue) {return;}
  const date = new Date(normalizedDateValue);
  if (Number.isNaN(date.getTime())) {return;}
  completed.add(date.toISOString());
  const localKey = getLocalDateKey(date);
  if (localKey) {completed.add(localKey);}
}

function buildCompletedOccurrenceSets(values) {
  const completedDates = new Set();
  const occurrenceIds = new Set();
  (values || []).forEach((value) => {
    if (!value) {return;}
    addCompletedOccurrence(completedDates, occurrenceIds, value);
  });
  return { completedDates, occurrenceIds };
}

export function endOfDay(date) {
  const d = new Date(date);
  d.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  return d;
}

export function parseInstanceDates(instance) {
  if (!instance?.start || !instance?.end) {return null;}
  const start = new Date(instance.start);
  const end = new Date(instance.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {return null;}
  return { start, end };
}

export function isCompletedOccurrence(start, completedOccurrences, occurrenceId = "", completedOccurrenceIds = null) {
  if (!completedOccurrences?.size && !completedOccurrenceIds?.size) {return false;}
  if (occurrenceId && completedOccurrenceIds?.has(occurrenceId)) {return true;}
  const localKey = getLocalDateKey(start);
  if (localKey && completedOccurrences.has(localKey)) {return true;}
  const occurrenceIso = endOfDay(start).toISOString();
  return completedOccurrences.has(occurrenceIso);
}

function resolveCalendarTaskRepeatFields(task) {
  return {
    repeat: task.repeat || null,
    streakEnabled: Boolean(task.streakEnabled),
    completedOccurrences: Array.isArray(task.completedOccurrences)
      ? [...task.completedOccurrences]
      : [],
    repeatAnchor: task.repeatAnchor || null,
    startFrom: task.startFrom || null,
    deadline: task.deadline || null
  };
}

function resolveCalendarTaskScheduleGroupFields(task) {
  return {
    scheduleGroupId: task.scheduleGroupId || "",
    scheduleGroupName: task.scheduleGroupName || "",
    scheduleGroupMode: task.scheduleGroupMode || ""
  };
}

function resolveScheduledEventDates(instance, parsedDates) {
  if (parsedDates) {return parsedDates;}
  return parseInstanceDates(instance);
}

function isScheduledInstanceCompleted(
  dates,
  instance,
  completedOccurrences,
  completedOccurrenceIds
) {
  return isCompletedOccurrence(
    dates.start,
    completedOccurrences,
    instance?.occurrenceId || "",
    completedOccurrenceIds
  );
}

export function resolveScheduledTaskContent(task, timeMapId, start) {
  const { titleOverride = "", linkOverride, notesOverride, notesOverrideRange } =
    resolveTimeMapContentOverrides(task.timeMapOverrides, timeMapId, start);
  return { titleOverride, link: linkOverride ?? (task.link || ""), notesOverride, notesOverrideRange };
}

export function buildScheduledEvent(
  task,
  instance,
  index,
  completedOccurrences,
  parsedDates = null,
  completedOccurrenceIds = null
) {
  const dates = resolveScheduledEventDates(instance, parsedDates);
  if (!dates) {return null;}
  if (isScheduledInstanceCompleted(dates, instance, completedOccurrences, completedOccurrenceIds)) {
    return null;
  }
  const timeMapId = instance.timeMapId || "";
  const content = resolveScheduledTaskContent(task, timeMapId, dates.start);
  const { titleOverride, link } = content;
  const occurrenceNotes = getTaskNotesForRepeatOccurrence(task, {
    start: dates.start,
    occurrenceId: instance.occurrenceId,
    timeMapId
  }, content);
  return {
    taskId: task.id,
    title: titleOverride || getCalendarTaskChecklistTitleText({ ...task, notes: occurrenceNotes }),
    titleOverride,
    originalTaskTitle: String(task.title || "").trim() || "Untitled task",
    link,
    openAllLinks: isTaskOpenAllLinksEnabled(task.openAllLinks),
    calendarPattern: normalizeTaskCalendarPattern(task.calendarPattern),
    notes: occurrenceNotes,
    checklistNotes: occurrenceNotes,
    checklistTitleEnabled: task.checklistTitleEnabled !== false,
    ...resolveCalendarTaskScheduleGroupFields(task),
    priority: Number(task.priority) || 0,
    timeMapOverrides: task.timeMapOverrides || {},
    ...resolveCalendarTaskRepeatFields(task),
    pinned: Boolean(instance?.pinned),
    start: dates.start,
    end: dates.end,
    timeMapId,
    occurrenceId: instance.occurrenceId || "",
    instanceIndex: index,
    source: "task"
  };
}

function hasValidCalendarRange(range) {
  return range?.start instanceof Date &&
    range?.end instanceof Date &&
    !Number.isNaN(range.start.getTime()) &&
    !Number.isNaN(range.end.getTime());
}

function instanceOverlapsRange(dates, range) {
  if (!hasValidCalendarRange(range)) {return true;}
  return dates.end > range.start && dates.start < range.end;
}

export function resolveInstanceIndex(instances, eventMeta) {
  if (eventMeta.occurrenceId) {
    return instances.findIndex((instance) => instance.occurrenceId === eventMeta.occurrenceId);
  }
  if (Number.isFinite(eventMeta.instanceIndex)) {
    return eventMeta.instanceIndex;
  }
  if (eventMeta.start instanceof Date && eventMeta.end instanceof Date) {
    const originalStart = eventMeta.start.getTime();
    const originalEnd = eventMeta.end.getTime();
    return instances.findIndex((instance) => {
      const dates = parseInstanceDates(instance);
      if (!dates) {return false;}
      return dates.start.getTime() === originalStart && dates.end.getTime() === originalEnd;
    });
  }
  return INDEX_NOT_FOUND;
}

export function buildScheduleBounds(instances) {
  const sorted = instances
    .map((instance) => ({
      ...instance,
      startDate: new Date(instance.start),
      endDate: new Date(instance.end)
    }))
    .filter(
      (instance) =>
        !Number.isNaN(instance.startDate.getTime()) &&
        !Number.isNaN(instance.endDate.getTime())
    )
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  if (!sorted.length) {
    return { scheduledStart: null, scheduledEnd: null, scheduledTimeMapId: null };
  }
  return {
    scheduledStart: sorted[0]?.startDate?.toISOString() || null,
    scheduledEnd: sorted[sorted.length - 1]?.endDate?.toISOString() || null,
    scheduledTimeMapId: sorted[0]?.timeMapId || null
  };
}

export function getScheduledEvents(tasks, range = null) {
  const events = [];
  const shouldFilterByRange = hasValidCalendarRange(range);
  (tasks || []).forEach((task) => {
    if (task.scheduleStatus !== TASK_STATUS_SCHEDULED) {return;}
    const instances = Array.isArray(task.scheduledInstances) ? task.scheduledInstances : [];
    if (!instances.length) {return;}
    const { completedDates, occurrenceIds } = buildCompletedOccurrenceSets(task.completedOccurrences);
    instances.forEach((instance, index) => {
      const dates = shouldFilterByRange ? parseInstanceDates(instance) : null;
      if (shouldFilterByRange && (!dates || !instanceOverlapsRange(dates, range))) {return;}
      const event = buildScheduledEvent(task, instance, index, completedDates, dates, occurrenceIds);
      if (event) {
        events.push(event);
      }
    });
  });
  return events;
}

function buildDraggedInstanceUpdate(instance, newStart, newEnd, options = {}) {
  return {
    ...instance,
    start: newStart.toISOString(),
    end: newEnd.toISOString(),
    timeMapId: options.timeMapId || instance.timeMapId || "",
    occurrenceId: options.occurrenceId || instance.occurrenceId || null,
    pinned: true
  };
}

export function buildUpdatedTaskForDrag(task, eventMeta, newStart, newEnd, options = {}) {
  if (!task || !eventMeta || !(newStart instanceof Date) || !(newEnd instanceof Date)) {
    return null;
  }
  const instances = Array.isArray(task.scheduledInstances)
    ? task.scheduledInstances.map((instance) => ({ ...instance }))
    : [];
  if (!instances.length) {return null;}
  const targetIndex = resolveInstanceIndex(instances, eventMeta);
  if (targetIndex < 0 || !instances[targetIndex]) {return null;}
  instances[targetIndex] = buildDraggedInstanceUpdate(
    instances[targetIndex],
    newStart,
    newEnd,
    options
  );
  const { scheduledStart, scheduledEnd, scheduledTimeMapId } = buildScheduleBounds(instances);
  return {
    ...task,
    scheduledInstances: instances,
    scheduledStart,
    scheduledEnd,
    scheduledTimeMapId,
    scheduleStatus: task.scheduleStatus || TASK_STATUS_SCHEDULED
  };
}

function getTaskScheduleGroupId(task) {
  return String(task?.scheduleGroupId || "").trim();
}

function buildEventMetaForInstance(task, instance, instanceIndex) {
  const dates = parseInstanceDates(instance);
  if (!dates) {return null;}
  return {
    taskId: task.id,
    occurrenceId: instance.occurrenceId || "",
    instanceIndex,
    timeMapId: instance.timeMapId || "",
    pinned: Boolean(instance.pinned),
    scheduleGroupId: getTaskScheduleGroupId(task),
    scheduleGroupName: task.scheduleGroupName || "",
    start: dates.start,
    end: dates.end
  };
}

function resolveScheduleGroupInstanceIndex(task, draggedDateKey) {
  const instances = Array.isArray(task?.scheduledInstances) ? task.scheduledInstances : [];
  return instances.findIndex((instance) => {
    const dates = parseInstanceDates(instance);
    return dates && getLocalDateKey(dates.start) === draggedDateKey;
  });
}

function hasValidScheduleGroupDragArgs(tasks, eventMeta, newStart, newEnd) {
  return Array.isArray(tasks) &&
    Boolean(eventMeta) &&
    newStart instanceof Date &&
    newEnd instanceof Date;
}

function buildScheduleGroupDragContext(tasks, eventMeta, newStart) {
  const draggedTask = tasks.find((task) => task.id === eventMeta.taskId);
  if (!draggedTask) {return null;}
  const groupId = String(eventMeta.scheduleGroupId || draggedTask.scheduleGroupId || "").trim();
  const draggedDateKey = eventMeta.start instanceof Date ? getLocalDateKey(eventMeta.start) : "";
  if (!groupId || !draggedDateKey) {return null;}
  return {
    draggedTask,
    draggedDateKey,
    groupId,
    deltaMs: newStart.getTime() - eventMeta.start.getTime()
  };
}

function buildCompanionScheduleGroupDragUpdate(task, context) {
  if (getTaskScheduleGroupId(task) !== context.groupId) {return null;}
  const instanceIndex = resolveScheduleGroupInstanceIndex(task, context.draggedDateKey);
  if (instanceIndex < 0) {return null;}
  const instance = task.scheduledInstances?.[instanceIndex];
  const companionMeta = buildEventMetaForInstance(task, instance, instanceIndex);
  if (!companionMeta) {return null;}
  return buildUpdatedTaskForDrag(
    task,
    companionMeta,
    new Date(companionMeta.start.getTime() + context.deltaMs),
    new Date(companionMeta.end.getTime() + context.deltaMs)
  );
}

export function buildUpdatedTasksForScheduleGroupDrag(tasks, eventMeta, newStart, newEnd) {
  if (!hasValidScheduleGroupDragArgs(tasks, eventMeta, newStart, newEnd)) {return [];}
  const draggedTask = tasks.find((task) => task.id === eventMeta.taskId);
  if (!draggedTask) {return [];}
  const draggedUpdate = buildUpdatedTaskForDrag(draggedTask, eventMeta, newStart, newEnd);
  if (!draggedUpdate) {return [];}
  const context = buildScheduleGroupDragContext(tasks, eventMeta, newStart);
  if (!context) {return [draggedUpdate];}
  return tasks.flatMap((task) => {
    if (task.id === draggedTask.id) {return [draggedUpdate];}
    const companionUpdate = buildCompanionScheduleGroupDragUpdate(task, context);
    return companionUpdate ? [companionUpdate] : [];
  });
}

export function buildUpdatedTaskForPin(task, eventMeta, pinned) {
  if (!task || !eventMeta) {return null;}
  const instances = Array.isArray(task.scheduledInstances)
    ? task.scheduledInstances.map((instance) => ({ ...instance }))
    : [];
  if (!instances.length) {return null;}
  const targetIndex = resolveInstanceIndex(instances, eventMeta);
  if (targetIndex < 0 || !instances[targetIndex]) {return null;}
  instances[targetIndex] = {
    ...instances[targetIndex],
    pinned: Boolean(pinned)
  };
  return {
    ...task,
    scheduledInstances: instances
  };
}

function buildCompanionScheduleGroupPinUpdate(task, context, pinned) {
  if (getTaskScheduleGroupId(task) !== context.groupId) {return null;}
  const instanceIndex = resolveScheduleGroupInstanceIndex(task, context.draggedDateKey);
  if (instanceIndex < 0) {return null;}
  const instance = task.scheduledInstances?.[instanceIndex];
  const companionMeta = buildEventMetaForInstance(task, instance, instanceIndex);
  if (!companionMeta) {return null;}
  return buildUpdatedTaskForPin(task, companionMeta, pinned);
}

export function buildUpdatedTasksForScheduleGroupPin(tasks, eventMeta, pinned) {
  if (!Array.isArray(tasks) || !eventMeta) {return [];}
  const task = tasks.find((candidate) => candidate.id === eventMeta.taskId);
  if (!task) {return [];}
  const updated = buildUpdatedTaskForPin(task, eventMeta, pinned);
  if (!updated) {return [];}
  const context = buildScheduleGroupDragContext(tasks, eventMeta, eventMeta.start);
  if (!context) {return [updated];}
  return tasks.flatMap((candidate) => {
    if (candidate.id === task.id) {return [updated];}
    const companionUpdate = buildCompanionScheduleGroupPinUpdate(candidate, context, pinned);
    return companionUpdate ? [companionUpdate] : [];
  });
}

export function formatRescheduledMessage(startDate) {
  if (!(startDate instanceof Date)) {return "Event moved.";}
  return "Event moved.";
}

export function parseEventMetaDates(dataset) {
  const startIso = safeDatasetString(dataset.eventStart);
  const endIso = safeDatasetString(dataset.eventEnd);
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { start: null, end: null };
  }
  return { start, end };
}

function safeDatasetString(value) {
  return typeof value === "string" ? value : "";
}

export function buildEventMetaFromDataset(dataset) {
  if (!dataset) {return null;}
  const source = safeDatasetString(dataset.eventSource);
  if (source && source !== "task") {return null;}
  const taskId = safeDatasetString(dataset.eventTaskId);
  if (!taskId) {return null;}
  const { start, end } = parseEventMetaDates(dataset);
  if (!start || !end) {return null;}
  const instanceIndex = Number(dataset.eventInstanceIndex);
  const resolvedInstanceIndex = Number.isFinite(instanceIndex) ? instanceIndex : null;
  return {
    taskId,
    occurrenceId: safeDatasetString(dataset.eventOccurrenceId),
    instanceIndex: resolvedInstanceIndex,
    timeMapId: safeDatasetString(dataset.eventTimeMapId),
    pinned: dataset.eventPinned === "true",
    scheduleGroupId: safeDatasetString(dataset.eventScheduleGroupId),
    scheduleGroupName: safeDatasetString(dataset.eventScheduleGroupName),
    start,
    end
  };
}
