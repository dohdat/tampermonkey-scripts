export function setDeleteButtonState(button, disabled) {
  if (!button) {return;}
  button.disabled = Boolean(disabled);
  button.classList.toggle("opacity-60", Boolean(disabled));
}

export function removeExternalEventEntry(events, payload) {
  const eventList = Array.isArray(events) ? events : [];
  let removed = null;
  const remainingEvents = [];
  eventList.forEach((event, index) => {
    if (!removed && event.id === payload.eventId && event.calendarId === payload.calendarId) {
      removed = { event, index };
      return;
    }
    remainingEvents.push(event);
  });
  return { remainingEvents, removed };
}

export function restoreExternalEventEntry(events, removed) {
  if (!removed?.event) {return Array.isArray(events) ? [...events] : [];}
  const eventList = Array.isArray(events) ? [...events] : [];
  const desiredIndex = Number.isInteger(removed.index) ? removed.index : eventList.length;
  const safeIndex = Math.min(Math.max(desiredIndex, 0), eventList.length);
  eventList.splice(safeIndex, 0, removed.event);
  return eventList;
}
