import { isVideoMeetingUrl, parseExternalEventTitle } from "./calendar-external-title.js";
import {
  buildTaskFutureStartIndicator,
  buildTaskNotesIndicator,
  buildVideoMeetingLink
} from "./calendar-event-icons.js";
import { hasTaskNotesContent } from "./tasks/task-notes.js";
import { buildOpenInNewTabIcon, isStartFromNotToday } from "./utils.js";

function getEmbeddedMeetingUrl(url) {
  return isVideoMeetingUrl(url) ? url : "";
}

function resolveExternalEventLinks(event, embeddedUrl) {
  const rawExternalLink = typeof event?.link === "string" ? event.link.trim() : "";
  const embeddedMeetingUrl = getEmbeddedMeetingUrl(embeddedUrl);
  const linkedMeetingUrl = embeddedMeetingUrl ? "" : getEmbeddedMeetingUrl(rawExternalLink);
  const meetingUrl = embeddedMeetingUrl || linkedMeetingUrl;
  const calendarUrl = rawExternalLink && rawExternalLink !== meetingUrl ? rawExternalLink : "";
  return { calendarUrl, meetingUrl };
}

export function getEventTitleMeta(item) {
  const { displayTitle, embeddedUrl } = parseExternalEventTitle(item.event.title || "");
  const source = item.event?.source || "task";
  let calendarUrl = item.event.link || "";
  let meetingUrl = "";
  if (source === "external") {
    const resolvedLinks = resolveExternalEventLinks(item.event, embeddedUrl);
    calendarUrl = resolvedLinks.calendarUrl;
    meetingUrl = resolvedLinks.meetingUrl;
  }
  const fallbackTitle = displayTitle || meetingUrl || calendarUrl || "(No title)";
  return { calendarUrl, fallbackTitle, meetingUrl };
}

export function shouldShowFutureStartIndicator(event, source = event?.source || "task") {
  return source === "task" && isStartFromNotToday(event?.startFrom, new Date());
}

function appendTaskTitleIndicators(title, { hasNotes = false } = {}) {
  if (hasNotes) {
    title.appendChild(buildTaskNotesIndicator());
  }
}

function appendTaskTitleActionLinks(title, { meetingUrl = "", calendarUrl = "" } = {}) {
  if (meetingUrl) {
    title.appendChild(buildVideoMeetingLink(meetingUrl));
  }
  if (calendarUrl) {
    const titleLink = document.createElement("a");
    titleLink.className = "calendar-event-title-link calendar-event-action-link inline-flex items-center shrink-0";
    titleLink.href = calendarUrl;
    titleLink.target = "_blank";
    titleLink.rel = "noopener noreferrer";
    titleLink.setAttribute("aria-label", "Open link in new tab");
    titleLink.setAttribute("data-skedpal-tooltip", "Open in new tab");
    titleLink.setAttribute("data-test-skedpal", "calendar-event-title-link");
    titleLink.appendChild(buildOpenInNewTabIcon("calendar-event-title-link-icon"));
    title.appendChild(titleLink);
  }
}

export function buildEventTitle(item) {
  const { calendarUrl, fallbackTitle, meetingUrl } = getEventTitleMeta(item);
  const source = item?.event?.source || "task";
  const hasNotes = source !== "external" && hasTaskNotesContent(item?.event?.notes || "");
  const title = document.createElement("div");
  title.className = "calendar-event-title inline-flex items-center gap-1.5";
  title.setAttribute("data-test-skedpal", "calendar-event-title");
  const hasActionLinks = Boolean(calendarUrl || meetingUrl);
  const titleTextNode = document.createElement("span");
  titleTextNode.textContent = fallbackTitle;
  if (hasActionLinks) {
    titleTextNode.className = "calendar-event-title-link calendar-event-title-link-text";
    titleTextNode.setAttribute("data-test-skedpal", "calendar-event-title-link-text");
    title.appendChild(titleTextNode);
    appendTaskTitleIndicators(title, { hasNotes });
    appendTaskTitleActionLinks(title, { meetingUrl, calendarUrl });
    return title;
  }
  title.textContent = fallbackTitle;
  appendTaskTitleIndicators(title, { hasNotes });
  return title;
}

export function buildCalendarEventStatusWrap({ showFutureStartIndicator = false, track = null } = {}) {
  if (!showFutureStartIndicator && !track) {return null;}
  const wrap = document.createElement("div");
  wrap.className = "calendar-event-status-wrap";
  wrap.setAttribute(
    "data-test-skedpal",
    track ? "calendar-event-streak-wrap" : "calendar-event-status-wrap"
  );
  if (showFutureStartIndicator) {
    wrap.appendChild(buildTaskFutureStartIndicator());
  }
  if (track) {
    wrap.appendChild(track);
  }
  return wrap;
}
