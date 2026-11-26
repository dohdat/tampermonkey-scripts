import { DEFAULT_TASK_REPEAT } from "../constants.js";
import {
  normalizeAvailabilityRules,
  normalizeTimeMapOverrides
} from "../../core/scheduler/availability-utils.js";
import { normalizeSubtaskScheduleMode, parseLocalDateInput } from "../utils.js";
import { repeatStore } from "../repeat.js";
import { normalizeGuestEmails } from "../calendar-create-guests.js";

function getTemplateRepeatSelection() {
  return repeatStore.lastRepeatSelection || { ...DEFAULT_TASK_REPEAT };
}

function resolveTemplateSubtaskParentId(parentId, existingSubtask) {
  if (parentId !== null && parentId !== undefined) {return parentId;}
  if (existingSubtask && existingSubtask.subtaskParentId) {return existingSubtask.subtaskParentId;}
  return null;
}

export function buildTemplatePayload(values, existing = null, options = {}) {
  const repeat = repeatStore.lastRepeatSelection || { ...DEFAULT_TASK_REPEAT };
  const streakEnabled = Boolean(values.streakEnabled && repeat?.type !== DEFAULT_TASK_REPEAT.type);
  return {
    id: values.id,
    title: values.title,
    link: values.link || "",
    notes: values.notes || "",
    durationMin: values.durationMin,
    minBlockMin: values.minBlockMin,
    syncMinBlockToDuration: values.syncMinBlockToDuration,
    priority: values.priority,
    deadline: parseLocalDateInput(values.deadline),
    startFrom: parseLocalDateInput(values.startFrom),
    guestEmails: normalizeGuestEmails(values.guestEmails || []),
    timeMapIds: values.timeMapIds,
    zoneId: values.zoneId || "",
    availabilityRules: normalizeAvailabilityRules(values.availabilityRules),
    timeMapOverrides: normalizeTimeMapOverrides(values.timeMapOverrides),
    streakEnabled,
    suppressMissedRepeatNotifications: Boolean(values.suppressMissedRepeatNotifications),
    repeat,
    subtaskScheduleMode: normalizeSubtaskScheduleMode(options.subtaskScheduleMode),
    imageIds: Array.isArray(existing?.imageIds) ? [...existing.imageIds] : [],
    subtasks: existing?.subtasks || [],
    order: existing?.order ?? options.nextOrder
  };
}

export function cloneTemplateSubtasks(subtasks) {
  return Array.isArray(subtasks) ? [...subtasks] : [];
}

export function buildTemplateSubtaskPayload(
  values,
  subtaskId,
  parentId,
  existingSubtask,
  subtaskScheduleMode
) {
  const repeat = getTemplateRepeatSelection();
  return {
    id: subtaskId || values.id,
    title: values.title,
    link: values.link || "",
    notes: values.notes || "",
    durationMin: values.durationMin,
    minBlockMin: values.minBlockMin,
    syncMinBlockToDuration: values.syncMinBlockToDuration,
    priority: values.priority,
    deadline: parseLocalDateInput(values.deadline),
    startFrom: parseLocalDateInput(values.startFrom),
    guestEmails: normalizeGuestEmails(values.guestEmails || []),
    timeMapIds: values.timeMapIds,
    zoneId: values.zoneId || "",
    availabilityRules: normalizeAvailabilityRules(values.availabilityRules),
    timeMapOverrides: normalizeTimeMapOverrides(values.timeMapOverrides),
    streakEnabled: Boolean(values.streakEnabled && repeat?.type !== DEFAULT_TASK_REPEAT.type),
    suppressMissedRepeatNotifications: Boolean(values.suppressMissedRepeatNotifications),
    repeat,
    subtaskScheduleMode: normalizeSubtaskScheduleMode(subtaskScheduleMode),
    imageIds: Array.isArray(existingSubtask?.imageIds) ? [...existingSubtask.imageIds] : [],
    subtaskParentId: resolveTemplateSubtaskParentId(parentId, existingSubtask)
  };
}
