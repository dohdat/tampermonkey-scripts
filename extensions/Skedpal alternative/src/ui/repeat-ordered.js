import { TASK_REPEAT_NONE } from "../constants.js";
import { CALENDAR_REPEAT_UNIT } from "../core/constants.js";

export function syncRepeatSubtasksInOrderControl(
  repeatStore,
  taskRepeatOrderedField,
  taskRepeatSubtasksInOrder
) {
  const isTaskRepeatTarget =
    repeatStore.repeatTarget === "task" || repeatStore.repeatTarget === "task-detail";
  const isRepeating =
    repeatStore.repeatState?.unit && ![TASK_REPEAT_NONE, CALENDAR_REPEAT_UNIT].includes(repeatStore.repeatState.unit);
  if (taskRepeatOrderedField) {
    taskRepeatOrderedField.classList.toggle("hidden", !isTaskRepeatTarget || !isRepeating);
  }
  if (taskRepeatSubtasksInOrder) {
    taskRepeatSubtasksInOrder.checked = Boolean(repeatStore.repeatState?.repeatSubtasksInOrder);
    taskRepeatSubtasksInOrder.disabled = !isTaskRepeatTarget || !isRepeating;
  }
}
