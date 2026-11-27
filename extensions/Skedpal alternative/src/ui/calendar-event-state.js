import { domRefs } from "./constants.js";

export function updateCalendarPastEventStates(
  now = new Date(),
  calendarGrid = domRefs.calendarGrid
) {
  if (!calendarGrid || typeof calendarGrid.querySelectorAll !== "function") {return;}
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (Number.isNaN(nowMs)) {return;}
  calendarGrid
    .querySelectorAll('[data-test-skedpal="calendar-event"]')
    .forEach((block) => {
      const end = new Date(block.dataset.eventEnd || "");
      const isPast = !Number.isNaN(end.getTime()) && end.getTime() < nowMs;
      block.classList.toggle("calendar-event--past", isPast);
    });
}
