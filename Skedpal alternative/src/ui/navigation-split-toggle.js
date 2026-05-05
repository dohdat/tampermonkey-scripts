import { splitViewIconSvg } from "./constants.js";

export function placeSplitToggleBeforeReschedule(splitToggleBtn, rescheduleBtn, floatingActions) {
  if (!splitToggleBtn || !rescheduleBtn || !floatingActions) {return;}
  if (splitToggleBtn.parentElement !== floatingActions || rescheduleBtn.parentElement !== floatingActions) {return;}
  if (typeof floatingActions.insertBefore !== "function") {return;}
  if (splitToggleBtn.nextElementSibling === rescheduleBtn) {return;}
  floatingActions.insertBefore(splitToggleBtn, rescheduleBtn);
}

export function syncSplitToggleButton(tasksCalendarToggleBtn, splitActive) {
  if (!tasksCalendarToggleBtn) {return;}
  const label = splitActive ? "Hide split calendar" : "Show split calendar";
  tasksCalendarToggleBtn.innerHTML =
    `<span class="pointer-events-none" data-test-skedpal="view-calendar-icon">${splitViewIconSvg}</span><span class="sr-only">${label}</span>`;
  tasksCalendarToggleBtn.setAttribute("aria-label", label);
  tasksCalendarToggleBtn.setAttribute("data-skedpal-tooltip", label);
  tasksCalendarToggleBtn.removeAttribute?.("title");
  tasksCalendarToggleBtn.removeAttribute?.("data-skedpal-tooltip-title");
  tasksCalendarToggleBtn.setAttribute("aria-pressed", splitActive ? "true" : "false");
}
