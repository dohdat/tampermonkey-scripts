import { TASK_REPEAT_NONE } from "../constants.js";

export function syncRepeatSubtasksInOrderControl(
  repeatStore,
  taskRepeatOrderedField,
  taskRepeatSubtasksInOrder
) {
  const isTaskRepeatTarget =
    repeatStore.repeatTarget === "task" || repeatStore.repeatTarget === "task-detail";
  const isRepeating =
    repeatStore.repeatState?.unit && repeatStore.repeatState.unit !== TASK_REPEAT_NONE;
  if (taskRepeatOrderedField) {
    taskRepeatOrderedField.classList.toggle("hidden", !isTaskRepeatTarget || !isRepeating);
  }
  if (taskRepeatSubtasksInOrder) {
    taskRepeatSubtasksInOrder.checked = Boolean(repeatStore.repeatState?.repeatSubtasksInOrder);
    taskRepeatSubtasksInOrder.disabled = !isTaskRepeatTarget || !isRepeating;
  }
}
