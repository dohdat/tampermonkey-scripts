import { state } from "../state/page-state.js";

function getDropDatasetMeta(targetZone) {
  return {
    targetSection: (targetZone?.dataset?.dropSection || "").trim(),
    targetSubsection: (targetZone?.dataset?.dropSubsection || "").trim(),
    targetParent: (targetZone?.dataset?.dropParent || "").trim()
  };
}

function isTaskZoomDropZone(zone) {
  return (
    zone?.dataset?.testSkedpal === "task-zoom-zone" ||
    zone?.getAttribute?.("data-test-skedpal") === "task-zoom-zone"
  );
}

function findTaskById(tasks, taskId) {
  return (tasks || []).find((task) => task?.id === taskId) || null;
}

function getZoomParentTask(tasks, zoomFilter) {
  if (!isTaskZoomFilter(zoomFilter)) {return null;}
  return findTaskById(tasks, zoomFilter.taskId || "");
}

function isTaskZoomFilter(zoomFilter) {
  return zoomFilter?.type === "task" && Boolean(zoomFilter.taskId);
}

export function resolveTaskDropTargetMeta(targetZone, options = {}) {
  const fallback = getDropDatasetMeta(targetZone);
  if (!isTaskZoomDropZone(targetZone)) {return fallback;}
  const tasks = options.tasks || state.tasksCache;
  const zoomFilter = options.zoomFilter || state.zoomFilter;
  const zoomParent = getZoomParentTask(tasks, zoomFilter);
  if (!zoomParent) {return fallback;}
  return {
    targetSection: zoomParent.section || "",
    targetSubsection: zoomParent.subsection || "",
    targetParent: zoomParent.id || ""
  };
}
