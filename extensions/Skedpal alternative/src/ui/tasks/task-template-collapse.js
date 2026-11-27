import { saveSettings } from "../../data/db.js";
import { state } from "../state/page-state.js";

export function shouldCollapseTaskAfterTemplateSubtasks(task, subtasks) {
  if (!task?.id || !Array.isArray(subtasks)) {return false;}
  return subtasks.some((subtask) => subtask?.subtaskParentId === task.id);
}

export async function collapseTaskAfterTemplateSubtasks(task, subtasks, options = {}) {
  if (!shouldCollapseTaskAfterTemplateSubtasks(task, subtasks)) {return false;}
  const saveSettingsFn = options.saveSettingsFn || saveSettings;
  state.collapsedTasks.add(task.id);
  state.settingsCache = {
    ...state.settingsCache,
    collapsedTasks: Array.from(state.collapsedTasks)
  };
  const promise = saveSettingsFn(state.settingsCache);
  state.pendingSettingsSave = promise;
  try {
    await promise;
  } finally {
    if (state.pendingSettingsSave === promise) {
      state.pendingSettingsSave = null;
    }
  }
  return true;
}
