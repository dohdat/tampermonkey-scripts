const CALENDAR_CREATE_COPY = {
  create: {
    heading: "New event",
    subtitle: "Add an event to Google Calendar.",
    submit: "Create event"
  },
  edit: {
    heading: "Edit event",
    subtitle: "Update this Google Calendar event.",
    submit: "Save changes"
  }
};

export function setCalendarCreateMode(domRefs, mode) {
  const copy = CALENDAR_CREATE_COPY[mode] || CALENDAR_CREATE_COPY.create;
  if (domRefs.calendarCreateHeading) {
    domRefs.calendarCreateHeading.textContent = copy.heading;
  }
  if (domRefs.calendarCreateSubtitle) {
    domRefs.calendarCreateSubtitle.textContent = copy.subtitle;
  }
  if (domRefs.calendarCreateSubmit) {
    domRefs.calendarCreateSubmit.textContent = copy.submit;
  }
}
