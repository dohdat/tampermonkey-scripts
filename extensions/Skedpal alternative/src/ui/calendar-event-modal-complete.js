import { buildPartialCompletionUpdate, getScheduledDurationMin } from "../core/partial-completion.js";
import { buildRepeatOccurrenceCompletionIso } from "./calendar-event-modal-models.js";
import { toggleTaskCompletionFallback } from "./calendar-event-modal-task-actions.js";
import { triggerTaskButton } from "./calendar-event-modal-helpers.js";
import { isTaskChecklistCompletionBlocked } from "./tasks/task-checklist-title.js";
import { getTaskNotesForRepeatOccurrence, getTimeMapOccurrenceNotes } from "./tasks/task-repeat-checklist.js";
import { flushCalendarEventModalDetailNotes } from "./calendar-event-modal-details.js";
import { state } from "./state/page-state.js";

export async function completeCalendarEventModalTask({ activeTask, activeEventMeta, closeModal, notify }) {
  if (!activeTask) {return;}
  const pendingNotesFlush = flushCalendarEventModalDetailNotes();
  if (pendingNotesFlush) {await pendingNotesFlush;}
  const currentTask = state.tasksCache.find((task) => task?.id === activeTask.id) || activeTask;
  const { occurrenceId = "", start } = activeEventMeta || {};
  const occurrenceTask = {
    ...currentTask,
    notes: getTaskNotesForRepeatOccurrence(currentTask, activeEventMeta)
  };
  if (isTaskChecklistCompletionBlocked(occurrenceTask)) {
    notify?.("Complete every checklist item first.");
    return;
  }
  if (getTimeMapOccurrenceNotes(currentTask, activeEventMeta)) {
    const { completeScheduledTask } = await import("./calendar.js");
    await completeScheduledTask(activeEventMeta);
    closeModal();
    return;
  }
  const occurrenceIso = buildRepeatOccurrenceCompletionIso(occurrenceTask, activeEventMeta);
  if (occurrenceIso) {
    window.dispatchEvent(
      new CustomEvent("skedpal:repeat-occurrence-complete", {
        detail: {
          taskId: currentTask.id,
          occurrenceIso,
          occurrenceId,
          completedDurationMin: getScheduledDurationMin(activeEventMeta)
        }
      })
    );
    closeModal();
    return;
  }
  const partialUpdate = buildPartialCompletionUpdate(currentTask, {
    occurrenceId,
    occurrenceIso: start,
    completedDurationMin: getScheduledDurationMin(activeEventMeta)
  });
  if (partialUpdate) {
    const { completeScheduledTask } = await import("./calendar.js");
    await completeScheduledTask(activeEventMeta);
    closeModal();
    return;
  }
  const handled = triggerTaskButton(`[data-complete-task="${currentTask.id}"]`);
  if (!handled) {
    await toggleTaskCompletionFallback(currentTask);
  }
  closeModal();
}
