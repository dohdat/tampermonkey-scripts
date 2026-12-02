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
