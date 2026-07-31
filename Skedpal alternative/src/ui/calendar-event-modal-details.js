import { TASK_REPEAT_NONE } from "../constants.js";
import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";
import { findVideoMeetingUrl, parseExternalEventTitle } from "./calendar-external-title.js";
import { resolveCalendarEventRootParentTask } from "./calendar-event-modal-models.js";
import { createCalendarEventNotesCopyButton } from "./calendar-event-notes-copy.js";
import { buildRepeatSummary } from "./repeat-summary.js";
import { state } from "./state/page-state.js";
import {
  calendarIconSvg,
  CALENDAR_EVENT_DETAIL_ACTION_CLEAR_DATE,
  CALENDAR_EVENT_DETAIL_ACTION_TASK_BATCH,
  CALENDAR_EVENT_DETAIL_ACTION_TIMEMAP,
  CALENDAR_MODAL_LINK_LABEL_MAX_LENGTH,
  closeIconSvg,
  noteIconSvg,
  subtaskIconSvg,
  THREE,
  TWO
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { extractTaskNotesPlainText, hasTaskNotesContent } from "./tasks/task-notes.js";
import { getTaskLinkItems, getTaskLinkLabel } from "./tasks/task-links.js";

let detailZoomButtons = [];
let detailZoomHandler = null;
let detailActionButtons = [];
let detailActionHandler = null;
let detailDateClearButtons = [];
let detailDateClearHandler = null;
let detailCopyCleanups = [];

function getSectionLabel(sectionId) {
  const match = (state.settingsCache?.sections || []).find((section) => section.id === sectionId);
  return match?.name || "";
}

function getSubsectionLabel(sectionId, subsectionId) {
  if (!sectionId || !subsectionId) {return "";}
  const list = state.settingsCache?.subsections?.[sectionId] || [];
  const match = list.find((subsection) => subsection.id === subsectionId);
  return match?.name || "";
}

function getTimeMapLabel(timeMapId) {
  if (!timeMapId) {return "";}
  const timeMap = (state.tasksTimeMapsCache || []).find((map) => map.id === timeMapId);
  return timeMap?.name || "";
}

function getTimeMapColor(timeMapId) {
  if (!timeMapId) {return "";}
  const timeMap = (state.tasksTimeMapsCache || []).find((map) => map.id === timeMapId);
  return timeMap?.color || "";
}

function getTaskMinutesLabel(value) {
  return value ? `${value} min` : "";
}

function getTaskDurationLabel(task) {
  return getTaskMinutesLabel(task.durationMin);
}

function getTaskMinDurationLabel(task) {
  return getTaskMinutesLabel(task.minBlockMin);
}

function getTaskTitleLabel(task) {
  if (!task) {return "";}
  return task.title || "Untitled task";
}

function getTaskDateLabel(value) {
  return value ? new Date(value).toLocaleDateString() : "";
}

function getTaskRepeatScheduleLabel(task) {
  if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {return "";}
  return buildRepeatSummary(task.repeat, []);
}

function getTaskTrackLabel(task) {
  const streak = getRepeatStreak(task);
  if (!streak?.shouldDisplay) {return "";}
  const segments = [`Current ${streak.current}`, `Best ${Math.max(streak.best, streak.current)}`];
  if (streak.isLastChance) {
    segments.push("Last chance");
  } else if (streak.isAtRisk) {
    segments.push("At risk");
  } else if (streak.hasOpenCycle && streak.dueAt) {
    segments.push(`Due ${new Date(streak.dueAt).toLocaleDateString()}`);
  } else if (streak.best > 0 && streak.current === 0) {
    segments.push("Reset");
  }
  return segments.join(" | ");
}

function getTaskBatchLabel(task, eventMeta) {
  return String(
    task?.scheduleGroupName ||
    eventMeta?.scheduleGroupName ||
    task?.scheduleGroupId ||
    eventMeta?.scheduleGroupId ||
    ""
  ).trim();
}

function getTaskNotesLabel(task) {
  const notesValue = task?.notes || "";
  if (!hasTaskNotesContent(notesValue)) {return "";}
  return extractTaskNotesPlainText(notesValue);
}

function pushTaskLinkRows(rows, task) {
  const links = getTaskLinkItems(task, { includeInvalid: true });
  links.forEach((link, index) => {
    pushDetailRow(rows, index === 0 ? "Link" : `Link ${index + 1}`, link.url, {
      isLink: true,
      linkTitle: link.title
    });
  });
}

function pushDetailRow(rows, label, value, extra = {}) {
  if (!value) {return;}
  rows.push({ label, value, ...extra });
}

function truncateMiddle(value, maxLength = CALENDAR_MODAL_LINK_LABEL_MAX_LENGTH) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length <= maxLength) {return text;}
  const ellipsis = "...";
  if (maxLength <= ellipsis.length) {return text.slice(0, maxLength);}
  const visibleCount = Math.max(maxLength - ellipsis.length, 0);
  const startLength = Math.ceil((visibleCount * TWO) / THREE);
  const endLength = Math.max(visibleCount - startLength, 0);
  return `${text.slice(0, startLength)}${ellipsis}${text.slice(text.length - endLength)}`;
}

