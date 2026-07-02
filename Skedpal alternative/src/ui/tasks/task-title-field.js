import { TASK_TITLE_MAX_LENGTH, domRefs } from "../constants.js";
import {
  buildTitleConversionHighlightsHtml,
  parseTitleLiteralList,
  pruneTitleLiteralList,
  serializeTitleLiteralList
} from "../title-date-utils.js";
import { resolveTrailingTitleConversionLiteral } from "../title-conversion-backspace.js";

function getTitleNodes() {
  return {
    input: domRefs.taskTitleInput,
    helper: domRefs.taskTitleHelper,
    preview: domRefs.taskTitleConversionPreview
  };
}

export function setTaskTitleValue(value) {
  const { input } = getTitleNodes();
  if (!input) {return;}
  input.maxLength = TASK_TITLE_MAX_LENGTH;
  input.value = value;
  delete input.dataset.titleLiterals;
  updateTaskTitleHelper();
  updateTaskTitleConversionPreview();
}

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
  const next = [...existing, literal];
  input.dataset.titleLiterals = serializeTitleLiteralList(next);
  return true;
}

export function updateTaskTitleHelper() {
  const { input, helper } = getTitleNodes();
  if (!input || !helper) {return;}
  const length = input.value?.length || 0;
  helper.textContent = `${length}/${TASK_TITLE_MAX_LENGTH}`;
  helper.classList.toggle("text-orange-300", length >= TASK_TITLE_MAX_LENGTH);
}

export function updateTaskTitleConversionPreview() {
  const { input, preview } = getTitleNodes();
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

export function handleTaskTitleConversionPreviewClick(event) {
  const { input } = getTitleNodes();
  if (!input) {return;}
  const chip = event.target?.closest?.("[data-title-literal]");
  const literal = chip?.dataset?.titleLiteral || "";
  if (!literal) {return;}
  const value = input.value || "";
  if (!addTitleLiteral(input, value, literal)) {return;}
  updateTaskTitleConversionPreview();
  event.preventDefault();
  event.stopPropagation();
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

function shouldHandleTaskTitleBackspace(event, input) {
  if (!input || event?.target !== input || !isPlainBackspace(event)) {
    return false;
  }
  const value = input.value || "";
  const selectionStart = Number.isFinite(input.selectionStart) ? input.selectionStart : value.length;
  const selectionEnd = Number.isFinite(input.selectionEnd) ? input.selectionEnd : value.length;
  return selectionStart === selectionEnd && selectionEnd === value.length;
}

export function handleTaskTitleInputBackspace(event) {
  const { input } = getTitleNodes();
  if (!shouldHandleTaskTitleBackspace(event, input)) {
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
  updateTaskTitleConversionPreview();
  input.setSelectionRange?.(value.length, value.length);
  return true;
}
