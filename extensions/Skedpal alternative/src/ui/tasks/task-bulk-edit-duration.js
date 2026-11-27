import { DEFAULT_TASK_MIN_BLOCK_MIN } from "../constants.js";
import { setTaskDurationSyncButtonState } from "./task-duration-listeners.js";

function areBulkEditTargetsDurationLinked(tasks = [], targetIds = []) {
  if (!targetIds.length) {return false;}
  const selectedIds = new Set(targetIds);
  const selectedTasks = tasks.filter((task) => selectedIds.has(task?.id));
  if (!selectedTasks.length) {return false;}
  return selectedTasks.every((task) => Number(task.durationMin) === Number(task.minBlockMin));
}

export function getBulkEditDurationSyncIntent(nodes) {
  const syncMinBlockToDuration = nodes?.durationSyncBtn?.getAttribute?.("aria-pressed") === "true";
  return {
    syncMinBlockToDuration,
    unlinkMinBlockFromDuration: !syncMinBlockToDuration &&
      nodes?.durationSyncBtn?.dataset?.bulkEditSyncTouched === "true"
  };
}

export function getBulkEditUnlinkedMinBlock(durationMin) {
  return Number.isFinite(durationMin)
    ? Math.min(DEFAULT_TASK_MIN_BLOCK_MIN, durationMin)
    : DEFAULT_TASK_MIN_BLOCK_MIN;
}

export function syncBulkEditInitialDurationSyncState(nodes, targetIds, tasks) {
  if (nodes?.durationSyncBtn?.dataset) {delete nodes.durationSyncBtn.dataset.bulkEditSyncTouched;}
  setTaskDurationSyncButtonState(
    nodes?.durationSyncBtn,
    areBulkEditTargetsDurationLinked(tasks, targetIds)
  );
}
