import { state } from "../state/page-state.js";

const QUICK_ADD_ANIMATION_TIMEOUT_MS = 1500;
let quickAddAnimationTimeout = null;

export function markQuickAddTasksForAnimation(taskIds = []) {
  const ids = [...new Set((taskIds || []).filter(Boolean))];
  if (!ids.length) {return;}
  ids.forEach((taskId) => state.taskAddAnimationIds.add(taskId));
  if (quickAddAnimationTimeout) {clearTimeout(quickAddAnimationTimeout);}
  quickAddAnimationTimeout = setTimeout(() => {
    state.taskAddAnimationIds.clear();
    quickAddAnimationTimeout = null;
  }, QUICK_ADD_ANIMATION_TIMEOUT_MS);
}

export function clearQuickAddTasksForAnimation(taskIds = []) {
  const ids = [...new Set((taskIds || []).filter(Boolean))];
  ids.forEach((taskId) => state.taskAddAnimationIds.delete(taskId));
  if (state.taskAddAnimationIds.size || !quickAddAnimationTimeout) {return;}
  clearTimeout(quickAddAnimationTimeout);
  quickAddAnimationTimeout = null;
}
