import { state } from "../state/page-state.js";
import { DEFAULT_FIX_GRAMMAR_PROMPT, TASK_NOTES_GRAMMAR } from "../constants.js";

export function isGrammarFixEnabled(settings = state.settingsCache) {
  return settings?.fixGrammarEnabled === true;
}

export function resolveFixGrammarPrompt(value) {
  const prompt = typeof value === "string" ? value.trim() : "";
  return prompt || DEFAULT_FIX_GRAMMAR_PROMPT;
}

export function preserveTaskTitleRewrite(original, revised) {
  if (/^(?:get|obtain)\b/iu.test(original.trim()) && /^(?:buy|purchase|shop)\b/iu.test(revised)) {return original;}
  const prep = original.trim().match(/^prep\b/iu)?.[0];
  if (!prep) {return revised;}
  const compact = revised.replace(/^prepare\b/iu, prep);
  const withoutArticles = (title) => title.replace(/\bthe\s+/giu, "");
  return compact.length > original.length && withoutArticles(compact) === withoutArticles(original) ? original : compact;
}

export function setGrammarButtonEnabled(button, enabled) {
  if (!button) {return;}
  button.hidden = !enabled;
  button.classList?.toggle?.("hidden", !enabled);
  if (!enabled) {
    button.disabled = true;
    return;
  }
  if (button.dataset?.loading !== "true") {
    button.disabled = false;
  }
}

export function syncTaskGrammarFeature(settings = state.settingsCache, root = document) {
  const enabled = isGrammarFixEnabled(settings);
  root?.querySelectorAll?.(
    "[data-test-skedpal='task-title-grammar-btn'], [data-test-skedpal='task-title-inline-grammar-btn'], [data-add-task-grammar-button], [data-test-skedpal='task-bulk-edit-fix-grammar'], " +
      `[data-test-skedpal='${TASK_NOTES_GRAMMAR.buttonTestId}']`
  )?.forEach((button) => setGrammarButtonEnabled(button, enabled));
  return enabled;
}
