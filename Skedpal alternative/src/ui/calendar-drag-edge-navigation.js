import { CALENDAR_DRAG_EDGE_DWELL_MS, CALENDAR_DRAG_EDGE_NAVIGATION_PX } from "./constants.js";
import { ONE } from "../constants.js";
import { getDateFromDayKey } from "./calendar-utils.js";
import { getCalendarDragTargets } from "./calendar-drag-groups.js";

let edgeIndicator = null;
let edgeTimer = null;
let armedDirection = "";

function getCalendarDayColumns(calendarGrid) {
  return [...(calendarGrid?.querySelectorAll?.(".calendar-day-col") || [])]
    .filter((column) => column?.dataset?.day);
}

function getEdgeColumn(columns, direction) {
  return direction === "forward" ? columns[columns.length - ONE] : columns[0];
}

function removeRebuiltDragCards(dragState, columns) {
  const keys = ["eventSource", "eventStart", "eventEnd", "eventTaskId", "eventOccurrenceId",
    "eventInstanceIndex", "eventExternalId", "eventCalendarId"];
  const targets = getCalendarDragTargets(dragState);
  for (const column of columns) {
    for (const candidate of column.querySelectorAll?.(".calendar-event") || []) {
      if (targets.some(({ block }) => keys.every((key) => candidate.dataset[key] === block.dataset[key]))) {
        candidate.remove();
      }
    }
  }
}

export function getDraggedCalendarDayColumn(event, currentDayColumn) {
  const hovered = document.elementFromPoint(event.clientX, event.clientY);
  const nextDayColumn = hovered?.closest?.(".calendar-day-col") || currentDayColumn;
  return nextDayColumn?.dataset?.day ? nextDayColumn : null;
}

export function restoreCalendarDragPreview(dragState, grid, positionDrag) {
  if (!dragState?.pointer) {return;}
  const columns = getCalendarDayColumns(grid);
  if (!columns.length || columns.includes(dragState.dayCol)) {return;}
  const previousColumn = columns.find((column) => column.dataset.day === dragState.dayCol.dataset.day);
  const fallbackColumn = previousColumn || getEdgeColumn(columns, dragState.navigationDirection);
  removeRebuiltDragCards(dragState, columns);
  positionDrag(dragState.pointer, getDraggedCalendarDayColumn(dragState.pointer, fallbackColumn));
}

export function resolveCalendarDragEdgeDirection(event, calendarGrid) {
  const rect = calendarGrid?.getBoundingClientRect?.();
  const x = Number(event?.clientX);
  if (!rect || !Number.isFinite(x) || x < rect.left || x > rect.right) {return "";}
  if (x <= rect.left + CALENDAR_DRAG_EDGE_NAVIGATION_PX) {return "backward";}
  if (x >= rect.right - CALENDAR_DRAG_EDGE_NAVIGATION_PX) {return "forward";}
  return "";
}

function hasCalendarDragEdge(direction, calendarGrid) {
  const dayColumns = getCalendarDayColumns(calendarGrid);
  if (!direction || !dayColumns.length) {return false;}
  const edgeColumn = getEdgeColumn(dayColumns, direction);
  return Boolean(getDateFromDayKey(edgeColumn.dataset.day));
}

function getEdgeIndicator() {
  if (edgeIndicator?.isConnected) {return edgeIndicator;}
  if (!document?.body || typeof document.createElement !== "function") {return null;}
  edgeIndicator = document.createElement("div");
  edgeIndicator.className = "calendar-drag-edge-indicator";
  edgeIndicator.setAttribute("data-test-skedpal", "calendar-drag-edge-indicator");
  edgeIndicator.setAttribute("aria-hidden", "true");
  document.body.appendChild(edgeIndicator);
  return edgeIndicator;
}

function showCalendarDragEdgeIndicator(direction, calendarGrid) {
  const indicator = getEdgeIndicator();
  const rect = calendarGrid?.getBoundingClientRect?.();
  if (!indicator || !rect) {return;}
  indicator.dataset.direction = direction;
  indicator.style.left = `${direction === "backward" ? rect.left : rect.right - CALENDAR_DRAG_EDGE_NAVIGATION_PX}px`;
  indicator.style.top = `${rect.top}px`;
  indicator.style.width = `${CALENDAR_DRAG_EDGE_NAVIGATION_PX}px`;
  indicator.style.height = `${rect.height}px`;
}

export function clearCalendarDragEdgeNavigation() {
  clearTimeout(edgeTimer);
  edgeTimer = null;
  armedDirection = "";
  edgeIndicator?.remove?.();
  edgeIndicator = null;
}

export function updateCalendarDragEdgeNavigation(event, calendarGrid, onNavigate) {
  const direction = resolveCalendarDragEdgeDirection(event, calendarGrid);
  if (!hasCalendarDragEdge(direction, calendarGrid)) {
    clearCalendarDragEdgeNavigation();
    return;
  }
  if (direction !== armedDirection) {
    clearCalendarDragEdgeNavigation();
    armedDirection = direction;
    edgeTimer = setTimeout(() => {
      edgeTimer = null;
      edgeIndicator?.remove?.();
      edgeIndicator = null;
      onNavigate(direction);
    }, CALENDAR_DRAG_EDGE_DWELL_MS);
  }
  if (edgeTimer !== null) {showCalendarDragEdgeIndicator(direction, calendarGrid);}
}
