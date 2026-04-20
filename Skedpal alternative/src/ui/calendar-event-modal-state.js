let activeTask = null;
let activeEventMeta = null;
let activeExternalEvent = null;
let activeExternalAnchor = null;

export function getActiveCalendarEventModalState() {
  return {
    activeTask,
    activeEventMeta,
    activeExternalEvent,
    activeExternalAnchor
  };
}

export function setActiveTaskCalendarEventModalState(task, eventMeta) {
  activeTask = task || null;
  activeEventMeta = eventMeta || null;
  activeExternalEvent = null;
  activeExternalAnchor = null;
  return getActiveCalendarEventModalState();
}

export function setActiveExternalCalendarEventModalState(event, anchorEl = null) {
  activeTask = null;
  activeEventMeta = null;
  activeExternalEvent = event || null;
  activeExternalAnchor = anchorEl || null;
  return getActiveCalendarEventModalState();
}

export function clearActiveCalendarEventModalState() {
  activeTask = null;
  activeEventMeta = null;
  activeExternalEvent = null;
  activeExternalAnchor = null;
}
