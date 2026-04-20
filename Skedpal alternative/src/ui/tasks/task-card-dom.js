export function prependTaskChild(taskCard, child, beforeChild) {
  if (typeof taskCard?.insertBefore === "function") {
    taskCard.insertBefore(child, beforeChild || null);
    return;
  }
  if (Array.isArray(taskCard?.children)) {
    taskCard.children.unshift(child);
  }
}
