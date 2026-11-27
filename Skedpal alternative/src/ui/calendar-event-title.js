import {
  findVideoMeetingUrl,
  isVideoMeetingUrl,
  parseExternalEventTitle
} from "./calendar-external-title.js";
import {
  buildExternalEventIcon,
  buildTaskFutureStartIndicator,
  buildTaskModifiedTimeMapIndicator,
  buildTaskNotesIndicator,
  buildTaskTitleOverrideIndicator,
  buildVideoMeetingLink
} from "./calendar-event-icons.js";
import { hasTaskNotesContent } from "./tasks/task-notes.js";
import { getPrimaryTaskLink } from "./tasks/task-links.js";
import { hasTaskTimeMapOverride } from "./tasks/task-timemap-overrides-state.js";
import {
  getTaskChecklistTitleText,
  renderTaskChecklistTitle,
  shouldShowTaskChecklistTitle
} from "./tasks/task-checklist-title.js";
import { getTaskNotesForRepeatOccurrence } from "./tasks/task-repeat-checklist.js";
import { getDeferredCalendarEventChecklistTitle } from "./calendar-event-modal-state.js";
import { buildOpenInNewTabIcon, isStartFromNotToday } from "./utils.js";

function getEmbeddedMeetingUrl(url) {
  return isVideoMeetingUrl(url) ? url : "";
}

function resolveExternalEventLinks(event, embeddedUrl) {
  const rawExternalLink = typeof event?.link === "string" ? event.link.trim() : "";
  const descriptionMeetingUrl = findVideoMeetingUrl(event?.description || "");
  const embeddedMeetingUrl = getEmbeddedMeetingUrl(embeddedUrl);
  const linkedMeetingUrl =
    descriptionMeetingUrl || embeddedMeetingUrl ? "" : getEmbeddedMeetingUrl(rawExternalLink);
  const meetingUrl = descriptionMeetingUrl || embeddedMeetingUrl || linkedMeetingUrl;
  if (meetingUrl) {
    return { calendarUrl: "", meetingUrl };
  }
  const calendarUrl = rawExternalLink && rawExternalLink !== meetingUrl ? rawExternalLink : "";
  return { calendarUrl, meetingUrl };
}

