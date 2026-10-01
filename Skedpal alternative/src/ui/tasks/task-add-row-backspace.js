import {
  parseTitleLiteralList,
  pruneTitleLiteralList,
  serializeTitleLiteralList
} from "../title-date-utils.js";
import { resolveTitleConversionLiteralForBackspace } from "../title-conversion-backspace.js";
import { renderTaskTitleParserPreview } from "./task-title-parser-preview.js";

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
  renderTaskTitleParserPreview(input, preview, value, { literals });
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

function hasCollapsedCaret(input) {
  const value = input?.value || "";
  const selectionStart = Number.isFinite(input?.selectionStart) ? input.selectionStart : value.length;
  const selectionEnd = Number.isFinite(input?.selectionEnd) ? input.selectionEnd : value.length;
  return selectionStart === selectionEnd;
}

function shouldHandleAddTaskBackspace(event, input) {
  if (!isAddTaskInput(input)) {
    return false;
  }
  if (!isPlainBackspace(event)) {
    return false;
  }
  return hasCollapsedCaret(input);
}

export function handleAddTaskInputBackspace(event) {
  const input = event?.target;
  if (!shouldHandleAddTaskBackspace(event, input)) {
    return false;
  }
  const value = input.value || "";
  const literals = readTitleLiterals(input, value);
  const result = resolveTitleConversionLiteralForBackspace(value, {
    cursor: input.selectionEnd,
    literals
  });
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
