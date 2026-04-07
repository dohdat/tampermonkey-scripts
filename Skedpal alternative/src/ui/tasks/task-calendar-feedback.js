function formatCalendarMessageDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return "This occurrence";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric"
  }).format(date);
}

export function buildUnscheduledCalendarMessage(date) {
  const label = formatCalendarMessageDate(date);
  return `${label} is unscheduled. Run Reschedule Now to place it on the calendar.`;
}
