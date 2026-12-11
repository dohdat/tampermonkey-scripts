import { TASK_NOTES_CHECKLIST_FAILED_MARKER } from "../../core/constants.js";
import { TASK_CHECKLIST_TITLE_FAILED_MARK } from "../constants.js";
import { extractTaskNotesPlainText } from "./task-notes.js";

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

function parseChecklistTitleItem(line) {
  const match = String(line || "").match(/^\s*(?:[-*]\s+)?\[([- xX])\]\s*(.+?)\s*$/u);
  if (!match) {return null;}
  const text = match[2].replace(/\s+/gu, " ").trim();
  if (!text) {return null;}
  if (match[1] === TASK_NOTES_CHECKLIST_FAILED_MARKER) {return { checked: false, failed: true, text };}
  return { checked: match[1].toLowerCase() === "x", text };
}

export function getTaskChecklistTitleItems(notes = "") {
  return extractTaskNotesPlainText(notes)
    .split(/\r?\n/u)
    .map(parseChecklistTitleItem)
    .filter(Boolean);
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
  return Boolean(getChecklistTitleProgress(task));
}

function isChecklistItemRecorded(item) {
  return item.checked || Boolean(item.failed);
}

function getChecklistTitleProgress(task) {
  if (task?.checklistTitleEnabled === false) {return null;}
  const items = getTaskChecklistTitleItems(task?.notes);
  if (!items.length) {return null;}
  const checkedCount = items.filter((item) => item.checked).length;
  return {
    progress: ` (${checkedCount}/${items.length})`,
    failedItems: items.filter((item) => item.failed)
  };
}

export function getTaskChecklistTitleText(task = {}, fallbackTitle = "Untitled task") {
  const title = String(task?.title || "").trim() || fallbackTitle;
  const summary = getChecklistTitleProgress(task);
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
  const summary = getChecklistTitleProgress(task);
  if (!summary) {return false;}
  const suffix = document.createElement("span");
  suffix.setAttribute("data-test-skedpal", "task-checklist-title-suffix");
  suffix.textContent = summary.progress;
  summary.failedItems.forEach((item, index) => appendFailedChecklistTitleItem(suffix, item, index));
  container.appendChild(suffix);
  return true;
}

export function syncTaskChecklistTitleSuffix(container, task = {}) {
  container?.querySelector?.('[data-test-skedpal="task-checklist-title-suffix"]')?.remove?.();
  return appendTaskChecklistTitleSuffix(container, task);
}

export function renderTaskChecklistTitle(container, task = {}, fallbackTitle = "Untitled task") {
  if (!container) {return false;}
  container.textContent = String(task?.title || "").trim() || fallbackTitle;
  return appendTaskChecklistTitleSuffix(container, task);
}

