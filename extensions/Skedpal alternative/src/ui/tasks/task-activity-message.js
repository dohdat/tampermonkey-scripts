function formatTaskTitle(task) {
  return String(task?.title || "Untitled task").trim() || "Untitled task";
}

function quoteTaskTitle(task) {
  return `"${formatTaskTitle(task)}"`;
}

export function buildTaskActivityMessage(task, action) {
  return `${action} ${quoteTaskTitle(task)}.`;
}

export function buildTaskListActivityMessage(tasks = [], action) {
  const titles = (Array.isArray(tasks) ? tasks : []).map(quoteTaskTitle);
  if (!titles.length) {return "";}
  if (titles.length === 1) {return `${action} ${titles[0]}.`;}
  return `${action} ${titles.length} tasks: ${titles.join(", ")}.`;
}

export function buildRepeatCompletionActivityMessage(task, action) {
  return `${action} completion for ${quoteTaskTitle(task)}.`;
}
