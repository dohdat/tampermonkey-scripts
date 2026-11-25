import { DEFAULT_FIX_GRAMMAR_PROMPT, domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { syncCodexChatbotFeature } from "./codex-chat-feature.js";
import { syncSettingsSectionNav } from "./settings-section-nav.js";
import { resolveFixGrammarPrompt, syncTaskGrammarFeature } from "./tasks/task-grammar-feature.js";

const { codexChatEnabledCheckbox, fixGrammarEnabledCheckbox } = domRefs;

function initFixGrammarPromptSetting(persistSettingsSafely) {
  const input = domRefs.fixGrammarPromptInput;
  if (!input) {return () => {};}
  function handlePromptChange() {
    const prompt = resolveFixGrammarPrompt(input.value);
    input.value = prompt;
    persistSettingsSafely(
      { fixGrammarPrompt: prompt === DEFAULT_FIX_GRAMMAR_PROMPT ? "" : prompt },
      "Failed to save the Fix grammar prompt."
    );
  }
  input.addEventListener("change", handlePromptChange);
  return () => input.removeEventListener("change", handlePromptChange);
}

export function updateCodexFeatureToggles() {
  if (codexChatEnabledCheckbox) {
    codexChatEnabledCheckbox.checked = state.settingsCache.codexChatEnabled === true;
  }
  if (fixGrammarEnabledCheckbox) {
    fixGrammarEnabledCheckbox.checked = state.settingsCache.fixGrammarEnabled === true;
  }
  if (domRefs.fixGrammarPromptInput) {
    domRefs.fixGrammarPromptInput.value = resolveFixGrammarPrompt(state.settingsCache?.fixGrammarPrompt);
  }
  syncTaskGrammarFeature(state.settingsCache);
  syncSettingsSectionNav();
}

export function initCodexFeatureSettings(persistSettingsSafely) {
  updateCodexFeatureToggles();
  syncCodexChatbotFeature(state.settingsCache);
  const cleanupFns = [initFixGrammarPromptSetting(persistSettingsSafely)];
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
