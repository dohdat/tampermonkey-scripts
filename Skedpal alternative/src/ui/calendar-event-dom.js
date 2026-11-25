import { isOptimisticCreateEvent } from "./calendar-create-state.js";

function appendCalendarEventPattern(block, pattern) {
  if (!pattern) {return;}
  block.dataset.calendarPattern = pattern;
  const overlay = document.createElement("span");
  overlay.className = "calendar-event-pattern";
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("data-test-skedpal", "calendar-event-pattern");
  block.appendChild(overlay);
}

function applyTaskEventDataset(block, event) {
  block.dataset.eventTaskId = event.taskId;
  appendCalendarEventPattern(block, event.calendarPattern);
  block.dataset.eventOccurrenceId = event.occurrenceId || "";
  block.dataset.eventTitleOverride = event.titleOverride || "";
  block.dataset.eventTimeMapId = event.timeMapId || "";
  block.dataset.eventScheduleGroupId = event.scheduleGroupId || "";
  block.dataset.eventScheduleGroupName = event.scheduleGroupName || "";
  block.dataset.eventStart = event.start.toISOString();
  block.dataset.eventEnd = event.end.toISOString();
  block.dataset.eventInstanceIndex = String(event.instanceIndex);
  block.dataset.eventPinned = event.pinned ? "true" : "false";
}

function applyExternalEventDataset(block, event) {
  block.classList.add("calendar-event--external");
  block.dataset.eventPinned = "false";
  block.dataset.eventExternalId = event.id || "";
  block.dataset.eventCalendarId = event.calendarId || "";
  block.dataset.eventTitle = event.title || "";
  block.dataset.eventLink = event.link || "";
  block.dataset.eventStart = event.start.toISOString();
  block.dataset.eventEnd = event.end.toISOString();
  block.dataset.eventPendingCreate = isOptimisticCreateEvent(event) ? "true" : "false";
  block.dataset.eventCollapsed = event.collapsed ? "true" : "false";
}

export function applyCalendarEventDataset(block, item) {
  const source = item.event.source || "task";
  block.dataset.eventSource = source;
  block.dataset.eventAllDay = item.event.allDay ? "true" : "false";
  if (source === "task") {
    applyTaskEventDataset(block, item.event);
    return source;
  }
  applyExternalEventDataset(block, item.event);
  return source;
}

export function applyCalendarEventStyles(block, styles) {
  if (!styles) {return;}
  block.style.backgroundColor = styles.backgroundColor;
  if (block.dataset.calendarPattern) {
    block.style.setProperty?.("--calendar-pattern-base-fill", styles.backgroundColor);
  }
  block.style.setProperty?.("--calendar-event-accent-color", styles.borderColor);
  block.style["--calendar-event-accent-color"] = styles.borderColor;
  if (styles.foregroundColor) {
    block.classList.add("calendar-event--google-color");
    block.style.setProperty?.("--calendar-event-foreground", styles.foregroundColor);
  }
}

export function setCalendarControlTooltip(control, text) {
  if (!control) {return;}
  control.removeAttribute?.("title");
  control.setAttribute("data-skedpal-tooltip", text);
}

export function setCalendarEventTitleTooltip(block, text) {
  if (!block) {return;}
  block.removeAttribute?.("title");
  block.setAttribute("data-skedpal-tooltip", text);
  block.setAttribute(
    "data-skedpal-tooltip-overflow-target",
    '[data-test-skedpal="calendar-event-title"]'
  );
}
