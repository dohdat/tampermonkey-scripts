import { CALENDAR_EVENT_DETAIL_ACTION_EDIT_NOTES, editIconSvg } from "./constants.js";
import { buildIconButton } from "./icon-button.js";

export function createCalendarEventNotesEditButton(taskId, onEdit) {
  const button = buildIconButton({
    label: "Edit notes",
    iconSvg: editIconSvg,
    className: "calendar-event-modal__icon-btn calendar-event-modal__notes-edit-btn",
    testId: "calendar-event-modal-edit-notes",
    iconTestId: "calendar-event-modal-edit-notes-icon",
    labelTestId: "calendar-event-modal-edit-notes-label",
    dataset: {
      detailActionType: CALENDAR_EVENT_DETAIL_ACTION_EDIT_NOTES,
      detailActionTaskId: taskId || ""
    }
  });

  function handleEditNotesClick(event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    onEdit?.(taskId || "");
  }

  button.addEventListener("click", handleEditNotesClick);

  return {
    button,
    cleanup: () => {
      button.removeEventListener("click", handleEditNotesClick);
    }
  };
}
