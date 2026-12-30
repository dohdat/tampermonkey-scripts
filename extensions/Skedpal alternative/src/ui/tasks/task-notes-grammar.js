import {
  GRAMMAR_FIX_SUCCESS_FEEDBACK_MS,
  SIX_THOUSAND_FIVE_HUNDRED,
  TASK_NOTES_GRAMMAR,
  TASK_TITLE_MAX_LENGTH,
  TASK_TITLE_GRAMMAR_UNDO_BANNER_MESSAGE,
  grammarSuccessIconSvg,
  sparklesIconSvg
} from "../constants.js";
import { buildIconButton } from "../icon-button.js";
import { showUndoBanner } from "../notifications.js";
import { showTooltipFeedback } from "../tooltip.js";
import { requestTaskNotesGrammar } from "./task-ai.js";
import { isGrammarFixEnabled, setGrammarButtonEnabled } from "./task-grammar-feature.js";

function readEditableText(field) {
  const walker = field.ownerDocument.createTreeWalker(field, NodeFilter.SHOW_TEXT);
  const fragments = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const protectedParent = node.parentElement.closest(TASK_NOTES_GRAMMAR.protectedSelector);
    if (protectedParent && field.contains(protectedParent)) {continue;}
    const original = node.data;
    if (original.trim()) {fragments.push({ node, original });}
  }
  return fragments;
}

function readNotesTextGroups(holder) {
  return Array.from(holder.querySelectorAll(TASK_NOTES_GRAMMAR.textSelector), readEditableText)
    .filter((group) => group.length);
}

function matchesTextGroups(groups, currentGroups) {
  return groups.length === currentGroups.length && groups.every((group, groupIndex) => {
    const currentGroup = currentGroups[groupIndex];
    return group.length === currentGroup.length && group.every(({ node, original }, index) => (
      node === currentGroup[index].node && original === currentGroup[index].original
    ));
  });
}

function getCorrectedText(original, correction) {
  const text = typeof correction === "string" ? correction.trim() : "";
  const originalText = original.trim();
  if (!text || String(text.match(/\r\n|\r|\n/g)) !== String(originalText.match(/\r\n|\r|\n/g))) {
    throw new Error("Notes grammar response changed the text structure.");
  }
  const start = original.indexOf(originalText);
  return original.slice(0, start) + text + original.slice(start + originalText.length);
}

function getNotesGrammarEdits(groups, response) {
  if (!Array.isArray(response) || response.length !== groups.length) {
    throw new Error("Notes grammar response did not match the notes.");
  }
  return groups.flatMap((group, groupIndex) => {
    const correctedGroup = response[groupIndex];
    if (!Array.isArray(correctedGroup) || correctedGroup.length !== group.length) {
      throw new Error("Notes grammar response did not match the notes.");
    }
    return group.map(({ node, original }, index) => ({
      node,
      original,
      corrected: getCorrectedText(original, correctedGroup[index])
    })).filter(({ original, corrected }) => original !== corrected);
  });
}

function getSuggestedTitle(value, originalTitle) {
  if (!originalTitle || typeof value !== "string") {return "";}
  const title = value.replace(/\s+/g, " ").trim();
  return title.length <= TASK_TITLE_MAX_LENGTH && title !== originalTitle ? title : "";
}

export async function fixTaskNotesGrammar({ holder, canApply, onApply, getTitle, onTitleSuggestion, request = requestTaskNotesGrammar }) {
  if (!canApply()) {return null;}
  const groups = readNotesTextGroups(holder);
  if (!groups.length) {return null;}
  const title = getTitle?.()?.trim() || "";
  const response = await request(groups.map((group) => group.map(({ original }) => original)), { title });
  if (!canApply() || !matchesTextGroups(groups, readNotesTextGroups(holder))) {return null;}
  const edits = getNotesGrammarEdits(groups, Array.isArray(response) ? response : response?.notes);
  const suggestion = getSuggestedTitle(response?.suggestedTitle, title);
  if (suggestion && getTitle?.()?.trim() === title) {onTitleSuggestion?.(suggestion);}
  if (!edits.length) {return null;}
  edits.forEach(({ node, corrected }) => { node.data = corrected; });
  onApply();

  return function undoNotesGrammar() {
    if (!canApply() || !edits.every(({ node, corrected }) => holder.contains(node) && node.data === corrected)) {
      return;
    }
    edits.forEach(({ node, original }) => { node.data = original; });
    onApply();
  };
}

