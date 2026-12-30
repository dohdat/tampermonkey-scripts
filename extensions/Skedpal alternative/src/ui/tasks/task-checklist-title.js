import { TASK_NOTES_CHECKLIST_FAILED_MARKER } from "../../core/constants.js";
import { TASK_CHECKLIST_TITLE_FAILED_MARK } from "../constants.js";
import { extractTaskNotesPlainText } from "./task-notes-content.js";

const deferredTaskNotesTitles = new Map();

export function deferTaskNotesTitle(task) {
  const snapshot = { id: task.id, notes: task.notes };
  deferredTaskNotesTitles.set(task.id, snapshot);
  return snapshot;
}

export function releaseTaskNotesTitle(snapshot) {
  if (deferredTaskNotesTitles.get(snapshot.id) === snapshot) {
    deferredTaskNotesTitles.delete(snapshot.id);
  }
}

export function getTaskNotesTitleDisplayTask(task) {
  const snapshot = deferredTaskNotesTitles.get(task.id);
  return snapshot ? { ...task, notes: snapshot.notes } : task;
}

export function parseChecklistTitleItem(line) {
  const match = line.match(/^\s*(?:[-*]\s+)?\[([- xX])\]\s*(.*?)\s*$/u);
  if (!match) {return null;}
  const text = match[2].replace(/\s+/gu, " ").trim();
  if (match[1] === TASK_NOTES_CHECKLIST_FAILED_MARKER) {return { checked: false, failed: true, text };}
  return { checked: match[1].toLowerCase() === "x", text };
}

function getTaskNotesLines(notes) {
  return extractTaskNotesPlainText(notes).split(/\r?\n/u);
}

export function getTaskChecklistTitleItems(notes = "") {
  return getTaskNotesLines(notes)
    .map(parseChecklistTitleItem)
    .filter((item) => item?.text);
}

export function hasTaskNonChecklistNotes(notes) {
  return getTaskNotesLines(notes).some((line) => line.trim() && !parseChecklistTitleItem(line));
}

export function hasIncompleteTaskChecklistItems(task = {}) {
  return getTaskChecklistTitleItems(task?.notes || "").some((item) => !isChecklistItemRecorded(item));
}

export function isTaskChecklistCompletionBlocked(task = {}) {
  return !task?.completed && hasIncompleteTaskChecklistItems(task);
}

export function getTaskChecklistCompletionState(task = {}) {
  if (task?.completed) {
    return { disabled: false, tooltip: "Mark incomplete" };
  }
  if (isTaskChecklistCompletionBlocked(task)) {
    return { disabled: true, tooltip: "Complete every checklist item first" };
  }
  return { disabled: false, tooltip: "Mark completed" };
}

export function isTaskChecklistTitleEnabled(task) {
  if (task?.checklistTitleEnabled !== false) {return true;}
  // Older tasks could inherit false before they ever had a checklist.
  return !task.checklistTitleOptOut && !task.checklistNotesByOccurrence &&
    getTaskChecklistTitleItems(task.notes).length === 0;
}

export function buildTaskChecklistTitleFields(enabled) {
  return { checklistTitleEnabled: Boolean(enabled), checklistTitleOptOut: !enabled };
}

export function shouldShowTaskChecklistTitle(task = {}) {
  return Boolean(getTaskChecklistTitleProgress(task));
}

function isChecklistItemRecorded(item) {
  return item.checked || Boolean(item.failed);
}

export function getTaskChecklistTitleProgress(task) {
  if (task?.checklistTitleEnabled === false) {return null;}
  const items = getTaskChecklistTitleItems(task?.notes);
  if (!items.length) {return null;}
  const checkedCount = items.filter((item) => item.checked).length;
  const failedItems = items.filter((item) => item.failed);
  return {
    progress: ` (${checkedCount}/${items.length})`,
    checkedCount,
    remainingCount: items.length - checkedCount - failedItems.length,
    totalCount: items.length,
    nextItem: items.find((item) => !isChecklistItemRecorded(item))?.text,
    failedItems
  };
}

function getTaskChecklistProgressLabel({ checkedCount, totalCount, failedItems }) {
  const checkedLabel = `${checkedCount} of ${totalCount} checked`;
  if (failedItems.length) {
    return `Checklist: ${checkedLabel}. Failed: ${failedItems.map((item) => item.text).join(", ")}`;
  }
  return checkedCount === totalCount ? `Checklist complete: ${checkedLabel}` : `Checklist: ${checkedLabel}`;
}

