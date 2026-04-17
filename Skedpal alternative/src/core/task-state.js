export function isTaskDeleted(task) {
  return ["deleted", "isDeleted", "deletedAt", "deletedOn"].some((key) => Boolean(task?.[key]));
}

export function isTaskInactive(task) {
  return Boolean(task?.completed) || isTaskDeleted(task);
}
