export function appendCreatedCalendarEvent(events, created) {
  return [
    ...(events || []),
    {
      ...created,
      start: new Date(created.start),
      end: new Date(created.end)
    }
  ];
}

export function updateCalendarExternalEvent(events, payload) {
  const eventId = payload?.eventId || "";
  const calendarId = payload?.calendarId || "";
  if (!eventId || !calendarId) {return events || [];}
  return (events || []).map((event) => {
    if (event.id !== eventId || event.calendarId !== calendarId) {
      return event;
    }
    return {
      ...event,
      title: payload.title || "",
      description: payload.description || "",
      start: payload.start,
      end: payload.end
    };
  });
}
