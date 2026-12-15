import { REMINDER_CADENCE_REPEAT, REMINDER_REPEAT_MODE_LAST_REMINDER } from "../../constants.js";
import {
  normalizeAvailabilityRules,
  normalizeTimeMapOverrides
} from "../../core/scheduler/availability-utils.js";
import {
  TASK_REPEAT_NONE,
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY,
  TASK_STATUS_UNSCHEDULED
} from "../constants.js";
import { resolveDeadlineNotificationReminders } from "./task-deadline-notifications.js";
import {
  clearTaskSchedule,
  preserveOrClearTaskSchedule
} from "./task-schedule-preservation.js";
import { normalizeGuestEmails } from "../calendar-create-guests.js";
import { normalizeTaskCalendarPattern } from "../../core/task-calendar-pattern.js";
import { applyTaskTemplateOrganizationDefaults } from "../../core/task-template-organization.js";
import { isTaskOpenAllLinksEnabled } from "./task-links.js";
import { buildTaskChecklistTitleFields, isTaskChecklistTitleEnabled } from "./task-checklist-title.js";

function formatParsedTaskDateValue(value, formatLocalDateInputValue) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return value;}
  return date.getHours() === 0 && date.getMinutes() === 0
    ? formatLocalDateInputValue(date)
    : value;
}

export function buildParsedTaskFormValues(values, parsed = {}, formatLocalDateInputValue) {
  const nextValues = { ...values };
  if (parsed.title !== nextValues.title) {
    nextValues.title = parsed.title;
  }
  if (parsed.deadline) {
    nextValues.deadline = formatParsedTaskDateValue(parsed.deadline, formatLocalDateInputValue);
  }
  if (parsed.startFrom) {
    nextValues.startFrom = formatParsedTaskDateValue(parsed.startFrom, formatLocalDateInputValue);
  }
  return {
    values: nextValues,
    repeatSelection: parsed.repeat || null
  };
}

function buildReminderTaskContext(existingTask, values = {}) {
  return {
    ...(existingTask || {}),
    id: existingTask?.id || values.id || "",
    timeMapIds: Array.isArray(values.timeMapIds) ? values.timeMapIds : existingTask?.timeMapIds,
    availabilityRules: Array.isArray(values.availabilityRules)
      ? values.availabilityRules
      : existingTask?.availabilityRules,
    timeMapOverrides: values.timeMapOverrides || existingTask?.timeMapOverrides || {}
  };
}

export function resolveParsedTaskReminders(existingTask, parsed = {}, values = {}, options = {}) {
  const {
    now = new Date(),
    mergeReminderEntries,
    getSubsectionTemplateReminderDays = () => [],
    timeMaps = [],
    settings = {}
  } = options;
  const reminderDays = Array.isArray(parsed.reminderDays) ? parsed.reminderDays : [];
  const reminderOptions = {
    task: buildReminderTaskContext(existingTask, values),
    timeMaps,
    settings
  };
  const applyDeadlineNotification = (reminders) =>
    resolveDeadlineNotificationReminders(reminders, values, now);
  if (!existingTask) {
    const subsectionReminderDays = getSubsectionTemplateReminderDays(values.section, values.subsection);
    const defaults = mergeReminderEntries([], subsectionReminderDays, now, {
      ...reminderOptions,
      cadence: REMINDER_CADENCE_REPEAT,
      repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
    }).reminders;
    if (!reminderDays.length) {
      return applyDeadlineNotification(defaults);
    }
    return applyDeadlineNotification(mergeReminderEntries(defaults, reminderDays, now, reminderOptions).reminders);
  }
  if (!reminderDays.length) {
    return applyDeadlineNotification(existingTask?.reminders || []);
  }
  return applyDeadlineNotification(
    mergeReminderEntries(existingTask?.reminders || [], reminderDays, now, reminderOptions).reminders
  );
}

function resolveTaskParentId(values, parentTask) {
  return parentTask?.id || values.parentId || null;
}

function resolveTaskReminders(reminders, existingTask) {
  if (Array.isArray(reminders)) {return reminders;}
  return existingTask?.reminders || [];
}

function resolveTaskTemplateId(values, existingTask) {
  return values.templateId || existingTask?.templateId || "";
}

function resolveTaskCompletionState(existingTask) {
  return {
    completed: existingTask?.completed || false,
    completedAt: existingTask?.completedAt || null,
    completedOccurrences: existingTask?.completedOccurrences || [],
    ...(existingTask?.checklistNotesByOccurrence ? {
      checklistNotesByOccurrence: existingTask.checklistNotesByOccurrence
    } : {}),
    ...(existingTask?.timeMapNotesByOccurrence ? {
      timeMapNotesByOccurrence: existingTask.timeMapNotesByOccurrence
    } : {}),
    ...(existingTask?.hasActiveRepeatChecklist ? { hasActiveRepeatChecklist: true } : {})
  };
}

function resolveTaskScheduleState(existingTask) {
  return {
    scheduleStatus: existingTask?.scheduleStatus || TASK_STATUS_UNSCHEDULED,
    scheduledStart: existingTask?.scheduledStart || null,
    scheduledEnd: existingTask?.scheduledEnd || null,
    scheduledTimeMapId: existingTask?.scheduledTimeMapId || null,
    scheduledInstances: Array.isArray(existingTask?.scheduledInstances)
      ? existingTask.scheduledInstances
      : []
  };
}

