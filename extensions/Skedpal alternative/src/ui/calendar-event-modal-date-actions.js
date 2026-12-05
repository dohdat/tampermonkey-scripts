import { state } from "./state/page-state.js";
import {
  getActiveCalendarEventModalState,
  setActiveTaskCalendarEventModalState
} from "./calendar-event-modal-state.js";
import {
  applyTaskMenuDeadlineUpdate,
  applyTaskMenuStartFromUpdate
} from "./tasks/task-menu-action-updates.js";

export function setCalendarEventModalDeferPickerContext(input, value) {
  if (!input?.dataset) {return;}
  if (value) {
    input.dataset.datePickerInitialValue = value;
    input.dataset.datePickerQuickBaseValue = value;
    return;
  }
  delete input.dataset.datePickerInitialValue;
  delete input.dataset.datePickerQuickBaseValue;
}

async function applyTaskDateClear(taskId, field) {
  if (field === "deadline") {
    return applyTaskMenuDeadlineUpdate(taskId, "");
  }
  if (field === "startFrom") {
    return applyTaskMenuStartFromUpdate(taskId, "");
  }
  return false;
}

export async function clearTaskDateFromCalendarModal(payload, options = {}) {
  const field = payload?.field || "";
  const taskId = payload?.taskId || "";
  if (!taskId) {return false;}
  const didUpdate = await applyTaskDateClear(taskId, field);
  if (!didUpdate) {return false;}
  const updatedTask = state.tasksCache.find((entry) => entry.id === taskId);
  if (!updatedTask) {return true;}
  const { activeEventMeta } = getActiveCalendarEventModalState();
  setActiveTaskCalendarEventModalState(updatedTask, activeEventMeta);
  if (typeof options.renderFields === "function") {
    options.renderFields(updatedTask, activeEventMeta);
  }
  return true;
}
