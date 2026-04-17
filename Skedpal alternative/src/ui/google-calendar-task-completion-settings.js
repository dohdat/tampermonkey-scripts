import { saveSettings } from "../data/db.js";
import { updateGoogleCalendarTaskStateSettings } from "../core/google-calendar-task-completions.js";
import { state } from "./state/page-state.js";

export async function persistGoogleCalendarTaskStateSettings(tasks = [], options = {}) {
  const currentState = options.state || state;
  const persistSettings = options.saveSettings || saveSettings;
  const nextSettings = updateGoogleCalendarTaskStateSettings(
    currentState.settingsCache,
    tasks,
    options.now || new Date()
  );

  if (nextSettings === currentState.settingsCache) {
    return currentState.settingsCache;
  }

  currentState.settingsCache = nextSettings;
  const promise = persistSettings(nextSettings);
  currentState.pendingSettingsSave = promise;
  promise.finally(() => {
    if (currentState.pendingSettingsSave === promise) {
      currentState.pendingSettingsSave = null;
    }
  });
  await promise;
  return nextSettings;
}

export const persistGoogleCalendarTaskCompletionSettings = persistGoogleCalendarTaskStateSettings;
