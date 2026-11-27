import { DEFAULT_TASK_REPEAT, TASK_REPEAT_NONE } from "./constants.js";
import { openRepeatModal, repeatStore, setRepeatDraftFromSelection } from "./repeat.js";

export function openTaskDetailRepeatModal(task) {
  if (!task) {return false;}
  const previousRepeat =
    task.repeat?.type === "custom"
      ? task.repeat
      : { ...DEFAULT_TASK_REPEAT };
  repeatStore.repeatTarget = "task-detail";
  repeatStore.taskDetailRepeatTask = task;
  repeatStore.taskDetailRepeatTaskId = task.id || "";
  const initial =
    previousRepeat.type === "custom"
      ? previousRepeat
      : {
        type: "custom",
        unit:
          repeatStore.repeatState.unit === TASK_REPEAT_NONE
            ? "week"
            : repeatStore.repeatState.unit
      };
  setRepeatDraftFromSelection(initial, "task-detail");
  openRepeatModal();
  return true;
}
