import { getThemeOption, applyTheme, normalizePriorityColors } from "./theme.js";
import { TASK_PRIORITY_COLOR_HEX } from "../core/constants.js";
import { THEME_BOOTSTRAP_STORAGE_KEY } from "../core/constants.js";
import { state } from "./state/page-state.js";

function getThemeButtons(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-theme-option]")] : [];
}

function getPriorityColorInputs(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-priority-color]")] : [];
}

function getPriorityColorResetButtons(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-priority-colors-reset]")] : [];
}

export function syncPriorityColorSettingUi(priorityColors, root = globalThis.document) {
  const colors = normalizePriorityColors(priorityColors);
  getPriorityColorInputs(root).forEach((input) => {
    input.value = colors[input.dataset.priorityColor] || TASK_PRIORITY_COLOR_HEX[input.dataset.priorityColor];
  });
  return colors;
}

export function syncThemeSettingUi(themeId, root = globalThis.document) {
  const selectedTheme = getThemeOption(themeId);
  getThemeButtons(root).forEach((button) => {
    const isSelected = button.dataset.themeOption === selectedTheme.id;
    button.setAttribute("aria-pressed", isSelected ? "true" : "false");
  });
  return selectedTheme;
}

export function applyThemePreference(themeId, root = globalThis.document, priorityColors = state.settingsCache?.priorityColors) {
  const theme = getThemeOption(themeId);
  applyTheme(root?.documentElement || null, theme.id, priorityColors);
  try {
    root?.defaultView?.localStorage?.setItem?.(THEME_BOOTSTRAP_STORAGE_KEY, theme.id);
  } catch {
    // Theme persistence in IndexedDB remains authoritative when storage is unavailable.
  }
  return theme;
}

export function initThemeSettings(persistSettingsSafely, root = globalThis.document) {
  const selectedTheme = syncThemeSettingUi(state.settingsCache?.themeId, root);
  const priorityColors = syncPriorityColorSettingUi(state.settingsCache?.priorityColors, root);
  applyThemePreference(selectedTheme.id, root, priorityColors);
  if (!root?.addEventListener) {return () => {};}

  function handleThemeOptionClick(event) {
    const resetButton = event.target?.closest?.("[data-priority-colors-reset]");
    if (resetButton && getPriorityColorResetButtons(root).includes(resetButton)) {
      const priorityColors = {};
      syncPriorityColorSettingUi(priorityColors, root);
      state.settingsCache = { ...state.settingsCache, priorityColors };
      applyThemePreference(state.settingsCache.themeId, root, priorityColors);
      persistSettingsSafely({ priorityColors }, "Failed to reset priority colors.");
      return;
    }
    const button = event.target?.closest?.("[data-theme-option]");
    if (!button || !getThemeButtons(root).includes(button)) {return;}
    const theme = syncThemeSettingUi(button.dataset.themeOption, root);
    applyThemePreference(theme.id, root, state.settingsCache?.priorityColors);
    persistSettingsSafely(
      { themeId: theme.id },
      "Failed to save theme preference."
    );
  }

  function handlePriorityColorInput(event) {
    const input = event.target?.closest?.("[data-priority-color]");
    if (!input || !getPriorityColorInputs(root).includes(input)) {return;}
    const colors = syncPriorityColorSettingUi({ ...state.settingsCache?.priorityColors, [input.dataset.priorityColor]: input.value }, root);
    state.settingsCache = { ...state.settingsCache, priorityColors: colors };
    applyThemePreference(state.settingsCache.themeId, root, colors);
    persistSettingsSafely({ priorityColors: colors }, "Failed to save priority colors.");
  }

  root.addEventListener("click", handleThemeOptionClick);
  root.addEventListener("input", handlePriorityColorInput);
  return () => {
    root.removeEventListener("click", handleThemeOptionClick);
    root.removeEventListener("input", handlePriorityColorInput);
  };
}
