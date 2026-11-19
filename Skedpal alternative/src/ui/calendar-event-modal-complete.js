import { buildPartialCompletionUpdate, getScheduledDurationMin } from "../core/partial-completion.js";
import { buildRepeatOccurrenceCompletionIso } from "./calendar-event-modal-models.js";
import { toggleTaskCompletionFallback } from "./calendar-event-modal-task-actions.js";
import { triggerTaskButton } from "./calendar-event-modal-helpers.js";
import { isTaskChecklistCompletionBlocked } from "./tasks/task-checklist-title.js";

export async function completeCalendarEventModalTask({ activeTask, activeEventMeta, closeModal, notify }) {
  if (!activeTask) {return;}
  if (isTaskChecklistCompletionBlocked(activeTask)) {
    notify?.("Complete every checklist item first.");
    return;
  }
  const occurrenceIso = buildRepeatOccurrenceCompletionIso(activeTask, activeEventMeta);
  if (occurrenceIso) {
    window.dispatchEvent(
      new CustomEvent("skedpal:repeat-occurrence-complete", {
        detail: {
          taskId: activeTask.id,
          occurrenceIso,
          occurrenceId: activeEventMeta?.occurrenceId || "",
          completedDurationMin: getScheduledDurationMin(activeEventMeta)
        }
      })
    );
    closeModal();
    return;
  }
  const partialUpdate = buildPartialCompletionUpdate(activeTask, {
    occurrenceId: activeEventMeta?.occurrenceId || "",
    occurrenceIso: activeEventMeta?.start,
    completedDurationMin: getScheduledDurationMin(activeEventMeta)
  });
  if (partialUpdate) {
    const { completeScheduledTask } = await import("./calendar.js");
    await completeScheduledTask(activeEventMeta);
    closeModal();
    return;
  }
  const handled = triggerTaskButton(`[data-complete-task="${activeTask.id}"]`);
  if (!handled) {
    await toggleTaskCompletionFallback(activeTask);
  }
  closeModal();
}
