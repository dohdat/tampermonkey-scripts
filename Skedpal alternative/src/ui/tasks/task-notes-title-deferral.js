import { state } from "../state/page-state.js";
import { refreshCalendarViewFromCache, syncTaskChecklistTitle } from "./task-detail-updates.js";
import { deferTaskChecklistTitle, releaseTaskChecklistTitle } from "./task-checklist-title.js";

export function setupTaskNotesTitleDeferral(task, taskCard) {
  let editing = Boolean(taskCard);
  let snapshot = null;
  const eventTarget = taskCard?.ownerDocument;

  function publishTitle() {
    if (!snapshot) {return;}
    releaseTaskChecklistTitle(snapshot);
    snapshot = null;
    const currentTask = state.tasksCache.find((entry) => entry.id === task.id) || task;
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

  eventTarget?.addEventListener("click", handleClick, true);
  taskCard?.addEventListener?.("focusin", handleFocusIn);
  return {
    defer() {
      if (editing && task.checklistTitleEnabled) {snapshot ||= deferTaskChecklistTitle(task);}
      return Boolean(snapshot);
    },
    isDeferred: () => Boolean(snapshot),
    cleanup() {
      eventTarget?.removeEventListener("click", handleClick, true);
      taskCard?.removeEventListener?.("focusin", handleFocusIn);
      editing = false;
      publishTitle();
    }
  };
}
