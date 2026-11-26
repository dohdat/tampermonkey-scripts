import { DEFAULT_TASK_MIN_BLOCK_MIN, domRefs } from "../constants.js";
import { parseMinutesInputValue } from "../duration-utils.js";
import { collectSelectedValues } from "../time-maps.js";
import { state } from "../state/page-state.js";
import { normalizeTaskLinksInputValue } from "./task-links.js";
import { collectTaskAvailabilityRules } from "./task-availability.js";
import { collectTaskTimeMapOverrides } from "./task-timemap-overrides.js";
import { getTaskNotesEditorValue } from "./task-notes.js";
import { readTaskDeadlineNotificationState } from "./task-deadline-notifications.js";
import { getTaskScheduleGroupFormValues } from "./task-schedule-group-form.js";
import { uuid } from "../utils.js";
import { normalizeGuestEmails } from "../calendar-create-guests.js";

function getTaskZoneId() {
  return (domRefs.taskZoneSelect?.value || "").trim();
}

function getTaskGuestsValue() {
  return domRefs.taskGuestsInput ? domRefs.taskGuestsInput.value : "";
}

export function getTaskFormValues() {
  const timeMapIds = collectSelectedValues(domRefs.taskTimeMapOptions);
  return {
    id: document.getElementById("task-id").value || uuid(),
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
    link: normalizeTaskLinksInputValue(domRefs.taskLinkInput.value || ""),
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
