import { isStartFromInFuture } from "../utils.js";

export function isTaskStartingInFuture(task, now) {
  return Boolean(task && !task.completed && isStartFromInFuture(task.startFrom, now));
}

function getTaskRoot(task, tasksById) {
  const visited = new Set([task.id]);
  let root = task;
  while (root.subtaskParentId && tasksById.has(root.subtaskParentId) && !visited.has(root.subtaskParentId)) {
    root = tasksById.get(root.subtaskParentId);
    visited.add(root.id);
  }
  return root;
}

export function groupTasksByFutureStart(tasks, now) {
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const groups = new Map();
  for (const task of tasks) {
    const root = getTaskRoot(task, tasksById);
    if (!groups.has(root.id)) {
      groups.set(root.id, { root, tasks: [], isFuture: false });
    }
    const group = groups.get(root.id);
    group.tasks.push(task);
    group.isFuture ||= isTaskStartingInFuture(task, now);
  }
  return [...groups.values()];
}
