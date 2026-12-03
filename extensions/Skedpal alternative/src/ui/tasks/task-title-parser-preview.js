import {
  buildTitleConversionPreviewHtml,
  getTitleConversionRanges
} from "../title-date-utils.js";
import {
  ONE,
  TASK_TITLE_INLINE_FALLBACK_FONT_SIZE_PX,
  TASK_TITLE_INLINE_FALLBACK_LINE_HEIGHT_RATIO,
  TWO
} from "../constants.js";

const HIGHLIGHTED_INPUT_CLASS = "task-title-parser-input--highlighted";

function readPixelValue(value, fallback = 0) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function resolveLineHeight(styles) {
  const lineHeight = readPixelValue(styles?.lineHeight);
  if (lineHeight > 0) {return lineHeight;}
  return readPixelValue(
    styles?.fontSize,
    TASK_TITLE_INLINE_FALLBACK_FONT_SIZE_PX
  ) * TASK_TITLE_INLINE_FALLBACK_LINE_HEIGHT_RATIO;
}

function canSyncPreviewTypography(input, preview) {
  const doc = input?.ownerDocument;
  const view = doc?.defaultView;
  return Boolean(preview?.style && typeof view?.getComputedStyle === "function");
}

function syncPreviewTypography(input, preview) {
  if (!canSyncPreviewTypography(input, preview)) {return;}
  const styles = input.ownerDocument.defaultView.getComputedStyle(input);
  preview.style.fontFamily = styles.fontFamily;
  preview.style.fontSize = styles.fontSize;
  preview.style.fontStyle = styles.fontStyle;
  preview.style.fontVariant = styles.fontVariant;
  preview.style.fontWeight = styles.fontWeight;
  preview.style.letterSpacing = styles.letterSpacing;
  preview.style.lineHeight = styles.lineHeight;
  preview.style.textTransform = styles.textTransform;
}

function isInlinePreview(preview) {
  return Boolean(preview?.classList?.contains?.("task-title-parser-preview--inline"));
}

function syncPreviewInputBox(input, preview) {
  if (isInlinePreview(preview) || !canSyncPreviewTypography(input, preview)) {return;}
  const styles = input.ownerDocument.defaultView.getComputedStyle(input);
  const top = readPixelValue(styles.borderTopWidth) + readPixelValue(styles.paddingTop);
  const right = readPixelValue(styles.borderRightWidth) + readPixelValue(styles.paddingRight);
  const bottom = readPixelValue(styles.borderBottomWidth) + readPixelValue(styles.paddingBottom);
  const left = readPixelValue(styles.borderLeftWidth) + readPixelValue(styles.paddingLeft);
  preview.style.padding = `${top}px ${right}px ${bottom}px ${left}px`;
}

export function syncTaskTitleParserPreviewLayout(input, preview) {
  if (!preview || !input?.classList?.contains?.(HIGHLIGHTED_INPUT_CLASS)) {return;}
  syncPreviewTypography(input, preview);
  syncPreviewInputBox(input, preview);
  preview.scrollLeft = input.scrollLeft || 0;
}

function canRenderMeasuredPreview(input, preview) {
  const doc = input?.ownerDocument;
  const view = doc?.defaultView;
  return Boolean(
    doc?.body &&
    typeof doc.createElement === "function" &&
    typeof view?.getComputedStyle === "function" &&
    typeof input.getBoundingClientRect === "function" &&
    typeof preview.getBoundingClientRect === "function"
  );
}

