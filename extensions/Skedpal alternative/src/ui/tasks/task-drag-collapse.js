import { state } from "../state/page-state.js";

export function restoreTaskCollapseAfterDrag(item) {
  if (item?.dataset?.collapsedOnDrag !== "1") {return false;}
  const taskId = item.dataset.taskId || "";
  if (taskId) {
    state.collapsedTasks.delete(taskId);
  }
  delete item.dataset.collapsedOnDrag;
  return true;
}