function getCompactLinkLabel(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {return "";}
  try {
    const url = new URL(text);
    const hostname = (url.hostname || "").replace(/^www\./i, "");
    const pathSegments = url.pathname
      .split("/")
      .filter(Boolean)
      .slice(0, TWO)
      .join("/");
    let compactValue = text;
    if (hostname) {
      compactValue = pathSegments ? `${hostname}/${pathSegments}` : hostname;
    }
    return truncateMiddle(compactValue);
  } catch {
    return truncateMiddle(text);
  }
}

function applyLinkValueAttributes(node, row, index) {
  if (!node || !row?.isLink) {return;}
  node.href = row.value;
  node.target = "_blank";
  node.rel = "noopener noreferrer";
  node.textContent = getTaskLinkLabel(row, getCompactLinkLabel(row.value));
  node.title = row.value;
  node.setAttribute("aria-label", `Open ${row.label.toLowerCase()}: ${row.value}`);
  node.setAttribute("data-test-skedpal", `calendar-event-modal-detail-value-${index}`);
}

function buildDetailValueNode(row) {
  if (row.isLink) {
    const value = document.createElement("a");
    value.className = "calendar-event-modal__detail-value calendar-event-modal__detail-link";
    return value;
  }
  if (row.zoomType) {
    const value = document.createElement("button");
    value.type = "button";
    value.className =
      "calendar-event-modal__detail-value calendar-event-modal__detail-link calendar-event-modal__detail-link--zoom";
    value.dataset.zoomType = row.zoomType;
    value.dataset.zoomTaskId = row.taskId || "";
    value.dataset.zoomSection = row.sectionId || "";
    value.dataset.zoomSubsection = row.subsectionId || "";
    value.addEventListener("click", handleDetailZoomClick);
    detailZoomButtons.push(value);
    return value;
  }
  if (row.actionType) {
    const value = document.createElement("button");
    value.type = "button";
    value.className =
      "calendar-event-modal__detail-value calendar-event-modal__detail-link calendar-event-modal__detail-link--zoom";
    value.dataset.detailActionType = row.actionType;
    value.dataset.timeMapId = row.timeMapId || "";
    value.dataset.scheduleGroupId = row.scheduleGroupId || "";
    value.title = row.title || "";
    value.addEventListener("click", handleDetailActionClick);
    detailActionButtons.push(value);
    return value;
  }
  const value = document.createElement("span");
  value.className = "calendar-event-modal__detail-value";
  return value;
}

function buildDetailDateClearButton(row) {
  const testSuffix = row.clearDateField === "startFrom" ? "start-from" : "deadline";
  const button = buildIconButton({
    label: row.clearDateLabel || `Clear ${row.label.toLowerCase()}`,
    iconSvg: closeIconSvg,
    className: "calendar-event-modal__detail-clear-btn",
    testId: `calendar-event-modal-clear-${testSuffix}`,
    iconTestId: `calendar-event-modal-clear-${testSuffix}-icon`,
    labelTestId: `calendar-event-modal-clear-${testSuffix}-label`,
    dataset: {
      detailDateClearField: row.clearDateField,
      detailDateClearTaskId: row.taskId || ""
    }
  });
  button.addEventListener("click", handleDetailDateClearClick);
  detailDateClearButtons.push(button);
  return button;
}

function appendDetailDateValue(value, row, index) {
  if (!row.clearDateField) {
    value.textContent = row.value;
    value.setAttribute("data-test-skedpal", `calendar-event-modal-detail-value-${index}`);
    return;
  }
  value.classList.add("calendar-event-modal__detail-date-value");
  value.setAttribute("data-test-skedpal", `calendar-event-modal-detail-value-${index}`);
  const text = document.createElement("span");
  text.className = "calendar-event-modal__detail-date-text";
  text.textContent = row.value;
  text.setAttribute("data-test-skedpal", `calendar-event-modal-detail-date-text-${index}`);
  value.appendChild(text);
  value.appendChild(buildDetailDateClearButton(row));
}

