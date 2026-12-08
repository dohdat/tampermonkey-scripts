import assert from "assert";
import { readFileSync } from "node:fs";
import { describe, it } from "mocha";

import {
  applyAnimationsSetting,
  applyTheme,
  areAnimationsEnabled,
  DEFAULT_THEME_ID,
  getThemeOption,
  THEME_OPTIONS,
  themeVars
} from "../src/ui/theme.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.id = "";
    this.textContent = "";
    this.ownerDocument = null;
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }
}

function buildDocumentStub() {
  const head = new FakeElement("head");
  const doc = {
    head,
    documentElement: new FakeElement("html"),
    getElementById: (id) => head.children.find((child) => child.id === id) || null,
    createElement: (tag) => new FakeElement(tag)
  };
  doc.documentElement.ownerDocument = doc;
  return doc;
}

describe("theme", () => {
  it("applies theme variables to a document style tag", () => {
    const doc = buildDocumentStub();
    applyTheme(doc.documentElement);
    const style = doc.getElementById("skedpal-theme");
    assert.ok(style);
    assert.ok(style.textContent.includes(":root"));
    assert.ok(style.textContent.includes("--motion-fast:.08s"));
    assert.ok(style.textContent.includes("--motion-disclosure:.06s"));
    assert.ok(style.textContent.includes("--motion-medium:.14s"));
    assert.ok(style.textContent.includes("--motion-slow:.18s"));
    assert.ok(style.textContent.includes("--motion-modal-open:.15s"));
    assert.ok(style.textContent.includes("--motion-modal-close:.15s"));
    assert.ok(style.textContent.includes("--radius-ui-sm:6px"));
    assert.ok(style.textContent.includes("--color-priority-2-rgb:163, 230, 53"));

    applyTheme(doc.documentElement);
    assert.strictEqual(doc.head.children.length, 1);
  });

  it("applies the app font stack at the document root in both theme modes", () => {
    const doc = buildDocumentStub();
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /(?:^|})html\{[^}]*font-family:var\(--font-body,\s*system-ui\)/);
    assert.match(css, /(?:^|})body\.font-body\{font-family:inherit\}/);

    for (const themeId of [DEFAULT_THEME_ID, "light-daylight"]) {
      applyTheme(doc.documentElement, themeId);
      assert.match(
        doc.getElementById("skedpal-theme").textContent,
        /--font-body:ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI Variable Display", "Segoe UI",[^;]+sans-serif/
      );
    }
  });

  it("defines RGB variables for every priority palette color", () => {
    assert.strictEqual(themeVars["--color-priority-1-rgb"], "34, 197, 94");
    assert.strictEqual(themeVars["--color-priority-2-rgb"], "163, 230, 53");
    assert.strictEqual(themeVars["--color-priority-3-rgb"], "56, 189, 248");
    assert.strictEqual(themeVars["--color-priority-4-rgb"], "251, 191, 36");
    assert.strictEqual(themeVars["--color-priority-5-rgb"], "228, 30, 63");
  });

  it("overrides priority palette variables with saved custom colors", () => {
    const doc = buildDocumentStub();
    applyTheme(doc.documentElement, "light-daylight", { 5: "#123456" });

    assert.ok(doc.getElementById("skedpal-theme").textContent.includes("--color-priority-5:#123456"));
    assert.ok(doc.getElementById("skedpal-theme").textContent.includes("--color-priority-5-rgb:18, 52, 86"));
  });

  it("matches reference calendar fills for supported dark priority colors", () => {
    const doc = buildDocumentStub();
    const style = () => doc.getElementById("skedpal-theme").textContent;
    applyTheme(doc.documentElement, "dark-graphite", { 2: "#97d3a1", 5: "#c80e27" });
    assert.ok(style().includes("--calendar-priority-2-fill:#364837"));
    assert.ok(style().includes("--calendar-priority-3-fill:#384653"));
    assert.ok(style().includes("--calendar-priority-4-fill:#4a3f21"));
    assert.ok(style().includes("--calendar-priority-5-fill:#5e2d24"));
    applyTheme(doc.documentElement, "dark-graphite", { 3: "#123456" });
    assert.ok(!style().includes("--calendar-priority-3-fill:"));
    applyTheme(doc.documentElement, "light-daylight");
    assert.ok(!style().includes("--calendar-priority-"));
  });

  it("offers six light themes and six dark themes", () => {
    assert.strictEqual(THEME_OPTIONS.filter((theme) => theme.mode === "light").length, 6);
    assert.strictEqual(THEME_OPTIONS.filter((theme) => theme.mode === "dark").length, 6);
    assert.strictEqual(getThemeOption("missing-theme").id, DEFAULT_THEME_ID);
  });

  it("applies a selected light theme and records it on the root element", () => {
    const doc = buildDocumentStub();
    applyTheme(doc.documentElement, "light-sky");

    assert.strictEqual(doc.documentElement.dataset.themeId, "light-sky");
    assert.strictEqual(doc.documentElement.dataset.themeMode, "light");
    assert.ok(doc.getElementById("skedpal-theme").textContent.includes("color-scheme:light"));
    assert.ok(doc.getElementById("skedpal-theme").textContent.includes("--color-lime-400:#0284c7"));
  });

  it("gives light-theme primary buttons a distinct hover color", () => {
    THEME_OPTIONS
      .filter((theme) => theme.mode === "light")
      .forEach((theme) => {
        assert.notStrictEqual(theme.vars["--color-lime-500"], theme.vars["--color-lime-400"]);
      });
  });

  it("defines shared radii for media, blocks, controls, and larger surfaces", () => {
    assert.strictEqual(themeVars["--radius-ui-xs"], "2px");
    assert.strictEqual(themeVars["--radius-ui-block"], "4px");
    assert.strictEqual(themeVars["--radius-ui-sm"], "6px");
    assert.strictEqual(themeVars["--radius-ui-md"], "8px");
    assert.strictEqual(themeVars["--radius-ui-lg"], "12px");
    assert.strictEqual(themeVars["--radius-ui-xl"], "16px");
    assert.strictEqual(themeVars["--radius-ui-pill"], "9999px");
  });

  it("keeps notification banner shadows neutral", () => {
    assert.strictEqual(
      themeVars["--shadow-banner"],
      "0 15px 30px rgba(var(--color-black-rgb), .35),0 0 0 1px rgba(var(--color-slate-400-rgb), .12)"
    );
    assert.strictEqual(
      themeVars["--shadow-banner-undo"],
      "0 10px 20px rgba(var(--color-black-rgb), .24)"
    );
  });

  it("defines the 3px size token used by slim accents", () => {
    assert.strictEqual(themeVars["--size-3px"], "3px");
  });

  it("defines the 28px size token used by notes actions", () => {
    assert.strictEqual(themeVars["--size-28px"], "28px");
  });

  it("no-ops when the target is missing or has no ownerDocument", () => {
    assert.doesNotThrow(() => applyTheme(null));
    const orphan = new FakeElement("div");
    assert.doesNotThrow(() => applyTheme(orphan));
  });

  it("handles documents without a head element", () => {
    const doc = {
      head: null,
      documentElement: new FakeElement("html"),
      getElementById: () => null,
      createElement: (tag) => new FakeElement(tag)
    };
    doc.documentElement.ownerDocument = doc;
    assert.doesNotThrow(() => applyTheme(doc.documentElement));
  });

  it("handles missing global document on default target", () => {
    const originalDocument = global.document;
    global.document = undefined;
    assert.doesNotThrow(() => applyTheme());
    global.document = originalDocument;
  });

  it("uses the global document for the default target", () => {
    const originalDocument = global.document;
    const doc = buildDocumentStub();
    global.document = doc;
    applyTheme();
    const style = doc.getElementById("skedpal-theme");
    assert.ok(style);
    global.document = originalDocument;
  });

  it("tracks whether animations are enabled on the root element", () => {
    const doc = buildDocumentStub();

    assert.strictEqual(areAnimationsEnabled(doc.documentElement), true);

    applyAnimationsSetting(doc.documentElement, false);
    assert.strictEqual(doc.documentElement.dataset.animationsEnabled, "false");
    assert.strictEqual(areAnimationsEnabled(doc.documentElement), false);

    applyAnimationsSetting(doc.documentElement, true);
    assert.strictEqual(doc.documentElement.dataset.animationsEnabled, "true");
    assert.strictEqual(areAnimationsEnabled(doc.documentElement), true);
  });
});
