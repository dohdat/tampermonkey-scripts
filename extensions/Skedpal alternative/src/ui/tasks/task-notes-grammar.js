import {
  GRAMMAR_FIX_SUCCESS_FEEDBACK_MS,
  SIX_THOUSAND_FIVE_HUNDRED,
  TASK_NOTES_CHECKLIST_SELECTION,
  TASK_NOTES_GRAMMAR,
  TASK_TITLE_MAX_LENGTH,
  TASK_TITLE_GRAMMAR_UNDO_BANNER_MESSAGE,
  grammarSuccessIconSvg,
  sparklesIconSvg
} from "../constants.js";
import { buildIconButton } from "../icon-button.js";
import { showUndoBanner } from "../notifications.js";
import { requestTaskNotesGrammar } from "./task-ai.js";
import { isGrammarFixEnabled, preserveTaskTitleRewrite, setGrammarButtonEnabled } from "./task-grammar-feature.js";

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

function getSuggestedTitle(value, originalTitle, groups, correctedGroups) {
  if (!originalTitle || typeof value !== "string") {return "";}
  const checklist = [];
  const context = [];
  groups.forEach((group, index) => {
    const inChecklist = group[0].node.parentElement.closest(TASK_NOTES_CHECKLIST_SELECTION.rootSelector);
    const details = inChecklist ? checklist : context;
    details.push(group.map(({ original }) => original).join(""), correctedGroups[index].join(""));
  });
  const title = preserveTaskTitleRewrite(originalTitle, value.replace(/\s+/g, " ").trim(), { checklist, context: context.join(" ") });
  return title.length <= TASK_TITLE_MAX_LENGTH && title !== originalTitle ? title : "";
}

async function applyNotesGrammarResult({ holder, canApply, onApply, getTitle, replaceTitle }, edits, title, revisedTitle) {
  let titleChanged = false;
  try {
    if (edits.length) {
      edits.forEach(({ node, corrected }) => { node.data = corrected; });
      await onApply();
    }
    if (revisedTitle && canApply() && getTitle() === title) {
      titleChanged = await replaceTitle?.(title, revisedTitle);
    }
  } catch (error) {
    await restoreNotes();
    throw error;
  }
  if (!edits.length && !titleChanged) {return null;}
  return async function undoNotesGrammar() {
    await restoreNotes();
    if (titleChanged) {await replaceTitle(revisedTitle, title);}
  };

  async function restoreNotes() {
    if (!edits.length || !canApply() || !edits.every(({ node, corrected }) => holder.contains(node) && node.data === corrected)) {return;}
    edits.forEach(({ node, original }) => { node.data = original; });
    await onApply();
  }
}

export async function fixTaskNotesGrammar({ holder, canApply, onApply, getTitle = () => "", replaceTitle, request = requestTaskNotesGrammar }) {
  if (!canApply()) {return null;}
  const groups = readNotesTextGroups(holder);
  if (!groups.length) {return null;}
  const title = getTitle() || "";
  const response = await request(groups.map((group) => group.map(({ original }) => original)), { title });
  if (!canApply() || !matchesTextGroups(groups, readNotesTextGroups(holder))) {return null;}
  const correctedGroups = Array.isArray(response) ? response : response?.notes;
  const edits = getNotesGrammarEdits(groups, correctedGroups);
  const revisedTitle = getSuggestedTitle(response?.suggestedTitle, title, groups, correctedGroups);
  return applyNotesGrammarResult({ holder, canApply, onApply, getTitle, replaceTitle }, edits, title, revisedTitle);
}

function setNotesGrammarFeedback(button, label, icon = sparklesIconSvg) {
  button.children[0].innerHTML = icon;
  button.children[1].textContent = label;
  button.setAttribute("aria-label", label);
  button.setAttribute("data-skedpal-tooltip", label);
}

function showNotesGrammarResult(actions, button, undo) {
  const { unchangedLabel, undoLabel, successLabel } = TASK_NOTES_GRAMMAR;
  if (!undo) {
    setNotesGrammarFeedback(button, unchangedLabel);
    return null;
  }
  button.dataset.success = "true";
  if (actions.closest?.(":popover-open")) {
    setNotesGrammarFeedback(button, undoLabel, grammarSuccessIconSvg);
    return undo;
  }
  setNotesGrammarFeedback(button, successLabel, grammarSuccessIconSvg);
  showUndoBanner(TASK_TITLE_GRAMMAR_UNDO_BANNER_MESSAGE, undo, { trackActivity: false });
  return null;
}

export function addTaskNotesGrammarButton(actions, fixGrammar, titleTarget) {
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
  setGrammarButtonEnabled(button, isGrammarFixEnabled());

  function resetFeedback() {
    inlineUndo = null;
    delete button.dataset.success;
    setNotesGrammarFeedback(button, label);
  }

  function finishFeedback() {
    if (disposed) {return;}
    delete button.dataset.loading;
    button.removeAttribute("aria-busy");
    setGrammarButtonEnabled(button, isGrammarFixEnabled());
    feedbackTimer = setTimeout(resetFeedback, inlineUndo ? SIX_THOUSAND_FIVE_HUNDRED : GRAMMAR_FIX_SUCCESS_FEEDBACK_MS);
  }

  async function handleNotesGrammarClick(event) {
    event.preventDefault();
    event.stopPropagation();
    if (button.disabled || !isGrammarFixEnabled()) {return;}
    clearTimeout(feedbackTimer);
    if (inlineUndo) {
      const undo = inlineUndo;
      resetFeedback();
      button.disabled = true;
      try {
        await undo();
      } catch (error) {
        setNotesGrammarFeedback(button, errorLabel);
        console.warn("Failed to undo notes grammar fix.", error);
      } finally {
        setGrammarButtonEnabled(button, isGrammarFixEnabled());
      }
      return;
    }
    button.disabled = true;
    button.dataset.loading = "true";
    button.setAttribute("aria-busy", "true");
    delete button.dataset.success;
    setNotesGrammarFeedback(button, busyLabel);
    try {
      const undo = await fixGrammar(titleTarget);
      if (!disposed) {inlineUndo = showNotesGrammarResult(actions, button, undo);}
      else if (undo) {showUndoBanner(TASK_TITLE_GRAMMAR_UNDO_BANNER_MESSAGE, undo, { trackActivity: false });}
    } catch (error) {
      if (disposed) {return;}
      setNotesGrammarFeedback(button, errorLabel);
      console.warn("Failed to fix notes grammar.", error);
    } finally {
      finishFeedback();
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
