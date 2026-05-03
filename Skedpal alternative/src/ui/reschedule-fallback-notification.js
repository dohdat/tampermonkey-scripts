import { state } from "./state/page-state.js";
import { NOTIFICATION_TYPE_FALLBACK } from "./constants.js";

export function resolveRescheduleFallbackRootTaskIds(taskIds = [], tasks = state.tasksCache) {
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
  const rootIds = [];
  const seenRoots = new Set();
  (taskIds || []).forEach((taskId) => {
    if (!taskId) {return;}
    let current = byId.get(taskId) || null;
    let resolvedId = taskId;
    const seenChain = new Set();
    while (current?.subtaskParentId && !seenChain.has(current.id)) {
      seenChain.add(current.id);
      const parent = byId.get(current.subtaskParentId);
      if (!parent) {break;}
      current = parent;
      resolvedId = parent.id;
    }
    if (current?.id) {
      resolvedId = current.id;
    }
    if (!resolvedId || seenRoots.has(resolvedId)) {return;}
    seenRoots.add(resolvedId);
    rootIds.push(resolvedId);
  });
  return rootIds;
}

export function buildRescheduleFallbackNoticeMessage(taskCount) {
  return `Fallback TimeMap windows were used for ${taskCount} task${
    taskCount === 1 ? "" : "s"
  }.`;
}

export function getActiveRescheduleFallbackRootTasks(tasks = state.tasksCache) {
  const rootTaskIds = Array.isArray(state.rescheduleFallbackNoticeTaskIds)
    ? state.rescheduleFallbackNoticeTaskIds
    : [];
  if (!rootTaskIds.length) {return [];}
  const byId = new Map((tasks || []).map((task) => [task.id, task]));
  return rootTaskIds.map((taskId) => {
    const task = byId.get(taskId);
    if (!task) {return null;}
    return {
      id: task.id,
      title: task.title || "Untitled task",
      sectionId: task.section || "",
      subsectionId: task.subsection || ""
    };
  }).filter(Boolean);
}

export function buildRescheduleFallbackNotificationItem(tasks = state.tasksCache) {
  if (!state.rescheduleFallbackNoticeActive || !state.rescheduleFallbackNoticeMessage) {
    return null;
  }
  return {
    id: "reschedule-fallback",
    title: "Fallback TimeMaps",
    message: state.rescheduleFallbackNoticeMessage,
    count: Number(state.rescheduleFallbackNoticeCount) || 0,
    dismissible: false,
    iconType: NOTIFICATION_TYPE_FALLBACK,
    variant: "fallback",
    affectedTasks: getActiveRescheduleFallbackRootTasks(tasks),
    createdAt: new Date().toISOString()
  };
}
