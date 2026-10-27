import { getThemeOption, applyTheme } from "./theme.js";
import { THEME_BOOTSTRAP_STORAGE_KEY } from "../core/constants.js";
import { state } from "./state/page-state.js";

function getThemeButtons(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-theme-option]")] : [];
}

export function syncThemeSettingUi(themeId, root = globalThis.document) {
  const selectedTheme = getThemeOption(themeId);
  getThemeButtons(root).forEach((button) => {
    const isSelected = button.dataset.themeOption === selectedTheme.id;
    button.setAttribute("aria-pressed", isSelected ? "true" : "false");
  });
  return selectedTheme;
}

export function applyThemePreference(themeId, root = globalThis.document) {
  const theme = getThemeOption(themeId);
  applyTheme(root?.documentElement || null, theme.id);
  try {
    root?.defaultView?.localStorage?.setItem?.(THEME_BOOTSTRAP_STORAGE_KEY, theme.id);
  } catch {
    // Theme persistence in IndexedDB remains authoritative when storage is unavailable.
  }
  return theme;
}

export function initThemeSettings(persistSettingsSafely, root = globalThis.document) {
  const selectedTheme = syncThemeSettingUi(state.settingsCache?.themeId, root);
  applyThemePreference(selectedTheme.id, root);
  if (!root?.addEventListener) {return () => {};}

  function handleThemeOptionClick(event) {
    const button = event.target?.closest?.("[data-theme-option]");
    if (!button || !getThemeButtons(root).includes(button)) {return;}
    const theme = syncThemeSettingUi(button.dataset.themeOption, root);
    applyThemePreference(theme.id, root);
    persistSettingsSafely(
      { themeId: theme.id },
      "Failed to save theme preference."
    );
  }

  root.addEventListener("click", handleThemeOptionClick);
  return () => {
    root.removeEventListener("click", handleThemeOptionClick);
  };
}
