import { state } from "../state/page-state.js";
import { refreshCalendarViewFromCache, syncCalendarChecklistTitles, syncTaskChecklistTitle, syncTaskNotesSummaryButtons } from "./task-detail-updates.js";
import { deferTaskNotesTitle, getTaskChecklistTitleText, isTaskChecklistTitleEnabled, releaseTaskNotesTitle } from "./task-checklist-title.js";
import { hasTaskNotesContent } from "./task-notes.js";

export function setupTaskNotesTitleDeferral(task, taskCard) {
  let editing = Boolean(taskCard);
  let snapshot = null;
  const eventTarget = taskCard?.ownerDocument;

  function publishTitle() {
    if (!snapshot) {return;}
    const previousNotes = snapshot.notes;
    releaseTaskNotesTitle(snapshot);
    snapshot = null;
    const currentTask = state.tasksCache.find((entry) => entry.id === task.id) || task;
    syncTaskNotesSummaryButtons(currentTask);
    const titleChanged = getTaskChecklistTitleText({ ...currentTask, notes: previousNotes }) !== getTaskChecklistTitleText(currentTask);
    if (titleChanged) {syncTaskChecklistTitle(currentTask);}
    if (hasTaskNotesContent(previousNotes) !== hasTaskNotesContent(currentTask.notes)) {
      void refreshCalendarViewFromCache().catch((error) => console.warn("Failed to refresh calendar Notes indicator.", error));
    } else if (titleChanged) {
      syncCalendarChecklistTitles(currentTask);
    }
  }

  function handleClick(event) {
    editing = taskCard.contains(event.target);
    if (!editing) {publishTitle();}
  }

  function handleFocusIn() {
    editing = true;
  }

  function bindCard(nextCard) {
    taskCard?.removeEventListener?.("focusin", handleFocusIn);
    taskCard = nextCard;
    taskCard?.addEventListener?.("focusin", handleFocusIn);
  }

  function isChecklistTitleDeferred() {
    return Boolean(snapshot && isTaskChecklistTitleEnabled(task));
  }

  eventTarget?.addEventListener("click", handleClick, true);
  taskCard?.addEventListener?.("focusin", handleFocusIn);
  return {
    defer() {
      if (editing) {snapshot ||= deferTaskNotesTitle(task);}
      return isChecklistTitleDeferred();
    },
    isChecklistTitleDeferred,
    bindCard,
    cleanup() {
      eventTarget?.removeEventListener("click", handleClick, true);
      bindCard(null);
      editing = false;
      publishTitle();
    }
  };
}
