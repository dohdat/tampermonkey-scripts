import { DEFAULT_TASK_MIN_BLOCK_MIN, domRefs } from "../constants.js";
import { parseMinutesInputValue } from "../duration-utils.js";
import { collectSelectedValues } from "../time-maps.js";
import { state } from "../state/page-state.js";
import { getTaskLinkFormValues } from "./task-link-editor.js";
import { collectTaskAvailabilityRules } from "./task-availability.js";
import { collectTaskTimeMapOverrides } from "./task-timemap-overrides.js";
import { getTaskNotesEditorValue } from "./task-notes.js";
import { readTaskDeadlineNotificationState } from "./task-deadline-notifications.js";
import { getTaskScheduleGroupFormValues } from "./task-schedule-group-form.js";
import { uuid } from "../utils.js";
import { normalizeGuestEmails } from "../calendar-create-guests.js";
import { repeatStore } from "../repeat.js";

function getTaskZoneId() {
  return (domRefs.taskZoneSelect?.value || "").trim();
}

function getTaskGuestsValue() {
  return domRefs.taskGuestsInput ? domRefs.taskGuestsInput.value : "";
}

function readTaskFormFields() {
  const timeMapIds = collectSelectedValues(domRefs.taskTimeMapOptions);
  return {
    title: document.getElementById("task-title").value.trim(),
    durationMin: parseMinutesInputValue(document.getElementById("task-duration").value),
    minBlockMin:
      parseMinutesInputValue(domRefs.taskMinBlockInput.value) || DEFAULT_TASK_MIN_BLOCK_MIN,
    syncMinBlockToDuration: domRefs.taskDurationSyncBtn?.getAttribute("aria-pressed") === "true",
    priority: Number(document.getElementById("task-priority").value),
    deadline: domRefs.taskDeadlineInput.value,
    deadlineNotification: readTaskDeadlineNotificationState(),
    startFrom: domRefs.taskStartFromInput.value,
    guestEmails: normalizeGuestEmails(getTaskGuestsValue()),
    ...getTaskLinkFormValues(),
    calendarPattern: document.getElementById("task-calendar-pattern")?.value,
    notes: getTaskNotesEditorValue(),
    timeMapIds,
    availabilityRules: collectTaskAvailabilityRules(),
    timeMapOverrides: collectTaskTimeMapOverrides(timeMapIds),
    section: domRefs.taskSectionSelect.value || (state.settingsCache.sections || [])[0]?.id || "",
    subsection: domRefs.taskSubsectionSelect.value || "",
    zoneId: getTaskZoneId(),
    parentId: (domRefs.taskParentIdInput.value || "").trim(),
    ...getTaskScheduleGroupFormValues(domRefs),
    templateId: domRefs.taskTemplateSelect?.value || "",
    streakEnabled: Boolean(domRefs.taskStreakEnabledInput?.checked),
    suppressMissedRepeatNotifications: Boolean(
      domRefs.taskSuppressMissedRepeatNotificationsInput?.checked
    )
  };
}

export function getTaskFormValues() {
  return { id: document.getElementById("task-id").value || uuid(), ...readTaskFormFields() };
}

export function readTaskFormDraft() {
  return {
    ...readTaskFormFields(),
    repeat: repeatStore.lastRepeatSelection,
    subtaskScheduleMode: domRefs.taskSubtaskScheduleSelect?.value,
    guestEntry: domRefs.taskGuestsEntry?.value
  };
}