const TASK_DETAIL_SECTION_ICON_BY_TITLE = Object.freeze({
  Hierarchy: subtaskIconSvg,
  Constraints: calendarIconSvg,
  Details: noteIconSvg,
  Calendar: calendarIconSvg
});

function createTaskDetailSection(title, testId) {
  const section = document.createElement("section");
  section.className = "task-modal__section calendar-event-modal__detail-section";
  section.dataset.collapsed = "false";
  section.setAttribute("data-collapsed", "false");
  section.setAttribute("data-test-skedpal", testId);

  const header = document.createElement("div");
  header.className = "task-modal__section-header calendar-event-modal__detail-section-header";
  header.setAttribute("data-test-skedpal", `${testId}-header`);

  const icon = document.createElement("div");
  icon.className = "task-modal__section-icon calendar-event-modal__detail-section-icon";
  icon.innerHTML = TASK_DETAIL_SECTION_ICON_BY_TITLE[title] || noteIconSvg;
  icon.setAttribute("data-test-skedpal", `${testId}-icon`);

  const text = document.createElement("div");
  text.className = "task-modal__section-text";
  text.setAttribute("data-test-skedpal", `${testId}-text`);

  const heading = document.createElement("h4");
  heading.className = "task-modal__section-title calendar-event-modal__detail-section-title";
  heading.textContent = title;
  heading.setAttribute("data-test-skedpal", `${testId}-title`);
  text.appendChild(heading);
  header.appendChild(icon);
  header.appendChild(text);

  const body = document.createElement("div");
  body.className = "task-modal__section-content calendar-event-modal__detail-section-body";
  body.setAttribute("data-test-skedpal", `${testId}-body`);

  section.appendChild(header);
  section.appendChild(body);
  return { section, body };
}

function createExternalDetailSection(testId) {
  const section = document.createElement("section");
  section.className =
    "task-modal__section calendar-event-modal__detail-section calendar-event-modal__detail-section--external";
  section.dataset.collapsed = "false";
  section.setAttribute("data-collapsed", "false");
  section.setAttribute("data-test-skedpal", testId);

  const body = document.createElement("div");
  body.className = "task-modal__section-content calendar-event-modal__detail-section-body";
  body.setAttribute("data-test-skedpal", `${testId}-body`);

  section.appendChild(body);
  return { section, body };
}

function appendTaskDetailRow(container, row, index) {
  const wrap = document.createElement("div");
  wrap.className = "calendar-event-modal__detail-row";
  wrap.setAttribute("data-test-skedpal", "calendar-event-modal-detail-row");
  const label = document.createElement("span");
  label.className = "calendar-event-modal__detail-label";
  label.textContent = row.label;
  label.setAttribute("data-test-skedpal", "calendar-event-modal-detail-label");
  if (row.multiline) {
    label.classList.add("calendar-event-modal__detail-label--multiline");
  }
  if (row.copyText) {
    label.classList.add("calendar-event-modal__detail-label--actionable");
    const { button, cleanup } = createCalendarEventNotesCopyButton(row.copyText);
    label.appendChild(button);
    detailCopyCleanups.push(cleanup);
  }
  const value = buildDetailValueNode(row);
  if (row.isLink) {
    applyLinkValueAttributes(value, row, index);
  } else {
    appendDetailDateValue(value, row, index);
    if (row.multiline) {
      value.classList.add("calendar-event-modal__detail-value--multiline");
    }
  }
  if (row.textColor) {
    value.style.color = row.textColor;
  }
  wrap.appendChild(label);
  wrap.appendChild(value);
  container.appendChild(wrap);
}

function appendHierarchyBreadcrumb(container, rows) {
  const breadcrumb = document.createElement("div");
  breadcrumb.className = "calendar-event-modal__hierarchy-breadcrumb";
  breadcrumb.setAttribute("data-test-skedpal", "calendar-event-modal-hierarchy-breadcrumb");

  rows.forEach(({ row }, itemIndex) => {
    if (breadcrumb.children.length) {
      const separator = document.createElement("span");
      separator.className = "calendar-event-modal__hierarchy-separator";
      separator.textContent = ">";
      separator.setAttribute("data-test-skedpal", "calendar-event-modal-hierarchy-separator");
      breadcrumb.appendChild(separator);
    }
    const value = buildDetailValueNode(row);
    value.textContent = row.value;
    value.setAttribute("data-test-skedpal", `calendar-event-modal-hierarchy-item-${itemIndex}`);
    value.dataset.hierarchyLabel = row.label || "";
    breadcrumb.appendChild(value);
  });

  container.appendChild(breadcrumb);
}

