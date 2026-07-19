import assert from "assert";
import { describe, it } from "mocha";
import {
  clearTaskTitleParserPreview,
  renderInlineTaskTitleParserPreview,
  renderTaskTitleParserPreview
} from "../src/ui/tasks/task-title-parser-preview.js";

function buildFakeElement() {
  const classes = new Set();
  return {
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name)
    },
    innerHTML: "",
    scrollLeft: 0,
    textContent: ""
  };
}

function buildMeasuredElement(tagName = "div", widthPerChar = 8) {
  const element = buildFakeElement();
  element.tagName = tagName.toUpperCase();
  element.children = [];
  element.style = {};
  element.dataset = {};
  element.ownerDocument = null;
  element.appendChild = (child) => {
    child.parentElement = element;
    element.children.push(child);
    return child;
  };
  element.remove = () => {
    if (!element.parentElement) {return;}
    element.parentElement.children = element.parentElement.children.filter((child) => child !== element);
    element.parentElement = null;
  };
  element.setAttribute = (name, value) => {
    element.attributes = element.attributes || {};
    element.attributes[name] = value;
    if (name.startsWith("data-")) {
      const key = name
        .slice("data-".length)
        .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      element.dataset[key] = value;
    }
  };
  element.getBoundingClientRect = () => ({
    left: element.rectLeft || 0,
    top: element.rectTop || 0,
    width: (element.textContent || "").length * widthPerChar,
    height: element.rectHeight || 24
  });
  return element;
}

function buildMeasuredDocument(styleOverrides = {}) {
  const body = buildMeasuredElement("body");
  const computedStyles = {
    fontFamily: "Inter, sans-serif",
    fontSize: "14px",
    fontStyle: "normal",
    fontVariant: "normal",
    fontWeight: "600",
    letterSpacing: "0px",
    lineHeight: "20px",
    paddingLeft: "2px",
    textTransform: "none",
    ...styleOverrides
  };
  const doc = {
    body,
    defaultView: {
      getComputedStyle: () => computedStyles
    },
    createElement: (tagName) => {
      const element = buildMeasuredElement(tagName);
      element.ownerDocument = doc;
      return element;
    }
  };
  body.ownerDocument = doc;
  return doc;
}

