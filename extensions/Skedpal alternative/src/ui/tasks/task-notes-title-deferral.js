import { state } from "../state/page-state.js";
import { refreshCalendarViewFromCache, syncTaskChecklistTitle, syncTaskNotesSummaryButtons } from "./task-detail-updates.js";
import { deferTaskNotesTitle, isTaskChecklistTitleEnabled, releaseTaskNotesTitle } from "./task-checklist-title.js";

export function setupTaskNotesTitleDeferral(task, taskCard) {
  let editing = Boolean(taskCard);
  let snapshot = null;
  const eventTarget = taskCard?.ownerDocument;

  function publishTitle() {
    if (!snapshot) {return;}
    releaseTaskNotesTitle(snapshot);
    snapshot = null;
    const currentTask = state.tasksCache.find((entry) => entry.id === task.id) || task;
    syncTaskNotesSummaryButtons(currentTask);
    if (!isTaskChecklistTitleEnabled(currentTask)) {return;}
    syncTaskChecklistTitle(currentTask);
    void refreshCalendarViewFromCache().catch((error) => console.warn("Failed to refresh calendar checklist titles.", error));
  }

  function handleClick(event) {
    editing = taskCard.contains(event.target);
    if (!editing) {publishTitle();}
  }

  function handleFocusIn() {
    editing = true;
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
    cleanup() {
      eventTarget?.removeEventListener("click", handleClick, true);
      taskCard?.removeEventListener?.("focusin", handleFocusIn);
      editing = false;
      publishTitle();
    }
  };
}
