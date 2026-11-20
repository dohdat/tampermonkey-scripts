import { CALENDAR_EVENT_MODAL_MARGIN_PX } from "../constants.js";

const scheduledPositions = new WeakMap();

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
  stopScheduledPosition(calendarEventModal);
  const panel = getCalendarEventModalPanel(calendarEventModal, panelSelector);
  if (!panel) {return;}
  panel.style.position = "";
  panel.style.top = "";
  panel.style.left = "";
  panel.style.maxHeight = "";
}

function stopScheduledPosition(modal) {
  scheduledPositions.get(modal)?.observer?.disconnect();
  scheduledPositions.delete(modal);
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
  panel.style.position = "fixed";
  panel.style.maxHeight = `calc(100dvh - ${margin + margin}px)`;
  // Measure with the viewport-wide cap so the anchor never constrains the content.
  const panelRect = panel.getBoundingClientRect();
  const left = computeModalLeft(anchorRect, panel.offsetWidth ?? panelRect.width, viewport.width, margin);
  const top = Math.floor(computeModalTop(anchorRect, panel.offsetHeight ?? panelRect.height, viewport.height, margin));
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${top}px`;
}

export function scheduleCalendarEventModalPosition(
  calendarEventModal,
  anchorEl,
  panelSelector = ".calendar-event-modal__panel"
) {
  if (!calendarEventModal) {return;}
  if (!anchorEl?.getBoundingClientRect) {
    resetCalendarModalPosition(calendarEventModal, panelSelector);
    return;
  }
  const rect = anchorEl.getBoundingClientRect();
  stopScheduledPosition(calendarEventModal);
  const position = { observer: null };
  scheduledPositions.set(calendarEventModal, position);
  function reposition() {
    if (scheduledPositions.get(calendarEventModal) === position) {
      positionCalendarEventModal(calendarEventModal, rect, panelSelector);
    }
  }
  const schedule = globalThis.requestAnimationFrame || ((cb) => cb());
  schedule(() => {
    if (scheduledPositions.get(calendarEventModal) !== position) {return;}
    reposition();
    const panel = getCalendarEventModalPanel(calendarEventModal, panelSelector);
    if (!panel || typeof ResizeObserver !== "function") {return;}
    position.observer = new ResizeObserver(reposition);
    position.observer.observe(panel);
  });
}
