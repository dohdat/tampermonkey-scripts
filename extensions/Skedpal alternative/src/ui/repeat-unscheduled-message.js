import { FIRST_UNSCHEDULED_TASK_MESSAGE } from "./constants.js";
import { CALENDAR_REPEAT_IMMEDIATE_MODE } from "../core/constants.js";
import { getCalendarRepeatSelection } from "../core/scheduler/calendar-repeat.js";
import { formatEventStartTime } from "./calendar-event-formatting.js";

export function formatFirstUnscheduledTaskMessage(occurrenceDate, repeat) {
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
  const calendarRepeat = getCalendarRepeatSelection(repeat);
  if (calendarRepeat) {
    const eventTime = `${formatEventStartTime(date)} on ${dateLabel}`;
    if (calendarRepeat.timing === CALENDAR_REPEAT_IMMEDIATE_MODE) {
      return `No available slot ending at ${eventTime}`;
    }
    const { daysBefore } = calendarRepeat;
    return daysBefore === 1
      ? `No available prep slot on the previous TimeMap day or in fallback hours before ${eventTime}`
      : `No available slot within ${daysBefore} days before ${eventTime}`;
  }
  return `No available time slot on ${dateLabel}`;
}
