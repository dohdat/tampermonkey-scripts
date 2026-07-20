import { saveSettings } from "../data/db.js";
import {
  getGlobalSearchSavedFilterIdCounter,
  normalizeGlobalSearchSavedFilters
} from "./global-search-saved-filters.js";
import { state } from "./state/page-state.js";

export function getPersistentGlobalSearchSavedFilterState(settings = {}) {
  const savedFilters = normalizeGlobalSearchSavedFilters(settings?.globalSearchSavedFilters);
  return {
    savedFilters,
    savedFilterIdCounter: getGlobalSearchSavedFilterIdCounter(savedFilters)
  };
}

function persistGlobalSearchSavedFilters(controller) {
  const savedFilters = normalizeGlobalSearchSavedFilters(controller.savedFilters);
  controller.savedFilters = savedFilters;
  state.settingsCache = { ...(state.settingsCache || {}), globalSearchSavedFilters: savedFilters };
  const saveSettingsFn = controller.saveSettingsFn || saveSettings;
  state.pendingSettingsSave = saveSettingsFn(state.settingsCache).catch((error) => {
    console.warn("Failed to save global search saved filters.", error);
    return state.settingsCache;
  });
  return state.pendingSettingsSave;
}

export function buildGlobalSearchSavedFilterActions(actions = {}) {
  return {
    ...actions,
    persistSavedFilters: persistGlobalSearchSavedFilters
  };
}
