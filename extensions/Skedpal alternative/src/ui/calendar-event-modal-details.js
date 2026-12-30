import { buildExternalDetailRows } from "./calendar-event-modal-external-rows.js";
import { buildTaskModifiedTimeMapIndicator } from "./calendar-event-icons.js";
import { buildTaskDetailRows } from "./calendar-event-modal-task-rows.js";
import {
  CALENDAR_EVENT_DETAIL_ACTION_CLEAR_DATE, CALENDAR_EVENT_DETAIL_ICONS,
  CALENDAR_MODAL_LINK_LABEL_MAX_LENGTH, DELETE_ACTION_LABEL, TASK_FIELD_LABELS, TASK_MIN_BLOCK_LABEL, closeIconSvg, linkIconSvg, THREE, TWO
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { previewTaskNotesDraft, updateTaskNotesDraft } from "./tasks/task-detail-updates.js";
import { buildTaskNotesEditorHolder, mountTaskNotesControls } from "./tasks/task-card-details.js";
import { mountTaskNotesEditorJs } from "./tasks/task-notes-editorjs.js";
import { setupCalendarEventNotesToolbar } from "./calendar-event-notes-toolbar.js";
import { renderTaskNotesHtml } from "./tasks/task-notes.js";
import { getTaskNotesEditorInitialValue } from "./tasks/task-notes-content.js";
import { getTaskLinkLabel } from "./tasks/task-links.js";
import { markTaskLinkGroup } from "./tasks/task-link-opening.js";
import { syncCalendarEventModalChecklistCompletion } from "./calendar-event-modal-checklist-completion.js";
import { createCalendarTitleOverrideAccess, syncCalendarEventModalTaskTitle, updateCalendarEventModalChecklistTitle } from "./calendar-event-modal-checklist-title.js";
import { deferCalendarEventChecklistTitle, getDeferredCalendarEventChecklistTitle } from "./calendar-event-modal-state.js";
import { replaceCurrentTaskTitle } from "./tasks/task-title-grammar-actions.js";
import { state } from "./state/page-state.js";

let detailZoomButtons = [], detailZoomHandler = null, detailActionButtons = [], detailActionHandler = null;
let detailDateClearButtons = [], detailDateClearHandler = null, detailNotesEditorCleanups = [];
const CALENDAR_EVENT_NOTES_SCROLL_CONTROL_CLASSES = Object.freeze(["ce-toolbar__plus", "ce-toolbar__settings-btn", "ce-popover", "ce-conversion-toolbar", "ce-settings"]);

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
  if (row.hideLinkTooltip) {
    node.setAttribute("data-skedpal-tooltip-ignore", "true");
  } else {
    node.setAttribute("data-skedpal-tooltip", row.value);
  }
  node.setAttribute("aria-label", row.linkTitle || `Open ${row.label.toLowerCase()}: ${row.value}`);
  node.setAttribute("data-test-skedpal", `calendar-event-modal-detail-value-${index}`);
  markTaskLinkGroup(node, row.linkGroup || []);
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
  const isStartDate = row.clearDateField === "startFrom";
  const testSuffix = isStartDate ? "start-from" : "deadline";
  const button = buildIconButton({
    label: `${DELETE_ACTION_LABEL} ${isStartDate ? "start date" : "deadline"}`,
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

function getCalendarNotesTitleTarget(task, occurrence) {
  const titleAccess = createCalendarTitleOverrideAccess(task, occurrence);
  if (!titleAccess) {return undefined;}
  return {
    getTitle: () => titleAccess.readTitle(state.tasksCache.find(({ id }) => id === task.id) || task),
    replaceTitle: (expectedTitle, title) => replaceCurrentTaskTitle(task.id, expectedTitle, title, undefined, titleAccess)
  };
}

function mountCalendarEventNotesEditor({ task, value, occurrence, notes: initialNotes, timeMapNotes }) {
  if (!task?.id || !value || value.dataset?.notesEditing === "true") {return null;}
  value.dataset.notesEditing = "true";
  value.classList?.add("calendar-event-modal__detail-value--notes-editor");
  clearNodeChildren(value);
  const editorTask = { ...task, notes: initialNotes };
  let savedOverrideHtml = timeMapNotes ? renderTaskNotesHtml(initialNotes) : null;
  const holder = buildCalendarEventNotesEditorHolder(editorTask);
  value.appendChild(holder);
  const cleanupScrollPreservation = setupCalendarEventNotesScrollPreservation(value);
  const editorActions = mountTaskNotesEditorJs({
    holder,
    keyboardScope: value,
    task: editorTask,
    initialHtml: getTaskNotesEditorInitialValue(initialNotes),
    enableAttachments: !timeMapNotes,
    onNotesChange: (notes) => {
      deferCalendarEventChecklistTitle(task);
      editorTask.notes = notes;
      previewTaskNotesDraft(task, notes, {
        occurrence,
        deferTitleUpdates: Boolean(getDeferredCalendarEventChecklistTitle(task.id))
      });
      syncCalendarEventModalChecklistCompletion(editorTask);
    },
    onSave: async (notes) => {
      const overrideHtml = timeMapNotes ? renderTaskNotesHtml(notes) : null;
      if (timeMapNotes && overrideHtml === savedOverrideHtml) {return;}
      deferCalendarEventChecklistTitle(task);
      await updateTaskNotesDraft(task, notes, {
        occurrence,
        shouldDeferTitleUpdates: () => Boolean(getDeferredCalendarEventChecklistTitle(task.id))
      });
      savedOverrideHtml = overrideHtml;
      editorTask.notes = notes;
      if (getDeferredCalendarEventChecklistTitle(task.id)) {syncCalendarEventModalChecklistCompletion(editorTask);}
    },
    onChecklistTitleChange: (checked) => updateCalendarEventModalChecklistTitle(task, checked, editorTask)
  });
  const cleanupToolbar = setupCalendarEventNotesToolbar(holder, editorActions.whenEditorReady);
  const cleanupControls = mountTaskNotesControls(value, {
    task: editorTask,
    editorActions,
    titleTarget: getCalendarNotesTitleTarget(task, occurrence),
    onTitleChange: (title) => syncCalendarEventModalTaskTitle(task.id, title),
    expandButtonTestId: "calendar-event-modal-notes-expand"
  });
  const cleanup = () => {
    cleanupControls();
    cleanupScrollPreservation();
    cleanupToolbar();
    editorActions();
  };
  cleanup.flushPendingChanges = editorActions.flushPendingChanges;
  detailNotesEditorCleanups.push(cleanup);
  return cleanup;
}
function appendDetailValueText(value, row, index) {
  if (!row.clearDateField) {
    value.textContent = row.value;
    value.setAttribute("data-test-skedpal", row.priority
      ? "calendar-event-modal-priority"
      : `calendar-event-modal-detail-value-${index}`);
    if (row.priority) {
      value.classList.add("calendar-event-modal__priority");
      value.dataset.priority = String(row.priority);
    }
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

function createDetailSection(testId, title = "") {
  const section = document.createElement("section");
  section.className = "calendar-event-modal__detail-section";
  section.setAttribute("data-test-skedpal", testId);

  if (title) {
    const heading = document.createElement("h4");
    heading.className = "sr-only";
    heading.textContent = title;
    heading.setAttribute("data-test-skedpal", `${testId}-title`);
    section.appendChild(heading);
  }

  const body = document.createElement("div");
  body.className = "calendar-event-modal__detail-section-body";
  body.setAttribute("data-test-skedpal", `${testId}-body`);
  section.appendChild(body);
  return { section, body };
}

function appendDetailRowIcon(wrap, row) {
  const iconSvg = row.isLink ? linkIconSvg : CALENDAR_EVENT_DETAIL_ICONS[row.label];
  if ((!iconSvg && !row.swatchColor) || row.multiline) {return;}
  const icon = document.createElement("span");
  icon.className = "calendar-event-modal__detail-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-test-skedpal", "calendar-event-modal-detail-icon");
  if (row.swatchColor) {
    icon.classList.add("calendar-event-modal__detail-icon--swatch");
    icon.style.backgroundColor = row.swatchColor;
  } else {
    icon.innerHTML = iconSvg;
  }
  wrap.appendChild(icon);
}

function buildDetailRowFrame(row, external) {
  const wrap = document.createElement("div");
  wrap.className = "calendar-event-modal__detail-row";
  wrap.setAttribute("data-test-skedpal", "calendar-event-modal-detail-row");
  const label = document.createElement("span");
  label.className = "calendar-event-modal__detail-label";
  label.textContent = row.label;
  label.setAttribute("data-test-skedpal", "calendar-event-modal-detail-label");
  if (row.multiline) {
    wrap.classList.add("calendar-event-modal__detail-row--multiline");
    label.classList.add("calendar-event-modal__detail-label--multiline");
  }
  if (external && row.isLink) {
    wrap.classList.add("calendar-event-modal__detail-row--external-link");
    label.classList.add("sr-only");
  }
  wrap.appendChild(label);
  return wrap;
}

function appendTaskDetailRow(container, row, index, context = {}) {
  const wrap = buildDetailRowFrame(row, context.external);
  const value = buildDetailValueNode(row);
  if (row.isLink) {
    applyLinkValueAttributes(value, row, index);
  } else if (row.notesEditor && context.task?.id) {
    value.setAttribute("data-test-skedpal", `calendar-event-modal-detail-value-${index}`);
    mountCalendarEventNotesEditor({
      task: context.task, value, occurrence: context.eventMeta, notes: row.notes, timeMapNotes: row.timeMapNotes
    });
  } else {
    appendDetailValueText(value, row, index);
    if (row.multiline) {
      value.classList.add("calendar-event-modal__detail-value--multiline");
    }
  }
  if (row.textColor) {
    value.style.color = row.textColor;
  }
  wrap.appendChild(value);
  appendDetailRowIcon(wrap, row);
  container.appendChild(wrap);
}

function appendTaskLinks(container, links) {
  const row = { label: links.length === 1 ? "Link" : "Links", isLink: true };
  const wrap = buildDetailRowFrame(row);
  const values = document.createElement("div");
  values.className = "calendar-event-modal__detail-value calendar-event-modal__task-links";
  values.setAttribute("data-test-skedpal", "calendar-event-modal-task-links");
  links.forEach(({ row: link, index }) => {
    const value = buildDetailValueNode(link);
    applyLinkValueAttributes(value, link, index);
    values.appendChild(value);
  });
  wrap.appendChild(values);
  appendDetailRowIcon(wrap, row);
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
  cleanupCalendarEventModalDetails();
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
      title: "Details",
      testId: "calendar-event-modal-extra-section",
      labels: new Set(["Link", "Notes"]),
      labelPrefixes: ["Link "]
    },
    {
      title: "Constraints",
      testId: "calendar-event-modal-constraints-section",
      labels: new Set(["Priority", "Duration", TASK_MIN_BLOCK_LABEL, "Task batch", TASK_FIELD_LABELS.deadline, TASK_FIELD_LABELS.startFrom, "TimeMap", TASK_FIELD_LABELS.repeat, TASK_FIELD_LABELS.streak])
    }
  ];

  sections.forEach((sectionConfig) => {
    const sectionRows = rows.filter(({ row }) =>
      sectionConfig.labels.has(row.label) ||
      (sectionConfig.labelPrefixes || []).some((prefix) => row.label.startsWith(prefix))
    );
    if (!sectionRows.length) {return;}
    const { section, body } = createDetailSection(sectionConfig.testId, sectionConfig.title);
    if (typeof sectionConfig.render === "function") {
      sectionConfig.render(body, sectionRows);
    } else {
      const links = sectionRows.filter(({ row }) => row.isLink);
      if (links.length) {appendTaskLinks(body, links);}
      sectionRows.filter(({ row }) => !row.isLink)
        .forEach(({ row, index }) => appendTaskDetailRow(body, row, index, { task, eventMeta }));
    }
    container.appendChild(section);
  });
}

export function renderExternalDetailRows(event, container) {
  if (!container) {return;}
  cleanupCalendarEventModalDetails();
  clearDetailContainer(container);
  container.classList?.remove("calendar-event-modal__details--task");
  container.classList?.add("calendar-event-modal__details--external");
  const rows = buildExternalDetailRows(event);
  if (!rows.length) {return;}
  const { section, body } = createDetailSection("calendar-event-modal-external-section");
  rows.forEach((row, index) => {
    appendTaskDetailRow(body, row, index, { external: true });
  });
  container.appendChild(section);
}
