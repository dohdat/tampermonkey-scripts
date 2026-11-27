import {
  RESCHEDULE_BUTTON_LABEL,
  RESCHEDULE_BUTTON_LOADING_LABEL,
  RESCHEDULE_CALENDAR_LOADING_LABEL,
  RESCHEDULE_SCROLL_KEYS
} from "../constants.js";

const rescheduleScrollLockCleanups = new WeakMap();

function preventRescheduleScroll(event) {
  event.preventDefault();
}

function preventRescheduleKeyboardScroll(event) {
  if (RESCHEDULE_SCROLL_KEYS.includes(event.key)) {
    event.preventDefault();
  }
}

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

export function setCalendarRescheduleScrollLock(loadingLayer, isLoading, eventTarget = globalThis.document) {
  const cleanup = rescheduleScrollLockCleanups.get(loadingLayer);
  if (cleanup) {
    cleanup();
    rescheduleScrollLockCleanups.delete(loadingLayer);
  }
  if (!isLoading || !loadingLayer?.addEventListener) {return;}
  loadingLayer.addEventListener("wheel", preventRescheduleScroll, { passive: false });
  loadingLayer.addEventListener("touchmove", preventRescheduleScroll, { passive: false });
  eventTarget?.addEventListener?.("keydown", preventRescheduleKeyboardScroll);
  rescheduleScrollLockCleanups.set(loadingLayer, () => {
    loadingLayer.removeEventListener("wheel", preventRescheduleScroll);
    loadingLayer.removeEventListener("touchmove", preventRescheduleScroll);
    eventTarget?.removeEventListener?.("keydown", preventRescheduleKeyboardScroll);
  });
}
