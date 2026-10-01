import {
  parseTitleLiteralList,
  pruneTitleLiteralList,
  serializeTitleLiteralList
} from "../title-date-utils.js";
import { resolveTitleConversionLiteralForBackspace } from "../title-conversion-backspace.js";
import { renderTaskTitleParserPreview } from "./task-title-parser-preview.js";

function readTitleLiterals(input, value) {
  const stored = parseTitleLiteralList(input?.dataset?.titleLiterals);
  const literals = pruneTitleLiteralList(value, stored);
  if (!input) {return literals;}
  if (literals.length) {
    input.dataset.titleLiterals = serializeTitleLiteralList(literals);
  } else {
    delete input.dataset.titleLiterals;
  }
  return literals;
}

function addTitleLiteral(input, value, literal) {
  if (!input || !literal) {return;}
  const literals = readTitleLiterals(input, value);
  if (literals.includes(literal)) {return;}
  input.dataset.titleLiterals = serializeTitleLiteralList([...literals, literal]);
}

function updateInlineTitleConversionPreview(input, preview) {
  if (!input || !preview) {return;}
  const value = input.value || "";
  const literals = readTitleLiterals(input, value);
  renderTaskTitleParserPreview(input, preview, value, { literals });
}

function isPlainBackspace(event) {
  return Boolean(
    event?.key === "Backspace" &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

function hasCollapsedCaret(input) {
  const value = input?.value || "";
  const selectionStart = Number.isFinite(input?.selectionStart) ? input.selectionStart : value.length;
  const selectionEnd = Number.isFinite(input?.selectionEnd) ? input.selectionEnd : value.length;
  return selectionStart === selectionEnd;
}

export function handleInlineTitleInputBackspace(event, input, preview) {
  if (!isPlainBackspace(event) || !hasCollapsedCaret(input)) {
    return false;
  }
  const value = input?.value || "";
  const literals = readTitleLiterals(input, value);
  const result = resolveTitleConversionLiteralForBackspace(value, {
    cursor: input?.selectionEnd,
    literals
  });
  if (!result.found) {
    return false;
  }
  addTitleLiteral(input, value, result.literal);
  event.preventDefault();
  updateInlineTitleConversionPreview(input, preview);
  input?.setSelectionRange?.(value.length, value.length);
  return true;
}
