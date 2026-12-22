export function getEventMetaFromBlock(block, options = {}) {
  const {
    buildExternalEventMetaFn,
    buildEventMetaFromDatasetFn
  } = options;
  if (!block?.dataset || block.dataset.calendarDeleted === "true") {return null;}
  if (block.dataset.eventSource === "external") {
    return buildExternalEventMetaFn(block.dataset);
  }
  return buildEventMetaFromDatasetFn(block.dataset || null);
}

export function getExternalDeletePayload(deleteBtn) {
  if (!deleteBtn) {return null;}
  const eventId = deleteBtn.dataset.eventId || "";
  const calendarId = deleteBtn.dataset.calendarId || "";
  const title = deleteBtn.dataset.eventTitle || "this event";
  if (!eventId || !calendarId) {return null;}
  return { eventId, calendarId, title };
}

export function getExternalDeleteKey(payload) {
  if (!payload?.calendarId || !payload?.eventId) {return "";}
  return `${payload.calendarId}:${payload.eventId}`;
}

export function buildExternalFallbackEvent(eventMeta, dataset = {}) {
  return {
    id: eventMeta.eventId,
    calendarId: eventMeta.calendarId,
    title: dataset.eventTitle || "Calendar event",
    link: dataset.eventLink || "",
    allDay: dataset.eventAllDay === "true",
    start: eventMeta.start,
    end: eventMeta.end
  };
}

function resolveCalendarCompletionDecision(completeBtn, getEventMetaFromBlockFn) {
  const block = completeBtn.closest?.(".calendar-event");
  if (!block) {return { handled: true, type: "noop" };}
  const eventMeta = getEventMetaFromBlockFn(block);
  if (!eventMeta) {return { handled: true, type: "noop" };}
  if (completeBtn.dataset.calendarEventCompletionBlocked === "true") {
    return { handled: true, type: "open-task", block, eventMeta };
  }
  return { handled: true, type: "complete-task", block, eventMeta, completeBtn };
}

export function resolveCalendarActionDecision(event, options = {}) {
  const { getEventMetaFromBlockFn } = options;
  const target = event?.target;
  if (!target) {return { handled: false, type: "none" };}
  const deleteBtn = target.closest?.("[data-calendar-event-delete]");
  if (deleteBtn) {
    return { handled: true, type: "delete-external", deleteBtn };
  }
  const pinBtn = target.closest?.("[data-calendar-event-pin]");
  if (pinBtn) {
    const block = pinBtn.closest?.(".calendar-event");
    if (!block) {return { handled: true, type: "noop" };}
    const eventMeta = getEventMetaFromBlockFn(block);
    if (!eventMeta || eventMeta.source === "external") {
      return { handled: true, type: "noop" };
    }
    return { handled: true, type: "toggle-pin", block, eventMeta };
  }
  const completeBtn = target.closest?.("[data-calendar-event-complete]");
  if (completeBtn) {
    return resolveCalendarCompletionDecision(completeBtn, getEventMetaFromBlockFn);
  }
  return { handled: false, type: "none" };
}

export function resolveCalendarEventOpenDecision(event, options = {}) {
  const {
    getEventMetaFromBlockFn,
    findExternalEventFn = () => null
  } = options;
  const target = event?.target;
  if (target?.closest?.("a")) {
    return { handled: false, type: "ignore" };
  }
  const actionDecision = resolveCalendarActionDecision(event, options);
  if (actionDecision.handled) {
    return actionDecision;
  }
  const block = target?.closest?.(".calendar-event");
  if (!block) {
    return { handled: false, type: "ignore" };
  }
  const eventMeta = getEventMetaFromBlockFn(block);
  if (!eventMeta) {
    return { handled: false, type: "ignore" };
  }
  if (eventMeta.source === "external") {
    return {
      handled: true,
      type: "open-external",
      block,
      eventMeta,
      externalEvent: findExternalEventFn(eventMeta),
      fallbackEvent: buildExternalFallbackEvent(eventMeta, block.dataset || {})
    };
  }
  return {
    handled: true,
    type: "open-task",
    block,
    eventMeta
  };
}

export function resolveCalendarGridInteraction(event, options = {}) {
  const block = event?.target?.closest?.(".calendar-event");
  if (!block) {
    return { handled: false, type: "create" };
  }
  return {
    handled: true,
    type: "event",
    decision: resolveCalendarEventOpenDecision(event, options)
  };
}
