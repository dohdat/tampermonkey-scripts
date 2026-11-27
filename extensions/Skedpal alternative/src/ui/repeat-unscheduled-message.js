import { FIRST_UNSCHEDULED_TASK_MESSAGE } from "./constants.js";

export function formatFirstUnscheduledTaskMessage(occurrenceDate) {
  const date = occurrenceDate instanceof Date ? occurrenceDate : new Date(occurrenceDate);
  if (Number.isNaN(date.getTime())) {
    return FIRST_UNSCHEDULED_TASK_MESSAGE;
  }
  const dateLabel = date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric"
  });
  return `No available time slot on ${dateLabel}`;
}
