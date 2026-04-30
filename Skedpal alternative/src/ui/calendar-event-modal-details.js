import { TASK_REPEAT_NONE } from "../constants.js";
import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";
import { findVideoMeetingUrl, parseExternalEventTitle } from "./calendar-external-title.js";
import { resolveCalendarEventRootParentTask } from "./calendar-event-modal-models.js";
import { buildRepeatSummary } from "./repeat-summary.js";
import { state } from "./state/page-state.js";
import { CALENDAR_MODAL_LINK_LABEL_MAX_LENGTH, THREE, TWO } from "./constants.js";
import { getPriorityLabel } from "./tasks/task-priority-dropdown.js";
import { extractTaskNotesPlainText, hasTaskNotesContent } from "./tasks/task-notes.js";

let detailZoomButtons = [];
let detailZoomHandler = null;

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

function getTaskNotesLabel(task) {
  const notesValue = task?.notes || "";
  if (!hasTaskNotesContent(notesValue)) {return "";}
  return extractTaskNotesPlainText(notesValue);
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
  node.textContent = getCompactLinkLabel(row.value);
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
  const value = document.createElement("span");
  value.className = "calendar-event-modal__detail-value";
  return value;
}

function buildTaskDetailRows(task, eventMeta) {
  const rows = [];
  const rootParentTask = resolveCalendarEventRootParentTask(task, state.tasksCache);
  pushDetailRow(rows, "Parent task", getTaskTitleLabel(rootParentTask), {
    zoomType: "task",
    taskId: rootParentTask?.id || ""
  });
  pushDetailRow(rows, "TimeMap", getTimeMapLabel(eventMeta?.timeMapId), {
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
  pushDetailRow(rows, "Deadline", getTaskDateLabel(task.deadline));
  pushDetailRow(rows, "Start from", getTaskDateLabel(task.startFrom));
  pushDetailRow(rows, "Repeat schedule", getTaskRepeatScheduleLabel(task));
  pushDetailRow(rows, "Track", getTaskTrackLabel(task));
  pushDetailRow(rows, "Notes", getTaskNotesLabel(task), {
    multiline: true
  });
  pushDetailRow(rows, "Priority", task.priority ? getPriorityLabel(task.priority) : "", {
    priorityValue: Number(task.priority) || 0
  });
  pushDetailRow(rows, "Link", task.link || "", { isLink: true });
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

function buildExternalDetailRows(event) {
  const rows = [];
  const { embeddedUrl } = parseExternalEventTitle(event?.title || "");
  const meetingLink = findVideoMeetingUrl(event?.description || "", embeddedUrl);
  const calendarLink = typeof event?.link === "string" ? event.link.trim() : "";
  const guests = (Array.isArray(event?.attendees) ? event.attendees : [])
    .map((attendee) => attendee?.email || "")
    .filter(Boolean)
    .join(", ");
  const hasDistinctLinks =
    meetingLink &&
    calendarLink &&
    normalizeComparableUrl(meetingLink) !== normalizeComparableUrl(calendarLink);
  pushDetailRow(rows, "Calendar", event.calendarId || "");
  pushDetailRow(rows, "Guests", guests);
  if (hasDistinctLinks) {
    pushDetailRow(rows, "Meeting", meetingLink, { isLink: true });
    pushDetailRow(rows, "Calendar Link", calendarLink, { isLink: true });
  } else {
    pushDetailRow(rows, "Link", meetingLink || calendarLink, { isLink: true });
  }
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

function clearDetailZoomListeners() {
  detailZoomButtons.forEach((button) => {
    button.removeEventListener("click", handleDetailZoomClick);
  });
  detailZoomButtons = [];
  detailZoomHandler = null;
}

export function cleanupCalendarEventModalDetails() {
  clearDetailZoomListeners();
}

export function renderTaskDetailRows(task, eventMeta, container, onZoom) {
  if (!container) {return;}
  clearDetailZoomListeners();
  detailZoomHandler = onZoom;
  container.innerHTML = "";
  buildTaskDetailRows(task, eventMeta).forEach((row, index) => {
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
    const value = buildDetailValueNode(row);
    if (row.isLink) {
      applyLinkValueAttributes(value, row, index);
    } else {
      value.textContent = row.value;
      value.setAttribute("data-test-skedpal", `calendar-event-modal-detail-value-${index}`);
      if (row.multiline) {
        value.classList.add("calendar-event-modal__detail-value--multiline");
      }
    }
    if (row.priorityValue) {
      value.classList.add("priority-text");
      value.dataset.priority = String(row.priorityValue);
    }
    if (row.textColor) {
      value.style.color = row.textColor;
    }
    wrap.appendChild(label);
    wrap.appendChild(value);
    container.appendChild(wrap);
  });
}

export function renderExternalDetailRows(event, container) {
  if (!container) {return;}
  clearDetailZoomListeners();
  container.innerHTML = "";
  buildExternalDetailRows(event).forEach((row, index) => {
    const wrap = document.createElement("div");
    wrap.className = "calendar-event-modal__detail-row";
    wrap.setAttribute("data-test-skedpal", "calendar-event-modal-detail-row");
    const label = document.createElement("span");
    label.className = "calendar-event-modal__detail-label";
    label.textContent = row.label;
    label.setAttribute("data-test-skedpal", "calendar-event-modal-detail-label");
    let value = null;
    if (row.isLink) {
      value = document.createElement("a");
      value.className = "calendar-event-modal__detail-value calendar-event-modal__detail-link";
    } else {
      value = document.createElement("span");
      value.className = "calendar-event-modal__detail-value";
    }
    if (row.isLink) {
      applyLinkValueAttributes(value, row, index);
    } else {
      value.textContent = row.value || "";
      value.setAttribute("data-test-skedpal", `calendar-event-modal-detail-value-${index}`);
    }
    wrap.appendChild(label);
    wrap.appendChild(value);
    container.appendChild(wrap);
  });
}
