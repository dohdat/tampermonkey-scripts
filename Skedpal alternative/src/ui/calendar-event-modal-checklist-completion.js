import { domRefs } from "./constants.js";
import { setCalendarEventCompleteButtonState } from "./calendar-event-actions.js";
import { setActionButtonTooltip } from "./calendar-event-modal-helpers.js";
import { resolveCalendarModalRef } from "./calendar-event-modal-ui.js";
import { isTaskChecklistCompletionBlocked } from "./tasks/task-checklist-title.js";

function getCalendarEventActionButtons() {
  const modal = resolveCalendarModalRef(domRefs.calendarEventModal, "calendar-event-modal");
  return Array.from(modal?.querySelectorAll?.("[data-calendar-event-action]") || []);
}

export function syncCalendarEventModalChecklistCompletion(task, actionButtons = null) {
  const blocked = isTaskChecklistCompletionBlocked(task);
  const completeInput = resolveCalendarModalRef(
    domRefs.calendarEventModalComplete,
    "calendar-event-modal-complete-checkbox"
  );
  if (completeInput) {
    completeInput.disabled = blocked;
    completeInput.setAttribute?.("aria-disabled", blocked ? "true" : "false");
  }
  setCalendarEventCompleteButtonState(
    actionButtons || getCalendarEventActionButtons(),
    Boolean(task?.completed),
    setActionButtonTooltip,
    { disabled: blocked }
  );
  return blocked;
}