function measureTextWidth(doc, styles, text) {
  const probe = doc.createElement("span");
  probe.textContent = text || "";
  probe.style.position = "absolute";
  probe.style.left = "-9999px";
  probe.style.top = "-9999px";
  probe.style.visibility = "hidden";
  probe.style.whiteSpace = "pre";
  probe.style.fontFamily = styles.fontFamily;
  probe.style.fontSize = styles.fontSize;
  probe.style.fontStyle = styles.fontStyle;
  probe.style.fontVariant = styles.fontVariant;
  probe.style.fontWeight = styles.fontWeight;
  probe.style.letterSpacing = styles.letterSpacing;
  probe.style.textTransform = styles.textTransform;
  doc.body.appendChild(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

function trimRangeToVisibleText(title, range) {
  const rawText = title.slice(range.start, range.end);
  const leading = rawText.match(/^\s*/)?.[0]?.length || 0;
  const trailing = rawText.match(/\s*$/)?.[0]?.length || 0;
  const start = range.start + leading;
  const end = range.end - trailing;
  if (start >= end) {return null;}
  return {
    start,
    end,
    literal: rawText,
    text: title.slice(start, end)
  };
}

function buildMeasuredPreviewContext(input, preview) {
  const doc = input.ownerDocument;
  const styles = doc.defaultView.getComputedStyle(input);
  const inputRect = input.getBoundingClientRect();
  const previewRect = preview.getBoundingClientRect();
  const lineHeight = resolveLineHeight(styles);
  const inputHeight = inputRect.height || input.clientHeight || lineHeight;
  const inputOffsetLeft = (inputRect.left || 0) - (previewRect.left || 0);
  const inputOffsetTop = (inputRect.top || 0) - (previewRect.top || 0);
  const paddingLeft = readPixelValue(styles.paddingLeft);
  return {
    doc,
    styles,
    lineHeight,
    inputOffsetLeft,
    inputScrollLeft: input.scrollLeft || 0,
    paddingLeft,
    top: inputOffsetTop + Math.max(0, (inputHeight - lineHeight) / TWO)
  };
}

function appendMeasuredHighlightSpan(preview, title, visibleRange, context) {
  const { doc, styles, inputOffsetLeft, inputScrollLeft, paddingLeft, lineHeight, top } = context;
  const beforeWidth = measureTextWidth(doc, styles, title.slice(0, visibleRange.start));
  const highlightWidth = measureTextWidth(doc, styles, visibleRange.text);
  const span = doc.createElement("span");
  span.className = "bg-lime-400/10 text-lime-300";
  span.setAttribute("data-test-skedpal", "task-title-conversion-highlight");
  span.dataset.titleLiteral = visibleRange.literal;
  span.textContent = visibleRange.text;
  span.style.position = "absolute";
  span.style.display = "block";
  span.style.overflow = "hidden";
  span.style.left = `${inputOffsetLeft + paddingLeft + beforeWidth - inputScrollLeft}px`;
  span.style.top = `${top}px`;
  span.style.width = `${Math.max(ONE, highlightWidth)}px`;
  span.style.height = `${lineHeight}px`;
  preview.appendChild(span);
}

export function clearTaskTitleParserPreview(input, preview) {
  if (preview) {
    preview.textContent = "";
    preview.classList.add("opacity-0", "pointer-events-none");
  }
  input?.classList?.remove(HIGHLIGHTED_INPUT_CLASS);
}

export function renderTaskTitleParserPreview(input, preview, value, options = {}) {
  if (!input || !preview) {return { html: "", hasRanges: false };}
  const result = buildTitleConversionPreviewHtml(value, options);
  if (!result.hasRanges) {
    clearTaskTitleParserPreview(input, preview);
    return result;
  }
  preview.innerHTML = result.html;
  input.classList.add(HIGHLIGHTED_INPUT_CLASS);
  syncTaskTitleParserPreviewLayout(input, preview);
  preview.classList.remove("opacity-0", "pointer-events-none");
  return result;
}

export function renderInlineTaskTitleParserPreview(input, preview, value, options = {}) {
  if (!input || !preview) {return { html: "", hasRanges: false };}
  const title = typeof value === "string" ? value : "";
  const ranges = getTitleConversionRanges(title, options);
  if (!ranges.length) {
    clearTaskTitleParserPreview(input, preview);
    return { html: "", hasRanges: false };
  }
  if (!canRenderMeasuredPreview(input, preview)) {
    return renderTaskTitleParserPreview(input, preview, value, options);
  }

  syncPreviewTypography(input, preview);
  const context = buildMeasuredPreviewContext(input, preview);
  preview.textContent = "";
  ranges.forEach((range) => {
    const visibleRange = trimRangeToVisibleText(title, range);
    if (!visibleRange) {return;}
    appendMeasuredHighlightSpan(preview, title, visibleRange, context);
  });
  preview.classList.remove("opacity-0", "pointer-events-none");
  input.classList.add(HIGHLIGHTED_INPUT_CLASS);
  return { html: preview.innerHTML || "", hasRanges: true };
}
