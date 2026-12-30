import { GRAMMAR_FIX_SUCCESS_FEEDBACK_MS, TASK_TITLE_MAX_LENGTH, domRefs, grammarSuccessIconSvg, sparklesIconSvg } from "../constants.js";
import { state } from "../state/page-state.js";
import { updateTaskTitleHelper, updateTaskTitleConversionPreview } from "./task-form-ui.js";
import { isGrammarFixEnabled } from "./task-grammar-feature.js";
import { fixTaskTitleGrammar, getTaskTitleGrammarNotes } from "./task-ai.js";
import { getTaskNotesEditorValue } from "./task-notes.js";
import {
  captureTitleInputSnapshot,
  getTitleGrammarReplacement,
  restoreTitleInputSnapshot,
  showTaskTitleGrammarUndoBanner
} from "./task-title-grammar-undo.js";

const taskTitleGrammarSuccessTimers = new WeakMap();
const TASK_TITLE_GRAMMAR_DEFAULT_LABEL = "Fix grammar";
const TASK_TITLE_GRAMMAR_SUCCESS_LABEL = "Grammar fixed";

function setTaskTitleGrammarButtonLoading(button, isLoading) {
  if (!button) {return;}
  if (isLoading) {
    clearTaskTitleGrammarSuccessFeedback(button);
  }
  button.disabled = isLoading;
  button.dataset.loading = isLoading ? "true" : "false";
  button.setAttribute("aria-busy", isLoading ? "true" : "false");
}

export function clearTaskTitleGrammarSuccessFeedback(button) {
  if (!button) {return;}
  const timerId = taskTitleGrammarSuccessTimers.get(button);
  if (timerId) {
    clearTimeout(timerId);
    taskTitleGrammarSuccessTimers.delete(button);
  }
  button.dataset.success = "false";
  button.classList.remove("text-lime-300", "border-lime-400");
  button.innerHTML = sparklesIconSvg;
  button.setAttribute("data-skedpal-tooltip", TASK_TITLE_GRAMMAR_DEFAULT_LABEL);
  button.setAttribute("aria-label", TASK_TITLE_GRAMMAR_DEFAULT_LABEL);
}

function showTaskTitleGrammarSuccessFeedback(button) {
  if (!button) {return;}
  clearTaskTitleGrammarSuccessFeedback(button);
  button.dataset.success = "true";
  button.classList.add("text-lime-300", "border-lime-400");
  button.innerHTML = grammarSuccessIconSvg;
  button.setAttribute("data-skedpal-tooltip", TASK_TITLE_GRAMMAR_SUCCESS_LABEL);
  button.setAttribute("aria-label", TASK_TITLE_GRAMMAR_SUCCESS_LABEL);
  const timerId = setTimeout(() => {
    taskTitleGrammarSuccessTimers.delete(button);
    clearTaskTitleGrammarSuccessFeedback(button);
  }, GRAMMAR_FIX_SUCCESS_FEEDBACK_MS);
  taskTitleGrammarSuccessTimers.set(button, timerId);
}

function captureTaskTitleGrammarForm() {
  const idInput = document.getElementById("task-id");
  const originalTaskId = idInput?.value;
  const mode = state.taskFormMode;
  return () => state.taskFormMode === mode && idInput?.value === originalTaskId;
}

export async function handleTaskTitleGrammarButtonClick(event) {
  const button = event.currentTarget;
  if (!button || button.tagName !== "BUTTON" || !domRefs.taskTitleInput) {return;}
  event.preventDefault();
  if (!isGrammarFixEnabled()) {
    domRefs.taskTitleInput.focus();
    return;
  }
  const sourceTitle = domRefs.taskTitleInput.value || "";
  if (!sourceTitle.trim()) {
    domRefs.taskTitleInput.focus();
    return;
  }
  setTaskTitleGrammarButtonLoading(button, true);
  try {
    const isOriginalForm = captureTaskTitleGrammarForm();
    const previousSnapshot = captureTitleInputSnapshot(domRefs.taskTitleInput);
    const fixedTitle = await fixTaskTitleGrammar(sourceTitle, { notes: getTaskTitleGrammarNotes(getTaskNotesEditorValue()) });
    const nextTitle = getTitleGrammarReplacement(domRefs.taskTitleInput, previousSnapshot, fixedTitle, isOriginalForm());
    if (!nextTitle) {return;}
    domRefs.taskTitleInput.value = nextTitle.slice(0, TASK_TITLE_MAX_LENGTH);
    updateTaskTitleHelper();
    updateTaskTitleConversionPreview();
    showTaskTitleGrammarSuccessFeedback(button);
    showTaskTitleGrammarUndoBanner(() => {
      if (!isOriginalForm()) {return;}
      restoreTitleInputSnapshot({
        input: domRefs.taskTitleInput,
        snapshot: previousSnapshot,
        updatePreview: () => {
          updateTaskTitleHelper();
          updateTaskTitleConversionPreview();
        }
      });
    });
  } catch (error) {
    console.error("Failed to fix task title grammar.", error);
  } finally {
    setTaskTitleGrammarButtonLoading(button, false);
    domRefs.taskTitleInput?.focus();
  }
}