function clearDetailContainer(container) {
  container.innerHTML = "";
  if (Array.isArray(container.children)) {
    container.children.length = 0;
  }
}

function buildTaskDetailRows(task, eventMeta) {
  const rows = [];
  const rootParentTask = resolveCalendarEventRootParentTask(task, state.tasksCache);
  pushDetailRow(rows, "Parent task", getTaskTitleLabel(rootParentTask), {
    zoomType: "task",
    taskId: rootParentTask?.id || ""
  });
  pushDetailRow(rows, "TimeMap", getTimeMapLabel(eventMeta?.timeMapId), {
    actionType: CALENDAR_EVENT_DETAIL_ACTION_TIMEMAP,
    timeMapId: eventMeta?.timeMapId || "",
    title: "Edit TimeMap",
    textColor: getTimeMapColor(eventMeta?.timeMapId)
  });
  pushDetailRow(rows, "Section", getSectionLabel(task.section), {
    zoomType: "section",
    sectionId: task.section || "",
    subsectionId: ""
  });
  pushDetailRow(rows, "Subsection", getSubsectionLabel(task.section, task.subsection), {
    zoomType: "subsection",
    sectionId: task.section || "",
    subsectionId: task.subsection || ""
  });
  pushDetailRow(rows, "Duration", getTaskDurationLabel(task));
  pushDetailRow(rows, "Min duration", getTaskMinDurationLabel(task));
  pushDetailRow(rows, "Task batch", getTaskBatchLabel(task, eventMeta), {
    actionType: CALENDAR_EVENT_DETAIL_ACTION_TASK_BATCH,
    scheduleGroupId: task?.scheduleGroupId || eventMeta?.scheduleGroupId || "",
    title: "Open Task Batches report"
  });
  pushDetailRow(rows, "Deadline", getTaskDateLabel(task.deadline), {
    clearDateField: "deadline",
    clearDateLabel: "Clear due date",
    taskId: task?.id || ""
  });
  pushDetailRow(rows, "Start from", getTaskDateLabel(task.startFrom), {
    clearDateField: "startFrom",
    clearDateLabel: "Clear start from",
    taskId: task?.id || ""
  });
  pushDetailRow(rows, "Repeat schedule", getTaskRepeatScheduleLabel(task));
  pushDetailRow(rows, "Track", getTaskTrackLabel(task));
  pushTaskLinkRows(rows, task);
  const notesLabel = getTaskNotesLabel(task);
  pushDetailRow(rows, "Notes", notesLabel, { multiline: true, copyText: notesLabel });
  return rows;
}

function normalizeComparableUrl(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {return "";}
  try {
    const url = new URL(text);
    url.hash = "";
    return url.toString();
  } catch {
    return text;
  }
}

function pushExternalLinkRows(rows, meetingLink, calendarLink) {
  const hasDistinctLinks =
    meetingLink &&
    calendarLink &&
    normalizeComparableUrl(meetingLink) !== normalizeComparableUrl(calendarLink);
  if (hasDistinctLinks) {
    pushDetailRow(rows, "Meeting", meetingLink, { isLink: true });
    pushDetailRow(rows, "Calendar Link", calendarLink, { isLink: true });
    return;
  }
  pushDetailRow(rows, "Link", meetingLink || calendarLink, { isLink: true });
}

function buildExternalDetailRows(event) {
  const rows = [];
  const { embeddedUrl } = parseExternalEventTitle(event?.title || "");
  const meetingLink = findVideoMeetingUrl(event?.description || "", embeddedUrl);
  const calendarLink = typeof event?.link === "string" ? event.link.trim() : "";
  const description = extractTaskNotesPlainText(event?.description || "");
  const guests = (Array.isArray(event?.attendees) ? event.attendees : [])
    .map((attendee) => attendee?.email || "")
    .filter(Boolean)
    .join(", ");
  pushDetailRow(rows, "Calendar", event.calendarId || "");
  pushDetailRow(rows, "Guests", guests);
  pushExternalLinkRows(rows, meetingLink, calendarLink);
  pushDetailRow(rows, "Description", description, { multiline: true });
  return rows;
}

function handleDetailZoomClick(event) {
  const target = event?.currentTarget || null;
  if (!target?.dataset) {return;}
  const zoomType = target.dataset.zoomType || "";
  if (!zoomType || typeof detailZoomHandler !== "function") {return;}
  const payload = {
    type: zoomType,
    sectionId: target.dataset.zoomSection || "",
    subsectionId: target.dataset.zoomSubsection || ""
  };
  if (target.dataset.zoomTaskId) {
    payload.taskId = target.dataset.zoomTaskId;
  }
  detailZoomHandler(payload);
}

