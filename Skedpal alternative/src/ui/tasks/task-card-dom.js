export function prependTaskChild(taskCard, child, beforeChild) {
  const notFoundIndex = -1;
  if (typeof taskCard?.insertBefore === "function") {
    taskCard.insertBefore(child, beforeChild || null);
    return;
  }
  if (Array.isArray(taskCard?.children)) {
    const beforeIndex = beforeChild ? taskCard.children.indexOf(beforeChild) : notFoundIndex;
    if (beforeIndex >= 0) {
      taskCard.children.splice(beforeIndex, 0, child);
      return;
    }
    taskCard.children.unshift(child);
  }
}
