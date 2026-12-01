import { formatEventStartTime } from "./calendar-event-formatting.js";

export function formatActivityTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return "";}
  return formatEventStartTime(date);
}
