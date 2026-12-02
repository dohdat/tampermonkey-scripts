import { formatEventStartTime } from "./calendar-event-formatting.js";

export function formatActivityTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return "";}
  return formatNotificationTime(date);
}

function formatNotificationTime(date) {
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {return formatEventStartTime(date);}
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== today.getFullYear() && { year: "numeric" })
  });
}

export function buildNotificationTimestamp(value, testId) {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) {return null;}
  const time = document.createElement("time");
  time.className = "notification-center__item-meta";
  time.dateTime = date.toISOString();
  time.textContent = formatNotificationTime(date);
  time.setAttribute("data-skedpal-tooltip", date.toLocaleString());
  time.setAttribute("data-test-skedpal", testId);
  return time;
}
