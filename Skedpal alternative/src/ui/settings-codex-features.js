import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { syncCodexChatbotFeature } from "./codex-chat-feature.js";
import { syncSettingsSectionNav } from "./settings-section-nav.js";

const { codexChatEnabledCheckbox } = domRefs;

export function updateCodexFeatureToggles() {
  if (codexChatEnabledCheckbox) {
    codexChatEnabledCheckbox.checked = state.settingsCache.codexChatEnabled === true;
  }
  syncSettingsSectionNav();
}

export function initCodexFeatureSettings(persistSettingsSafely) {
  updateCodexFeatureToggles();
  syncCodexChatbotFeature(state.settingsCache);
  const cleanupFns = [];
  if (codexChatEnabledCheckbox) {
    const handleCodexChatChange = () => {
      const enabled = Boolean(codexChatEnabledCheckbox.checked);
      state.settingsCache = { ...state.settingsCache, codexChatEnabled: enabled };
      syncCodexChatbotFeature(state.settingsCache);
      syncSettingsSectionNav();
      persistSettingsSafely(
        { codexChatEnabled: enabled },
        "Failed to save Codex chat preference."
      );
    };
    codexChatEnabledCheckbox.addEventListener("change", handleCodexChatChange);
    cleanupFns.push(() => {
      codexChatEnabledCheckbox.removeEventListener("change", handleCodexChatChange);
    });
  }
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
