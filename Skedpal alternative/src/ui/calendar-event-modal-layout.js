import { CALENDAR_EVENT_MODAL_MARGIN_PX } from "../constants.js";

function resolveViewportSize() {
  return {
    width: window.innerWidth || document.documentElement.clientWidth || 0,
    height: window.innerHeight || document.documentElement.clientHeight || 0
  };
}

function computeModalLeft(anchorRect, panelWidth, viewportWidth, margin) {
  let left = anchorRect.right + margin;
  if (left + panelWidth > viewportWidth - margin) {
    left = anchorRect.left - panelWidth - margin;
  }
  if (left < margin) {
    left = Math.min(Math.max(margin, left), viewportWidth - panelWidth - margin);
  }
  return left;
}

function computeModalTop(anchorRect, panelHeight, viewportHeight, margin) {
  let top = anchorRect.top;
  if (top + panelHeight > viewportHeight - margin) {
    top = viewportHeight - panelHeight - margin;
  }
  if (top < margin) {
    top = margin;
  }
  return top;
}

export function getCalendarEventModalPanel(
  calendarEventModal,
  panelSelector = ".calendar-event-modal__panel"
) {
  if (!calendarEventModal || typeof calendarEventModal.querySelector !== "function") {return null;}
  return calendarEventModal.querySelector(panelSelector);
}

export function resetCalendarModalPosition(
  calendarEventModal,
  panelSelector = ".calendar-event-modal__panel"
) {
  const panel = getCalendarEventModalPanel(calendarEventModal, panelSelector);
  if (!panel) {return;}
  panel.style.position = "";
  panel.style.top = "";
  panel.style.left = "";
  panel.style.maxHeight = "";
}

export function positionCalendarEventModal(
  calendarEventModal,
  anchorRect,
  panelSelector = ".calendar-event-modal__panel"
) {
  if (!calendarEventModal || !anchorRect) {return;}
  const panel = getCalendarEventModalPanel(calendarEventModal, panelSelector);
  if (!panel) {return;}
  const margin = CALENDAR_EVENT_MODAL_MARGIN_PX;
  const viewport = resolveViewportSize();
  panel.style.maxHeight = "";
  const panelRect = panel.getBoundingClientRect();
  const left = computeModalLeft(anchorRect, panelRect.width, viewport.width, margin);
  const top = Math.round(computeModalTop(anchorRect, panelRect.height, viewport.height, margin));
  panel.style.position = "fixed";
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${top}px`;
  // Leave room for the modal body to scroll if notes grow after positioning.
  panel.style.maxHeight = `calc(100dvh - ${top + margin}px)`;
}

export function scheduleCalendarEventModalPosition(
  calendarEventModal,
  anchorEl,
  panelSelector = ".calendar-event-modal__panel"
) {
  if (!anchorEl?.getBoundingClientRect) {
    resetCalendarModalPosition(calendarEventModal, panelSelector);
    return;
  }
  const rect = anchorEl.getBoundingClientRect();
  const schedule = globalThis.requestAnimationFrame || ((cb) => cb());
  schedule(() => positionCalendarEventModal(calendarEventModal, rect, panelSelector));
}
