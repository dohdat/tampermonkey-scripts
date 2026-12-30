import { TASK_TITLE_GRAMMAR_UNDO_BANNER_MESSAGE } from "../constants.js";
import { showUndoBanner } from "../notifications.js";

function resolveSelectionValue(value) {
  return Number.isInteger(value) ? value : null;
}

export function captureTitleInputSnapshot(input, options = {}) {
  return {
    value: String(input?.value || ""),
    selectionStart: resolveSelectionValue(input?.selectionStart),
    selectionEnd: resolveSelectionValue(input?.selectionEnd),
    titleLiterals: typeof input?.dataset?.titleLiterals === "string"
      ? input.dataset.titleLiterals
      : "",
    parsingActive: options.includeParsingActive === true
      ? input?.dataset?.titleParsingActive === "true"
      : null
  };
}

export function getTitleGrammarReplacement(input, snapshot, revisedTitle, isCurrent = true) {
  return isCurrent && input.value === snapshot.value ? String(revisedTitle || "").trim() : "";
}

function restoreTitleLiteralState(input, snapshot) {
  if (!input || !snapshot) {return;}
  if (snapshot.titleLiterals) {
    input.dataset.titleLiterals = snapshot.titleLiterals;
    return;
  }
  delete input.dataset.titleLiterals;
}

function restoreTitleSelection(input, snapshot) {
  if (
    !input ||
    !snapshot ||
    !Number.isInteger(snapshot.selectionStart) ||
    !Number.isInteger(snapshot.selectionEnd)
  ) {
    return;
  }
  if (typeof input.setSelectionRange === "function") {
    input.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd);
    return;
  }
  input.selectionStart = snapshot.selectionStart;
  input.selectionEnd = snapshot.selectionEnd;
}

export function restoreTitleInputSnapshot({
  input,
  snapshot,
  restoreParsingState = null,
  updatePreview = null,
  focus = true
} = {}) {
  if (!input || !snapshot) {return;}
  input.value = snapshot.value;
  restoreTitleLiteralState(input, snapshot);
  if (typeof restoreParsingState === "function" && snapshot.parsingActive !== null) {
    restoreParsingState(input, snapshot.parsingActive);
  }
  if (typeof updatePreview === "function") {
    updatePreview();
  }
  if (focus && typeof input.focus === "function") {
    input.focus();
  }
  restoreTitleSelection(input, snapshot);
}

export function showTaskTitleGrammarUndoBanner(undoHandler, message = TASK_TITLE_GRAMMAR_UNDO_BANNER_MESSAGE) {
  if (typeof undoHandler !== "function") {return;}
  showUndoBanner(message, undoHandler, {
    trackActivity: false
  });
}
