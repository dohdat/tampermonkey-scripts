import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { syncSidebarPinnedPreference } from "./sidebar-toggle.js";

export function updateSidebarAlwaysOpenToggle(
  checkbox = domRefs.sidebarAlwaysOpenCheckbox,
  settings = state.settingsCache
) {
  if (!checkbox) {return;}
  checkbox.checked = Boolean(settings?.sidebarAlwaysOpen);
}

export function initSidebarAlwaysOpenSetting(
  persistSettingsSafely,
  checkbox = domRefs.sidebarAlwaysOpenCheckbox
) {
  updateSidebarAlwaysOpenToggle(checkbox);
  syncSidebarPinnedPreference(Boolean(state.settingsCache.sidebarAlwaysOpen));
  if (!checkbox) {return () => {};}
  const handleChange = () => {
    const enabled = Boolean(checkbox.checked);
    syncSidebarPinnedPreference(enabled);
    persistSettingsSafely(
      { sidebarAlwaysOpen: enabled },
      "Failed to save side panel preference."
    );
  };
  checkbox.addEventListener("change", handleChange);
  return () => {
    checkbox.removeEventListener("change", handleChange);
  };
}
