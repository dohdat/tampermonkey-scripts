import {
  buildTitleConversionHighlightsHtml,
  parseTitleLiteralList,
  pruneTitleLiteralList,
  serializeTitleLiteralList
} from "../title-date-utils.js";
import { resolveTrailingTitleConversionLiteral } from "../title-conversion-backspace.js";

function readTitleLiterals(input, value) {
  if (!input) {return [];}
  const stored = parseTitleLiteralList(input.dataset.titleLiterals);
  const pruned = pruneTitleLiteralList(value, stored);
  if (pruned.length) {
    input.dataset.titleLiterals = serializeTitleLiteralList(pruned);
  } else {
    delete input.dataset.titleLiterals;
  }
  return pruned;
}

function addTitleLiteral(input, value, literal) {
  if (!input || !literal) {return false;}
  const existing = readTitleLiterals(input, value);
  if (existing.includes(literal)) {return false;}
  input.dataset.titleLiterals = serializeTitleLiteralList([...existing, literal]);
  return true;
}

function updateAddTaskConversionPreview(input) {
  if (!input) {return;}
  const row = input.closest?.("[data-add-task-row]");
  const preview = row?.querySelector?.('[data-test-skedpal="task-add-conversion-preview"]');
  if (!preview) {return;}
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

function isAddTaskInput(input) {
  return input instanceof HTMLElement && Boolean(input.matches?.("[data-add-task-input]"));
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

function shouldHandleAddTaskBackspace(event, input) {
  if (!isAddTaskInput(input)) {
    return false;
  }
  if (!isPlainBackspace(event)) {
    return false;
  }
  return isCaretAtInputEnd(input);
}

export function handleAddTaskInputBackspace(event) {
  const input = event?.target;
  if (!shouldHandleAddTaskBackspace(event, input)) {
    return false;
  }
  const value = input.value || "";
  const literals = readTitleLiterals(input, value);
  const result = resolveTrailingTitleConversionLiteral(value, { literals });
  if (!result.found) {
    return false;
  }
  addTitleLiteral(input, value, result.literal);
  event.preventDefault();
  updateAddTaskConversionPreview(input);
  const caret = input.value.length;
  input.setSelectionRange?.(caret, caret);
  return true;
}