describe("task title parser preview", () => {
  it("no-ops when required preview nodes are unavailable", () => {
    assert.deepStrictEqual(renderTaskTitleParserPreview(null, buildFakeElement(), "Pay tomorrow"), {
      html: "",
      hasRanges: false
    });
    assert.deepStrictEqual(renderTaskTitleParserPreview(buildFakeElement(), null, "Pay tomorrow"), {
      html: "",
      hasRanges: false
    });
    assert.doesNotThrow(() => clearTaskTitleParserPreview(null, null));
  });

  it("renders full title highlights and clears highlighted input state", () => {
    const input = buildFakeElement();
    input.scrollLeft = 12;
    const preview = buildFakeElement();

    const result = renderTaskTitleParserPreview(input, preview, "Pay rent tomorrow", {
      referenceDate: new Date(2026, 0, 6)
    });

    assert.strictEqual(result.hasRanges, true);
    assert.ok(preview.innerHTML.includes("Pay rent"));
    assert.ok(preview.innerHTML.includes("task-title-conversion-highlight"));
    assert.strictEqual(preview.scrollLeft, 12);
    assert.strictEqual(input.classList.contains("task-title-parser-input--highlighted"), true);

    renderTaskTitleParserPreview(input, preview, "Pay rent", {
      referenceDate: new Date(2026, 0, 6)
    });

    assert.strictEqual(preview.textContent, "");
    assert.strictEqual(preview.classList.contains("opacity-0"), true);
    assert.strictEqual(input.classList.contains("task-title-parser-input--highlighted"), false);
  });

  it("syncs full preview typography from the input before hiding parsed title text", () => {
    const doc = buildMeasuredDocument({
      fontFamily: "Inter",
      fontSize: "13px",
      fontStyle: "italic",
      fontVariant: "small-caps",
      fontWeight: "500",
      letterSpacing: "1px",
      lineHeight: "18px",
      paddingTop: "7px",
      paddingRight: "22px",
      paddingBottom: "8px",
      paddingLeft: "11px",
      borderTopWidth: "1px",
      borderRightWidth: "2px",
      borderBottomWidth: "3px",
      borderLeftWidth: "4px",
      textTransform: "uppercase"
    });
    const input = doc.createElement("input");
    const preview = doc.createElement("div");
    input.ownerDocument = doc;
    preview.ownerDocument = doc;

    renderTaskTitleParserPreview(input, preview, "Pay bill tomorrow", {
      referenceDate: new Date(2026, 0, 6)
    });

    assert.strictEqual(preview.style.fontFamily, "Inter");
    assert.strictEqual(preview.style.fontSize, "13px");
    assert.strictEqual(preview.style.fontStyle, "italic");
    assert.strictEqual(preview.style.fontVariant, "small-caps");
    assert.strictEqual(preview.style.fontWeight, "500");
    assert.strictEqual(preview.style.letterSpacing, "1px");
    assert.strictEqual(preview.style.lineHeight, "18px");
    assert.strictEqual(preview.style.padding, "8px 24px 11px 15px");
    assert.strictEqual(preview.style.textTransform, "uppercase");
  });

  it("keeps inline preview box alignment on the measured inline path", () => {
    const doc = buildMeasuredDocument({
      paddingTop: "7px",
      paddingRight: "22px",
      paddingBottom: "8px",
      paddingLeft: "11px",
      borderTopWidth: "1px",
      borderRightWidth: "2px",
      borderBottomWidth: "3px",
      borderLeftWidth: "4px"
    });
    const input = doc.createElement("input");
    const preview = doc.createElement("div");
    input.ownerDocument = doc;
    preview.ownerDocument = doc;
    preview.classList.add("task-title-parser-preview--inline");

    renderInlineTaskTitleParserPreview(input, preview, "Pay bill tomorrow", {
      referenceDate: new Date(2026, 0, 6)
    });

    assert.strictEqual(preview.style.padding, undefined);
  });

  it("renders measured inline highlights without leading spaces", () => {
    const doc = buildMeasuredDocument();
    const input = doc.createElement("input");
    const preview = doc.createElement("div");
    input.ownerDocument = doc;
    preview.ownerDocument = doc;
    input.scrollLeft = 3;
    input.rectLeft = 50;
    input.rectTop = 20;
    input.rectHeight = 24;
    preview.rectLeft = 45;
    preview.rectTop = 18;

    const result = renderInlineTaskTitleParserPreview(input, preview, "Test task from next 3 days", {
      referenceDate: new Date(2026, 0, 6)
    });

    assert.strictEqual(result.hasRanges, true);
    assert.strictEqual(preview.children.length, 1);
    const [highlight] = preview.children;
    assert.strictEqual(highlight.textContent, "from next 3 days");
    assert.strictEqual(highlight.dataset.titleLiteral, " from next 3 days");
    assert.strictEqual(highlight.style.left, "84px");
    assert.strictEqual(highlight.style.top, "4px");
    assert.strictEqual(highlight.style.height, "20px");
    assert.strictEqual(highlight.style.position, "absolute");
    assert.strictEqual(highlight.style.display, "block");
    assert.strictEqual(highlight.style.overflow, "hidden");
    assert.strictEqual(highlight.className, "bg-lime-400/10 text-lime-300");
    assert.strictEqual(input.classList.contains("task-title-parser-input--highlighted"), true);
  });

  it("uses fallback inline highlight line height when computed line height is normal", () => {
    const doc = buildMeasuredDocument({ fontSize: "16px", lineHeight: "normal" });
    const input = doc.createElement("input");
    const preview = doc.createElement("div");
    input.ownerDocument = doc;
    preview.ownerDocument = doc;
    input.rectHeight = 24;
    input.rectTop = 20;
    preview.rectTop = 18;

    renderInlineTaskTitleParserPreview(input, preview, "Pay bill tomorrow", {
      referenceDate: new Date(2026, 0, 6)
    });

    const [highlight] = preview.children;
    assert.strictEqual(highlight.style.height, "20px");
    assert.strictEqual(highlight.style.top, "4px");
  });

  it("handles defensive inline preview inputs and fallback rect offsets", () => {
    const preview = buildFakeElement();
    assert.deepStrictEqual(renderInlineTaskTitleParserPreview(null, preview, "Pay tomorrow"), {
      html: "",
      hasRanges: false
    });

    const doc = buildMeasuredDocument();
    const input = doc.createElement("input");
    const measuredPreview = doc.createElement("div");
    input.ownerDocument = doc;
    measuredPreview.ownerDocument = doc;
    input.getBoundingClientRect = () => ({ height: 24 });
    measuredPreview.getBoundingClientRect = () => ({});

    const result = renderInlineTaskTitleParserPreview(input, measuredPreview, "Pay bill tomorrow", {
      referenceDate: new Date(2026, 0, 6)
    });

    assert.strictEqual(result.hasRanges, true);
    const [highlight] = measuredPreview.children;
    assert.strictEqual(highlight.textContent, "tomorrow");
    assert.strictEqual(highlight.style.left, "74px");
    assert.strictEqual(highlight.style.top, "2px");

    const emptyResult = renderInlineTaskTitleParserPreview(input, measuredPreview, 123, {
      referenceDate: new Date(2026, 0, 6)
    });
    assert.deepStrictEqual(emptyResult, { html: "", hasRanges: false });
    assert.strictEqual(input.classList.contains("task-title-parser-input--highlighted"), false);
  });

  it("measures inline highlights that start at the beginning of the title", () => {
    const doc = buildMeasuredDocument();
    const input = doc.createElement("input");
    const preview = doc.createElement("div");
    input.ownerDocument = doc;
    preview.ownerDocument = doc;
    input.clientHeight = 22;
    input.getBoundingClientRect = () => ({ left: 10, top: 4, height: 0 });
    preview.getBoundingClientRect = () => ({ left: 8, top: 2 });

    renderInlineTaskTitleParserPreview(input, preview, "tomorrow", {
      referenceDate: new Date(2026, 0, 6)
    });

    const [highlight] = preview.children;
    assert.strictEqual(highlight.textContent, "tomorrow");
    assert.strictEqual(highlight.style.left, "4px");
    assert.strictEqual(highlight.style.top, "3px");
  });
});
