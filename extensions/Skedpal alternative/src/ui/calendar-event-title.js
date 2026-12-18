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
import { buildCalendarEventAriaLabel } from "./calendar-event-accessibility.js";
import { getTaskLinkItems, getTaskLinkLabel, normalizeTaskLinkHref } from "./tasks/task-links.js";
import { getEnabledTaskLinkGroup, markTaskLinkGroup } from "./tasks/task-link-opening.js";
import { hasTaskTimeMapOverride } from "./tasks/task-timemap-overrides-state.js";
import {
  buildTaskChecklistIndicator,
  getCalendarTaskChecklistTitleText,
  getTaskChecklistTitleProgress,
  hasTaskNonChecklistNotes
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
  const { event } = item;
  const { displayTitle, embeddedUrl } = parseExternalEventTitle(event.title || "");
  const source = event.source || "task";
  const { calendarUrl, meetingUrl } = source === "external"
    ? resolveExternalEventLinks(event, embeddedUrl)
    : { calendarUrl: event.link, meetingUrl: "" };
  let links = [];
  if (source === "task") {
    links = getTaskLinkItems(event);
  } else if (calendarUrl) {
    links = [{ url: calendarUrl }];
  }
  const fallbackTitle = displayTitle || meetingUrl || links[0]?.url || "(No title)";
  return { fallbackTitle, links, meetingUrl, source };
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

function renderCalendarTitleText(container, text, checklistProgress) {
  const title = String(text || "").trim() || "Untitled task";
  if (!checklistProgress) {
    container.textContent = title;
    return;
  }
  const checklist = buildTaskChecklistIndicator(checklistProgress, { calendar: true });
  const label = document.createElement("span");
  label.setAttribute("data-test-skedpal", "calendar-event-checklist-title-text");
  label.textContent = title;
  container.replaceChildren(label, checklist);
  if (checklistProgress.nextItem) {
    const nextItem = document.createElement("span");
    nextItem.className = "calendar-event-checklist-next";
    nextItem.setAttribute("data-test-skedpal", "calendar-event-checklist-next");
    nextItem.textContent = `\u00a0-\u00a0${checklistProgress.nextItem}`;
    container.appendChild(nextItem);
  }
}

function buildCalendarTitleText(text, { hasActionLinks, checklistProgress }) {
  const titleTextNode = document.createElement("span");
  renderCalendarTitleText(titleTextNode, text, checklistProgress);
  titleTextNode.className = hasActionLinks
    ? "calendar-event-title-link-text"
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
  source,
  checklistProgress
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
  titleMain.appendChild(buildCalendarTitleText(fallbackTitle, { hasActionLinks, checklistProgress }));
  appendTaskTitleIndicators(titleMain, {
    hasModifiedTimeMap,
    hasNotes,
    hasTitleOverride
  });
  return titleMain;
}

function buildCalendarTitleLink(href, label = "") {
  const titleLink = document.createElement("a");
  titleLink.className = "calendar-event-title-link calendar-event-action-link inline-flex items-center shrink-0";
  titleLink.href = href;
  titleLink.target = "_blank";
  titleLink.rel = "noopener noreferrer";
  titleLink.setAttribute("aria-label", `Open ${label || "link"} in new tab`);
  titleLink.setAttribute("data-skedpal-tooltip", label ? `Open ${label} in new tab` : "Open in new tab");
  titleLink.setAttribute("data-test-skedpal", "calendar-event-title-link");
  titleLink.appendChild(buildOpenInNewTabIcon("calendar-event-title-link-icon"));
  return titleLink;
}

function buildCalendarTitleActions({ links, meetingUrl, source }, linkGroup) {
  const actions = document.createElement("span");
  actions.className = "calendar-event-title-actions";
  actions.setAttribute("data-test-skedpal", "calendar-event-title-actions");
  if (meetingUrl) {
    actions.appendChild(buildVideoMeetingLink(meetingUrl));
  }
  if (linkGroup.length) {
    const link = buildCalendarTitleLink(linkGroup[0]);
    markTaskLinkGroup(link, linkGroup);
    actions.appendChild(link);
    return actions;
  }
  for (const link of links) {
    const label = getTaskLinkLabel(link, links.length > 1 ? link.url : "");
    const href = source === "task" ? normalizeTaskLinkHref(link.url) : link.url;
    actions.appendChild(buildCalendarTitleLink(href, label));
  }
  if (source === "external" && !meetingUrl && !links.length) {
    const placeholder = document.createElement("span");
    placeholder.className = "calendar-event-action-link invisible";
    placeholder.setAttribute("aria-hidden", "true");
    placeholder.setAttribute("data-test-skedpal", "calendar-event-title-link-placeholder");
    actions.appendChild(placeholder);
  }
  return actions;
}

function shouldBuildCalendarTitleMain({ hasActionLinks, hasModifiedTimeMap, hasNotes, hasTitleOverride, checklistProgress, source }) {
  return Boolean(hasActionLinks || hasModifiedTimeMap || hasNotes || hasTitleOverride || checklistProgress || source === "external");
}

function getTaskTitlePresentation(event, source) {
  return {
    hasNotes: source !== "external" && hasTaskNonChecklistNotes(event?.notes),
    hasModifiedTimeMap: shouldShowModifiedTimeMapIndicator(event, source),
    hasTitleOverride: shouldShowTitleOverrideIndicator(event, source),
    linkGroup: source === "task" && !event?.deleted ? getEnabledTaskLinkGroup(event) : []
  };
}

function getChecklistTitleTask(item, source, hasTitleOverride, fallbackTitle) {
  if (source !== "task" || hasTitleOverride) {return null;}
  const event = item?.event || {};
  const deferredTask = getDeferredCalendarEventChecklistTitle(event.taskId);
  const notes = event.checklistNotes ?? event.notes ?? "";
  return {
    checklistTitleEnabled: event.checklistTitleEnabled,
    notes: deferredTask ? getTaskNotesForRepeatOccurrence(deferredTask, event) : notes,
    title: event.originalTaskTitle || fallbackTitle
  };
}

function shouldReserveCalendarLinkSlot(event, source) {
  return source === "external" && !event.allDay && !event.collapsed;
}

export function buildEventTitle(item) {
  const titleMeta = getEventTitleMeta(item);
  const { fallbackTitle, links, meetingUrl, source } = titleMeta;
  const { hasNotes, hasModifiedTimeMap, hasTitleOverride, linkGroup } = getTaskTitlePresentation(item?.event, source);
  const checklistTitleTask = getChecklistTitleTask(item, source, hasTitleOverride, fallbackTitle);
  const checklistProgress = getTaskChecklistTitleProgress(checklistTitleTask);
  const titleText = checklistTitleTask?.title || fallbackTitle;
  const title = document.createElement("div");
  const hasActionLinks = Boolean(meetingUrl || links.length);
  const usesActionLayout = hasActionLinks || shouldReserveCalendarLinkSlot(item.event, source);
  title.className = usesActionLayout
    ? "calendar-event-title calendar-event-title--with-actions"
    : "calendar-event-title";
  title.setAttribute("data-test-skedpal", "calendar-event-title");
  if (shouldBuildCalendarTitleMain({ hasActionLinks, hasModifiedTimeMap, hasNotes, hasTitleOverride, checklistProgress, source })) {
    title.appendChild(buildCalendarTitleMain({
      fallbackTitle: titleText,
      hasActionLinks,
      hasModifiedTimeMap,
      hasNotes,
      hasTitleOverride,
      source,
      checklistProgress
    }));
    if (usesActionLayout) {
      const actions = buildCalendarTitleActions(titleMeta, linkGroup);
      actions.inert = Boolean(item.event.deleted);
      title.appendChild(actions);
    }
    return title;
  }
  title.textContent = titleText;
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
    '[data-test-skedpal="calendar-event-title-link-text"], [data-test-skedpal="calendar-event-title-text"]'
  ) || block.querySelector?.('[data-test-skedpal="calendar-event-title"]');
  if (!title) {return false;}
  const titleTask = getDeferredCalendarEventChecklistTitle(task.id) || task;
  const occurrenceTask = { ...task, notes: getTaskNotesForRepeatOccurrence(titleTask, {
    start: occurrenceStart,
    occurrenceId: block.dataset.eventOccurrenceId,
    timeMapId: block.dataset.eventTimeMapId
  }) };
  renderCalendarTitleText(title, task.title, getTaskChecklistTitleProgress(occurrenceTask));
  const description = getCalendarTaskChecklistTitleText(occurrenceTask);
  block.setAttribute("data-skedpal-tooltip", description);
  if (block.dataset.eventEnd) {
    block.setAttribute("aria-label", buildCalendarEventAriaLabel({
      title: description,
      start: occurrenceStart,
      end: new Date(block.dataset.eventEnd)
    }, block.dataset.eventAllDay === "true"));
  }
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
