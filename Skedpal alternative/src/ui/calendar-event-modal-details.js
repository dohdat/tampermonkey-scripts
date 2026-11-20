import { findVideoMeetingUrl, parseExternalEventTitle } from "./calendar-external-title.js";
import { buildTaskModifiedTimeMapIndicator } from "./calendar-event-icons.js";
import { buildTaskDetailRows } from "./calendar-event-modal-task-rows.js";
import { calendarIconSvg, CALENDAR_EVENT_DETAIL_ACTION_CLEAR_DATE, CALENDAR_MODAL_LINK_LABEL_MAX_LENGTH, closeIconSvg, noteIconSvg, subtaskIconSvg, THREE, TWO } from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { previewTaskNotesDraft, updateTaskNotesDraft } from "./tasks/task-detail-updates.js";
import { buildTaskNotesActions, buildTaskNotesEditorHolder } from "./tasks/task-card-details.js";
import { mountTaskNotesEditorJs } from "./tasks/task-notes-editorjs.js";
import { extractTaskNotesPlainText, renderTaskNotesHtml } from "./tasks/task-notes.js";
import { getTaskLinkLabel } from "./tasks/task-links.js";
import { setTaskNotesForRepeatOccurrence } from "./tasks/task-repeat-checklist.js";
import { syncCalendarEventModalChecklistCompletion } from "./calendar-event-modal-checklist-completion.js";
import { updateCalendarEventModalChecklistTitle } from "./calendar-event-modal-checklist-title.js";
import { addCalendarNotesFocusButton } from "./calendar-event-modal-notes-focus.js";
import { deferCalendarEventChecklistTitle, getDeferredCalendarEventChecklistTitle } from "./calendar-event-modal-state.js";

let detailZoomButtons = [], detailZoomHandler = null, detailActionButtons = [], detailActionHandler = null;
let detailDateClearButtons = [], detailDateClearHandler = null, detailNotesEditorCleanups = [];
const CALENDAR_EVENT_NOTES_SCROLL_CONTROL_CLASSES = Object.freeze(["ce-toolbar__plus", "ce-toolbar__settings-btn", "ce-popover", "ce-conversion-toolbar", "ce-settings"]);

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

function buildCalendarEventNotesEditorHolder(task) {
  const holder = buildTaskNotesEditorHolder({ notesEmpty: !task?.notes });
  holder.classList?.add("calendar-event-modal__notes-editor");
  return holder;
}

function getParentNode(node) { return node?.parentElement || node?.parentNode || null; }

function nodeHasClass(node, className) {
  return Boolean(node?.classList?.contains?.(className) || node?.className?.split?.(" ").includes(className));
}

function isCalendarEventModalBodyNode(node) {
  return Boolean(
    nodeHasClass(node, "calendar-event-modal__body") ||
    node?.attributes?.["data-test-skedpal"] === "calendar-event-modal-body" ||
    node?.dataset?.testSkedpal === "calendar-event-modal-body"
  );
}

function findCalendarEventModalBody(node) {
  let current = node;
  while (current) {
    if (isCalendarEventModalBodyNode(current)) {return current;}
    current = getParentNode(current);
  }
  return null;
}

function isCalendarEventNotesScrollControlTarget(target) {
  let current = target;
  while (current) {
    for (const className of CALENDAR_EVENT_NOTES_SCROLL_CONTROL_CLASSES) {
      if (nodeHasClass(current, className)) {return true;}
    }
    current = getParentNode(current);
  }
  return false;
}

function requestCalendarEventNotesScrollFrame(callback) {
  const schedule = globalThis.requestAnimationFrame || ((handler) => setTimeout(handler, 0));
  return schedule(callback);
}

function cancelCalendarEventNotesScrollFrame(frameId) {
  if (frameId === null) {return;}
  const cancel = globalThis.cancelAnimationFrame || clearTimeout;
  cancel(frameId);
}

function setupCalendarEventNotesScrollPreservation(value) {
  if (!value?.addEventListener || !value?.removeEventListener) {return () => {};}
  let firstFrameId = null;
  let secondFrameId = null;

  function clearPendingScrollRestore() {
    cancelCalendarEventNotesScrollFrame(firstFrameId);
    cancelCalendarEventNotesScrollFrame(secondFrameId);
    firstFrameId = null;
    secondFrameId = null;
  }

  function restoreScroll(scrollContainer, scrollTop) { scrollContainer.scrollTop = scrollTop; }

  function queueScrollRestore(scrollContainer, scrollTop) {
    clearPendingScrollRestore();
    firstFrameId = requestCalendarEventNotesScrollFrame(function restoreCalendarEventNotesScrollFirstFrame() {
      firstFrameId = null;
      restoreScroll(scrollContainer, scrollTop);
      secondFrameId = requestCalendarEventNotesScrollFrame(function restoreCalendarEventNotesScrollSecondFrame() {
        secondFrameId = null;
        restoreScroll(scrollContainer, scrollTop);
      });
    });
  }

  function handleCalendarEventNotesControlPointer(event) {
    if (!isCalendarEventNotesScrollControlTarget(event?.target)) {return;}
    const scrollContainer = findCalendarEventModalBody(value);
    if (!scrollContainer) {return;}
    queueScrollRestore(scrollContainer, scrollContainer.scrollTop || 0);
  }

  value.addEventListener("pointerdown", handleCalendarEventNotesControlPointer, true);
  value.addEventListener("mousedown", handleCalendarEventNotesControlPointer, true);
  value.addEventListener("click", handleCalendarEventNotesControlPointer, true);

  return () => {
    clearPendingScrollRestore();
    value.removeEventListener("pointerdown", handleCalendarEventNotesControlPointer, true);
    value.removeEventListener("mousedown", handleCalendarEventNotesControlPointer, true);
    value.removeEventListener("click", handleCalendarEventNotesControlPointer, true);
  };
}

