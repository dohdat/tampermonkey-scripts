import { DEFAULT_FIX_GRAMMAR_PROMPT, domRefs, ICON_BUTTON_VARIANT_DEFAULT } from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { state } from "./state/page-state.js";
import { resolveFixGrammarPrompt } from "./tasks/task-grammar-feature.js";

export function initFixGrammarPromptDialog(persistSettings) {
  const {
    fixGrammarPromptDialog: dialog,
    fixGrammarPromptEditButton: editButton,
    fixGrammarPromptInput: input
  } = domRefs;
  const form = dialog?.querySelector("form");
  const saveButton = dialog?.querySelector('[data-test-skedpal="fix-grammar-prompt-save"]');
  const status = form?.querySelector('[data-test-skedpal="fix-grammar-prompt-status"]');
  if (!editButton || !input || !saveButton || !status) {return () => {};}

  editButton.textContent = "";
  buildIconButton({
    button: editButton,
    preset: "edit",
    variant: ICON_BUTTON_VARIANT_DEFAULT,
    label: "Edit Fix grammar prompt",
    iconTestId: "fix-grammar-prompt-edit-icon",
    labelTestId: "fix-grammar-prompt-edit-label"
  });
  const closeButtons = dialog.querySelectorAll("[data-fix-grammar-prompt-close]");

  function openPromptEditor() {
    if (dialog.open || saveButton.disabled) {return;}
    input.value = resolveFixGrammarPrompt(state.settingsCache.fixGrammarPrompt);
    status.textContent = "";
    dialog.showModal();
  }

  function closePromptEditor() {
    if (!saveButton.disabled) {dialog.close();}
  }

  function handleEscape(event) {
    if (saveButton.disabled) {event.preventDefault();}
  }

  async function savePrompt(event) {
    event.preventDefault();
    if (saveButton.disabled) {return;}
    const previousPrompt = state.settingsCache.fixGrammarPrompt;
    const prompt = resolveFixGrammarPrompt(input.value);
    const nextPrompt = prompt === DEFAULT_FIX_GRAMMAR_PROMPT ? "" : prompt;
    saveButton.disabled = true;
    status.textContent = "";
    try {
      await persistSettings({ fixGrammarPrompt: nextPrompt });
      dialog.close();
    } catch (error) {
      if (state.settingsCache.fixGrammarPrompt === nextPrompt) {
        state.settingsCache = { ...state.settingsCache, fixGrammarPrompt: previousPrompt };
      }
      status.textContent = "Could not save the prompt. Try again.";
      console.warn("Failed to save the Fix grammar prompt.", error);
    } finally {
      saveButton.disabled = false;
    }
  }

  editButton.addEventListener("click", openPromptEditor);
  form.addEventListener("submit", savePrompt);
  dialog.addEventListener("cancel", handleEscape);
  closeButtons.forEach((button) => button.addEventListener("click", closePromptEditor));
  return () => {
    editButton.removeEventListener("click", openPromptEditor);
    form.removeEventListener("submit", savePrompt);
    dialog.removeEventListener("cancel", handleEscape);
    closeButtons.forEach((button) => button.removeEventListener("click", closePromptEditor));
    if (dialog.open) {dialog.close();}
  };
}
