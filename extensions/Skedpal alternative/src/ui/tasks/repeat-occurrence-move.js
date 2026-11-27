import { saveTask } from "../../data/db.js";
import { showUndoBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { closeRepeatCompleteModal } from "./repeat-complete.js";
import { resolveRepeatOccurrenceDependencies } from "./task-action-dependencies.js";
import { handleRepeatOccurrenceMoveAction } from "./repeat-occurrence-actions.js";
import { loadTasks } from "./tasks-actions.js";

export async function handleRepeatOccurrenceMove(
  taskId,
  fromOccurrenceIso,
  toOccurrenceIso,
  options = {}
) {
  const deps = resolveRepeatOccurrenceDependencies(options, {
    handleMoveActionFn: handleRepeatOccurrenceMoveAction,
    tasksCache: state.tasksCache,
    saveTaskFn: saveTask,
    loadTasksFn: loadTasks,
    closeRepeatCompleteModalFn: closeRepeatCompleteModal,
    showUndoBannerFn: showUndoBanner
  });
  await deps.handleMoveActionFn({
    taskId,
    fromOccurrenceIso,
    toOccurrenceIso,
    tasksCache: deps.tasksCache,
    saveTask: deps.saveTaskFn,
    loadTasks: deps.loadTasksFn,
    closeRepeatCompleteModal: deps.closeRepeatCompleteModalFn,
    showUndoBanner: deps.showUndoBannerFn
  });
}
