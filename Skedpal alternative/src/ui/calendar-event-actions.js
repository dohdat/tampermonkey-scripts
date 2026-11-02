import {
  INDEX_NOT_FOUND,
  checkboxCheckedIconSvg,
  checkboxIconSvg,
  completionHistoryIconSvg,
  deferIconSvg,
  editIconSvg,
  pinActiveIconSvg,
  pinIconSvg,
  removeIconSvg
} from "./constants.js";

export const TASK_CALENDAR_EVENT_ACTION_VISIBILITY = Object.freeze({
  complete: true,
  zoom: true,
  history: true,
  defer: true,
  pin: true,
  edit: true,
  delete: true
});

export const EXTERNAL_CALENDAR_EVENT_ACTION_VISIBILITY = Object.freeze({
  complete: false,
  zoom: false,
  history: false,
  defer: false,
  pin: false,
  edit: true,
  delete: true
});

const CALENDAR_EVENT_ACTION_ICON_MAP = Object.freeze({
  complete: { iconSvg: checkboxIconSvg, tooltip: "Complete" },
  zoom: {
    iconSvg:
      '<span class="task-drag-handle__dot" data-test-skedpal="calendar-event-modal-zoom-dot" aria-hidden="true"></span>',
    tooltip: "Zoom in"
  },
  history: { iconSvg: completionHistoryIconSvg, tooltip: "Completion history" },
  defer: { iconSvg: deferIconSvg, tooltip: "Defer" },
  pin: { iconSvg: pinIconSvg, tooltip: "Pin task" },
  edit: { iconSvg: editIconSvg, tooltip: "Edit" },
  delete: { iconSvg: removeIconSvg, tooltip: "Delete" }
});

function buildCalendarEventCompleteIconMarkup(checked = false) {
  if (checked) {
    return `<span class="task-complete-btn__icon task-complete-btn__icon--checked" data-test-skedpal="calendar-event-modal-complete-icon-checked" aria-hidden="true">${checkboxCheckedIconSvg}</span>`;
  }
  return [
    `<span class="task-complete-btn__icon task-complete-btn__icon--default" data-test-skedpal="calendar-event-modal-complete-icon-default" aria-hidden="true">${checkboxIconSvg}</span>`,
    `<span class="task-complete-btn__icon task-complete-btn__icon--hover" data-test-skedpal="calendar-event-modal-complete-icon-hover" aria-hidden="true">${checkboxCheckedIconSvg}</span>`
  ].join("");
}

function getCalendarEventActionIconMarkup(action, config) {
  if (action === "complete") {
    return buildCalendarEventCompleteIconMarkup(false);
  }
  return config.iconSvg;
}

export function setCalendarEventCompleteButtonState(buttons = [], checked = false, setTooltip) {
  const completeButton = buttons.find((button) => button?.dataset?.calendarEventAction === "complete");
  if (!completeButton) {return;}
  completeButton.innerHTML = buildCalendarEventCompleteIconMarkup(Boolean(checked));
  completeButton.classList?.toggle?.("calendar-event-modal__complete-btn--checked", Boolean(checked));
  completeButton.setAttribute?.("aria-pressed", checked ? "true" : "false");
  setTooltip?.(completeButton, checked ? "Mark incomplete" : "Complete");
}

export function setCalendarEventPinButtonState(buttons = [], pinned = false, setTooltip) {
  const pinButton = buttons.find((button) => button?.dataset?.calendarEventAction === "pin");
  if (!pinButton) {return;}
  pinButton.innerHTML = pinned ? pinActiveIconSvg : pinIconSvg;
  pinButton.classList?.toggle?.("calendar-event-modal__pin-btn--active", Boolean(pinned));
  pinButton.setAttribute?.("aria-pressed", pinned ? "true" : "false");
  setTooltip?.(pinButton, pinned ? "Unpin task" : "Pin task");
}

export function applyCalendarEventActionIcons(buttons = [], setTooltip) {
  if (!buttons.length) {return;}
  buttons.forEach((button) => {
    const action = button?.dataset?.calendarEventAction;
    const config = action ? CALENDAR_EVENT_ACTION_ICON_MAP[action] : null;
    if (!button || !config) {return;}
    button.innerHTML = getCalendarEventActionIconMarkup(action, config);
    setTooltip?.(button, config.tooltip);
  });
}

export function setActionButtonVisibility(buttons = [], visibility = {}) {
  if (!buttons.length) {return;}
  buttons.forEach((button) => {
    const action = button?.dataset?.calendarEventAction;
    if (!action) {return;}
    const shouldShow = visibility[action] !== false;
    button.classList.toggle("hidden", !shouldShow);
    button.hidden = !shouldShow;
    if (button.style) {
      button.style.display = shouldShow ? "" : "none";
    }
    button.setAttribute("aria-hidden", shouldShow ? "false" : "true");
    button.tabIndex = shouldShow ? 0 : INDEX_NOT_FOUND;
    if (shouldShow) {
      button.removeAttribute("disabled");
    } else {
      button.setAttribute("disabled", "true");
    }
  });
}

export function resolveCalendarEventAction(action, options = {}) {
  const {
    activeTask,
    activeExternalEvent,
    onComplete,
    onZoom,
    onHistory,
    onDefer,
    onPin,
    onEdit,
    onDelete,
    onExternalEdit,
    onExternalDelete
  } = options;
  if (!action) {return null;}
  if (!activeTask && activeExternalEvent) {
    if (action === "edit") {return onExternalEdit;}
    if (action === "delete") {return onExternalDelete;}
    return null;
  }
  const taskActions = {
    complete: onComplete,
    zoom: onZoom,
    history: onHistory,
    defer: onDefer,
    pin: onPin,
    edit: onEdit,
    delete: onDelete
  };
  return taskActions[action] || null;
}
