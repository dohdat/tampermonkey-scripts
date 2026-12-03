import { TASK_CHECKLIST_TITLE_SEPARATOR } from "../constants.js";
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
  const match = String(line || "").match(/^\s*(?:[-*]\s+)?\[([ xX])\]\s*(.+?)\s*$/u);
  if (!match) {return null;}
  const text = match[2].replace(/\s+/gu, " ").trim();
  if (!text) {return null;}
  return { checked: match[1].toLowerCase() === "x", text };
}

export function getTaskChecklistTitleItems(notes = "") {
  return extractTaskNotesPlainText(notes)
    .split(/\r?\n/u)
    .map(parseChecklistTitleItem)
    .filter(Boolean);
}

export function hasIncompleteTaskChecklistItems(task = {}) {
  return getTaskChecklistTitleItems(task?.notes || "").some((item) => !item.checked);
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
  return task?.checklistTitleEnabled !== false && getTaskChecklistTitleItems(task?.notes || "").length > 0;
}

function getChecklistItemsInTitleOrder(notes) {
  return getTaskChecklistTitleItems(notes).sort((a, b) => Number(a.checked) - Number(b.checked));
}

export function getTaskChecklistTitleText(task = {}, fallbackTitle = "Untitled task") {
  const title = String(task?.title || "").trim() || fallbackTitle;
  if (!shouldShowTaskChecklistTitle(task)) {return title;}
  const checklistText = getChecklistItemsInTitleOrder(task.notes).map((item) => item.text).join(", ");
  return `${title}${TASK_CHECKLIST_TITLE_SEPARATOR}${checklistText}`;
}

function appendChecklistTitleItem(container, item, index) {
  if (index > 0) {
    container.appendChild(document.createTextNode(", "));
  }
  const itemNode = document.createElement("span");
  itemNode.className = "task-checklist-title-item";
  itemNode.classList.toggle("task-checklist-title-item--checked", item.checked);
  itemNode.textContent = item.text;
  itemNode.setAttribute("data-test-skedpal", "task-checklist-title-item");
  container.appendChild(itemNode);
}

export function appendTaskChecklistTitleSuffix(container, task = {}) {
  if (!container || !shouldShowTaskChecklistTitle(task)) {return false;}
  const suffix = document.createElement("span");
  suffix.setAttribute("data-test-skedpal", "task-checklist-title-suffix");
  suffix.appendChild(document.createTextNode(TASK_CHECKLIST_TITLE_SEPARATOR));
  getChecklistItemsInTitleOrder(task.notes).forEach((item, index) => {
    appendChecklistTitleItem(suffix, item, index);
  });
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
  if (!shouldShowTaskChecklistTitle(task)) {return false;}
  appendTaskChecklistTitleSuffix(container, task);
  return true;
}