function clearNodeChildren(node) {
  if (!node) {return;}
  node.textContent = "";
  node.innerHTML = "";
  if (Array.isArray(node.children)) {
    node.children.length = 0;
  }
}

function mountCalendarEventNotesEditor({ task, value, occurrence }) {
  if (!task?.id || !value || value.dataset?.notesEditing === "true") {return null;}
  value.dataset.notesEditing = "true";
  value.classList?.add("calendar-event-modal__detail-value--notes-editor");
  clearNodeChildren(value);
  const holder = buildCalendarEventNotesEditorHolder(task);
  value.appendChild(holder);
  const cleanupScrollPreservation = setupCalendarEventNotesScrollPreservation(value);
  const editorActions = mountTaskNotesEditorJs({
    holder,
    task,
    initialHtml: renderTaskNotesHtml(task?.notes || ""),
    onNotesChange: (notes) => {
      deferCalendarEventChecklistTitle(task);
      Object.assign(task, setTaskNotesForRepeatOccurrence(task, notes, occurrence));
      previewTaskNotesDraft(task, task.notes, { deferTitleUpdates: Boolean(getDeferredCalendarEventChecklistTitle(task.id)) });
      syncCalendarEventModalChecklistCompletion(task);
    },
    onSave: async (notes) => {
      deferCalendarEventChecklistTitle(task);
      Object.assign(task, setTaskNotesForRepeatOccurrence(task, notes, occurrence));
      await updateTaskNotesDraft(task, task.notes, {
        shouldDeferTitleUpdates: () => Boolean(getDeferredCalendarEventChecklistTitle(task.id))
      });
      if (getDeferredCalendarEventChecklistTitle(task.id)) {syncCalendarEventModalChecklistCompletion(task);}
    },
    onChecklistTitleChange: (checked) => updateCalendarEventModalChecklistTitle(task, checked)
  });
  const { actions, cleanup: cleanupActions } = buildTaskNotesActions({
    task,
    editorActions
  });
  value.appendChild(actions);
  const cleanupNotesFocus = addCalendarNotesFocusButton(actions);
  const cleanup = () => {
    cleanupNotesFocus();
    cleanupScrollPreservation();
    cleanupActions();
    editorActions();
  };
  cleanup.flushPendingChanges = editorActions.flushPendingChanges;
  detailNotesEditorCleanups.push(cleanup);
  return cleanup;
}
function appendDetailDateValue(value, row, index) {
  if (!row.clearDateField) {
    value.textContent = row.value;
    value.setAttribute("data-test-skedpal", `calendar-event-modal-detail-value-${index}`);
    appendDetailInlineIndicators(value, row);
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

function appendDetailInlineIndicators(value, row) {
  if (!row.modifiedTimeMap) {return;}
  value.appendChild(buildTaskModifiedTimeMapIndicator());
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

function appendTaskDetailRow(container, row, index, context = {}) {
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
  } else if (row.notesEditor && context.task?.id) {
    value.setAttribute("data-test-skedpal", `calendar-event-modal-detail-value-${index}`);
    mountCalendarEventNotesEditor({ task: context.task, value, occurrence: context.eventMeta });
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
  event?.preventDefault?.();
  event?.stopPropagation?.();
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
  event?.preventDefault?.();
  event?.stopPropagation?.();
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

function clearDetailNotesEditors() {
  detailNotesEditorCleanups.forEach((cleanup) => cleanup());
  detailNotesEditorCleanups = [];
}

export function flushCalendarEventModalDetailNotes() {
  const flushes = detailNotesEditorCleanups
    .map((cleanup) => cleanup.flushPendingChanges)
    .filter(Boolean);
  if (!flushes.length) {return null;}
  return Promise.all(flushes.map((flush) => flush()));
}

export function cleanupCalendarEventModalDetails() {
  clearDetailZoomListeners();
  clearDetailActionListeners();
  clearDetailDateClearListeners();
  clearDetailNotesEditors();
}

export function renderTaskDetailRows(task, eventMeta, container, onZoom) {
  if (!container) {return;}
  clearDetailZoomListeners();
  clearDetailActionListeners();
  clearDetailDateClearListeners();
  clearDetailNotesEditors();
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
      sectionRows.forEach(({ row, index }) => appendTaskDetailRow(body, row, index, { task, eventMeta }));
    }
    container.appendChild(section);
  });
}

export function renderExternalDetailRows(event, container) {
  if (!container) {return;}
  clearDetailZoomListeners();
  clearDetailActionListeners();
  clearDetailDateClearListeners();
  clearDetailNotesEditors();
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
