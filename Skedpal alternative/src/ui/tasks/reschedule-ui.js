import {
  RESCHEDULE_BUTTON_LABEL,
  RESCHEDULE_BUTTON_LOADING_LABEL,
  RESCHEDULE_CALENDAR_LOADING_LABEL
} from "../constants.js";

export function setRescheduleButtonLoading(button, isLoading) {
  if (!button) {return;}
  const idleLabel =
    button.dataset.rescheduleIdleLabel ||
    button.textContent?.trim() ||
    RESCHEDULE_BUTTON_LABEL;
  button.dataset.rescheduleIdleLabel = idleLabel;
  button.disabled = isLoading;
  button.dataset.loading = isLoading ? "true" : "false";
  button.textContent = isLoading ? RESCHEDULE_BUTTON_LOADING_LABEL : idleLabel;
  if (isLoading) {
    button.classList.add("opacity-60", "cursor-not-allowed");
    button.setAttribute("aria-busy", "true");
    return;
  }
  button.classList.remove("opacity-60", "cursor-not-allowed");
  button.removeAttribute?.("aria-busy");
}

export function setRescheduleButtonsLoading(buttons, isLoading) {
  (buttons || []).forEach((button) => {
    setRescheduleButtonLoading(button, isLoading);
  });
}

export function setCalendarRescheduleLoading(loadingLayer, isLoading) {
  if (!loadingLayer) {return;}
  loadingLayer.dataset.loading = isLoading ? "true" : "false";
  const message = loadingLayer.querySelector?.('[data-test-skedpal="calendar-reschedule-loading-message"]');
  if (message) {message.textContent = RESCHEDULE_CALENDAR_LOADING_LABEL;}
  if (isLoading) {
    loadingLayer.classList.remove("hidden");
  } else {
    loadingLayer.classList.add("hidden");
  }
  loadingLayer.setAttribute("aria-hidden", isLoading ? "false" : "true");
  loadingLayer.setAttribute("aria-busy", isLoading ? "true" : "false");
}

export function setCalendarRescheduleVeilLoading(veil, isLoading) {
  if (!veil) {return;}
  veil.dataset.loading = isLoading ? "true" : "false";
  if (isLoading) {
    veil.classList.remove("hidden");
  } else {
    veil.classList.add("hidden");
  }
  veil.setAttribute("aria-hidden", "true");
}
