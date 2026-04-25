import {
  INDEX_NOT_FOUND,
  checkboxIconSvg,
  completionHistoryIconSvg,
  deferIconSvg,
  editIconSvg,
  removeIconSvg,
  zoomInIconSvg
} from "./constants.js";

export const TASK_CALENDAR_EVENT_ACTION_VISIBILITY = Object.freeze({
  complete: true,
  zoom: true,
  history: true,
  defer: true,
  edit: true,
  delete: true
});

export const EXTERNAL_CALENDAR_EVENT_ACTION_VISIBILITY = Object.freeze({
  complete: false,
  zoom: false,
  history: false,
  defer: false,
  edit: true,
  delete: true
});

const CALENDAR_EVENT_ACTION_ICON_MAP = Object.freeze({
  complete: { iconSvg: checkboxIconSvg, tooltip: "Complete" },
  zoom: { iconSvg: zoomInIconSvg, tooltip: "Zoom in" },
  history: { iconSvg: completionHistoryIconSvg, tooltip: "Completion history" },
  defer: { iconSvg: deferIconSvg, tooltip: "Defer" },
  edit: { iconSvg: editIconSvg, tooltip: "Edit" },
  delete: { iconSvg: removeIconSvg, tooltip: "Delete" }
});

export function applyCalendarEventActionIcons(buttons = [], setTooltip) {
  if (!buttons.length) {return;}
  buttons.forEach((button) => {
    const action = button?.dataset?.calendarEventAction;
    const config = action ? CALENDAR_EVENT_ACTION_ICON_MAP[action] : null;
    if (!button || !config) {return;}
    button.innerHTML = config.iconSvg;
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
    edit: onEdit,
    delete: onDelete
  };
  return taskActions[action] || null;
}
