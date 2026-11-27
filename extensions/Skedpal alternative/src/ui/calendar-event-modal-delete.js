export async function deleteCalendarModalTaskWithUndo(taskId) {
  const handler = globalThis.__skedpalTestCalendarModalDeleteTask;
  if (typeof handler === "function") {return handler(taskId);}
  const { deleteTaskWithUndo } = await import("./tasks/task-delete-actions.js");
  return deleteTaskWithUndo(taskId);
}
