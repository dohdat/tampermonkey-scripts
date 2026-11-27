import { initCodexChatbot } from "./codex-chatbot.js";
import { state } from "./state/page-state.js";

let codexChatCleanup = null;
let lastSkillsEnabled = null;

export function isCodexChatEnabled(settings = state.settingsCache) {
  return settings?.codexChatEnabled === true;
}

export function isChatSkillsEnabled(settings = state.settingsCache) {
  return isCodexChatEnabled(settings);
}

export function syncCodexChatbotFeature(settings = state.settingsCache) {
  const chatEnabled = isCodexChatEnabled(settings);
  const skillsEnabled = isChatSkillsEnabled(settings);
  if (!chatEnabled) {
    cleanupCodexChatbotFeature();
    return;
  }
  if (codexChatCleanup && lastSkillsEnabled === skillsEnabled) {return;}
  cleanupCodexChatbotFeature();
  codexChatCleanup = initCodexChatbot({ skillsEnabled });
  lastSkillsEnabled = skillsEnabled;
}

export function cleanupCodexChatbotFeature() {
  if (typeof codexChatCleanup === "function") {
    codexChatCleanup();
  }
  codexChatCleanup = null;
  lastSkillsEnabled = null;
}
