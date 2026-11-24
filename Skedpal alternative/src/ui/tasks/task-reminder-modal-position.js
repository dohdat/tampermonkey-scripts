import {
  HALF,
  REMINDER_PANEL_ANCHOR_OFFSET_PX,
  REMINDER_PANEL_FALLBACK_HEIGHT_PX,
  REMINDER_PANEL_FALLBACK_WIDTH_PX,
  REMINDER_PANEL_PADDING_PX,
  domRefs
} from "../constants.js";

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function getReminderPanel() {
  const { taskReminderModal } = domRefs;
  return taskReminderModal?.querySelector?.('[data-test-skedpal="task-reminder-panel"]') || null;
}

export function resetReminderPanelPosition() {
  const panel = getReminderPanel();
  if (!panel) {return;}
  panel.style.position = "";
  panel.style.left = "";
  panel.style.top = "";
  panel.style.right = "";
  panel.style.maxHeight = "";
  panel.style.transform = "";
  panel.style.margin = "";
}

export function resolveReminderAnchorFromEvent(event) {
  if (!event) {return null;}
  const { clientX, clientY } = event;
  if (Number.isFinite(clientX) && Number.isFinite(clientY)) {
    return { x: clientX, y: clientY };
  }
  const hasHTMLElement = typeof HTMLElement !== "undefined";
  const target = hasHTMLElement && event.target instanceof HTMLElement ? event.target : null;
  const rect = target?.getBoundingClientRect?.();
  if (!rect) {return null;}
  return { x: rect.left + rect.width * HALF, y: rect.top + rect.height * HALF };
}

function getVisibleTaskToolbarBounds() {
  const { taskBulkEditBanner, taskSelectionBanner } = domRefs;
  return [taskBulkEditBanner, taskSelectionBanner]
    .map((toolbar) => toolbar?.getBoundingClientRect?.())
    .find((bounds) => bounds?.height && bounds.top > REMINDER_PANEL_PADDING_PX);
}

export function applyReminderPanelPosition(anchor, { avoidTaskToolbar = false } = {}) {
  const panel = getReminderPanel();
  if (!panel) {return;}
  const toolbarBounds = avoidTaskToolbar ? getVisibleTaskToolbarBounds() : null;
  if (!anchor && !toolbarBounds) {return;}
  const rect = panel.getBoundingClientRect();
  const panelWidth = rect.width || REMINDER_PANEL_FALLBACK_WIDTH_PX;
  const panelHeight = rect.height || REMINDER_PANEL_FALLBACK_HEIGHT_PX;
  const maxLeft = window.innerWidth - panelWidth - REMINDER_PANEL_PADDING_PX;
  const availableBottom = Math.min(window.innerHeight, toolbarBounds?.top ?? window.innerHeight) -
    REMINDER_PANEL_PADDING_PX;
  const maxTop = availableBottom - panelHeight;
  const x = anchor?.x ?? (toolbarBounds.left + toolbarBounds.width * HALF);
  const y = anchor?.y ?? toolbarBounds.top;
  const left = clamp(
    x - panelWidth * HALF,
    REMINDER_PANEL_PADDING_PX,
    Math.max(REMINDER_PANEL_PADDING_PX, maxLeft)
  );
  const top = clamp(
    y - REMINDER_PANEL_ANCHOR_OFFSET_PX,
    REMINDER_PANEL_PADDING_PX,
    Math.max(REMINDER_PANEL_PADDING_PX, maxTop)
  );
  panel.style.position = "fixed";
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
  panel.style.right = "auto";
  panel.style.maxHeight = `${Math.max(
    REMINDER_PANEL_PADDING_PX,
    availableBottom - top
  )}px`;
  panel.style.transform = "translate(0, 0)";
  panel.style.margin = "0";
}
