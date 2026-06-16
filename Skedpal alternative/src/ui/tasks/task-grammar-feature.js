import { state } from "../state/page-state.js";

export function isGrammarFixEnabled(settings = state.settingsCache) {
  return settings?.fixGrammarEnabled === true;
}

function setGrammarButtonEnabled(button, enabled) {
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
    "[data-test-skedpal='task-title-grammar-btn'], [data-test-skedpal='task-title-inline-grammar-btn'], [data-add-task-grammar-button]"
  )?.forEach((button) => setGrammarButtonEnabled(button, enabled));
  return enabled;
}
