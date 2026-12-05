import { state } from "../state/page-state.js";
import { openRepeatCompleteModal } from "./repeat-complete.js";

export function openTaskCompletionModal(taskId, options = {}) {
  if (!taskId) {return false;}
  const tasks = options.tasks || state.tasksCache || [];
  const task = tasks.find((entry) => entry.id === taskId);
  if (!task) {return false;}
  const openCompletionModalFn = options.openRepeatCompleteModalFn || openRepeatCompleteModal;
  openCompletionModalFn(task, {
    expandCompleted: true,
    ...(options.skipBodyScrollLock && { skipBodyScrollLock: true })
  });
  return true;
}