export function getEventTitleMeta(item) {
  const { displayTitle, embeddedUrl } = parseExternalEventTitle(item.event.title || "");
  const source = item.event?.source || "task";
  let calendarUrl = source === "task" ? getPrimaryTaskLink(item.event) : item.event.link || "";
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

export function shouldShowModifiedTimeMapIndicator(event, source = event?.source || "task") {
  return source === "task" && hasTaskTimeMapOverride(event?.timeMapOverrides, event?.timeMapId);
}

export function shouldShowTitleOverrideIndicator(event, source = event?.source || "task") {
  return source === "task" && Boolean(String(event?.titleOverride || "").trim());
}

function appendTaskTitleIndicators(titleMain, {
  hasModifiedTimeMap = false,
  hasNotes = false,
  hasTitleOverride = false
} = {}) {
  if (hasModifiedTimeMap) {
    titleMain.appendChild(buildTaskModifiedTimeMapIndicator());
  }
  if (hasTitleOverride) {
    titleMain.appendChild(buildTaskTitleOverrideIndicator());
  }
  if (hasNotes) {
    titleMain.appendChild(buildTaskNotesIndicator());
  }
}

function buildCalendarTitleText(text, { hasActionLinks = false, checklistTitleTask = null } = {}) {
  const titleTextNode = document.createElement("span");
  if (checklistTitleTask) {
    renderTaskChecklistTitle(titleTextNode, checklistTitleTask, text);
  } else {
    titleTextNode.textContent = text;
  }
  titleTextNode.className = hasActionLinks
    ? "calendar-event-title-link calendar-event-title-link-text"
    : "calendar-event-title-text";
  titleTextNode.setAttribute(
    "data-test-skedpal",
    hasActionLinks ? "calendar-event-title-link-text" : "calendar-event-title-text"
  );
  return titleTextNode;
}

function buildCalendarTitleMain({
  fallbackTitle,
  hasActionLinks,
  hasModifiedTimeMap,
  hasNotes,
  hasTitleOverride,
  originalTaskTitle,
  titleOverride,
  source,
  checklistTitleTask
}) {
  const titleMain = document.createElement("span");
  titleMain.className = "calendar-event-title-main";
  if (hasModifiedTimeMap || hasNotes || hasTitleOverride) {
    titleMain.classList.add("calendar-event-title-main--with-inline-icons");
  }
  titleMain.setAttribute("data-test-skedpal", "calendar-event-title-main");
  if (source === "external") {
    titleMain.appendChild(buildExternalEventIcon());
  }
  titleMain.appendChild(buildCalendarTitleText(fallbackTitle, { hasActionLinks, checklistTitleTask }));
  appendTaskTitleIndicators(titleMain, {
    hasModifiedTimeMap,
    hasNotes,
    hasTitleOverride,
    originalTaskTitle,
    titleOverride
  });
  return titleMain;
}

function buildTaskTitleActionLinks({ meetingUrl = "", calendarUrl = "" } = {}) {
  const actions = document.createElement("span");
  actions.className = "calendar-event-title-actions";
  actions.setAttribute("data-test-skedpal", "calendar-event-title-actions");
  if (meetingUrl) {
    actions.appendChild(buildVideoMeetingLink(meetingUrl));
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
    actions.appendChild(titleLink);
  }
  return actions.children.length ? actions : null;
}

function shouldBuildCalendarTitleMain({ hasActionLinks, hasModifiedTimeMap, hasNotes, hasTitleOverride, hasChecklistTitle, source }) {
  return Boolean(hasActionLinks || hasModifiedTimeMap || hasNotes || hasTitleOverride || hasChecklistTitle || source === "external");
}

function getTaskTitleIndicatorState(event, source) {
  return {
    hasNotes: source !== "external" && hasTaskNotesContent(event?.notes || ""),
    hasModifiedTimeMap: shouldShowModifiedTimeMapIndicator(event, source),
    hasTitleOverride: shouldShowTitleOverrideIndicator(event, source)
  };
}

function getChecklistTitleTask(item, source, hasTitleOverride, fallbackTitle) {
  if (source !== "task" || hasTitleOverride) {return null;}
  const event = item?.event || {};
  const deferredTask = getDeferredCalendarEventChecklistTitle(event.taskId);
  return {
    checklistTitleEnabled: event.checklistTitleEnabled,
    notes: deferredTask ? getTaskNotesForRepeatOccurrence(deferredTask, event) : event.notes || "",
    title: event.originalTaskTitle || fallbackTitle
  };
}

function appendEventTitleFallback(title, fallbackTitle, checklistTitleTask) {
  if (checklistTitleTask) {
    renderTaskChecklistTitle(title, checklistTitleTask, fallbackTitle);
    return;
  }
  title.textContent = fallbackTitle;
}

function appendEventTitleActions(title, meetingUrl, calendarUrl) {
  const actionLinks = buildTaskTitleActionLinks({ meetingUrl, calendarUrl });
  if (actionLinks) {title.appendChild(actionLinks);}
}

export function buildEventTitle(item) {
  const { calendarUrl, fallbackTitle, meetingUrl } = getEventTitleMeta(item);
  const source = item?.event?.source || "task";
  const { hasNotes, hasModifiedTimeMap, hasTitleOverride } = getTaskTitleIndicatorState(item?.event, source);
  const checklistTitleTask = getChecklistTitleTask(item, source, hasTitleOverride, fallbackTitle);
  const hasChecklistTitle = shouldShowTaskChecklistTitle(checklistTitleTask);
  const title = document.createElement("div");
  const hasActionLinks = Boolean(calendarUrl || meetingUrl);
  title.className = hasActionLinks
    ? "calendar-event-title calendar-event-title--with-actions"
    : "calendar-event-title";
  title.setAttribute("data-test-skedpal", "calendar-event-title");
  if (shouldBuildCalendarTitleMain({ hasActionLinks, hasModifiedTimeMap, hasNotes, hasTitleOverride, hasChecklistTitle, source })) {
    title.appendChild(buildCalendarTitleMain({
      fallbackTitle,
      hasActionLinks,
      hasModifiedTimeMap,
      hasNotes,
      hasTitleOverride,
      originalTaskTitle: item?.event?.originalTaskTitle || "",
      titleOverride: item?.event?.titleOverride || "",
      source,
      checklistTitleTask
    }));
    appendEventTitleActions(title, meetingUrl, calendarUrl);
    return title;
  }
  appendEventTitleFallback(title, fallbackTitle, checklistTitleTask);
  appendTaskTitleIndicators(title, {
    hasModifiedTimeMap,
    hasNotes,
    hasTitleOverride,
    originalTaskTitle: item?.event?.originalTaskTitle || "",
    titleOverride: item?.event?.titleOverride || ""
  });
  return title;
}

export function syncCalendarEventChecklistTitle(block, task = {}) {
  if (
    !block ||
    block.dataset?.eventTaskId !== task.id ||
    block.dataset?.eventTitleOverride ||
    !block.dataset?.eventStart
  ) {return false;}
  const occurrenceStart = new Date(block.dataset.eventStart);
  if (Number.isNaN(occurrenceStart.getTime())) {return false;}
  const title = block.querySelector?.(
    '[data-test-skedpal="calendar-event-title-link-text"], [data-test-skedpal="calendar-event-title-text"], [data-test-skedpal="calendar-event-title"]'
  );
  if (!title) {return false;}
  const titleTask = getDeferredCalendarEventChecklistTitle(task.id) || task;
  const occurrenceTask = { ...task, notes: getTaskNotesForRepeatOccurrence(titleTask, {
    start: occurrenceStart,
    occurrenceId: block.dataset.eventOccurrenceId
  }) };
  renderTaskChecklistTitle(title, occurrenceTask);
  block.setAttribute("data-skedpal-tooltip", getTaskChecklistTitleText(occurrenceTask));
  return true;
}

export function buildCalendarEventStatusWrap({
  showFutureStartIndicator = false,
  track = null
} = {}) {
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