function handleDetailActionClick(event) {
  const target = event?.currentTarget || null;
  if (!target?.dataset || typeof detailActionHandler !== "function") {return null;}
  const actionType = target.dataset.detailActionType || "";
  if (!actionType) {return null;}
  const payload = {
    type: actionType,
    timeMapId: target.dataset.timeMapId || ""
  };
  if (target.dataset.scheduleGroupId) {
    payload.scheduleGroupId = target.dataset.scheduleGroupId;
  }
  return detailActionHandler(payload);
}

function handleDetailDateClearClick(event) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
  const target = event?.currentTarget || null;
  if (!target?.dataset || typeof detailDateClearHandler !== "function") {return null;}
  const field = target.dataset.detailDateClearField || "";
  if (!field) {return null;}
  return detailDateClearHandler({
    type: CALENDAR_EVENT_DETAIL_ACTION_CLEAR_DATE,
    field,
    taskId: target.dataset.detailDateClearTaskId || ""
  });
}

function clearDetailZoomListeners() {
  detailZoomButtons.forEach((button) => {
    button.removeEventListener("click", handleDetailZoomClick);
  });
  detailZoomButtons = [];
  detailZoomHandler = null;
}

function clearDetailActionListeners() {
  detailActionButtons.forEach((button) => {
    button.removeEventListener("click", handleDetailActionClick);
  });
  detailActionButtons = [];
  detailActionHandler = null;
}

function clearDetailDateClearListeners() {
  detailDateClearButtons.forEach((button) => {
    button.removeEventListener("click", handleDetailDateClearClick);
  });
  detailDateClearButtons = [];
  detailDateClearHandler = null;
}

function clearDetailCopyListeners() {
  detailCopyCleanups.forEach((cleanup) => cleanup());
  detailCopyCleanups = [];
}

export function cleanupCalendarEventModalDetails() {
  clearDetailZoomListeners();
  clearDetailActionListeners();
  clearDetailDateClearListeners();
  clearDetailCopyListeners();
}

export function renderTaskDetailRows(task, eventMeta, container, onZoom) {
  if (!container) {return;}
  clearDetailZoomListeners();
  clearDetailActionListeners();
  clearDetailDateClearListeners();
  clearDetailCopyListeners();
  detailZoomHandler = onZoom;
  detailActionHandler = onZoom;
  detailDateClearHandler = onZoom;
  clearDetailContainer(container);
  container.classList?.add("calendar-event-modal__details--task");
  container.classList?.remove("calendar-event-modal__details--external");
  const rows = buildTaskDetailRows(task, eventMeta).map((row, index) => ({ row, index }));
  const sections = [
    {
      title: "Hierarchy",
      testId: "calendar-event-modal-hierarchy-section",
      labels: new Set(["Parent task", "Section", "Subsection"]),
      render: appendHierarchyBreadcrumb
    },
    {
      title: "Constraints",
      testId: "calendar-event-modal-constraints-section",
      labels: new Set(["Duration", "Min duration", "Task batch", "Deadline", "Start from", "TimeMap", "Repeat schedule", "Track"])
    },
    {
      title: "Details",
      testId: "calendar-event-modal-extra-section",
      labels: new Set(["Link", "Notes"]),
      labelPrefixes: ["Link "]
    }
  ];

  sections.forEach((sectionConfig) => {
    const sectionRows = rows.filter(({ row }) =>
      sectionConfig.labels.has(row.label) ||
      (sectionConfig.labelPrefixes || []).some((prefix) => row.label.startsWith(prefix))
    );
    if (!sectionRows.length) {return;}
    const { section, body } = createTaskDetailSection(sectionConfig.title, sectionConfig.testId);
    if (typeof sectionConfig.render === "function") {
      sectionConfig.render(body, sectionRows);
    } else {
      sectionRows.forEach(({ row, index }) => appendTaskDetailRow(body, row, index));
    }
    container.appendChild(section);
  });
}

export function renderExternalDetailRows(event, container) {
  if (!container) {return;}
  clearDetailZoomListeners();
  clearDetailActionListeners();
  clearDetailDateClearListeners();
  clearDetailCopyListeners();
  clearDetailContainer(container);
  container.classList?.remove("calendar-event-modal__details--task");
  container.classList?.add("calendar-event-modal__details--external");
  const rows = buildExternalDetailRows(event);
  if (!rows.length) {return;}
  const { section, body } = createExternalDetailSection("calendar-event-modal-external-section");
  rows.forEach((row, index) => {
    appendTaskDetailRow(body, row, index);
  });
  container.appendChild(section);
}
