import {
  DELETE_ACTION_LABEL,
  INDEX_NOT_FOUND,
  checkboxBlockedIconSvg,
  checkboxCheckedIconSvg,
  checkboxIconSvg,
  completionHistoryIconSvg,
  deferIconSvg,
  duplicateIconSvg,
  editIconSvg,
  eyeIconSvg,
  eyeOffIconSvg,
  removeIconSvg
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";

export const TASK_CALENDAR_EVENT_ACTION_VISIBILITY = Object.freeze({
  complete: true,
  zoom: true,
  history: true,
  defer: true,
  edit: true,
  duplicate: false,
  delete: true,
  collapse: false
});

export const EXTERNAL_CALENDAR_EVENT_ACTION_VISIBILITY = Object.freeze({
  complete: false,
  zoom: false,
  history: false,
  defer: false,
  edit: true,
  duplicate: true,
  delete: true,
  collapse: true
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
  edit: { iconSvg: editIconSvg, tooltip: "Edit" },
  duplicate: { iconSvg: duplicateIconSvg, tooltip: "Duplicate" },
  delete: { iconSvg: removeIconSvg, tooltip: DELETE_ACTION_LABEL },
  collapse: { iconSvg: eyeOffIconSvg, tooltip: "Collapse on calendar" }
});

function buildCalendarEventCompleteIconMarkup(checked = false, disabled = false) {
  if (checked) {
    return `<span class="task-complete-btn__icon task-complete-btn__icon--checked" data-test-skedpal="calendar-event-modal-complete-icon-checked" aria-hidden="true">${checkboxCheckedIconSvg}</span>`;
  }
  const hoverIcon = disabled ? checkboxBlockedIconSvg : checkboxCheckedIconSvg;
  return [
    `<span class="task-complete-btn__icon task-complete-btn__icon--default" data-test-skedpal="calendar-event-modal-complete-icon-default" aria-hidden="true">${checkboxIconSvg}</span>`,
    `<span class="task-complete-btn__icon task-complete-btn__icon--hover" data-test-skedpal="calendar-event-modal-complete-icon-hover" aria-hidden="true">${hoverIcon}</span>`
  ].join("");
}

function getCalendarEventActionIconMarkup(action, config) {
  if (action === "complete") {
    return buildCalendarEventCompleteIconMarkup(false);
  }
  return config.iconSvg;
}

function renderCalendarEventAction(button, iconSvg, label, setTooltip) {
  button.innerHTML = iconSvg;
  setTooltip?.(button, label);
  if (!button.classList?.contains?.("task-action-menu-item")) {return;}
  button.append(label);
  button.removeAttribute("data-skedpal-tooltip");
}

function getCalendarEventCompleteTooltip(checked, disabled) {
  if (checked) {return "Mark incomplete";}
  if (disabled) {return "Complete every checklist item first";}
  return "Complete";
}

export function setCalendarEventCompleteButtonState(buttons = [], checked = false, setTooltip, options = {}) {
  const completeButton = buttons.find((button) => button?.dataset?.calendarEventAction === "complete");
  if (!completeButton) {return;}
  const disabled = Boolean(options.disabled && !checked);
  completeButton.innerHTML = buildCalendarEventCompleteIconMarkup(Boolean(checked), disabled);
  completeButton.classList?.toggle?.("calendar-event-modal__complete-btn--checked", Boolean(checked));
  completeButton.setAttribute?.("aria-pressed", checked ? "true" : "false");
  completeButton.disabled = disabled;
  completeButton.setAttribute?.("aria-disabled", disabled ? "true" : "false");
  setTooltip?.(completeButton, getCalendarEventCompleteTooltip(checked, disabled));
}

export function applyCalendarEventActionIcons(buttons = [], setTooltip) {
  if (!buttons.length) {return;}
  buttons.forEach((button) => {
    const action = button?.dataset?.calendarEventAction;
    const config = action ? CALENDAR_EVENT_ACTION_ICON_MAP[action] : null;
    if (!button || !config) {return;}
    if (action === "zoom" || action === "defer") {
      button.textContent = "";
      buildIconButton({
        button,
        label: config.tooltip,
        iconSvg: config.iconSvg,
        iconTestId: `calendar-event-modal-${action}-icon`,
        labelTestId: `calendar-event-modal-${action}-label`
      });
      return;
    }
    renderCalendarEventAction(button, getCalendarEventActionIconMarkup(action, config), config.tooltip, setTooltip);
  });
}

export function setExternalCalendarEventCollapseButtonState(buttons = [], collapsed, setTooltip) {
  const button = buttons.find((item) => item?.dataset?.calendarEventAction === "collapse");
  if (!button) {return;}
  const isCollapsed = Boolean(collapsed);
  const label = isCollapsed ? "Expand on calendar" : "Collapse on calendar";
  renderCalendarEventAction(button, isCollapsed ? eyeIconSvg : eyeOffIconSvg, label, setTooltip);
  button.setAttribute?.("aria-pressed", isCollapsed ? "true" : "false");
  button.setAttribute?.("aria-label", label);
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
    onExternalDuplicate,
    onExternalDelete,
    onExternalCollapse
  } = options;
  if (!action) {return null;}
  if (!activeTask && activeExternalEvent) {
    if (action === "edit") {return onExternalEdit;}
    if (action === "duplicate") {return onExternalDuplicate;}
    if (action === "delete") {return onExternalDelete;}
    if (action === "collapse") {return onExternalCollapse;}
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