export function buildTaskChecklistIndicator(progress, { calendar = false } = {}) {
  if (!progress) {return null;}
  const testId = calendar ? "calendar-event-checklist" : "task-title-checklist";
  const { checkedCount, remainingCount, totalCount, failedItems } = progress;
  const hasFailures = failedItems.length > 0;
  const status = remainingCount ? "open" : "done";
  const indicator = document.createElement("span");
  indicator.className = "task-checklist-indicator";
  indicator.setAttribute("data-test-skedpal", testId);
  indicator.setAttribute("data-checklist-status", hasFailures ? "failed" : status);
  indicator.setAttribute("role", "img");
  indicator.setAttribute("aria-label", getTaskChecklistProgressLabel(progress));

  const firstMark = hasFailures ? "M2 1.5l3 3m0-3-3 3" : "M1.5 3l1.5 1.5 2.5-3";
  const otherMarks = remainingCount
    ? "M2.5 7h2v2h-2zM2.5 12h2v2h-2z"
    : "M1.5 8l1.5 1.5 2.5-3M1.5 13l1.5 1.5 2.5-3";
  indicator.innerHTML = `<svg data-test-skedpal="${testId}-icon" aria-hidden="true" focusable="false"
    viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
    <path data-test-skedpal="${testId}-icon-path" d="M8.5 3h5.5M8.5 8h5.5M8.5 13h5.5 ${firstMark} ${otherMarks}"></path>
  </svg>`;
  const count = document.createElement("span");
  count.className = "task-checklist-indicator__count";
  count.setAttribute("data-test-skedpal", `${testId}-count`);
  count.textContent = String(checkedCount);
  const total = document.createElement("span");
  total.className = "task-checklist-indicator__total";
  total.setAttribute("data-test-skedpal", `${testId}-total`);
  total.textContent = `/${totalCount}`;
  count.appendChild(total);
  indicator.appendChild(count);
  return indicator;
}

export function getCalendarTaskChecklistTitleText(task = {}) {
  const title = String(task.title || "").trim() || "Untitled task";
  const summary = getTaskChecklistTitleProgress(task);
  if (!summary) {return title;}
  const progress = `${title} · ${getTaskChecklistProgressLabel(summary)}`;
  return summary.nextItem ? `${progress} - ${summary.nextItem}` : progress;
}

export function getTaskChecklistTitleText(task = {}, fallbackTitle = "Untitled task") {
  const title = String(task?.title || "").trim() || fallbackTitle;
  const summary = getTaskChecklistTitleProgress(task);
  if (!summary) {return title;}
  const failedText = summary.failedItems.map((item) => `${TASK_CHECKLIST_TITLE_FAILED_MARK} ${item.text}`).join(", ");
  return failedText ? `${title}${summary.progress} ${failedText}` : `${title}${summary.progress}`;
}

function appendFailedChecklistTitleItem(suffix, item, index) {
  suffix.appendChild(document.createTextNode(index === 0 ? " " : ", "));
  const mark = document.createElement("span");
  mark.className = "task-checklist-title-failed-mark";
  mark.setAttribute("data-test-skedpal", "task-checklist-title-failed-mark");
  mark.setAttribute("role", "img");
  mark.setAttribute("aria-label", "Failed");
  mark.textContent = `${TASK_CHECKLIST_TITLE_FAILED_MARK}\u00a0`;
  suffix.appendChild(mark);

  const name = document.createElement("span");
  name.className = "task-checklist-title-failed-item";
  name.setAttribute("data-test-skedpal", "task-checklist-title-failed-item");
  name.textContent = item.text;
  suffix.appendChild(name);
}

export function appendTaskChecklistTitleSuffix(container, task = {}) {
  if (!container) {return false;}
  const summary = getTaskChecklistTitleProgress(task);
  if (!summary) {return false;}
  const suffix = document.createElement("span");
  suffix.setAttribute("data-test-skedpal", "task-checklist-title-suffix");
  suffix.textContent = summary.progress;
  summary.failedItems.forEach((item, index) => appendFailedChecklistTitleItem(suffix, item, index));
  container.appendChild(suffix);
  return true;
}

function wrapTaskChecklistTitleLabel(container) {
  if (!container.childNodes?.length ||
    container.querySelector?.('[data-test-skedpal="task-checklist-title-label"]')) {return;}
  const label = document.createElement("span");
  label.setAttribute("data-test-skedpal", "task-checklist-title-label");
  label.append(...container.childNodes);
  container.appendChild(label);
}

export function syncTaskChecklistTitleIndicator(container, task) {
  if (!container || container.dataset?.inlineEditing === "true") {return false;}
  container.querySelector?.('[data-test-skedpal="task-title-checklist"]')?.remove?.();
  const indicator = buildTaskChecklistIndicator(getTaskChecklistTitleProgress(task));
  if (!indicator) {return false;}
  wrapTaskChecklistTitleLabel(container);
  container.appendChild(indicator);
  return true;
}

export function renderTaskChecklistTitle(container, task = {}, fallbackTitle = "Untitled task") {
  if (!container) {return false;}
  container.textContent = String(task?.title || "").trim() || fallbackTitle;
  return appendTaskChecklistTitleSuffix(container, task);
}

