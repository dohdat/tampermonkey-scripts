import { watchEditorDraft } from "./unsaved-changes.js";

const CALENDAR_CREATE_COPY = {
  create: {
    heading: "Add event",
    submit: "Add event"
  },
  edit: {
    heading: "Edit event",
    submit: "Save changes"
  },
  duplicate: {
    heading: "Duplicate event",
    submit: "Create duplicate"
  }
};

export function setCalendarCreateMode(domRefs, mode) {
  const copy = CALENDAR_CREATE_COPY[mode] || CALENDAR_CREATE_COPY.create;
  if (domRefs.calendarCreateHeading) {
    domRefs.calendarCreateHeading.textContent = copy.heading;
  }
  if (domRefs.calendarCreateSubmit) {
    domRefs.calendarCreateSubmit.textContent = copy.submit;
  }
}


export function showCalendarEditor(domRefs, normalizeDuration) {
  const { calendarCreateModal } = domRefs;
  calendarCreateModal.classList.remove("hidden");
  watchEditorDraft(calendarCreateModal, () => [
    domRefs.calendarCreateTitle?.value.trim(),
    domRefs.calendarCreateDate?.value,
    domRefs.calendarCreateTime?.value,
    normalizeDuration(domRefs.calendarCreateDuration?.value),
    domRefs.calendarCreateAvailabilitySelect?.value,
    domRefs.calendarCreateGuests?.value,
    domRefs.calendarCreateGuestsEntry?.value,
    domRefs.calendarCreateVideoLink?.value
  ]);
}
