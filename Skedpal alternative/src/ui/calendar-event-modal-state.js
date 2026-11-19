let activeTask = null;
let activeEventMeta = null;
let activeExternalEvent = null;
let activeExternalAnchor = null;
let checklistTitleSnapshot = null;

export function deferCalendarEventChecklistTitle(task) {
  if (task.id !== activeTask?.id || checklistTitleSnapshot) {return;}
  checklistTitleSnapshot = { ...activeTask };
}

export function getDeferredCalendarEventChecklistTitle(taskId) {
  return checklistTitleSnapshot?.id === taskId ? checklistTitleSnapshot : null;
}

export function releaseCalendarEventChecklistTitle() {
  const snapshot = checklistTitleSnapshot;
  checklistTitleSnapshot = null;
  return snapshot;
}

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
  releaseCalendarEventChecklistTitle();
  activeTask = null;
  activeEventMeta = null;
  activeExternalEvent = null;
  activeExternalAnchor = null;
}
