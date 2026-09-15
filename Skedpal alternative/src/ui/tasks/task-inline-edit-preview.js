import {
  parseTitleLiteralList,
  pruneTitleLiteralList,
  serializeTitleLiteralList
} from "../title-date-utils.js";
import { renderInlineTaskTitleParserPreview } from "./task-title-parser-preview.js";

export function createInlineTitleConversionPreview(inputWrap, input) {
  const preview = document.createElement("div");
  preview.className = "task-title-parser-preview task-title-parser-preview--inline opacity-0 pointer-events-none";
  preview.setAttribute("data-test-skedpal", "task-title-inline-conversion-preview");
  inputWrap.appendChild(preview);

  function handleInlineTitleInput() {
    ensureInlineTitleParsingState(input, true);
    updateInlineTitleConversionPreview(input, preview);
  }

  function handleInlineTitleScroll() {
    updateInlineTitleConversionPreview(input, preview);
  }

  function handleInlineTitleLiteralClick(event) {
    const chip = event.target?.closest?.("[data-title-literal]");
    if (!chip) {return;}
    const literal = chip.dataset?.titleLiteral || "";
    if (!literal) {return;}
    const value = input.value || "";
    const stored = parseTitleLiteralList(input.dataset.titleLiterals);
    const literals = pruneTitleLiteralList(value, stored);
    if (!literals.includes(literal)) {
      input.dataset.titleLiterals = serializeTitleLiteralList([...literals, literal]);
      updateInlineTitleConversionPreview(input, preview);
    }
    event.preventDefault();
    event.stopPropagation();
  }

  function handleInlineTitlePreviewPointerDown(event) {
    event.preventDefault();
    input.focus();
  }

  input.addEventListener("input", handleInlineTitleInput);
  input.addEventListener("scroll", handleInlineTitleScroll);
  preview.addEventListener("click", handleInlineTitleLiteralClick);
  preview.addEventListener("pointerdown", handleInlineTitlePreviewPointerDown);
  updateInlineTitleConversionPreview(input, preview);

  return {
    preview,
    cleanup: () => {
      input.removeEventListener("input", handleInlineTitleInput);
      input.removeEventListener("scroll", handleInlineTitleScroll);
      preview.removeEventListener("click", handleInlineTitleLiteralClick);
      preview.removeEventListener("pointerdown", handleInlineTitlePreviewPointerDown);
      preview.remove();
    }
  };
}

export function updateInlineTitleConversionPreview(input, preview) {
  if (!input || !preview) {return;}
  const value = input.value || "";
  const stored = parseTitleLiteralList(input.dataset.titleLiterals);
  const literals = pruneTitleLiteralList(value, stored);
  if (literals.length) {
    input.dataset.titleLiterals = serializeTitleLiteralList(literals);
  } else {
    delete input.dataset.titleLiterals;
  }
  renderInlineTaskTitleParserPreview(input, preview, value, { literals });
}

export function ensureInlineTitleParsingState(input, isActive) {
  if (!input) {return;}
  input.dataset.titleParsingActive = isActive ? "true" : "false";
}
