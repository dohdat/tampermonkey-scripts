import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  SUBTASK_SCHEDULE_PARALLEL,
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY
} from "../constants.js";
import { normalizeAvailabilityRules, normalizeTimeMapOverrides } from "../../core/scheduler/availability-utils.js";
import { getSubsectionTemplate } from "../sections.js";
import { normalizeGuestEmails } from "../calendar-create-guests.js";
import { normalizeSubtaskScheduleMode, parseLocalDateInput } from "../utils.js";
import { resolveSubsectionDeadline } from "../../core/subsection-deadline.js";
import { normalizeTaskCalendarPattern } from "../../core/task-calendar-pattern.js";

function resolveTemplateForLocation(sectionId, subsectionId, templateOverride) {
  if (templateOverride) {return templateOverride;}
  if (!sectionId || !subsectionId) {return null;}
  return getSubsectionTemplate(sectionId, subsectionId);
}

function resolveTimeMapIds(template, settings) {
  const ids = Array.isArray(template?.timeMapIds) && template.timeMapIds.length
    ? [...template.timeMapIds]
    : [];
  const defaultId = settings?.defaultTimeMapId;
  if (ids.length) {return ids;}
  return defaultId ? [defaultId] : [];
}

function resolveNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveTemplateRepeat(template) {
  return template?.repeat ? { ...template.repeat } : { ...DEFAULT_TASK_REPEAT };
}

function resolveTemplateScheduleMode(template) {
  return normalizeSubtaskScheduleMode(template?.subtaskScheduleMode || SUBTASK_SCHEDULE_PARALLEL);
}

function resolveScheduleGroupDefaults(template) {
  const scheduleGroupName = String(template?.scheduleGroupName || "").trim();
  return {
    scheduleGroupId: scheduleGroupName ? String(template?.scheduleGroupId || "").trim() : "",
    scheduleGroupName,
    scheduleGroupMode: scheduleGroupName
      ? String(template?.scheduleGroupMode || TASK_SCHEDULE_GROUP_MODE_SAME_DAY)
      : ""
  };
}

export function resolveQuickAddContext(sectionId, subsectionId, parentTask, template) {
  const inheritedSection = parentTask?.section || sectionId;
  const inheritedSubsection = parentTask?.subsection || subsectionId;
  return {
    inheritedSection,
    inheritedSubsection,
    resolvedTemplate: resolveTemplateForLocation(inheritedSection, inheritedSubsection, template)
  };
}

export function resolveQuickAddDefaults(resolvedTemplate, settings, now = new Date()) {
  return {
    durationMin: resolveNumber(resolvedTemplate?.durationMin, DEFAULT_TASK_DURATION_MIN),
    minBlockMin: resolveNumber(resolvedTemplate?.minBlockMin, DEFAULT_TASK_MIN_BLOCK_MIN),
    priority: resolveNumber(resolvedTemplate?.priority, DEFAULT_TASK_PRIORITY),
    timeMapIds: resolveTimeMapIds(resolvedTemplate, settings),
    availabilityRules: normalizeAvailabilityRules(resolvedTemplate?.availabilityRules),
    timeMapOverrides: normalizeTimeMapOverrides(resolvedTemplate?.timeMapOverrides),
    zoneId: resolvedTemplate?.zoneId || "",
    calendarPattern: normalizeTaskCalendarPattern(resolvedTemplate?.calendarPattern),
    guestEmails: normalizeGuestEmails(resolvedTemplate?.guestEmails || []),
    streakEnabled: Boolean(resolvedTemplate?.streakEnabled),
    repeat: resolveTemplateRepeat(resolvedTemplate),
    ...resolveScheduleGroupDefaults(resolvedTemplate),
    subtaskScheduleMode: resolveTemplateScheduleMode(resolvedTemplate),
    deadline: parseLocalDateInput(resolveSubsectionDeadline(resolvedTemplate, now)),
    startFrom: parseLocalDateInput(resolvedTemplate?.startFrom || "")
  };
}