function finalizeTaskScheduleState(existingTask, payload, taskTemplate) {
  return existingTask
    ? preserveOrClearTaskSchedule(existingTask, payload)
    : clearTaskSchedule(applyTaskTemplateOrganizationDefaults(payload, taskTemplate));
}

function resolveTaskScheduleGroup(values, existingTask) {
  const name = String(values.scheduleGroupName || "").trim();
  const id = String(values.scheduleGroupId || "").trim();
  if (!name) {
    return {
      scheduleGroupId: "",
      scheduleGroupName: "",
      scheduleGroupMode: ""
    };
  }
  return {
    scheduleGroupId: id || existingTask?.scheduleGroupId || values.id,
    scheduleGroupName: name,
    scheduleGroupMode: values.scheduleGroupMode || TASK_SCHEDULE_GROUP_MODE_SAME_DAY
  };
}

function resolveTaskGuestEmails(values) {
  return normalizeGuestEmails(values.guestEmails || []);
}

function resolveChecklistTitleFields(values, existingTask) {
  return buildTaskChecklistTitleFields(values.checklistTitleEnabled ?? isTaskChecklistTitleEnabled(existingTask));
}

function resolveOpenAllLinks(values, existingTask) {
  return isTaskOpenAllLinksEnabled(values.openAllLinks ?? existingTask?.openAllLinks);
}

function resolveTaskActionCalendarPattern(values, existingTask, subsectionCalendarPattern) {
  if (existingTask) {
    return normalizeTaskCalendarPattern(values.calendarPattern, existingTask.calendarPattern);
  }
  return normalizeTaskCalendarPattern(values.calendarPattern || subsectionCalendarPattern);
}

export function buildTaskActionPayload(options = {}) {
  const {
    values,
    existingTask,
    subsectionCalendarPattern,
    taskTemplate,
    parentTask,
    order,
    reminders,
    repeatSelection,
    subtaskScheduleMode,
    parseLocalDateInput,
    resolveRepeatAnchor,
    now = new Date()
  } = options;
  const repeat = repeatSelection || existingTask?.repeat || null;
  const streakEnabled = Boolean(values.streakEnabled && repeat?.type !== TASK_REPEAT_NONE);
  const deadline = parseLocalDateInput(values.deadline);
  const startFrom = parseLocalDateInput(values.startFrom);
  const completionState = resolveTaskCompletionState(existingTask);
  const repeatAnchor = resolveRepeatAnchor({
    repeat,
    startFrom,
    deadline,
    existingAnchor: existingTask?.repeatAnchor
  });
  const payload = {
    id: values.id,
    title: values.title,
    durationMin: values.durationMin,
    minBlockMin: values.minBlockMin,
    priority: values.priority,
    deadline,
    startFrom,
    guestEmails: resolveTaskGuestEmails(values),
    subtaskParentId: resolveTaskParentId(values, parentTask),
    link: values.link || "",
    openAllLinks: resolveOpenAllLinks(values, existingTask),
    calendarPattern: resolveTaskActionCalendarPattern(values, existingTask, subsectionCalendarPattern),
    notes: values.notes || "",
    ...resolveChecklistTitleFields(values, existingTask),
    templateId: resolveTaskTemplateId(values, existingTask),
    createdAt: existingTask?.createdAt || now.toISOString(),
    timeMapIds: values.timeMapIds,
    zoneId: values.zoneId || "",
    availabilityRules: normalizeAvailabilityRules(
      values.availabilityRules?.length ? values.availabilityRules : existingTask?.availabilityRules
    ),
    timeMapOverrides: normalizeTimeMapOverrides(values.timeMapOverrides),
    section: values.section,
    subsection: values.subsection,
    ...resolveTaskScheduleGroup(values, existingTask),
    order,
    subtaskScheduleMode,
    repeat,
    streakEnabled,
    streakPinned: Boolean(existingTask?.streakPinned),
    suppressMissedRepeatNotifications: Boolean(values.suppressMissedRepeatNotifications),
    reminders: resolveTaskReminders(reminders, existingTask),
    imageIds: Array.isArray(existingTask?.imageIds) ? [...existingTask.imageIds] : [],
    ...completionState,
    repeatAnchor,
    ...resolveTaskScheduleState(existingTask)
  };
  return finalizeTaskScheduleState(existingTask, payload, taskTemplate);
}

export function buildDescendantTaskUpdates(taskId, updatedTask, tasksCache, options = {}) {
  const {
    getTaskAndDescendants,
    getInheritedSubtaskFields
  } = options;
  const descendants = getTaskAndDescendants(taskId, tasksCache).slice(1);
  if (!descendants.length) {return [];}
  const inherited = getInheritedSubtaskFields(updatedTask);
  return descendants.map((task) => preserveOrClearTaskSchedule(task, { ...task, ...inherited }));
}

export function buildRescheduleStatusMessage(response = {}) {
  const blockInfo =
    typeof response.placements === "number" ? ` (${response.placements} blocks)` : "";
  const fallbackTaskCount = Number(response.fallbackTaskCount) || 0;
  const fallbackInfo = fallbackTaskCount
    ? ` Fallback TimeMap windows used for ${fallbackTaskCount} task${
      fallbackTaskCount === 1 ? "" : "s"
    }.`
    : "";
  return `Scheduled ${response.scheduled}${blockInfo}, unscheduled ${response.unscheduled}, ignored ${response.ignored}.${fallbackInfo}`;
}
