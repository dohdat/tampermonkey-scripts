import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { syncCodexChatbotFeature } from "./codex-chat-feature.js";
import { syncSettingsSectionNav } from "./settings-section-nav.js";
import { syncTaskGrammarFeature } from "./tasks/task-grammar-feature.js";

import { initFixGrammarPromptDialog } from "./settings-fix-grammar-prompt.js";

const { codexChatEnabledCheckbox, fixGrammarEnabledCheckbox } = domRefs;

export function updateCodexFeatureToggles() {
  if (codexChatEnabledCheckbox) {
    codexChatEnabledCheckbox.checked = state.settingsCache.codexChatEnabled === true;
  }
  if (fixGrammarEnabledCheckbox) {
    fixGrammarEnabledCheckbox.checked = state.settingsCache.fixGrammarEnabled === true;
  }
  syncTaskGrammarFeature(state.settingsCache);
  syncSettingsSectionNav();
}

export function initCodexFeatureSettings(persistSettingsSafely, persistSettings) {
  updateCodexFeatureToggles();
  syncCodexChatbotFeature(state.settingsCache);
  const cleanupFns = [initFixGrammarPromptDialog(persistSettings)];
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
  if (fixGrammarEnabledCheckbox) {
    const handleFixGrammarChange = () => {
      const enabled = Boolean(fixGrammarEnabledCheckbox.checked);
      state.settingsCache = { ...state.settingsCache, fixGrammarEnabled: enabled };
      syncTaskGrammarFeature(state.settingsCache);
      persistSettingsSafely(
        { fixGrammarEnabled: enabled },
        "Failed to save grammar preference."
      );
    };
    fixGrammarEnabledCheckbox.addEventListener("change", handleFixGrammarChange);
    cleanupFns.push(() => {
      fixGrammarEnabledCheckbox.removeEventListener("change", handleFixGrammarChange);
    });
  }
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
