import { DEFAULT_TASK_REPEAT } from "../constants.js";
import {
  normalizeAvailabilityRules,
  normalizeTimeMapOverrides
} from "../../core/scheduler/availability-utils.js";
import { normalizeSubtaskScheduleMode, parseLocalDateInput } from "../utils.js";
import { repeatStore } from "../repeat.js";
import { normalizeGuestEmails } from "../calendar-create-guests.js";
import { getTaskTemplateOrganization } from "../../core/task-template-organization.js";
import { isTaskOpenAllLinksEnabled } from "./task-links.js";

function getTemplateRepeatSelection() {
  return repeatStore.lastRepeatSelection || { ...DEFAULT_TASK_REPEAT };
}

function resolveTemplateSubtaskParentId(parentId, existingSubtask) {
  if (parentId !== null && parentId !== undefined) {return parentId;}
  if (existingSubtask && existingSubtask.subtaskParentId) {return existingSubtask.subtaskParentId;}
  return null;
}

function buildTemplateFields(values, existing, subtaskScheduleMode) {
  const repeat = getTemplateRepeatSelection();
  return {
    title: values.title,
    link: values.link || "",
    openAllLinks: isTaskOpenAllLinksEnabled(values.openAllLinks),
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
    ...getTaskTemplateOrganization(values),
    availabilityRules: normalizeAvailabilityRules(values.availabilityRules),
    timeMapOverrides: normalizeTimeMapOverrides(values.timeMapOverrides),
    streakEnabled: Boolean(values.streakEnabled && repeat?.type !== DEFAULT_TASK_REPEAT.type),
    suppressMissedRepeatNotifications: Boolean(values.suppressMissedRepeatNotifications),
    repeat,
    subtaskScheduleMode: normalizeSubtaskScheduleMode(subtaskScheduleMode),
    imageIds: Array.isArray(existing?.imageIds) ? [...existing.imageIds] : []
  };
}

export function buildTemplatePayload(values, existing = null, options = {}) {
  return {
    id: values.id,
    ...buildTemplateFields(values, existing, options.subtaskScheduleMode),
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
  return {
    id: subtaskId || values.id,
    ...buildTemplateFields(values, existingSubtask, subtaskScheduleMode),
    subtaskParentId: resolveTemplateSubtaskParentId(parentId, existingSubtask)
  };
}