function setNotesGrammarFeedback(button, label, icon = sparklesIconSvg) {
  button.children[0].innerHTML = icon;
  button.children[1].textContent = label;
  button.setAttribute("aria-label", label);
  button.setAttribute("data-skedpal-tooltip", label);
}

function showNotesGrammarResult(actions, button, undo, suggestedTitle) {
  const { suggestedTitleLabel, unchangedLabel, undoLabel, successLabel } = TASK_NOTES_GRAMMAR;
  const suggestion = suggestedTitle ? `${suggestedTitleLabel}: ${suggestedTitle}` : "";
  if (!undo) {
    setNotesGrammarFeedback(button, suggestion || unchangedLabel);
    return null;
  }
  button.dataset.success = "true";
  if (actions.closest?.(":popover-open")) {
    setNotesGrammarFeedback(button, suggestion ? `${suggestion} · ${undoLabel}` : undoLabel, grammarSuccessIconSvg);
    return undo;
  }
  setNotesGrammarFeedback(button, suggestion || successLabel, grammarSuccessIconSvg);
  showUndoBanner(TASK_TITLE_GRAMMAR_UNDO_BANNER_MESSAGE, undo, { trackActivity: false });
  return null;
}

export function addTaskNotesGrammarButton(actions, fixGrammar) {
  if (typeof fixGrammar !== "function") {return () => {};}
  const { buttonTestId, label, busyLabel, errorLabel } = TASK_NOTES_GRAMMAR;
  const button = buildIconButton({
    label,
    iconSvg: sparklesIconSvg,
    className: "task-notes-section__action",
    testId: buttonTestId,
    iconTestId: `${buttonTestId}-icon`,
    labelTestId: `${buttonTestId}-label`
  });
  let feedbackTimer = null;
  let disposed = false;
  let inlineUndo = null;
  let clearTooltipFeedback = null;
  setGrammarButtonEnabled(button, isGrammarFixEnabled());

  function resetFeedback() {
    clearTooltipFeedback?.();
    clearTooltipFeedback = null;
    inlineUndo = null;
    delete button.dataset.success;
    setNotesGrammarFeedback(button, label);
  }

  function finishFeedback(suggestedTitle) {
    if (disposed) {return;}
    delete button.dataset.loading;
    button.removeAttribute("aria-busy");
    setGrammarButtonEnabled(button, isGrammarFixEnabled());
    if (suggestedTitle) {clearTooltipFeedback = showTooltipFeedback(button);}
    feedbackTimer = setTimeout(resetFeedback, inlineUndo || suggestedTitle ? SIX_THOUSAND_FIVE_HUNDRED : GRAMMAR_FIX_SUCCESS_FEEDBACK_MS);
  }

  async function handleNotesGrammarClick(event) {
    event.preventDefault();
    event.stopPropagation();
    if (button.disabled || !isGrammarFixEnabled()) {return;}
    clearTimeout(feedbackTimer);
    if (inlineUndo) {
      inlineUndo();
      resetFeedback();
      return;
    }
    clearTooltipFeedback?.();
    clearTooltipFeedback = null;
    button.disabled = true;
    button.dataset.loading = "true";
    button.setAttribute("aria-busy", "true");
    delete button.dataset.success;
    setNotesGrammarFeedback(button, busyLabel);
    let suggestedTitle = "";
    try {
      const undo = await fixGrammar((title) => { suggestedTitle = title; });
      if (!disposed) {inlineUndo = showNotesGrammarResult(actions, button, undo, suggestedTitle);}
    } catch (error) {
      if (disposed) {return;}
      suggestedTitle = "";
      setNotesGrammarFeedback(button, errorLabel);
      console.warn("Failed to fix notes grammar.", error);
    } finally {
      finishFeedback(suggestedTitle);
    }
  }

  button.addEventListener("click", handleNotesGrammarClick);
  actions.appendChild(button);
  return () => {
    disposed = true;
    clearTimeout(feedbackTimer);
    resetFeedback();
    button.removeEventListener("click", handleNotesGrammarClick);
  };
}
