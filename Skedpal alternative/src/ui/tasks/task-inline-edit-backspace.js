import {
  buildTitleConversionHighlightsHtml,
  parseTitleLiteralList,
  pruneTitleLiteralList,
  serializeTitleLiteralList
} from "../title-date-utils.js";
import { resolveTrailingTitleConversionLiteral } from "../title-conversion-backspace.js";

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
  const result = buildTitleConversionHighlightsHtml(value, { literals });
  if (!result.hasRanges) {
    preview.textContent = "";
    preview.classList.add("opacity-0", "pointer-events-none");
    return;
  }
  preview.innerHTML = result.html;
  preview.classList.remove("opacity-0", "pointer-events-none");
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

function isCaretAtInputEnd(input) {
  const value = input?.value || "";
  const selectionStart = Number.isFinite(input?.selectionStart) ? input.selectionStart : value.length;
  const selectionEnd = Number.isFinite(input?.selectionEnd) ? input.selectionEnd : value.length;
  return selectionStart === selectionEnd && selectionEnd === value.length;
}

export function handleInlineTitleInputBackspace(event, input, preview) {
  if (!isPlainBackspace(event) || !isCaretAtInputEnd(input)) {
    return false;
  }
  const value = input?.value || "";
  const literals = readTitleLiterals(input, value);
  const result = resolveTrailingTitleConversionLiteral(value, { literals });
  if (!result.found) {
    return false;
  }
  addTitleLiteral(input, value, result.literal);
  event.preventDefault();
  updateInlineTitleConversionPreview(input, preview);
  input?.setSelectionRange?.(value.length, value.length);
  return true;
}
