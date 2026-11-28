import { NOTIFICATION_ACTIVITY_RETENTION_MS } from "../core/constants.js";
import { getExternalDeleteKey } from "./calendar-interaction-routing.js";

function buildDeletedEvent(event) {
  if (!event) {return null;}
  const start = new Date(event.start || "");
  const end = new Date(event.end || "");
  if (!(end > start)) {return null;}
  return {
    id: event.id,
    calendarId: event.calendarId,
    title: event.title,
    description: event.description,
    link: event.link,
    colorId: event.colorId,
    colorHex: event.colorHex,
    allDay: event.allDay,
    collapsed: event.collapsed,
    start,
    end,
    source: "external",
    deleted: true
  };
}

export function getDeletedCalendarEvents(activities, liveEvents, now = Date.now()) {
  const seen = new Set(liveEvents.map(({ calendarId, id }) =>
    getExternalDeleteKey({ calendarId, eventId: id })
  ));
  const deleted = [];
  for (const { createdAt, undoAction } of activities || []) {
    if (undoAction?.type !== "external-calendar-delete" || undoAction.locallyHidden) {continue;}
    if (!(Date.parse(createdAt) >= now - NOTIFICATION_ACTIVITY_RETENTION_MS)) {continue;}
    const key = undoAction.deleteKey;
    if (!key || seen.has(key)) {continue;}
    const event = buildDeletedEvent(undoAction.removed?.event);
    if (!event) {continue;}
    seen.add(key);
    deleted.push(event);
  }
  return deleted;
}
